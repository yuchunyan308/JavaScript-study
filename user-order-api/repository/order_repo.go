package repository

import (
	"database/sql"

	"user-order-api/models"
)

// OrderRepository 封装 orders 表的所有 DB 操作
type OrderRepository struct {
	db *sql.DB
}

func NewOrderRepository(db *sql.DB) *OrderRepository { return &OrderRepository{db: db} }

// CreateWithTx 在事务内插入订单（由 OrderService 调用）
func (r *OrderRepository) CreateWithTx(tx *sql.Tx, req *models.CreateOrderRequest) (*models.Order, error) {
	result, err := tx.Exec(`INSERT INTO orders (user_id, amount, status) VALUES (?, ?, ?)`,
		req.UserID, req.Amount, string(req.Status))
	if err != nil {
		return nil, err
	}
	id, err := result.LastInsertId()
	if err != nil {
		return nil, err
	}
	o, err := scanOrder(tx.QueryRow(
		`SELECT id, user_id, amount, status, created_at FROM orders WHERE id = ?`, id))
	if err != nil {
		return nil, err
	}
	return &o, nil
}

// FindAll 查询订单列表，可选按 userID 筛选
func (r *OrderRepository) FindAll(userID *int64) ([]models.Order, error) {
	q := `SELECT id, user_id, amount, status, created_at FROM orders`
	args := []any{}
	if userID != nil {
		q += ` WHERE user_id = ?`
		args = append(args, *userID)
	}
	q += ` ORDER BY id DESC`

	rows, err := r.db.Query(q, args...)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	var orders []models.Order
	for rows.Next() {
		o, err := scanOrder(rows)
		if err != nil {
			return nil, err
		}
		orders = append(orders, o)
	}
	return orders, rows.Err()
}

// FindByUserID 查询指定用户的所有订单
func (r *OrderRepository) FindByUserID(userID int64) ([]models.Order, error) {
	return r.FindAll(&userID)
}

func scanOrder(s scanner) (models.Order, error) {
	var o models.Order
	var status, createdAt string
	if err := s.Scan(&o.ID, &o.UserID, &o.Amount, &status, &createdAt); err != nil {
		return models.Order{}, err
	}
	o.Status = models.OrderStatus(status)
	o.CreatedAt = parseTime(createdAt)
	return o, nil
}
