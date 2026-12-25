package main

import (
	"context"
	"errors"
	"log"
	"net/http"
	"os"
	"os/signal"
	"syscall"
	"time"

	"github.com/go-chi/chi/v5"
	"github.com/go-chi/chi/v5/middleware"

	"user-order-api/handler"
	"user-order-api/repository"
	"user-order-api/service"
)

func getenv(key, def string) string {
	if v := os.Getenv(key); v != "" {
		return v
	}
	return def
}

func main() {
	// 可通过环境变量覆盖：ADDR（默认 :8080）、DB_PATH（默认 ./data.db）
	addr := getenv("ADDR", ":8080")
	dbPath := getenv("DB_PATH", "./data.db")

	// 1. 初始化数据库（单例）
	db, err := repository.InitDB(dbPath)
	if err != nil {
		log.Fatalf("DB init failed: %v", err)
	}
	defer repository.CloseDB()

	// 2. 依赖注入：Repository -> Service -> Handler
	userRepo := repository.NewUserRepository(db)
	orderRepo := repository.NewOrderRepository(db)

	userH := handler.NewUserHandler(service.NewUserService(userRepo, orderRepo))
	orderH := handler.NewOrderHandler(service.NewOrderService(db, userRepo, orderRepo))

	// 3. 路由
	r := chi.NewRouter()
	r.Use(middleware.RequestID)
	r.Use(middleware.RealIP)
	r.Use(middleware.Logger)
	r.Use(middleware.Recoverer)
	r.Use(middleware.Timeout(30 * time.Second))

	r.Route("/users", func(r chi.Router) {
		r.Post("/", userH.CreateUser)
		r.Get("/", userH.GetUsers)
		r.Get("/{id}", userH.GetUser)
	})
	r.Route("/orders", func(r chi.Router) {
		r.Post("/", orderH.CreateOrder)
		r.Get("/", orderH.GetOrders)
	})
	r.Get("/health", func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json")
		_, _ = w.Write([]byte(`{"status":"ok"}`))
	})

	// 4. 启动服务 + 优雅关闭
	srv := &http.Server{
		Addr:         addr,
		Handler:      r,
		ReadTimeout:  15 * time.Second,
		WriteTimeout: 15 * time.Second,
		IdleTimeout:  60 * time.Second,
	}

	go func() {
		log.Printf("Server listening on %s", addr)
		if err := srv.ListenAndServe(); err != nil && !errors.Is(err, http.ErrServerClosed) {
			log.Fatalf("Server error: %v", err)
		}
	}()

	quit := make(chan os.Signal, 1)
	signal.Notify(quit, syscall.SIGINT, syscall.SIGTERM)
	<-quit
	log.Println("Shutdown signal received, draining connections...")

	ctx, cancel := context.WithTimeout(context.Background(), 10*time.Second)
	defer cancel()
	if err := srv.Shutdown(ctx); err != nil {
		log.Printf("Forced shutdown: %v", err)
	}
	log.Println("Server exited cleanly")
}
