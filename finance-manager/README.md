# 简账 · 个人财务管理 Web 应用

基于 **Vue 3 + JavaScript + Supabase + ECharts** 的个人财务管理应用。包含认证、收入/支出流水、多账户、多币种、消费分类、月度预算、账单导入、CSV/Excel 导出、月/季/年统计、预算超支提示和 JSON 备份恢复。

> 本项目是可运行的完整前端与数据库迁移工程。首次运行需要你自己的 Supabase 项目及 API Key；仓库不包含任何真实账号密钥。

## 1. 环境要求

- Node.js 20.19+ 或 22.12+
- npm 10+
- Supabase 项目（云端项目或本地 Supabase CLI 环境）

## 2. 配置 Supabase

1. 在 [Supabase](https://supabase.com/) 创建项目。
2. 打开项目的 **SQL Editor**，执行 `supabase/migrations/202612250001_initial_schema.sql` 全部 SQL。
3. 在项目 **Settings → API** 中复制 Project URL 和 anon / publishable key。
4. 将项目根目录的 `.env.example` 复制为 `.env`，填入：

```dotenv
VITE_SUPABASE_URL=https://YOUR_PROJECT.supabase.co
VITE_SUPABASE_ANON_KEY=YOUR_SUPABASE_ANON_OR_PUBLISHABLE_KEY
```

5. 在 Supabase **Authentication → Providers → Email** 中确认 Email 登录已启用。开发测试阶段可根据需要关闭邮箱确认；正式环境建议保留邮箱验证并设置正确的 Site URL / Redirect URLs。

**安全要求：** 前端只能使用 anon / publishable key。绝不能把 `service_role` / secret key 写进 `.env`、源码、浏览器或提交到 Git。用户隔离由数据库 RLS 策略强制执行。

## 3. 启动

```bash
npm install
npm run dev
```

浏览器访问 Vite 输出的地址，通常为 `http://localhost:5173`。生产构建：

```bash
npm run build
npm run preview
```

生成文件在 `dist/`，可以部署到 Vercel、Netlify、Cloudflare Pages 或任意静态站点托管服务。部署时同样设置两个 `VITE_SUPABASE_*` 环境变量。

## 4. 功能说明

| 功能 | 实现 |
|---|---|
| 邮箱注册 / 登录 | Supabase Auth；用户注册后自动创建 profile 和默认收支分类 |
| 收入 / 支出 | 新增、编辑、删除、按关键字 / 类型 / 账户筛选 |
| 多账户 | 现金、银行账户、信用卡、钱包、投资账户、其他；支持归档 |
| 多币种 | CNY、TWD、USD、HKD、EUR、JPY、KRW、KWD；账户固定币种，账单币种必须匹配账户 |
| 消费分类 | 用户自有收入 / 支出分类；默认分类由数据库触发器创建 |
| 月度预算 | 总预算、分类预算；按月份和币种设置、编辑、删除 |
| 账单导入 | CSV、XLSX、XLS；导入前解析和校验，支持日期、类型、金额、币种、账户、分类、商户、备注字段 |
| 导出 | 全部账单 CSV；Excel 多工作表包含账单、账户、预算 |
| 统计 | 月 / 季 / 年区间的收入、支出、结余与分类支出统计 |
| 图表 | ECharts 收支趋势折线图、支出分类环形图 |
| 超支提醒 | 预算使用额超过限额时显示提醒、进度条和超支金额 |
| 备份恢复 | JSON 完整备份；恢复时按 ID 合并 / 更新，不会自动删除目标端已有多余记录 |

## 5. 导入文件字段

CSV / Excel 第一张工作表需包含以下字段（中英文列名均可，大小写不敏感）：

| 字段 | 支持列名示例 | 必填 | 说明 |
|---|---|---:|---|
| 日期 | `date` / `日期` / `交易日期` / `记账日期` | 是 | `YYYY-MM-DD`，也接受 `YYYY/MM/DD` |
| 类型 | `type` / `类型` / `收支类型` / `收支` | 是 | `income` / `expense` 或 收入 / 支出 |
| 金额 | `amount` / `金额` / `交易金额` | 是 | 正数；金额小数位需符合币种精度 |
| 币种 | `currency` / `币种` / `货币` | 否 | ISO 4217 代码；省略时使用匹配账户币种 |
| 账户 | `account` / `账户` / `账户名称` | 否 | 按名称匹配已有账户；省略时自动选择匹配币种的账户 |
| 分类 | `category` / `分类` / `类别` | 否 | 按“分类名称 + 收支类型”匹配；未匹配则记为未分类 |
| 商户 | `counterparty` / `商户` / `交易对方` | 否 | 交易对方 / 商户 / 项目 |
| 备注 | `note` / `备注` / `说明` / `描述` | 否 | 文本备注 |

可直接使用项目中的 `examples-import-template.csv` 作为空白模板。导入时账户必须已经存在，且账户币种必须与账单币种一致。日期和金额不合法的行会标注异常，不会导入。导入操作会批量新增有效记录，不会自动去重；重复导入同一个文件可能产生重复流水。

## 6. 金额、币种与统计口径

- 数据库使用 `BIGINT amount_minor` 保存金额最小单位，避免 PostgreSQL `FLOAT` / JavaScript 浮点数累积误差。例如 CNY 123.45 保存为 `12345`，JPY 123 保存为 `123`，KWD 1.234 保存为 `1234`。
- JavaScript 在金额录入时按字符串拆分整数与小数，并使用 `BigInt` 计算最小单位；数据库返回的 `BIGINT` 也按字符串处理。
- 币种小数位按币种配置：CNY / TWD / USD / HKD / EUR 为 2 位，JPY / KRW 为 0 位，KWD 为 3 位。其他未列出的 ISO 代码默认按 2 位显示，若需要完整覆盖更多特殊币种，可扩展 `src/lib/money.js` 中的配置。
- **不会把不同币种直接相加。** 所有总览、预算、趋势、分类占比都限定在当前选定币种。应用目前不提供汇率换算功能，因此不会生成没有汇率依据的“总资产折合金额”。
- 期初余额允许为负数（例如信用卡欠款）；收入增加账户余额，支出减少账户余额。信用卡账户的消费记作支出时会减少账户余额，若希望把负债余额口径改成“欠款正数”，可按自己的习惯调整记账规则。

## 7. 日期与时区

- `transactions.occurred_on` 使用 PostgreSQL `DATE`，表示用户在本地日历中的记账日期；不将账单日期转换成 UTC，避免跨时区时日期偏移。
- `created_at` / `updated_at` 使用 `TIMESTAMPTZ` 保存真实时间点。
- 首次登录会将浏览器 IANA 时区（例如 `Asia/Taipei` 或 `Asia/Shanghai`）写入 `profiles.timezone`。日期输入和“今天”默认使用浏览器本地时区。

## 8. 数据隔离与数据库约束

- `profiles`、`accounts`、`categories`、`transactions`、`budgets` 全部启用 RLS。
- 所有读写策略均使用 `auth.uid()` 限制到当前登录用户，不能通过修改前端传入的用户 ID 读取他人账单。
- 数据库触发器会验证账单账户属于当前用户、账单币种与账户币种一致、分类属于当前用户且收支类型匹配；预算分类也必须是当前用户的支出分类。
- 不使用 service_role key，不依赖前端过滤实现安全隔离。

## 9. 主要目录

```text
src/
  components/AuthView.vue       注册 / 登录
  lib/supabase.js               Supabase 客户端与环境变量
  lib/money.js                  精确金额转换、币种格式化
  lib/dates.js                  本地日期、月 / 季 / 年区间
  services/finance.js           数据加载、分页、备份恢复
  App.vue                       页面、账单、预算、统计、导入导出
  style.css                     响应式 UI
supabase/
  migrations/                   数据库 schema、RLS、触发器
```

## 10. 生产环境上线前建议

- 配置 Supabase Auth 邮箱验证、强密码规则、Site URL 和 Redirect URLs。
- 对 Supabase 项目启用自动备份 / PITR（根据套餐能力），并定期下载应用 JSON 备份。
- 为大规模账单数据增加服务器端聚合 RPC 或物化视图；当前版本为保证计算透明，分页读取全部账单后在客户端计算统计。
- 根据业务需要增加汇率来源与汇率快照，再做跨币种净资产折算；当前不会伪造汇率。
- 为导入增加重复检测规则（例如账户 + 日期 + 金额 + 商户 + 原始单号），当前版本选择保留原始流水，不擅自去重。

## License

仅供个人学习和使用，可按需修改。
