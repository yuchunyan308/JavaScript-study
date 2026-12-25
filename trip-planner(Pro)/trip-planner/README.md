# 行程本：Vue 3 + Pinia + Supabase

## 启动（Node 18+）
1. 新建 Supabase 项目，在 SQL Editor 依次执行 `supabase/init.sql`、`002_upgrade.sql`、`003_upgrade.sql`（各一次，用于空项目）。
2. `cp .env.example .env`，填入 Project URL 和 anon key（不要用 service_role key）。
3. `npm install && npm run dev`
4. 注册账号后执行 `supabase/seed.sql` 导入测试数据。
5. `npm test` 运行单元测试；`npm run build` 构建。

## 数据关系
users 1—N trips（owner）；trips 1—N activities；trips N—N users（collaborators，含角色）。

## 权限
| 操作 | 创建者 | 编辑者 | 只读者 | 分享链接 |
|---|---|---|---|---|
| 查看 | ✓ | ✓ | ✓ | ✓ |
| 修改行程与活动 | ✓ | ✓ | | |
| 邀请、分享、删除 | ✓ | | | |
| 复制 | ✓ | ✓ | ✓ | 登录后 |

## 说明
- PDF：点“导出 PDF”，在打印窗口选“另存为 PDF”（中文无需嵌字体）。
- 实时：活动按行增量同步，断线重连后全量校准；编辑同一活动时用 `updated_at` 检测冲突，拖拽不触发冲突。
- 跨天拖拽通过 `move_activities` 在单个事务内完成；每个活动旁有上移/下移按钮作为键盘和触屏替代。
- 删除行程进入回收站（同时关闭分享），可在列表恢复。
- 多币种：行程设基准币种和手动汇率（如 `USD=7.2`），活动可用各自币种；缺汇率的费用不计入总额并提示。
- 在线状态：行程频道为私有频道，用 `realtime.messages` 的 RLS 限制只有能读该行程的人可加入；可看到在线成员和谁正在编辑哪个活动。
- 回收站：超过 30 天自动永久删除（`purge_trash`，由 pg_cron 每天执行；若 `003` 提示 pg_cron 不可用，请在控制台启用扩展后执行脚本末尾的 `cron.schedule`）。
- 未包含：汇率自动获取、地点搜索、组件/RLS/端到端测试。
