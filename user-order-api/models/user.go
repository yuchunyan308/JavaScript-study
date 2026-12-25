package models

import "time"

// User 对应 users 主表
type User struct {
	ID        int64     `json:"id"`
	Name      string    `json:"name"`
	Email     string    `json:"email"`
	CreatedAt time.Time `json:"created_at"`
	Orders    []Order   `json:"orders,omitempty"` // 级联查询时填充
}

// CreateUserRequest 创建用户的请求体
type CreateUserRequest struct {
	Name  string `json:"name"`
	Email string `json:"email"`
}

// Validate 基础校验
func (r *CreateUserRequest) Validate() error {
	if r.Name == "" {
		return ErrFieldRequired("name")
	}
	if r.Email == "" {
		return ErrFieldRequired("email")
	}
	return nil
}
