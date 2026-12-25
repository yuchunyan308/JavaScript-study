package handler

import (
	"encoding/json"
	"errors"
	"net/http"
	"strconv"

	"github.com/go-chi/chi/v5"

	"user-order-api/models"
	"user-order-api/response"
	"user-order-api/service"
)

// UserHandler HTTP 层：只负责解析请求与返回响应
type UserHandler struct {
	svc *service.UserService
}

func NewUserHandler(svc *service.UserService) *UserHandler { return &UserHandler{svc: svc} }

// POST /users
func (h *UserHandler) CreateUser(w http.ResponseWriter, r *http.Request) {
	var req models.CreateUserRequest
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		response.BadRequest(w, "invalid request body: "+err.Error())
		return
	}

	user, err := h.svc.CreateUser(&req)
	if err != nil {
		var ve *models.ValidationError
		switch {
		case errors.As(err, &ve):
			response.BadRequest(w, ve.Error())
		case errors.Is(err, models.ErrDuplicateEmail):
			response.Conflict(w, err.Error())
		default:
			response.InternalError(w, err)
		}
		return
	}
	response.Created(w, user)
}

// GET /users
func (h *UserHandler) GetUsers(w http.ResponseWriter, r *http.Request) {
	users, err := h.svc.GetUsers()
	if err != nil {
		response.InternalError(w, err)
		return
	}
	if users == nil {
		users = []models.User{}
	}
	response.Success(w, users)
}

// GET /users/{id}  （含级联订单）
func (h *UserHandler) GetUser(w http.ResponseWriter, r *http.Request) {
	id, err := strconv.ParseInt(chi.URLParam(r, "id"), 10, 64)
	if err != nil || id <= 0 {
		response.BadRequest(w, "invalid user id")
		return
	}

	user, err := h.svc.GetUserWithOrders(id)
	if err != nil {
		response.InternalError(w, err)
		return
	}
	if user == nil {
		response.NotFound(w, "user not found")
		return
	}
	response.Success(w, user)
}
