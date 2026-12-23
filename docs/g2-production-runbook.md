# G2 生产上线操作手册（受控首发，不收款）

> 范围：生产库、存储、Semi 后台、定时任务、Telegram 告警、只读监控。下单、支付、买家上传、联系表单保持关闭，保持 `noindex`。收款另行授权。
> 本手册由维护者亲手操作的部分写成分步说明。只写变量名，不写任何值。域名一律写作 `<域名>`。
> 标【待验证】的界面名称或限额以对应控制台当前显示为准，做完把实际情况记入 `docs/field-notes.md`。
> 变量名以合并后的 `env.manifest.json` 的 `production` 模式为准，下表是计划内容。

## 0. 总顺序

1. 预算与账号（第 1、2 节）。
2. 生产数据库角色与 schema（第 3 节）。
3. GitHub 环境、变量（第 4 节）。
4. 生产迁移（第 5 节）。
5. Semi 生产应用、Telegram 生产 bot（第 6、7 节）。
6. Vercel 生产变量（第 8 节）。
7. 首次部署到生产地址，不绑域名（第 9 节）。
8. 首位管理员绑定（第 10 节）。
9. 只读监控和告警验证（第 11 节）。
10. 撤销并重配放行密钥，核验部署保护（第 12 节）。
11. 域名绑定（第 13 节）。
12. 回滚方案随时可用（第 14 节）。

每一步完成后把结果告诉我，我只记名称和脱敏编号。

## 1. 预算与上限（先做）

对下列每项设好预算或告警，并把"已设置"回报给我。没有告警能力的服务，就把月度账单查看加进日历。

| 服务 | 要设什么 | 备注 |
|---|---|---|
| Neon 生产项目 | 计费档、计算资源自动扩缩上限（最大 CU）、空闲自动休眠、存储与用量提醒【待验证】 | 重点项。定时任务每小时唤醒一次库，估算每月计算时长后再定上限 |
| Vercel | Spend Management 的上限和通知邮件、函数与流量用量提醒 | 项目为 Pro |
| Vercel Blob（生产） | 本期不开生产 store；先不设 | 买家上传开放前再建 |
| Resend | 本期不接生产邮件，不设 | |
| 腾讯云香港中转 | 月租和流量告警 | 接入清单 I-17 |
| AWS Route 53 | 维护者已决定免配预算告警 | 每月看一次账单 |
| GitHub Actions | 本仓库公开，分钟数不计费 | 无需设置 |

## 2. Neon 生产项目

1. 登录 Neon 控制台，新建**独立的生产项目**，名称区分于测试项目，区域选与测试项目相同或更靠近主要买家的区域。不要在测试项目里加分支充当生产。
2. 项目 Settings → Compute：设置自动扩缩上限，开启空闲休眠（或按预算决定不休眠）。设置用量提醒。【待验证】
3. 开启时间点恢复并记录窗口长度（决定第 14 节回滚能回多久）。【待验证】

## 3. 数据库角色与 schema

用生产项目管理员身份在 SQL Editor 执行。参考 `.github/scripts/local-roles.sql` 的边界。

1. 创建四个角色：`prod_migrator`（迁移）、`prod_web`（应用运行时）、`prod_worker`（任务）、`prod_advisor`（只读体检）。用 SQL 建普通受限角色，不要用控制台"新建角色"按钮，因为它会授予较高的内置成员身份。给 `prod_migrator`、`prod_web` 设登录密码，密码只放密码管理器。
2. 创建 schema 并授权：
   - `create schema business_prod authorization prod_migrator;`
   - `revoke all on schema business_prod from public;`
   - `grant usage on schema business_prod to prod_web, prod_worker;`（**必须以 schema 所有者 `prod_migrator` 身份执行**；非所有者执行会静默无效，健康检查将返回 `isolation:false`。授权后用 `prod_web` 连接核对）
   - 给三个业务角色各设 `search_path = business_prod, pg_catalog`。
