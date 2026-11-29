# Stage 0 地基交接

分支 `stage-0`，目标 `main`。`foundation-delivery` 已进入 `blocked`，地基实现仍在本地工作树中。待工作流交付经独立审查通过的草稿 PR 后，由维护者按确切提交执行 E2、E3。

## 本次交付阻塞与恢复

| 运行节点 | 观察与已尝试的处理 |
|---|---|
| 首轮 `verify` | 冻结安装退出 1，报 `ERR_PNPM_ABORTED_REMOVE_MODULES_DIR_NO_TTY`。原 `node_modules` 关联临时 pnpm store。第一轮返修固定项目 store、移开旧依赖目录，按原命令重装后 `verify` 的 9 项测试通过。 |
| 首轮 `review` | 返回 `changes`，要求补稻米 DEMO 动态接线和任务重试、配额的自动证据。第二轮返修补齐稻米接线和 5 项测试。工作流随后通过冻结安装和 `verify`，独立审查也复验了 `verify`、`secrets`、消息一致性和环境清单。 |
| 末轮 `review` | 返回 `changes`，必修项为「跨月超额会少写任务与通知」。两次自动返修额度已用完，随后转入 `prepare_blocked`。 |
| 阻塞交付预检 | 在 `stage-0` 本地以 `CEZ_BRANCH=stage-0 CEZ_BASE=main` 运行 `bash .ai/bin/delivery.sh validate foundation blocker`，退出 1，报 `The delivery note has not been recorded.`。截至本报告写入，分支头与 `origin/main` 之间有 0 个提交，本报告尚未进索引。当前图的阻塞路径先跑 `failure_validate`，后跑 `failure_commit`。验证同时要求报告已进索引、分支 HEAD 相对 `origin/main` 有差异。 |

末轮审查的必修项在当前工作树未复现。`src/lib/limits.ts` 将 `<适配器>:<UTC 月初 ISO 时间>` 绑定到 `$1`，任务键为 `'quota:' || $1`，通知键直接取 `$1`。从当前源文件提取记录 SQL 后，用隔离 PostgreSQL 与具备相同唯一键的临时表，以合成输入在 2026 年 1 月和 2 月各执行两次同一适配器的超限记录。四次影响行数分别为 `1、0、1、0`，最终有 2 条任务和 2 条通知，且逐月正确关联。默认系统安装只有客户端，首次运行缺 `initdb`，随后用先前本地演练的嵌入式 PostgreSQL 在独立 Unix socket 上复验成功。本次重跑 `timeout 40m corepack pnpm verify` 通过（3 个文件、14 项），`corepack pnpm secrets` 通过。仓库内已有模拟测试检查 SQL 和一个月的绑定值，独立复审可据上述跨月实测再核对完整链路。

**恢复动作。** 重新独立审查上述跨月证据及 2.11(b) 的验收补充，确认步骤、持久化断言、前置夹具和板块归属。第 12.4 节的组合输入已在本地验证。云端平台可能覆盖模拟国家头，E3 补录云端国家识别与中转证据。待审查结论明确后，由维护者或获授权的工作流 Git 节点从现有 `stage-0` 保全已验证内容并核对确切提交。若先交付阻塞草稿，需先有含报告的 `stage-0` 提交，再执行阻塞 `validate`，然后走草稿发布路径。工作流顺序问题交维护者处理。只在取得 `approve` 且有对应草稿后启动 E2。

## 产出与范围

| 计划 2.1 | 落点 |
|---|---|
| 1–3 项目、依赖、目录 | package.json、pnpm-lock.yaml、TS 与 Tailwind 配置、src/features 各板块占位和任务入口 |
| 4–6 区域、插座、设计 | src/proxy.ts、根布局和区域布局、香港繁体消息、五个插座、DESIGN.md |
| 7–9 契约、数据库、存储 | src/lib/contracts、15 张 RLS 业务表及 seed、数据库类型、四个私有 Blob 配置 |
| 10–11 适配器和配额 | src/lib/adapters、两个安全闸、限额原子预占、超额写出通知 |
| 12–14 任务、限流、诊断 | /api/jobs/run、带过期租约的原子认领、3 次尝试、测试时钟、IP 哈希计数、管理员 /debug |
| 15–17 环境与护栏 | 五模式清单、空值模板、worktree 核对入口、D1 schema 探针、Vercel 本机工具、AGENTS.md、verify 和 secrets |
| 18 锁定验收 | e2e/acceptance、每板块交付开关、标签和报告核对。第 4 节编号步骤、稻米和加密货币自动验收、假 Semi 分支及后台权限均已登记 |
| 19–20 工作流和交接 | stage0/github 下的暂存文件及本报告，E2 安装前由维护者逐一审查 |
| 21–23 三条样板、接线、稻米占位 | /global/foundation、/api/webhooks/sample、/api/foundation/rehearsal 和 /api/jobs/run；docs/wiring.md；docs/modules/rice-points.md |

