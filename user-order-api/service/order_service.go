package service

import (
	"database/sql"

	"user-order-api/models"
	"user-order-api/repository"
)

// OrderService 订单业务逻辑层
type OrderService struct {
	db        *sql.DB
	userRepo  *repository.UserRepository
	orderRepo *repository.OrderRepository
}

func NewOrderService(db *sql.DB, userRepo *repository.UserRepository, orderRepo *repository.OrderRepository) *OrderService {
	return &OrderService{db: db, userRepo: userRepo, orderRepo: orderRepo}
}

// CreateOrder 在事务中创建订单：先校验用户存在，再插入订单
func (s *OrderService) CreateOrder(req *models.CreateOrderRequest) (*models.Order, error) {
	if err := req.Validate(); err != nil {
		return nil, err
	}

	tx, err := s.db.Begin()
	if err != nil {
		return nil, err
	}
	// 任何提前返回 / panic 都会回滚；Commit 成功后 Rollback 为空操作
	defer func() { _ = tx.Rollback() }()

	exists, err := s.userRepo.ExistsInTx(tx, req.UserID)
	if err != nil {
		return nil, err
	}
	if !exists {
		return nil, models.ErrUserNotFound
	}

	order, err := s.orderRepo.CreateWithTx(tx, req)
	if err != nil {
		return nil, err
	}

	if err := tx.Commit(); err != nil {
		return nil, err
	}
	return order, nil
}

// GetOrders 查询订单列表，支持按 user_id 筛选
func (s *OrderService) GetOrders(userID *int64) ([]models.Order, error) {
	return s.orderRepo.FindAll(userID)
}