3. 核对：四个角色都不是超级用户，没有 BYPASSRLS、CREATEROLE、CREATEDB，不属于其他角色，运行时角色没有数据库级 CREATE，也没有 `business_test` 的任何权限（生产库里不应存在 `business_test`）。
4. **指向规则：** 本手册里所有 `EXPECTED_NEON_*`、`PRODUCTION_DATABASE_*`、`PROD_MIGRATOR_DATABASE_URL`、Vercel 的 `DATABASE_URL` 都必须指向**生产 Neon 项目**，绝不能指向测试项目。填完后逐项对照 Neon 控制台里的项目名，确认主机名属于生产项目。
5. 用 Connect 取 direct 连接串（给迁移）和 pooled 连接串（给应用）。direct 主机名不含 `-pooler`。连接串只放密码管理器和下面第 4、8 节指定的位置。

## 4. GitHub 设置

1. Settings → Environments → New environment：`db-admin-prod`。Deployment branches 限定为 `main`。Required reviewers 加你自己。
2. 在 `db-admin-prod` 的 Environment secrets 加：`PROD_MIGRATOR_DATABASE_URL`（direct，`prod_migrator`）。
3. 在 `db-admin-prod` 的 Environment variables 加：`PRODUCTION_DATABASE_HOST`（direct 主机名）、`PRODUCTION_DATABASE_NAME`。
4. 仓库 Variables 加：`REVIEWED_PRODUCTION_SHA`（独立核对后的完整提交号，每次生产迁移前更新）、`PRODUCTION_ORIGIN`（生产站 HTTPS origin，先填 Vercel 给的生产地址，绑域名后改成 `<域名>`）、`PRODUCTION_PRIVATE_PROBE_PATH`（一条合成私密样本路径，先确认有权账号能读到）。
5. `PRODUCTION_ORIGIN` 填好之前，定时只读监控不会运行。

## 5. 生产迁移（只能由你触发）

前提：要迁移的提交位于集成分支的 first-parent 链上，测试 schema 和 e2e 对该提交已绿，且已有包含该提交、由维护者合入的 `main` PR。

> Windows Git Bash 写入以 `/` 开头的变量值（如 `PRODUCTION_PRIVATE_PROBE_PATH`）时，需加 `MSYS_NO_PATHCONV=1`，否则会被转成本机路径。

1. 把 `REVIEWED_PRODUCTION_SHA` 改为这次要迁移的完整提交号。
2. Actions → exclusive manual production migration → Run workflow，选 `main`、模式 `production`，填完整提交号、合入该提交的 `main` 的 PR 号，确认句写 `apply <提交号前 12 位> to production`。
3. 经过 verify（核对提交已在 main、你已合并、独立确认的提交号、测试 schema 与 e2e 已绿）、本地演练、你在 `db-admin-prod` 的批准，再执行。
4. 结束后下载类型产物核对，应与仓库内 `src/lib/database.types.ts` 一致（工作流已比对）。
5. 生产不会写入测试示例种子 `supabase/seed.sql`。迁移事务内只执行已核对提交里的 `supabase/production-seed.sql`，并先过字面量校验和白名单：只能向 `regions`、`country_region_map`、`settings` 写入，`settings` 只含 6 项后台可改的默认值（国内运费一口价、国际订单国内段单价、美元兑人民币、最小计费重量、暂停接单天数与开关）和 1 个哨兵 `deployment_scope`（JSON 字符串 `"production"`）。**`deployment_scope` 是生产库哨兵：运行时的隔离自检读取它，缺失或不符就让 `/api/health` 返回 503。不要在后台或数据库里修改或删除它。**测试库的示例种子不含它，所以部署误接测试库时会立刻被发现。重复执行不会覆盖已有值。
6. **价格、运费、商品**不在基础数据里。商品、尺寸价格、单品重量、各国运费，由你在后台填写，或以后单独审阅一份迁移再写入。受控首发不需要，因为下单入口保持关闭。稻米相关设置也不写入，稻米不接入。

## 6. Semi 生产应用

1. 在 Semi 的应用注册页创建**生产专用应用**，回调地址为生产站完整地址加 `/auth/semi/callback`（注册、授权、换令牌三处一致）。scope 为 `openid profile`。
2. 取 `client_id`、`client_secret`，只放密码管理器和第 8 节的 Vercel 生产变量。
3. 师傅账号以后在后台邀请，首位管理员见第 10 节。

