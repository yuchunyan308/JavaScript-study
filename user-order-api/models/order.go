package models

import (
	"errors"
	"fmt"
	"time"
)

// OrderStatus 订单状态枚举
type OrderStatus string

const (
	StatusPending   OrderStatus = "pending"
	StatusPaid      OrderStatus = "paid"
	StatusCancelled OrderStatus = "cancelled"
)

// Order 对应 orders 从表
type Order struct {
	ID        int64       `json:"id"`
	UserID    int64       `json:"user_id"`
	Amount    float64     `json:"amount"`
	Status    OrderStatus `json:"status"`
	CreatedAt time.Time   `json:"created_at"`
}

// CreateOrderRequest 创建订单的请求体
type CreateOrderRequest struct {
	UserID int64       `json:"user_id"`
	Amount float64     `json:"amount"`
	Status OrderStatus `json:"status"` // 可选，默认 pending
}

// Validate 基础校验
func (r *CreateOrderRequest) Validate() error {
	if r.UserID <= 0 {
		return ErrFieldRequired("user_id")
	}
	if r.Amount <= 0 {
		return &ValidationError{Msg: "amount must be greater than 0"}
	}
	if r.Status == "" {
		r.Status = StatusPending
	}
	switch r.Status {
	case StatusPending, StatusPaid, StatusCancelled:
	default:
		return &ValidationError{Msg: fmt.Sprintf("invalid status: %q, must be one of [pending, paid, cancelled]", r.Status)}
	}
	return nil
}

// ValidationError 代表业务校验错误（区别于系统错误）
type ValidationError struct {
	Msg string
}

func (e *ValidationError) Error() string { return e.Msg }

// ErrFieldRequired 快速构造必填错误
func ErrFieldRequired(field string) *ValidationError {
	return &ValidationError{Msg: fmt.Sprintf("field %q is required", field)}
}

// 哨兵错误
var (
	ErrNotFound       = errors.New("resource not found")
	ErrDuplicateEmail = errors.New("email already exists")
	ErrUserNotFound   = errors.New("user not found")
)
