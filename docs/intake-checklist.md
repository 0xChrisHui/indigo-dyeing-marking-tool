# intake-checklist.md：接入清单（C4 动作 1）

> **依据：** `docs/plan.md`（第 5 版整合版；旧章节号对照见其附录 A）、`docs/workflow-manual.md` 3.6、附录 B.6、B.7。格式按手册 3.6，另加"编号"和"冒烟类型"两列，方便之后转成机器可读的 json（`P-C4-intake-machine`）。
> **范围：** 只列**沙箱 / 测试 / 开发环境**。生产和不可逆操作相关项只放在文末"人工操作"，**无人值守运行中不使用**。
> **本仓库公开：** 不含任何真实账号、域名、服务器地址、`chat_id`、联系方式；需要时写 `[占位]`；密钥的真实值放密码管理器，不写进任何会提交的文件。
> **状态四档：** 未开始 / 已发起（等待项）/ 已配置 / 已验证。**我（AI）无法替你核对外部服务的真实状态，下表状态只来自你在会话里说过的话，凡未经冒烟的一律不写"已验证"。**
> **缩写：** 四处落点 = **本机** `.env.local` ／ **服务器** 环境文件（`~/secrets/<项目名>.env.local`，worker 读取）／ **Vercel**（预览变量）／ **GitHub**（Secrets 或 Environment）。
> **Vercel 的单项目约定（plan 6.3）：** 自动预览（所有 PR 与 `integration` 预览）**不放任何第三方实测凭据**，在下表 Vercel 列写"自动预览：—"；真实沙箱凭据只给分支 `manual-test` 的预览，写"仅 `manual-test` 分支"，用 `tools/vercel-env/sync.sh` 配置（地基交付后可用；之前可手动用 `vercel env add … --environment preview --git-branch manual-test`）。服务器 worker 默认走 Mock，不放第三方测试 key。
> **冒烟类型**（固定几种，不自由写命令）：`http-status`（HTTP 状态码）、`api-auth`（用最小调用验证凭据）、`balance-or-quota`（查余额/配额）、`dns-resolve`（DNS 解析）、`webhook-signature`（回调验签）、`login`（登录成功）、`file-perm`（文件权限）、`manual-check`（人工在页面核对）。

---

## 一、等待项（排最前：需要时间，方案确认后立刻发起）