## 7. Telegram 生产 bot

1. 用 @BotFather 新建一个**生产专用 bot**（生产必需，缺则启动失败）（不要复用测试 bot），取令牌；与它私聊一次后取你的 `chat_id`。
2. 令牌与 `chat_id` 只放第 8 节的 Vercel 生产变量。

## 8. Vercel 生产变量（Settings → Environment Variables，只勾 Production）

必填（缺任一项，部署启动即失败）：
- `TARGET_KIND`：值 `production`。
- `DATABASE_URL`：`prod_web` 的 pooled 连接串。
- `EXPECTED_NEON_POOLED_HOST`、`EXPECTED_NEON_DATABASE`：与连接串的主机、库名一致。
- `CRON_SECRET`：自己生成的随机值，**至少 16 个字符**；Vercel 定时任务会自动带上它。
- `ADMIN_AUTH_PROVIDER`：值 `semi`。
- `SEMI_ISSUER`、`SEMI_CLIENT_ID`、`SEMI_CLIENT_SECRET`、`SEMI_REDIRECT_URI`。
- `TELEGRAM_BOT_TOKEN`、`TELEGRAM_CHAT_ID`：第 7 节的生产运维 bot 和你的 chat。
- `TELEGRAM_API_ORIGIN`：值 `https://api.telegram.org/`（含结尾斜杠）。

选填：`SEMI_FRONTEND_URL`。
系统自带：`VERCEL_ENV`（`production`）、`VERCEL_GIT_COMMIT_SHA`。

**禁止设置**（设了就启动失败）：`JOBS_SHARED_SECRET`、`ACCEPTANCE_VERIFY_KEY`、`ACCEPTANCE_SCHEMA_MODE`、`SAMPLE_WEBHOOK_SECRET`、`EDGE_PROXY_SECRET`、`ALLOW_MAINNET`、`ALLOW_REAL_RICE`、`RICE_ASSET_KIND`、`CRYPTO_CHAIN`、`CRYPTO_RPC_URL`、`CRYPTO_TEST_WALLET_KEY`、`STRIPE_SECRET_KEY`、`STRIPE_WEBHOOK_SECRET`、`STRIPE_CHECKOUT_ORIGINS`、`RESEND_API_KEY`、`RESEND_FROM_EMAIL`、`RESEND_ALLOWED_RECIPIENTS`、`RESEND_API_ORIGIN`、`CHECKOUT_EMAIL_ORIGIN`、`CHECKOUT_EMAIL_DAILY_LIMIT`、`CHECKOUT_EMAIL_TEMPLATE_APPROVAL`、`IMAGE_GEN_API_KEY`、`MODERATION_API_KEY`、`LLM_API_KEY`、`INSTAGRAM_ACCESS_TOKEN`、`NEON_AUTH_BASE_URL`、全部 `RICE_*`、全部 `BLOB_*` 令牌与 `EXPECTED_BLOB_*`、全部 `ADAPTER_*`。

敏感值用 `--sensitive` 或网页的 Sensitive 选项。设完在 Vercel 看变量列表，名称应与上面一致且只出现在 Production。
再核对 Preview 变量没有被改动。

## 9. 首次部署（不绑域名）

1. Vercel → Settings → Git，把 Production Branch 由 `production` 改为 `main`。`production-lock` 规则集已在 G2 删除（备份在 `local/`）。
2. 部署 `main` 的确切提交。核对 Deployments 里的生产部署对应该提交号。【待验证：切换后验收过的提交是否实际部署】
3. 访问生产地址的 `/api/health`：HTTP 200，`target` 为 `production`，`revision` 等于该提交，`schemaMode` 为 `shared`，`isolation` 为 `true`（为 `false` 时接口返回 503，说明没连到生产库或缺哨兵，立即停下）。响应体只有这四项，不应出现 `modes`、`realCalls`。把结果告诉我。
4. 通过后删除 `production-lock` 规则集（工作流手册 G2 动作 3，已完成）。