保留 e2e/fixtures、public/fixtures 和 docs/rtl。中转沿用 D1 的 docs/relay.md 与 tools/relay，应用约定使用 x-edge-secret、x-edge-client-ip。测试素材和数据标为示例。

## 偏差与决定

- 稻米板块可以在自己的 adapters/sandbox.ts 注册阶段 A 的 DEMO 实现。地基提交空注册，手动目标设 ADAPTER_RICE_POINTS=sandbox 才会尝试加载。自动验收强制 Mock，真实稻米仍受原安全闸限制。
- Corepack 使用 package.json 固定的 pnpm。项目用 .npmrc 将 store 固定在工作树的 .pnpm-store/，该目录由 Git 忽略。实现时用命令行临时覆盖 store 后，工作流按默认路径重用旧 node_modules 会在无终端时中止。返修时移开了旧依赖目录，并用工作流原命令按冻结锁文件重新安装。

- Next.js 16 的入口文件使用 proxy.ts。只匹配根路径和六个区域。机器人在没有手选 cookie 时走 global。生产启动停在环境门。平台可覆盖国家头，因此线上模拟国家头的证据由 E3 补录。
- Neon 连接经 pg 做同一套 SQL 事务，兼容隔离本地 PostgreSQL 与托管 Neon。预装 Neon 官方驱动供板块接线。应用用 pooled，迁移和体检用 direct，主机及数据库名固定核对，并走公共 CA 和强制证书校验。
- 类型由模板已有的 schema-types.mjs 从 PostgreSQL 信息模式生成，远端与本地可信生成结果逐字节核对。去掉 Supabase CLI、项目 API 和自定义 CA 步骤。保留 supabase/ 路径。模板的生产只读工作流仍仅供 G2。
- 体检使用独立只读角色查元数据，另从受限应用连接核对实际身份。profiles 使用 access_kind 存应用角色，避开模板迁移允许列表的保留词 role。
- shadcn lint 0.2.x 使用 message 配置提示；Vitest 有实际测试，直接运行 vitest run。自动预览的 Playwright 请求带平台放行头时关闭 trace，以免记录请求头。HTML/JSON、全页截图和 axe 附件用于审查。
- 自动预览使用共享的测试数据库。样板上传按访客、随机路径和幂等键隔离，系统任务按唯一业务键隔离。临时 Neon 分支、全局设置并发演练和合成资源清理尚需完成。自动浏览器健康检查与下文的本地写入验证分开。
- 沙箱开关默认为 Mock。各板块未来的 sandbox.ts 插座由共享选择器动态加载，缺实现或凭据时回落。Semi 和 Neon 是拒绝式骨架，后台样板以受保护的 Mock 登录入口签发短期会话。进程内真实外呼计数用于诊断，主要安全保证来自解析器的测试目标阻断和 Preview 变量隔离。
- 大图采用 Blob 浏览器直传加服务端确认。人工预览需要填写四个 store 的测试资源 ID 和对应变量。关闭浏览器后，按测试时钟运行的任务扫描能尝试补登；该流程和真实沙箱回调留到 E3 实测。
- 公开测试入口仅在测试目标运行，正式接入时按业务归属完成各模块自己的接口。第一期暂存 workflow 排程仅含模板的测试库体检。应用 Vercel Cron 没有配置。

## E2 门一

前置停点见「本次交付阻塞与恢复」。下列按钮与 Git 操作均由维护者在复审通过后执行。E2 依据 `docs/plan.md` 6.6 和 `docs/workflow-manual.md` 的门一。每次 PR 头提交变化，都重新核对该 SHA 的审核、预览和检查。

