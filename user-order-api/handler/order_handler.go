package handler

import (
	"encoding/json"
	"errors"
	"net/http"
	"strconv"

	"user-order-api/models"
	"user-order-api/response"
	"user-order-api/service"
)

// OrderHandler HTTP 层：只负责解析请求与返回响应
type OrderHandler struct {
	svc *service.OrderService
}

func NewOrderHandler(svc *service.OrderService) *OrderHandler { return &OrderHandler{svc: svc} }

// POST /orders
func (h *OrderHandler) CreateOrder(w http.ResponseWriter, r *http.Request) {
	var req models.CreateOrderRequest
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		response.BadRequest(w, "invalid request body: "+err.Error())
		return
	}

	order, err := h.svc.CreateOrder(&req)
	if err != nil {
		var ve *models.ValidationError
		switch {
		case errors.As(err, &ve):
			response.BadRequest(w, ve.Error())
		case errors.Is(err, models.ErrUserNotFound):
			response.NotFound(w, err.Error())
		default:
			response.InternalError(w, err)
		}
		return
	}
	response.Created(w, order)
}

// GET /orders?user_id=1
func (h *OrderHandler) GetOrders(w http.ResponseWriter, r *http.Request) {
	var userID *int64
	if s := r.URL.Query().Get("user_id"); s != "" {
		uid, err := strconv.ParseInt(s, 10, 64)
		if err != nil || uid <= 0 {
			response.BadRequest(w, "invalid user_id parameter")
			return
		}
		userID = &uid
	}

	orders, err := h.svc.GetOrders(userID)
	if err != nil {
		response.InternalError(w, err)
		return
	}
	if orders == nil {
		orders = []models.Order{}
	}
	response.Success(w, orders)
}