## 10. 首位管理员绑定

1. 用你的 Semi 账号在生产站登录一次，会被拒绝并记录一次"未登记主体"事件。记下事件编号（脱敏）。
2. 在你自己的电脑上，准备私有环境文件，含 `PROD_MIGRATOR_DATABASE_URL`、`PRODUCTION_DATABASE_HOST`、`PRODUCTION_DATABASE_NAME`、`SEMI_ISSUER`。
3. 在 30 分钟内，用终端把确认 JSON 通过标准输入传给工具：
   `node --env-file=<私有环境文件> src/features/admin/tools/bootstrap-first-admin.ts --production < <确认文件.json>`
   确认 JSON 含事件编号和 Semi 主体标识。成功会打印 `First Semi administrator bound in business_prod.`
4. 再登录生产站，确认进入后台。其他师傅从后台邀请。

## 11. 监控与告警

1. 手动运行 Actions → Production read-only smoke，可填应当上线的完整提交号。逐项应为通过：首页 2xx，`/debug` 404，各测试入口关闭，私密样本无权访问，`/api/health` 为 200、生产、提交号一致、`schemaMode=shared`、隔离自检为真，且响应里没有 `modes`、`realCalls`（出现说明部署的是旧版本）；503 视为失败并报出状态码。
2. 通过后保持定时运行（每 30 分钟）。失败会由 GitHub 邮件通知；确认 Settings → Notifications 里 Actions 失败通知已开。
3. 验证告警送达：把 `PRODUCTION_PRIVATE_PROBE_PATH` 临时改成一条会返回 200 的公开路径，手动运行一次，确认收到失败邮件后改回。
4. 定时任务：Vercel → 项目 → Cron Jobs 确认 `/api/jobs/cron` 已登记并看到首次运行记录为成功。【待验证】
5. Telegram 告警：由我在测试环境演练任务失败 → Telegram → 按任务编号追到卡点；生产只验证 bot 能收到一条运维消息，由你确认收到。

## 12. 撤销并重配放行密钥

放行密钥是项目级的。生产启用前：

1. Vercel → Settings → Deployment Protection → Protection Bypass for Automation，撤销旧密钥，确认旧密钥访问预览被拒绝。
2. 重新生成，更新 GitHub 仓库 Secret `VERCEL_AUTOMATION_BYPASS_SECRET` 与香港中转机器的环境文件。
3. 核验部署保护：预览仍受保护，生产站对公众开放但保持 `noindex`。回报我结果。

## 13. 域名绑定

1. 先做第 11 节监控。再在 Vercel → Domains 给生产环境绑定 `<域名>`，在 Route 53 中核对地理路由（CN → 香港中转，Default → Vercel）与健康检查。
2. 把 `PRODUCTION_ORIGIN`、`SEMI_REDIRECT_URI`、Semi 应用回调同时改为 `<域名>`，重新部署，重做第 11 节。（G2 实际：根域为主站，`www` 308 跳根域，`manual.` 仍为测试站；香港中转上游仍指向测试站，大陆经中转看到测试站，待 G2 后处理。）
3. `noindex` 保持，取消 `noindex` 属于公开操作，另行授权。

## 14. 回滚

- **应用**：Vercel → Deployments → 选上一个良好生产部署 → Promote / Instant Rollback。必要时把 Production Branch 改回 `production`（需先恢复其规则集或由你推送）。
- **公开范围**：在 Vercel Domains 中移除 `<域名>`，或让 Route 53 默认记录指回维护页。
- **定时任务**：把 `vercel.json` 的 `crons` 清空并重新部署；或在 Vercel 删除 `CRON_SECRET` 使入口拒绝。
- **数据库**：迁移是只追加的，没有反向迁移。数据误写用 Neon 的时间点恢复（窗口见第 2 节）恢复到新分支，核对后再切换连接串。对象存储从第 15 节的备份目录恢复。
- **凭据泄露**：先在对应服务轮换（Neon 角色密码、Semi 密钥、Telegram 令牌、`CRON_SECRET`），再更新 Vercel 变量并重新部署。