1. 打开 GitHub → Pull requests → 地基草稿。记录当前 PR 号和完整头提交。进入 Settings → Rules → Rulesets，确认 main-lock 限制更新、删除和强推，production-lock 限制创建、更新和删除，两个绕过名单只有维护者。
2. 审核 `stage0/github/` 中的受信任文件。按计划 6.6，先从维护者本机把 `workflows/migrate.yml`、`workflows/guard.yml`、`protected-paths.txt` 单独安装到受保护 `main` 的相应 `.github/` 路径。这个版本还调用 `workflows/db-advisors.yml`，一并安装，以及 `scripts/{guard.mjs,trusted-release.mjs,migrate-schema.mjs,schema-types.mjs,local-roles.sql,local-permissions.sql,neon-advisors.mjs,package.json,pnpm-lock.yaml}`。脚本、锁文件和工作流使用同一份审查树。旧的 `normalize-cli-types.mjs` 已无调用。需要门一使用新版 `e2e` 状态时，在 `main` 同步安装 `workflows/e2e.yml`、`workflows/e2e-status.yml` 和 `scripts/preview-evidence.mjs`，因为状态发布工作流从默认分支运行。
3. 本机检出 `stage-0` 并合入该次 `main` 更新，把其余暂存文件移到对应 `.github/` 路径。当地基的两种视口验收通过后，在安装提交里只将 `e2e/acceptance/delivered/foundation.json` 翻成 `true`。模板守卫用这一开关判断是否开放业务 PR。核对安装内容后清掉暂存副本，由维护者推送，记录并重审新头提交。集成事件消费者在地基合入 `main` 后生效。
4. 在 GitHub → Settings → Environments → db-admin 中限制部署分支为 main。审核环境访问范围。到 Neon 测试项目 Branches → 测试分支，打开 SQL Editor。用测试项目管理员身份创建 business_test 与独立的 test_migrator、test_web、test_worker、test_advisor；参考 stage0/github/scripts/local-roles.sql 的 schema 边界。用 SQL 建普通受限角色，核对去掉继承身份、BYPASSRLS、CREATEROLE、CREATEDB、数据库/应用 CREATE。迁移角色持有 business_test；应用与 worker 仅具 schema USAGE 和迁移授予的表权限；体检角色只访问目录元数据。用 Connect 取 direct 与 pooled 各自的测试端点。
5. 在 GitHub → Settings → Secrets and variables → Actions 添加仓库 Variables EXPECTED_DATABASE_HOST、EXPECTED_DATABASE_NAME、EXPECTED_NEON_POOLED_HOST、MAINTAINER_GITHUB_LOGIN 和 REVIEWED_MIGRATION_SHA。REVIEWED_MIGRATION_SHA 取当前审查的完整头提交。db-admin → Environment secrets 存 TEST_MIGRATOR_DATABASE_URL（direct）、TEST_ADVISOR_DATABASE_URL（direct）、TEST_WEB_DATABASE_URL（pooled）。SCHEMA_DATABASE_URL 由工作流映射到迁移角色。仓库级预览放行密钥作唯一例外，其他沙箱凭据按清单放本机和 Vercel 的人工测试分支。
6. 打开 Vercel → 项目 Settings → Git，核对关联仓库、Production Branch 和 Preview 状态。Settings → Deployment Protection → Protection Bypass for Automation 由维护者设项目放行，GitHub 仓库级 Secret 使用 VERCEL_AUTOMATION_BYPASS_SECRET。GitHub 仓库 Variables 的五项部署来源为 TEST_VERCEL_DEPLOYMENT_ENV、TEST_VERCEL_PROJECT_ID、TEST_VERCEL_ACTOR_ID、TEST_VERCEL_PROJECT_SLUG、TEST_VERCEL_PREVIEW_SUFFIX。按该项目的测试部署记录填入，确切 URL 由受信脚本从事件提取。
7. Vercel → Settings → Environment Variables：通用 Preview 设 TARGET_KIND=test、DATABASE_URL（test_web pooled）、EXPECTED_NEON_POOLED_HOST、EXPECTED_NEON_DATABASE、JOBS_SHARED_SECRET。核对系统 VERCEL_ENV 和 VERCEL_GIT_COMMIT_SHA 可用。分支 manual-test 覆盖 TARGET_KIND=manual-test，配置手工用样板 HMAC、可选边缘变量和私有 Blob 变量。到 Storage 建四个私有测试 store，核对未把高权限变量自动注入通用 Preview。对照 env.manifest.json，使用本机 sync.sh 或网页配置（CLI 用 --type secret 和 --type config，按当前官方参数）；验收两个安全闸均未设置。
8. 等该头提交的 verify 和 Vercel Preview。到 GitHub → Actions → exclusive manual schema migration → Run workflow，选择 main、bootstrap-test，输入审核的完整 ref 和 PR 编号。查看本地复验、远端迁移、类型证据和 db-advisors。新版首次上线遇旧预览时重启部署，避免复用另一 SHA 的状态。
9. 用相同 SHA 的 Vercel Preview 打开 `/global`。先带放行头访问 `/api/health`，核对是应用响应、`revision` 等于当前 PR SHA、`target=test`、12 项为 `mock`、`realCalls=0`。再清除应用 Cookie，以同一放行身份访问 `/debug`，期望 404。最后由维护者用受保护的 `POST /api/foundation/session` 签发 admin Mock 会话，携带响应下发的 Cookie 打开 `/debug`，核对脱敏任务记录。签发请求体是 JSON 字符串 `"admin"`，`Authorization` 从维护者私有环境注入。请求如落到 Vercel 登录页，先解决部署保护，再验证应用响应。
10. 确认 `AGENTS.md`、`DESIGN.md`、主题变量、环境清单、`setup-worktree.sh`、迁移、类型、双视口验收报告和交付开关。地基 PR 修改受保护路径由维护者按 B.6 对确切头提交审查放行，`guard` 的强制门用于 E3 普通板块 PR。CI、预览、迁移证据和 PR 完整 SHA 一致后，由维护者用 merge commit 合入 `main`，并用审核过的头提交作为合并条件。再从更新后的 `main` 创建 `integration`，核对服务器副本已同步且对应预览已出现。