| 编号 | 项目 | 你要做什么 | 本机 | 服务器 | Vercel | GitHub | 预算与告警 | 冒烟类型 / 在哪一步验 | 状态 |
|---|---|---|---|---|---|---|---|---|---|
| W-01 | 收款主体与 Stripe 账号激活（**真实收款前才需要**） | 先选定收款主体（个人账户或公司账户），据第三方说法大陆主体可能不在 Stripe 支持地区【待核实】，到 Stripe 官方确认；沙箱不需要激活 | — | — | — | — | — | `manual-check`；真实收款前，不在本期 | 未开始 |
| W-02 | 货代国际段单价表 | 向货代按目的地国家/区域询每 kg 价格与币种，填进配置（`shipping_rates`）；表里没有的国家本期不可结算 | — | — | — | — | — | `manual-check`；E2 前填入示例以外的真值（没填则全部标"示例"） | 未开始 |
| W-03 | 稻米接口：DEMO 积分与测试账户（**阶段 A 联调前提**） | 接入文档已到（`xjdao2025/integration`）。你正在向主办方要：①DEMO 资产 ②测试收款应用（取 `RICE_PAYMENT_KEY` 等，真实值只放本机和 `manual-test`）③测试账号与余额补充办法 ④测试环境域名；并问清稻米金额的**整数单位和最小单位**是否另有缩放 | — | — | — | — | — | `manual-check`；`rice-points` 联调前 | 2026-11-29 记录显示已发起，原始日期待补。收款和付款账号均已有，收款 DEMO 钱包已启用，测试应用已登记；待核对付款账号余额及测试环境钱包字段 |
| W-04 | 商品价格档、尺寸、预估重量真值 | 在 `docs/config-values.md` 里改数字（现在是估算值） | — | — | — | — | — | `manual-check`；C3 后、E2 前 | 未开始 |
| W-05 | 可用卖点清单 3～5 条 | 写进 `docs/` 指定文件（路径由 `content-library` 板块给出）；没写之前文案只出草稿并标"待补卖点" | — | — | — | — | — | `manual-check`；`content-library` 验收 | 未开始 |
| W-06 | 合作方的面料成分与洗护信息 | 向合作方询问并提供（目标市场可能有标识要求） | — | — | — | — | — | `manual-check`；上线前 | 未开始 |
| W-07 | 域名与 DNS（**`/cn` 联调前必须**：中转要对外提供 HTTPS；同时用于 Resend 发信域名验证）；**域名已购买（2026-11-29），主域和人工预览域名已绑定，Route 53 委派已生效** | 主域使用 Route 53 地理路由，CN → 香港中转（I-17），Default → Vercel。CN 健康检查失败回落 Default。迁移先备齐记录，再改 Vercel 名称服务器。Stripe 固定回调保留独立预览主机名；Resend 的 SPF/DKIM/DMARC 先验证送达再决定是否用于正式邮件。**域名不写进仓库，文档里用 `<域名>`** | — | — | — | — | 已开启自动续费，当前报价 45 美元/年，2027-11-29 到期（北京时间） [Vercel 定价](https://vercel.com/domains/pricing)。Route 53 公共托管区 0.50 美元/月，地理路由首档 0.70 美元/百万次查询 [AWS 定价](https://aws.amazon.com/route53/pricing/) | `dns-resolve`；`/cn` 联调前 | 主域分流和 Route 53 委派已核对，用户确认大陆可访问 /cn。主域 503 演练观察到大陆解析切到 Vercel 再恢复香港，境外始终指向 Vercel。Resend 发信域已验证，AWS 预算告警按用户决定免配 |
| W-08 | Instagram 创作者/专业账号（+ Facebook 页面 + Meta 应用） | **前期配置，非必须完成项**：新建账号并关联；没有它第一阶段用"草稿包 + 手动发布" | — | — | — | — | — | `login`；`ig-drafts` 之前（非必须） | 未开始 |
| W-09 | 合规核实（**国内部分你已决定不管**，不再是 `/cn` 的启用条件）：仅保留欧盟/英国（隐私、Cookie）、Instagram 与目标地区对 AI 内容的披露要求 | 由你向专业人士或官方核实；**不由我们下结论**；结论写进 `docs/` 并更新 `plan-draft.md` 8.6 | — | — | — | — | — | `manual-check`；接收真实买家数据前 / Instagram 发布前 | 未开始 |
| W-10 | 商品 3D 模型（可选） | 有方巾/T 恤/帆布袋的 GLB 或多角度实拍就提供；没有则用 CC0 通用模型做原型 | — | — | — | — | — | `manual-check`；`visual-fx` 之前 | 未开始 |
| W-11 | 生图厂商对比（人工窗口） | 同样 10 个提示词（含 meme 衍生类）在 2～3 家各出一轮，你选一家 | — | — | — | — | 各家测试额度 | `manual-check`；`content-library` 之前 | 未开始 |
| W-12 | `/cn` 国内运费：**每单一口价 20 元**（你已确认，与重量无关，全国统一，**含香港，费用不变**）；快递公司与实际承运 | 确认实际发货用的快递公司，用于后台"快递公司"选项 | — | — | — | — | — | `manual-check`；E2 前 | 已发起 |
| W-13 | 国内访问实测（经中转） | 在中转搭好后，让大陆朋友经中转域名实测：打开 `/cn`、8～12 MB 上传、稻米跳转与跳回、Semi 登录；上传不通就按 plan 14.6 降级 | — | — | — | — | — | `http-status`（朋友实测）；`/cn` 联调前 | 用户确认大陆经中转打开 /cn。实付 1 DEMO 后在 Vercel 登录态返回占位应用，匿名访问遇到部署保护。待验实际上传、匿名回跳及 Semi 登录 2026-12-18 维护者确认大陆大图上传和师傅 Semi 登录通过。稻米 DEMO 回跳取消。实测时间及修订号未回传。 |
| W-14 | **工程素材入库**（首页大图、预览测试用 10 张图、样图库占位图、CC0 3D 模型与纹理、阿拉伯语 RTL 规则） | 选素材放进仓库并逐个核对许可证。**`reference/` 只在你本机，服务器上的 worker 看不到**；`prompts/P-hero-image.md` 使用 Codex 内置生图制作示例图；**meme 素材不进仓库** | — | — | — | — | — | `manual-check`；E1 之前 | 素材和许可证已随 PR #3 合入。已用 ChatGPT 登录的 Codex CLI 生成并读取 1254 × 1254 的 PNG。应用内构图和效果待部署后目检 |

---

## 二、基础设施与账号（D1 范围）

| 编号 | 项目 | 你要做什么 | 本机 | 服务器 | Vercel | GitHub | 预算与告警 | 冒烟类型 / 在哪一步验 | 状态 |
|---|---|---|---|---|---|---|---|---|---|
| I-01 | GitHub 规则集与账号前提 | **私有仓库需要 GitHub Pro，否则规则集不生效；或改为公开**；按 B.6 开规则 | — | — | — | — | 私有仓库 Actions 分钟数 | `manual-check`；E3 验 `integration` 规则集 | 未开始 |
| I-02 | `main-lock` 规则集 | 网页限制 `main` 更新（含合并 PR）、禁止删除和强推，绕过名单只有你 | — | — | — | — | — | `manual-check`；D2 后、D3 邀请机器账号前确认 Active；E3 验机器账号不能合并全绿 PR【待验证】 | 已从 GitHub API 确认 Active，规则覆盖更新、删除和强推。机器账号实际合并拒绝留 E3 |
| I-03 | `production-lock` 规则集 | 对名为 `production` 的分支限制创建、更新、删除，绕过名单只有你（D1 把 Vercel 生产分支暂设为它） | — | — | — | — | — | `manual-check`；D2 | 已从 GitHub API 确认 Active，规则覆盖创建、更新和删除。绕过权限待核对 |
| I-04 | `integration` 规则集 | E3 新建：禁止删除与强推，必须经 PR（审批数 0），只允许 squash【待验证】，必过检查 verify、guard、e2e、Vercel，**关闭**"合并前必须基于最新分支"，绕过名单只有你 | — | — | — | — | — | `manual-check`；E3 | 未开始 |
| I-05 | Vercel 项目与套餐 | Pro 项目已使用 Next.js 预设，生产分支为受保护的 `production`；人工联调使用 `manual-test`；并发和 CI 时限留待实测 | — | — | 项目（单项目） | — | 用户确认现有额度足够，不设置每月用量告警 | 已回读分支和项目设置，已有失败部署记录；D1 | 自动预览已验证 12 个适配器全为 Mock，真实外呼 0。人工预览 `99272bf` 的 `/api/health` 返回 `target=manual-test`，已验证 Stripe、Semi 与稻米测试配置 |
| I-06 | Vercel 自动化放行（Protection Bypass） | 生成放行密钥，**项目级**；只用于合成数据；上线前撤销重配 | — | — | — | `VERCEL_AUTOMATION_BYPASS_SECRET`（仓库级，风险见 B.7） | — | `http-status`；D1 配置、E2 用 CI 请求预览 | 已配置。匿名访问跳转登录，授权访问返回 200。CI 凭据留 E2 验证 |
| I-07 | Neon 测试项目（数据库） | 新建**测试**项目，取连接串；生产项目留到 G2 | 应用角色连接串（测试，仅服务端） | Mock worker 不配置（见 plan 7.2） | 应用角色池化连接串覆盖所有 Preview 分支 | — | Free 零费用硬上限：存储 1 GB/项目、计算每月 100 CU 小时；超限限制使用，空闲 5 分钟自动休眠 [Neon Free](https://neon.com/docs/introduction/plans) | `api-auth`（三个角色分别登录并执行最小查询）；D1 | 已验证连接与角色。池化首次只读探针约 3.1 秒，随后约 2.5 秒。E2 验证预览端到端冷启动 |
| I-08 | Neon Auth 与第一个管理员（**本期先不做，F1 后台登录走 Mock**；**保留作测试与兜底登录**；管理员/师傅的主登录见 S-12） | 在 Neon 控制台启用 Neon Auth，创建合成测试用户；变量名以 Neon 官方文档为准（例如 `NEON_AUTH_BASE_URL`、`NEON_AUTH_COOKIE_SECRET`【待验证】）；E2 前用地基的一次性脚本把该用户绑定为 `profiles` 的管理员 | Auth 变量 | — | 仅 `manual-test` 分支 | — | 免费档含 6 万月活 | `login`；E2（`/debug` 管理员可用） | 未开始 |
| I-10 | `db-admin` Environment | GitHub 里新建 Environment `db-admin`，**只允许 `main`**；放测试库**迁移角色**连接串 `TEST_MIGRATOR_DATABASE_URL`（direct 连接，模板工作流要求的名字）和**只读体检角色**连接串（名字由地基定，此处为示意）；**不配** `SUPABASE_*` | — | — | — | Environment `db-admin`（仅 `main`） | — | `api-auth`；D1 查限制；E2 验迁移和体检 | 已配置。GitHub 回读仅允许 `main`；迁移及体检密钥只在 `db-admin` 环境。实际工作流留 E2 |
| I-18 | **GitHub Actions 变量（部署来源与迁移核对，模板工作流要求）** | 仓库设置里添加**变量**（不是密钥）：`TEST_VERCEL_DEPLOYMENT_ENV`、`TEST_VERCEL_PROJECT_ID`、`TEST_VERCEL_PROJECT_SLUG`、`TEST_VERCEL_PREVIEW_SUFFIX`、`TEST_VERCEL_ACTOR_ID`（首个预览部署出来后，从部署事件和 Vercel 项目设置取值）、`MAINTAINER_GITHUB_LOGIN`、`EXPECTED_DATABASE_HOST`、`REVIEWED_MIGRATION_SHA`（首次迁移前再填）。**缺任何一个，每个 PR 的 e2e 都会一直"暂未出结果"** | — | — | — | 仓库变量（非密钥） | — | `gh_api_read` 读变量名清单（不打印值）；D1 | D1 部署和迁移变量已验证。首次迁移审查后填写 SHA |
| I-11 | Vercel Blob 测试 store | 四个 store 均为私有，`samples-public` 经应用路由读取；**创建 store 时只勾选需要的环境**，否则存储令牌会被默认注入自动预览 | 四个独立测试令牌，名称见 JSON 清单 | Mock worker 不配置 | Development 用于本机；Preview 仅 `manual-test` 分支 | — | 用户确认现有额度足够，不设置每月用量告警 | CLI 上传并读回 8 MB 合成图，哈希一致；浏览器直传留 E3 | 已验证 |
| I-12 | 云服务器（D1 范围） | A1 开机；检查管理用户与 `agent` 都能 ssh；服务器环境文件 `~/secrets/<项目名>.env.local` 权限 600 | — | `~/secrets/<项目名>.env.local` | — | — | 月租、续费、磁盘；清理已推送且结束的旧 worktree | `file-perm`、`login`；D1 | SSH 权限检查通过，服务器 `origin/main` 已更新。检出的 `main` 仍落后 8 个提交，另有一个未跟踪文件。隔离迁移复验用的本地 PostgreSQL 尚不可用。服务器缓存的 Chromium 已完成无界面运行。可见 journal 用量约 21 MiB |
| I-13 | 机器账号（A1、D3 范围） | `main-lock` 生效后邀请机器账号，给 Write；经典令牌 `repo` 范围、**无 `workflow`**；服务器上以 `agent` 执行 `gh auth login --with-token` | — | 令牌（`agent` 身份配置） | — | — | — | `login`；A1 验登录，E3 验无绕过权 | 机器账号为 Write，非交互式推送预演通过，当前令牌含额外 `read:org` 权限，须收窄为仅 `repo`。D3 验证任务实际推送，E3 验证受保护分支拒绝合并 |
| I-14 | AI 命令行登录（A1、D3 范围） | 在服务器以 `agent` 登录**干活**和**审查**两款工具（审查与写计划不同模型家族） | — | AI 工具登录（`agent`） | — | — | 模型费用限额 | `login`；D3 读文档提交并跑无界面任务 | Codex 和 Claude 在 Cezar 服务环境下均完成一次无终端模型调用。完整无人值守任务留 D3 |
| I-15 | Cezar 驾驶舱（A1、D3 范围） | 安装固定版本；服务以 `agent` 运行；仅经 Tailscale 或 IP 白名单访问；口令另存密码管理器 | — | 服务口令 | — | — | 单任务预算 | `login`；A1 手机和电脑各登录一次 | 项目已登记，四张工作流均加载。用户确认手机与电脑均通过 Tailscale 连过驾驶舱。提交器配置待 D3 |
| I-16 | 运维通知渠道（A1 范围，**与应用的测试 bot 是两条不同链路**） | 用 @BotFather 建 bot，取自己的 `chat_id`；`CEZ_WORKFLOW_WEBHOOKS=1` | — | 通知地址、令牌、`chat_id`（服务配置） | — | — | — | `api-auth`；A1 发测试消息 | 运维 bot 直接发送返回 HTTP 200，用户确认手机收到。Cezar 进程未设置 `CEZ_ALERT_URL`，D3 待验工作流实际送达 |
| I-17 | **腾讯云香港托管中转（`/cn` 入口）** | 按主域 CN 地理路由接入；复用香港 Debian 实例并使用专用 SSH 公钥，凭据经用户授权写入仅 root 可读的权限 600 环境文件。按 [D1 中转模板](relay.md)配置 nginx、acme.sh DNS-01、HTTPS 校验及回源 SNI、健康检查与不落盘转发。香港 Linux 入门档为 2 核 2 GB、512 GB 月流量，官方定价 38 元/月、超额 1 元/GB。腾讯云提示跨境质量无保障。香港实例的 ICP 备案说明见官方文档。 [价格](https://cloud.tencent.com/document/product/1207/73452) [备案](https://cloud.tencent.com/document/product/243/19630) | — | —（中转专用 SSH，仅联调部署使用） | — | — | 服务器月租、流量费；用量告警 | `http-status`、`dns-resolve`、`manual-check`；W-13 | 香港中转已回源地基提交 0dadb8a。主域演练观察到健康端点 204 → 503 → 204，恢复后 16 个 Route 53 探针均为 204，大陆解析切回香港。实际上传待应用入口 |

---

## 三、应用运行时的第三方服务（沙箱 / 测试）

> 以下默认**走 Mock**：没有 key 时应用降级、不阻塞开发。真实调用只在你把 key 放进本机和 `manual-test` 分支后才打开；每项都有调用前配额（plan 2.1 第 11 项、6.7）。

| 编号 | 项目 | 你要做什么 | 本机 | 服务器 | Vercel | GitHub | 预算与告警 | 冒烟类型 / 在哪一步验 | 状态 |
|---|---|---|---|---|---|---|---|---|---|
| S-01 | **Stripe 沙箱**（支付） | 邮箱注册即可（**沙箱不需认证**）；取沙箱密钥；用 Stripe CLI `listen` 本地转发 Webhook；**固定回调地址**：`manual-test` 分支稳定预览域名 `[占位]` + `/api/webhooks/stripe`；每个回调端点有各自的签名 secret | `sk_test_…`、`whsec_…` | — | 仅 `manual-test` 分支 | — | 沙箱不产生真实费用；仍设调用配额 | `api-auth`（创建并过期一笔未付款的测试 Checkout Session）、`webhook-signature`（用测试事件打回调）；D1 验证沙箱 API，E3 验证最小真实链路 先确认 Stripe 沙箱回调端点订阅 `checkout.session.completed` 和 `checkout.session.expired`。 | 沙箱 PaymentIntent 创建与取消均返回 HTTP 200。固定沙箱端点已启用，签名测试事件穿过部署保护，`manual-test` 回调返回 HTTP 200 2026-12-18 20:07 过期首测失败 84db，补订阅 expired 事件后于 23:02 重测通过。付款回调成功，重复付款返回409。回跳丢失买家会话单独修复。 |
| S-02 | Telegram **测试** bot（应用异常提醒，与 I-16 分开） | 只发到已确认的私聊 | bot token、`chat_id` | — | 仅 `manual-test` 分支 | — | 限流远高于需求 | D1 一条 Bot API 测试消息，发送回执成功；应用实际扫描留 E3 | 已验证 2026-12-18 22:59 沙箱付款异常等待30分钟后扫描，实际 Telegram 私聊发送及去重通过。 |
| S-03 | 生图 API（样图生成） | 在 W-11 选定一家后开账号（**暂定 OpenAI：一家同时覆盖文本和生图**，可再比较其他）；取 key；设月度上限 | key | — | 仅 `manual-test` 分支 | — | 月度调用/金额上限放 `settings`，默认值宽松；超额停止并通知 | `balance-or-quota`、`api-auth`；`content-library` 验收（人工窗口） | D1 样图制作采用 Codex CLI，蓝染衍生提示词已实测成功。应用运行时走 Mock |
| S-04 | LLM（文案、翻译、回译，运行时） | 开一家账号（**暂定 OpenAI**；模型 ID 走配置，可换；**回译可选另一家模型以提高独立性**）；回译要和翻译分开调用 | key | — | 仅 `manual-test` 分支 | — | 同上 | `balance-or-quota`、`api-auth`；`content-library` | D1 文本制作采用 Codex CLI，蓝染商品标题翻译已实测成功。应用运行时走 Mock |
| S-05 | 上传图审核（**首期默认关闭**） | 现在不用配；接收真实买家数据前至少打开免费的 OpenAI Moderation；Google Vision 默认关 | （关闭，无 key） | — | — | — | 免费额度之外不自动付费 | `api-auth`；打开前验 | 未开始 |
| S-06 | **加密货币（测试网：Sepolia USDC、比特币测试网 BTC）**——**不部署监听服务**（plan 第 13 节） | 准备公共测试网查询服务，Sepolia JSON-RPC 与 BTC Testnet3 REST 已通过只读探针；领取测试币（能否顺利领到**未验证**）；准备**一次性测试钱包**，收款地址写进受保护配置 `src/lib/crypto/addresses.ts`（**不放私钥**）；测试网自动退款用的**测试私钥**只放本机和 `manual-test`（B.7 允许测试钱包私钥）；**主网链不存在**，不要放任何主网私钥或助记词 | RPC 地址、测试退款私钥（变量名为示意，以地基 `env.manifest.json` 为准） | — | 仅 `manual-test` 分支 | — | 测试网无费用 | `manual-check`；`payments` 验收 | 两条测试网交易查询已通过，一次性收款地址已生成，测试币待领取 |
| S-07 | Resend（交易邮件，**买域名后**） | W-07 完成后注册、绑定域名、配 DNS；之前邮件走 Mock | key | — | 仅 `manual-test` 分支 | — | 免费档约每月 3000 封、每天 100 封【待核实】；超额是否停发待确认 | `dns-resolve`、`api-auth`；买域名后 | 发信子域和四条 Route 53 记录已验证。CLI 测试邮件状态为 `delivered`，维护者确认收件。应用发信链路待邮件联调，首期运行时走 Mock 2026-12-18 23:03 Resend 沙箱确认邮件通过。4329 首次兑换后未跳转但链接失效，5a72 完整干净通过。维护者测试收件白名单与模板批准已核对。 |
| S-08 | PayPal 沙箱（**可选，仅接口**） | 不要求；想验证时在开发者后台建沙箱买卖双方 | 沙箱 client id/secret | — | 仅 `manual-test` 分支 | — | — | `api-auth`；可选 | 未开始 |
| S-09 | Instagram 官方接口（**首期不放令牌**） | 首期走草稿包；等 W-08 完成后再评估官方接口 | — | — | — | — | — | `login`；非本期 | 未开始 |
| S-10 | 任务路由与样板签名密钥 | 自己生成随机值：`JOBS_SHARED_SECRET`（保护 `/api/jobs/run`）、样板 HMAC 密钥；`CRON_SECRET` 本期不配（无 Production 部署） | 有 | — | 所有 Preview 分支 | — | — | `http-status`（无密钥返回 401）；E2 | 已配置，等待应用路由验证 |
| S-11 | **稻米支付应用（DEMO 资产，阶段 A）** | 核对收款账号的 DEMO 默认个人钱包已启用，用收款账号登记应用，HTTPS 返回地址为主域下的 `/rice/return`；付款使用另一账号；**没有回调**，我们靠跳回查询加定时对账 | `RICE_API_BASE_URL`、`RICE_CHECKOUT_ORIGIN`、`RICE_POINT_ID`、`RICE_PAYMENT_KEY`、`RICE_PAYEE_ACCOUNT_ID`、`RICE_RETURN_URL`、`RICE_ASSET_KIND=demo` | — | 仅 `manual-test` 分支 | — | DEMO 无真实价值；仍设调用配额；重置密钥会让旧密钥立即失效 | `api-auth`（用配置的 DEMO 金额建单、查单；响应提供收款钱包字段时核对）；`rice-points` 人工实测 | 10 DEMO 建单和查单均通过。按维护者决定以 1 DEMO 实付并点击「返回应用」，稻米查单成功，应用订单标记为已付款的内测订单，交易编号一致。沙箱建单和查单均缺可选的 `payee_account_id` 2026-12-18 维护者决定无需接入 DEMO，本次人工复验取消。 |
| S-12 | **Semi OAuth 应用（后台登录：管理员、师傅）** | 在 Semi 的应用注册页创建应用，填完整回调地址（联调 HTTPS 主机名 + `/auth/semi/callback`，注册、授权、换令牌三处必须完全一致）、scope（`openid profile`）；取 `client_id`、`client_secret`；把管理员和两位师傅的 `(issuer, sub)` 登记进后台名单 | `SEMI_FRONTEND_URL`、`SEMI_ISSUER`、`SEMI_CLIENT_ID`、`SEMI_CLIENT_SECRET`、`SEMI_REDIRECT_URI` | — | 仅 `manual-test` 分支 | — | — | `login`（管理员与一位师傅各登录一次）；`admin` 人工实测 | 已经香港中转完成真实授权和首位管理员绑定。复登签发管理员会话，维护者确认进入后台。师傅账号登录待实测 2026-12-18 维护者确认师傅 Semi 登录通过。管理员此前已经人工验收，未登记主体拒绝由锁定用例覆盖。实测时间及修订号未回传。 |

---

## 四、手工设置步骤（B.6：人来做，地基交付"点哪里"的分步说明在 `docs/stage0-report.md`）

| 编号 | 设置 | 做什么 | 在哪一步 |
|---|---|---|---|
| M-01 | GitHub 账号前提 | 确认私有仓库有 GitHub Pro，或改为公开 | B1（项目已在开）/ I-01 |
| M-02 | Settings → General | 开 Allow auto-merge、squash 和 merge commit；合并后自动删功能分支 | D2 |
| M-03 | 推 `main` 并建 `main-lock`、`production-lock` | D2 推完文档后先建，D3 邀请机器账号前确认 Active | D2 |
| M-04 | 把可信侧文件单独推到 `main` | `migrate.yml`、`guard.yml`、`protected-paths.txt`、迁移依赖（plan 6.6 第 1 步） | E2 |
| M-05 | Vercel：导入仓库、放行密钥、`manual-test` 分支变量 | 用 `tools/vercel-env/sync.sh` 配分支变量；生产分支暂设 `production` | D1 / 地基交付后 |
| M-06 | `db-admin` Environment | 限定只允许 `main` | D1 |
| M-07 | `integration` 规则集 | E3 新建 | E3 |
| M-08 | 复制阿拉伯语规则到 `docs/rtl/` | 复制 `arabic-rtl-skill` 的 `SKILL.md` 与 `references/web.md`、`copy.md`、`numbers-dates.md`，保留 MIT 许可证和固定版本来源 | 派单前 |
| M-09 | 地基首次建库 | 从 `main` 手动触发 `migrate.yml` 的 `bootstrap-test`，填审核过的提交号和 PR 编号；**之后各板块的迁移在合入 `integration` 后自动应用，不再有手动迁移步骤**（plan 6.2） | E2 |
| M-10 | 首位管理员绑定 | 按真实 Semi 登录审计，通过受保护的一次性工具绑定测试管理员。复登进入后台已验证 | E2 前；D1 补验通过 |

---

## 五、人工操作（生产与不可逆；**无人值守运行中不使用，本期不做**）

| 编号 | 事项 | 为什么放这里 | 何时 |
|---|---|---|---|
| H-01 | 真实收款：收款主体、PayPal 商家账号/Stripe 账号激活、条款与退换政策、生产 Neon 项目与 Blob store、生产密钥 | 真实资金，不可逆 | G2，满足 `plan-draft.md` 8.6 全部启用条件后 |
| H-02 | 加密货币主网与真实收款 | 链上转账无法撤回；**本期无主网入口**；主网链与白名单另行决定；**主网退款由你手动签名，服务器不持有私钥**（plan 第 13 节） | 单独立项 |
| H-03 | **阶段 B：真实稻米 + 真实发货** | 积分扣减不可逆，且是真实订单；需要 `ALLOW_REAL_RICE=true`（你亲手设，任何自动环境不设）、`RICE_ASSET_KIND=real`、真实应用与密钥 | 满足 `plan-draft.md` 8.6 的真实收款条件，且 W-09（含国内合规）完成并单独评审后 |
| H-04 | Instagram 真实发布与官方接口令牌 | 发布后无法完全收回 | W-08 完成后；首期你手动发布并在系统登记 |
| H-05 | 把 Vercel 生产分支切回 `main`、撤销旧放行密钥并重配 | 放行密钥是项目级的（plan 6.3） | G2 |
| H-06 | 真实 Cron 联调与 `CRON_SECRET` | 本期无 Production 部署 | 上线前（G2 前置项） |
| H-07 | 公开站点、取消 `noindex`、对外邮件与客户通知 | 公开内容、给真实用户发消息 | 满足启用条件后 |
| H-08 | 买家上传图的物理删除（含撤回请求） | 删数据必须由你确认 | 随时，由后台"待你确认删除"项触发 |
| H-09 | 开启上传图审核（接收真实买家数据前） | 放宽数据可见范围前的必要控制 | 接收真实买家数据前 |
| H-10 | 设置 `ALLOW_REAL_RICE` | 与 `ALLOW_MAINNET` 同类的闸；只能你手动设；worker、CI、预览、`manual-test` 一律不设 | 阶段 B |
