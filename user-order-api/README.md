# 用户与订单管理系统 (Go + SQLite)

分层架构 `Handler -> Service -> Repository` 的 RESTful API 示例。
使用纯 Go SQLite 驱动 `modernc.org/sqlite`（**无需 CGO / gcc**），Web 框架为 `chi`。

## 环境要求

- Go 1.22+（https://go.dev/dl/）
- 首次运行需联网下载依赖（国内可先执行 `go env -w GOPROXY=https://goproxy.cn,direct`）

## 快速启动

```bash
# Linux / macOS
./run.sh

# Windows
run.bat

# 或手动
go mod tidy
go run .
```

服务默认监听 `:8080`，数据库文件 `./data.db` 会自动创建并建表。

| 环境变量 | 默认值 | 说明 |
|---|---|---|
| `ADDR` | `:8080` | 监听地址 |
| `DB_PATH` | `./data.db` | SQLite 文件路径 |

## 测试

服务启动后，另开终端运行：

```bash
./test.sh                  # 完整流程：建用户 -> 建订单 -> 查关联数据
./test.sh http://host:port # 指定地址
```

## 接口

| 方法 | 路径 | 说明 |
|---|---|---|
| POST | `/users` | 创建用户 `{"name","email"}`，邮箱重复返回 409 |
| GET | `/users` | 用户列表 |
| GET | `/users/{id}` | 用户详情，**级联返回其所有订单** |
| POST | `/orders` | 创建订单 `{"user_id","amount","status?"}`，事务内校验用户存在 |
| GET | `/orders` | 订单列表，支持 `?user_id=` 筛选 |
| GET | `/health` | 健康检查 |

`status` 可选值：`pending`（默认）、`paid`、`cancelled`。

统一响应格式：

```json
{ "code": 200, "message": "success", "data": { } }
```

## 目录结构

```
user-order-api/
├── main.go                  入口、路由、DB 初始化、优雅关闭
├── models/                  数据结构 / 请求体 / 校验 / 错误定义
├── repository/              DB 单例连接、建表、SQL 操作
├── service/                 业务逻辑、事务编排
├── handler/                 HTTP 处理
├── response/                统一 JSON 响应
├── run.sh / run.bat         一键启动
└── test.sh                  curl 全流程测试
```