### 检查何时出现

| 检查或状态 | 首次出现与生产者 | 消费者与重跑入口 | 缺失时止步 |
|---|---|---|---|
| verify、消息一致性和 secrets | 安装 CI 后更新地基 PR，ci 检出精确头 | E2 维护者检查 GitHub Checks，重跑 ci 或更新 PR | E2 构建核对 |
| Vercel 预览部署 | 关联仓库后构建该提交 | E2 维护者与测试部署事件；Vercel Deployments → Redeploy | E2 构建核对 |
| guard | main 安装可信 guard 后目标 PR 更新触发 pull_request_target | E3 普通板块及 integration 规则集；GitHub Actions 重跑或同步 PR | E3 C3/C5；地基按 E2 人工放行 |
| bootstrap-test / 类型 | main 的手动迁移，维护者指定 PR 号和审核 SHA | E2 及之后的增量迁移；同 SHA 复验走 Run workflow | E2 迁移，先停止后续合并 |
| db-advisors | 测试地基迁移成功后调用，也可从 main 手动触发 | E2、E3 C2、集成迁移；Actions → test database advisors → Run workflow | E2 迁移及 E3 C2 |
| integration merged | 地基后首次 push integration | 可信增量迁移监听 workflow_run；重跑该信号 | E3 的 integration 部署复核 |
| integration-schema | integration merged 完成，main 上 migrate-integration 复验和体检 | integration 部署 e2e 等同 SHA；重跑可信迁移链 | E3/F1，停止集成验收 |
| e2e | 可信 Vercel deployment_status，测试目标校验后由 test preview e2e 执行；状态由默认分支 e2e-status 发布 | 板块/合入门；同 SHA 的 Vercel 重部署或重跑事件工作流 | E2 已接通检查、E3 集成验收 |
| Production read-only smoke | G2 维护者从 main 手动触发 | G2 人工；Actions 手动重跑 | 本期保留给 G2 |

## E3 门二

1. GitHub → Settings → General → Pull Requests 开 squash、merge commit 和 auto-merge。Settings → Rules → Rulesets 新建 integration，禁止直推、删除和强推，要求 PR 与来自预期检查源的 verify、guard、e2e、Vercel，审批数按计划为 0。关闭分支严格最新要求；允许 squash，绕过只有维护者。main 保留更新限制，补检查和 merge commit；production-lock 继续限制创建和更新。
2. 在 manual-test 预览访问 /global/foundation。上传 ≥8 MB、≤15 MB 的合成 JPEG/PNG/WebP，打开登记结果，刷新，再重复相同提交。确认 Blob 对象在指定测试 store、数据库只有一条 uploads 和一条对应任务；用新浏览器验证私有路径 404。分别以 admin、maker 和独立访客访问自己的记录与他人记录。
3. 向 /api/webhooks/sample 投递样板事件，使用维护者持有的 HMAC 配置签原始 body，再重投。用无效签名核对 401 与 /debug 脱敏记录。用 /api/foundation/rehearsal 登记固定时钟场景，再以 /api/jobs/run 推进一分钟，核对首次失败后成功和尝试次数。
4. 逐项执行 C1～C5。C1 的错误指令触发本地 lint；C2 在测试库临时建未开启 RLS 的表并手动体检，验证失败后由维护者清理；C3 改锁定 spec 并发板块 PR 验证 guard 阻断；C4 在新工作树执行 setup-worktree.sh、冻结安装和 verify；C5 修改或删除 guard 的板块 PR 应被可信目标规则拒绝。
5. 测机器账号无法直推 main、integration、production 或合入 main。对全绿但独立审查拒绝的 integration PR 记录软关卡的实际行为。对未提供部署 URL、正式部署事件、误接库、空验收报告、缺少视口及单翻开关的场景确认终止。并跑两个 PR，取消其中一个后核对另一个结果。检查普通 Preview 看不到 manual-test 专属变量，且预览设置全程保持 noindex。

