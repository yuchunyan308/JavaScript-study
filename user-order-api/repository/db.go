package repository

import (
	"database/sql"
	"log"
	"sync"
	"time"

	_ "modernc.org/sqlite" // 纯 Go SQLite 驱动，无需 CGO
)

var (
	globalDB *sql.DB
	initErr  error
	once     sync.Once
)

// InitDB 单例初始化数据库，幂等且并发安全
func InitDB(dsn string) (*sql.DB, error) {
	once.Do(func() {
		db, err := sql.Open("sqlite", dsn)
		if err != nil {
			initErr = err
			return
		}

		// SQLite 单写模型：限制为 1 个连接，避免 "database is locked"，
		// 同时保证 PRAGMA（如 foreign_keys）对所有操作生效。
		db.SetMaxOpenConns(1)
		db.SetMaxIdleConns(1)
		db.SetConnMaxLifetime(0)

		if err = db.Ping(); err != nil {
			_ = db.Close()
			initErr = err
			return
		}
		if err = runMigrations(db); err != nil {
			_ = db.Close()
			initErr = err
			return
		}

		globalDB = db
		log.Println("[DB] initialized successfully")
	})
	return globalDB, initErr
}

// GetDB 获取全局 DB 实例（InitDB 之后调用）
func GetDB() *sql.DB { return globalDB }

// CloseDB 优雅关闭连接
func CloseDB() {
	if globalDB != nil {
		if err := globalDB.Close(); err != nil {
			log.Printf("[DB] close error: %v", err)
		} else {
			log.Println("[DB] connection closed")
		}
	}
}

// runMigrations 自动建表（幂等）
func runMigrations(db *sql.DB) error {
	schema := `
PRAGMA foreign_keys = ON;
PRAGMA journal_mode = WAL;

CREATE TABLE IF NOT EXISTS users (
    id         INTEGER  PRIMARY KEY AUTOINCREMENT,
    name       TEXT     NOT NULL,
    email      TEXT     NOT NULL UNIQUE,
    created_at DATETIME NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now'))
);

CREATE TABLE IF NOT EXISTS orders (
    id         INTEGER  PRIMARY KEY AUTOINCREMENT,
    user_id    INTEGER  NOT NULL,
    amount     REAL     NOT NULL CHECK(amount > 0),
    status     TEXT     NOT NULL DEFAULT 'pending',
    created_at DATETIME NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now')),
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_orders_user_id ON orders(user_id);
`
	_, err := db.Exec(schema)
	return err
}

// parseTime 解析 SQLite 返回的时间字符串
func parseTime(s string) time.Time {
	for _, f := range []string{time.RFC3339Nano, time.RFC3339, "2006-01-02 15:04:05"} {
		if t, err := time.Parse(f, s); err == nil {
			return t
		}
	}
	log.Printf("[DB] cannot parse time: %q", s)
	return time.Time{}
}
