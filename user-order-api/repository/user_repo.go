package repository

import (
	"database/sql"
	"errors"
	"strings"

	"user-order-api/models"
)

// UserRepository 封装 users 表的所有 DB 操作
type UserRepository struct {
	db *sql.DB
}

func NewUserRepository(db *sql.DB) *UserRepository { return &UserRepository{db: db} }

// Create 插入新用户并返回完整记录
func (r *UserRepository) Create(req *models.CreateUserRequest) (*models.User, error) {
	result, err := r.db.Exec(`INSERT INTO users (name, email) VALUES (?, ?)`, req.Name, req.Email)
	if err != nil {
		if strings.Contains(err.Error(), "UNIQUE constraint failed") {
			return nil, models.ErrDuplicateEmail
		}
		return nil, err
	}
	id, err := result.LastInsertId()
	if err != nil {
		return nil, err
	}
	return r.FindByID(id)
}

// FindAll 查询所有用户
func (r *UserRepository) FindAll() ([]models.User, error) {
	rows, err := r.db.Query(`SELECT id, name, email, created_at FROM users ORDER BY id DESC`)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	var users []models.User
	for rows.Next() {
		u, err := scanUser(rows)
		if err != nil {
			return nil, err
		}
		users = append(users, u)
	}
	return users, rows.Err()
}

// FindByID 按主键查找，不存在返回 (nil, nil)
func (r *UserRepository) FindByID(id int64) (*models.User, error) {
	row := r.db.QueryRow(`SELECT id, name, email, created_at FROM users WHERE id = ? LIMIT 1`, id)
	u, err := scanUser(row)
	if errors.Is(err, sql.ErrNoRows) {
		return nil, nil
	}
	if err != nil {
		return nil, err
	}
	return &u, nil
}

// ExistsInTx 在事务中校验用户是否存在（供订单事务使用）
func (r *UserRepository) ExistsInTx(tx *sql.Tx, userID int64) (bool, error) {
	var count int
	err := tx.QueryRow(`SELECT COUNT(1) FROM users WHERE id = ?`, userID).Scan(&count)
	return count > 0, err
}

// scanner 抽象 *sql.Row 与 *sql.Rows
type scanner interface {
	Scan(dest ...any) error
}

func scanUser(s scanner) (models.User, error) {
	var u models.User
	var createdAt string
	if err := s.Scan(&u.ID, &u.Name, &u.Email, &createdAt); err != nil {
		return models.User{}, err
	}
	u.CreatedAt = parseTime(createdAt)
	return u, nil
}