## 本地证据与剩余项

- 本地通过冻结安装、verify、secrets、简繁消息一致性和 Next.js 构建。在干净的临时 checkout 复验 setup-worktree.sh、Chromium 启动、verify 和 secrets。当前运行的 Git 元数据为只读，提交由工作流的后续 Git 节点负责。
- PostgreSQL：复演安装位置上的可信迁移器，重复执行迁移和 seed，两次均与提交类型匹配，装入 69 个示例国家路由。跨 schema 读写、CREATE、SET ROLE 及访客修改配置均被拒。
- 本地样板：10 MiB Mock 上传登记、重复确认、访客/师傅/管理员回读检查；HMAC 成功、重投去重与无效签名记录；两次并发任务扫描只认领一次并从首次失败恢复；sharp 转码后 ZIP 的条目、文案及 CRC 正常。双视口 8 项地基用例通过，报告校验通过。
- C1 禁止 lint 豁免、C2 拒绝未启用 RLS 的表、C3/C5 拒绝锁定测试和 guard 的修改或删除均已在本地复现。Neon 真实端点、GitHub 规则集、GitHub 上的 C1～C5 和可信状态发布待维护者执行。
- E2/E3 真实 Vercel Blob（含 8 MB 以上素材）、外部回调穿过部署保护、部署运行时的 sharp、GitHub 并发演练，均待人工窗口验证。
- 计划 2.11(a)：骨架、共享契约、15 张表、适配器与安全闸、任务与环境清单已落盘。Vitest 通过模拟数据库客户端和合成供应商响应，验证失败的三次尝试分别预占调用与金额、第三次失败后终止、认领和完成受租约约束，以及超额拒绝并写入去重任务和通知。计费服务实测及更多并发故障仍留待验证。
- 计划 2.11(b) 已补齐锁定用例及验收契约。保留原有 ID，登记共 113 个稳定 ID，其中 108 个属于 11 个业务板块，涵盖第 4 节编号验收、12.1 九条、13.8 十一条、假 Semi 的各成功和失败路径，以及后台六种角色的读写和媒体权限矩阵。各 ID 登记桌面、手机和 Mock。用例检查持久化状态、实际金额、审计、通知、权限响应和去重结果。
- 写入用例生成独立运行 ID、所有者和过期时间，绑定测试部署。自动回收和续清命令按同一合成范围运行。地基已测试清理客户端的目标与命名空间校验及安全重试。板块负责实现 `docs/wiring.md` 中的业务及夹具端点，提供数据库和 Blob 的服务端作用域约束、过期续清，交付后在两种视口跑绿。当前开关均保留原值，业务用例当前是预期跳过。
- 第 12.4 节组合输入已在真实路由函数和本地双视口 HTTP 验证，涵盖手选、可信中转、国家头与回退，以及爬虫、错误密钥和客户端 IP 信任范围。尚待 E3 验证平台实际注入的国家头、中转、两个并发预览隔离和取消时的续清。临时 Neon 分支方案仍待维护者核对额度与权限。
- 业务交付前还需核对共享接线与运行机前置。SEO 的首页 alternate、商品 JSON-LD 和视觉商品插座由页面所有者消费相应板块契约，涉及受保护入口的变更由维护者审查。测试网收款地址仍为维护者审查的受保护配置。模板副本的独立数据库演练在最终板块交付时运行，需要本机 PostgreSQL 服务端工具。E2/E3、真实沙箱联调、规则集与工作流安装保持为人工窗口事项。

## 本次变更说明

在既有 `stage-0` 工作树补齐双视口 Mock 验收与步骤映射，新增写入夹具回收工具、后台角色矩阵和地基路由组合测试。板块接线的路径、方法、输入与预期集中在 `docs/wiring.md` 的「验收契约」。2026-11-29 本地复验使用 Node 24.22.3 和锁定 pnpm，verify 的 18 项 Vitest、secrets 和 e2e:check 通过。Playwright 的 10 个地基实例通过，216 个未交付业务实例按开关跳过，报告与 113 个 ID 的双视口登记逐一相符。