## 15. 备份与恢复演练（上线前在测试数据上做）

数据库（自动，测试数据）：Actions → database backup and restore drill → Run workflow（`main`）。它把测试 schema 转储、恢复到临时本地库并比对，转储文件不上传。
- 连接保持完整证书校验（`PGSSLMODE=verify-full`、`PGSSLROOTCERT=system`），所以工作流要求 `pg_dump`/`pg_restore` 为 PostgreSQL 16 或更新，且不低于服务器版本，否则自动安装。
- 比对内容：表名、行数（允许转储期间的变动）、行级权限开关、以及来自系统目录的列名与类型、约束、索引、策略、触发器的摘要。只比较 SHA-256 摘要，不输出任何定义内容；失败时只报告表名和类别。
- **已知限制：** 转储使用 `--no-owner --no-privileges`，不还原也不比对 GRANT 与对象所有者，因为临时库没有 Neon 的角色体系。权限正确性由迁移时的隔离检查和 db-advisors 负责，不由本演练证明。

对象存储（你的电脑，测试 store）：
1. 准备含 Blob 测试令牌与期望 store 的私有环境文件（变量名见 `env.manifest.json` 的 `resources.blob`）。
2. 演练（只动合成对象，自动清理）：`node --env-file=<私有环境文件> tools/backup/blob-drill.mjs drill --store uploads`。输出各项均为 true。
3. 备份：`... blob-drill.mjs backup --store uploads --out <空目录>`；恢复预演：`... restore --store uploads --from <目录>`，确认计划条数；加 `--apply` 才真正写入，且不会覆盖已有对象。
4. 备份目录含买家原图时按私密数据处理，不入库、不上传。

生产库没有买家数据前，恢复演练以测试库结果为准；生产有真实数据后，在生产的 Neon 分支上做一次时间点恢复演练，并把结果登记到 `docs/intake-checklist.md`。

## 16. 对 G2-A 的契约依赖（本手册和监控按此编写）

只读监控 `prod-smoke.mjs` 和迁移、备份流水线依赖下列行为，G2-A 须对齐，否则首次上线验证会失败：

| 项 | 要求 |
|---|---|
| `GET /api/health` 的 `target` | 生产为字符串 `production` |
| `GET /api/health` 的 `revision` | 40 位小写十六进制提交号，等于实际部署的提交 |
| `GET /api/health` 的 `schemaMode` | 字符串 `shared`（生产永不进入一次性槽位） |
| `GET /api/health` 的 `isolation` | 布尔 `true`：运行角色为 `prod_web`、schema 为 `business_prod`、不存在 `pr_schemas`；不返回任何名称或主机。为 `false` 时接口返回 503，监控按失败处理并报出状态码 |
| `GET /api/health` 的其余字段 | 生产响应只含 `target`、`revision`、`schemaMode`、`isolation` 四项；出现 `modes` 或 `realCalls` 视为旧版本，监控判失败 |
| `deployment_scope` 哨兵 | 生产库 `settings` 中 `deployment_scope` 为 JSON 字符串 `"production"`；缺失或不符时 `isolation` 为 `false`（503） |
| `GET /api/jobs/cron` 无 `Authorization` | 返回 `401` 或 `404`，且不执行任何任务 |
| `GET /api/jobs/cron` 带 `Bearer CRON_SECRET` | 仅生产可用，常量时间比较，返回执行计数 |
| 其余入口 | `/debug`、`/api/foundation/*`、`/api/webhooks/sample`、`/api/jobs/run`、`/api/jobs/alerts`、`/api/orders`、`/api/admin/*`（无会话）在生产保持 404（管理接口允许 401 或 403）；`/api/webhooks/stripe` 无签名为 400 或 404 |
| `env.manifest.json` 的 `production` 模式 | 必需变量与第 8 节一致（含 Telegram 三项）；第 8 节禁止名单均在禁止列表。`scripts/check-stage0.mjs` 按该清单校验，缺必需项或设了禁止项即失败 |
| 受保护路径 | `.github/protected-paths.txt` 含 `^src/app/api/jobs/cron/`，该入口的改动需维护者放行 |
