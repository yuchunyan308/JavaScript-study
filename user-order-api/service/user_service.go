package service

import (
	"user-order-api/models"
	"user-order-api/repository"
)

// UserService 用户业务逻辑层
type UserService struct {
	userRepo  *repository.UserRepository
	orderRepo *repository.OrderRepository
}

func NewUserService(userRepo *repository.UserRepository, orderRepo *repository.OrderRepository) *UserService {
	return &UserService{userRepo: userRepo, orderRepo: orderRepo}
}

// CreateUser 创建用户（含参数校验）
func (s *UserService) CreateUser(req *models.CreateUserRequest) (*models.User, error) {
	if err := req.Validate(); err != nil {
		return nil, err
	}
	return s.userRepo.Create(req)
}

// GetUsers 获取用户列表
func (s *UserService) GetUsers() ([]models.User, error) {
	return s.userRepo.FindAll()
}

// GetUserWithOrders 获取用户详情并级联查询其订单（分步查询）；用户不存在返回 (nil, nil)
func (s *UserService) GetUserWithOrders(id int64) (*models.User, error) {
	user, err := s.userRepo.FindByID(id)
	if err != nil || user == nil {
		return nil, err
	}
	orders, err := s.orderRepo.FindByUserID(id)
	if err != nil {
		return nil, err
	}
	if orders == nil {
		orders = []models.Order{} // JSON 输出 [] 而非 null
	}
	user.Orders = orders
	return user, nil
}
