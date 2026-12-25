# 多租户 SaaS 基础架构 MVP

Node.js + JavaScript (Babel) + NestJS 11 + PostgreSQL 16 + Redis 7 + Prisma 6

## 1. 多租户架构选型

| 维度 | 独立数据库 | 独立 Schema | 共享库 + tenant_id |
|---|---|---|---|
| 隔离强度 | 最强（物理/逻辑库级） | 较强（依赖权限与 search_path） | 依赖应用过滤，可用 RLS 加固 |
| 单租户成本 | 高 | 中 | 低 |
| 租户数量扩展 | 数十至数百较合适 | 上千后系统目录、迁移明显变慢 | 可到很大，靠索引/分区/分片 |
| 迁移维护 | N 个库逐个执行 | N 个 Schema 逐个执行 | 执行一次 |
| Prisma 适配 | 需管理多个客户端和连接池 | 多 Schema 动态切换不便 | 天然适配 |
| 单租户备份恢复 | 容易 | 中等 | 困难（需按 tenant_id 导出） |
| 噪声邻居 | 基本隔离 | 共享实例资源 | 共享，需限流和配额 |
| 跨租户统计 | 困难 | 较麻烦 | 容易 |
| 适用场景 | 金融、政企、强合规大客户 | 中等数量、需一定定制 | 大量中小企业、标准化产品 |

**结论：共享数据库 + 共享 Schema + PostgreSQL 行级安全 (RLS)。**
当前是标准化产品的 MVP，优先低成本、单次迁移和快速迭代；主要风险是“漏写过滤条件”，由数据库层 RLS 兜底。
演进路径：若出现强隔离大客户，可把该租户迁到独立库（在 `TenantDb` 按租户路由连接）。所有表已带 `tenant_id`，便于迁出。

## 2. 架构

```
请求 → IP 限流 → JWT → 租户状态 → 用户状态 → 订阅有效期 → 租户限流 → 角色 → 功能开关
     → Controller → TenantDb.run(事务 + set_config) → PostgreSQL (RLS)
```

```
src/
  infra/     database.js（租户事务、平台连接）  rate-limiter.js
  common/    guards.js  decorators.js  http.js  password.js
  modules/   auth  users  workspace(项目/订阅/报表/日志)  features  platform  audit
prisma/      schema.prisma  migrations/  seed.js  client.js
test/        e2e.test.mjs
```

隔离措施
- 业务连接使用 `saas_app` 角色（非 owner、无 BYPASSRLS），启动时自检，不合格拒绝启动。
- 租户上下文用事务级 `set_config`，不会随连接池串到其他请求；未设置时查不到任何行。
- 租户 ID 只取自已验签的令牌，不接受请求参数。
- 复合外键阻止跨租户引用。
- `tenants`、`plans` 对业务角色只读且不受 RLS（登录需按 slug 查租户）。
- 平台接口使用 owner 连接（绕过 RLS），只注入 `PlatformController`。

配额与事务：`租户级 advisory lock → 计数 → 写入 → 审计日志` 在同一事务内。降级套餐不删除已有数据，只阻止新增。

功能开关：套餐决定资格，租户管理员只能在资格内开关。新增功能：在 `FEATURE_KEYS` 和套餐 `features` 中登记，接口加 `@Feature('key')`。

## 3. 运行

Docker（最简单）：
```bash
docker compose up --build
```

本地（Node ≥ 22.9，已启动 PostgreSQL 和 Redis，并建好空库 `saas`）：
```bash
cp .env.example .env      # 修改密码和密钥
npm ci
npm run build
npm run db:migrate
npm run db:seed
npm start
```

端到端测试（服务运行中，另开终端；只用于开发库，会写入测试租户）：
```bash
npm run test:e2e
```
用 Docker 运行服务时：`docker compose run --rm -e BASE_URL=http://app:3000 app npm run test:e2e`

## 4. 快速体验

```bash
# 创建租户（Docker 默认平台密钥 dev-platform-key）
curl -X POST localhost:3000/platform/tenants -H 'x-platform-key: dev-platform-key' \
  -H 'content-type: application/json' \
  -d '{"slug":"demo","name":"演示公司","planCode":"free","adminEmail":"admin@demo.com","adminPassword":"Passw0rd!"}'

# 登录
curl -X POST localhost:3000/auth/login -H 'content-type: application/json' \
  -d '{"tenant":"demo","email":"admin@demo.com","password":"Passw0rd!"}'

curl localhost:3000/subscription -H "authorization: Bearer $TOKEN"
```

## 5. API

| 方法与路径 | 权限 |
|---|---|
| `POST /auth/login` | 公开 |
| `GET /me` `GET /subscription` `GET /features` | 租户用户 |
| `GET/POST /projects` `GET/DELETE /projects/:id` | 租户用户（删除限本人或管理员） |
| `GET /reports/summary` | 租户用户 + reports 功能 |
| `GET/POST /users` `PATCH /users/:id` | 租户管理员 |
| `PUT /features/:key` `GET /audit-logs?cursor=&limit=` | 租户管理员 |
| `GET/POST /platform/tenants` | 平台密钥 |
| `PATCH /platform/tenants/:id/status` | 停用 / 恢复 |
| `PUT /platform/tenants/:id/subscription` | 变更套餐 / 到期时间 |

套餐：free（3 用户、3 项目、60 次/分钟），pro（50 用户、500 项目、600 次/分钟、含报表）。

## 6. 上生产前需要补充

- 刷新令牌与吊销、修改/重置密码、MFA。
- 平台运营账号体系（现为单一密钥，日志无法区分操作人）；平台服务建议单独部署，业务进程不持有 owner 连接。
- 支付与账单回调。
- 反向代理后需配置 `trust proxy`，否则 IP 限流看到的是代理地址。
- 固定窗口限流在窗口边界允许短时突发，可换滑动窗口/令牌桶；Redis 故障时普通接口放行、登录拒绝。
- 每个请求要查租户和用户状态，量大后可加短时缓存（注意停用时主动失效）。
- HTTPS、密钥管理、监控、备份、CI。
