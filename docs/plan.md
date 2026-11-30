# plan.md：最终开发计划（第 5 版，整合版）

> **依据：** `docs/clarified-requirements.md`（含各附录，冲突时以附录为准）、`docs/plan-draft.md`、`docs/direction-review.md`、`docs/config-values.md`、`docs/workflow-manual.md`（附录 B 与第 3 节为护栏规格）、`docs/plan-review.md`（细节评审 27 条）、模板 `template-v1` 的 `.ai/`、`.github/` 代码。
> **状态：第 5 版。** 前四版是"正文 + 补丁章节"，补丁与正文互相覆盖，容易读错。**本版把所有修订并回正文，只有一套规则，不再有"以某节为准"的覆盖关系。** 旧章节号到新章节号的对照见**附录 A**（别的文档里引用旧编号时查它）。
> **读者：** 干活的 AI、审查的 AI、你。运行期间无人在场，所以**计划里没有需要你临时决定的事项**：凡信息不全的地方，第 9 节给出"默认值与降级"。
> **本仓库公开：** 文中不含个人账户、真实域名、联系方式、聊天 ID。域名一律写 `<域名>`，需要时写 `[占位]`。
> **标注：** 【待验证】= 未实跑，以实测为准；【待核实】= 需要你向第三方或官方确认；"示例值"= 占位数字。

---

## 0. 全局约定

### 0.1 档位与范围
- **开发档位：标准档（你已确认）。** 附录 B 全套护栏；对"支付、订单与买家数据、上传图、后台权限"四类板块追加专项检查（第 8 节）。真实收款前升高保障（升档与启用条件见 `plan-draft.md` 8.3、8.6）。
- **第一阶段全部是测试/沙箱：** Stripe 沙箱；加密货币只做测试网（第 13 节，**无主网入口**）；稻米走阶段 A（DEMO 积分内测，第 12.1 节）；Instagram 只出"草稿包 + 你手动发布"；邮件走 Mock；运费走公式。
- **每个板块的验收分三类记录：** 自动验收（Mock，夜间 CI）、沙箱实测（你在人工窗口）、人工确认（样图目检、回译确认、卖点批准）。缺后两类只算"待验"，不算失败。

### 0.2 技术栈与相对手册、模板的偏离
- Next.js（App Router，16.x）+ TypeScript（`strict`、`noUncheckedIndexedAccess`）+ Tailwind + shadcn/ui + next-intl；pnpm。
- **Neon Postgres + Vercel Blob（私有）**，部署 Vercel Pro 单项目。后台正式登录用 Semi（12.5）；Neon Auth 只作测试与兜底适配器，**F1 后台登录走 Mock**，不阻塞。
- 偏离项（记入 `docs/stage0-report.md`）：① Supabase → Neon + Vercel Blob，目录名仍是 `supabase/`（只是目录名，与 Neon 无关，与模板守卫一致）；② `db-advisors.yml` 改为自写检查（2.6）；③ `migrate*.yml` 的连接串核对与证书处理改为 Neon（2.6）；④ 角色用自建 `profiles` + `profile_identities` 表；⑤ B.7 补充应用运行时第三方 key 的落点（第 7 节）；⑥ `vitest` 在地基有测试后去掉 `--passWithNoTests`（6.4）。
- 所有数据库访问只在服务端，**不使用 Neon Data API**；行级权限默认开启，作为第二道防线。

### 0.3 迁移：各板块自带，自动应用
- **没有中央迁移任务。** 每个板块的迁移放在 `supabase/migrations/<14 位 UTC 时间戳>_<板块ID>_<名称>.sql`，由板块自己的 PR 带入 `integration`，合入后由 `migrate-integration.yml` **自动**应用到测试库。只有**地基首次建库**需要你从 `main` 手动触发一次 `migrate.yml` 的 `bootstrap-test`（M-09）。表归属见 6.2。
- 板块不得为别的板块建表；缺表或缺共享契约，写进决策文件的"需要地基变更"，按 0.6 搁置。

### 0.4 并行与分支
- 并行不超过 3 条线。板块分支 `module/<板块ID>`，返修 `fix/<板块ID>-<序号>`，总报告 `report/YYYY-MM-DD`；PR 统一提到 `integration`；合入 `integration` 用 squash，合入 `main` 用 merge commit；不 rebase、不强推。
- **同一板块的返修串行**：同一时间只允许一个 `fix/<板块ID>-*` 分支。
- PR 上跑 `verify`（含 typecheck）、`guard`、`e2e`（板块 PR 跑锁定验收 + 本板块用例）和 Vercel 部署；每次合入 `integration` 后，对该提交的预览跑**全量** e2e（附录 B.5）。
- 机器账号**永远不能合并 `main`**；`main` 由你按 F2 验收后合入（`main-lock`，只有你的管理员绕过）。

### 0.5 每个任务的自动检查（统一写进任务卡）
- **worker 本地：** `pnpm verify`（= `pnpm typecheck && pnpm lint && pnpm test`）全绿；`pnpm secrets` 无命中；只把 `e2e/acceptance/delivered/<板块ID>.json` 改为 `true`（只允许 `false → true`），且本板块验收测试实际通过。
- **CI（只由 CI 跑）：** `ci`（`pnpm install --frozen-lockfile`、`pnpm verify`、`pnpm secrets`）、`guard`、`e2e`、Vercel 部署、`db-advisors`。
- **测试分层：** **自动测试与 CI 默认全部走本地 Mock/沙箱桩**，不在高频自动重试中真实调用付费或限流的外部服务；真实调用只发生在你的人工窗口（沙箱实测，6.3）。
- **前端自动检查只做三类：** 基础可用（无未捕获页面错误）、对比度（axe：wcag2a、wcag2aa 无 `serious`/`critical`）、移动端防溢出（`scrollWidth <= innerWidth`，桌面 1440×900 与手机 390×844 各跑一遍）。整页截图只放进报告供你目检，**严禁像素级截图死对比**。
- **板块交付 PR 描述四节：** 完成内容、决策、需要地基变更、卡点（无则写"无"）。

### 0.6 无人值守的底线（写进 `AGENTS.md`）
- 熔断：`verify` 失败、CI 红、审查要求修改、合基线冲突合计最多修 3 次，再失败就搁置并通知。
- "必须你"：开通、升级、充值、超预算；真实资金、主网、任何生产操作；删数据或破坏性迁移；给真实用户发消息、公开内容、放宽数据可见范围；新外部账号、密钥、权限；改守卫、CI、规则集、审查标准；推翻你已确认的答案。遇到就搁置并通知，无关板块继续。**生产密钥和不可逆操作永远由你亲手做。**
- 本项目额外三条（地基写进 `AGENTS.md`）：① 样图生成提示词必须先过禁用词检查；② 任何 meme 原图和存档数据不得进入受 Git 跟踪的路径；③ 任何"删除数据"的任务只标记、不执行。

---

## 1. 板块总览与依赖

`docs/modules.json`（受保护，只能经 PR 合入 `main`）是机器可读的唯一依据；模板校验函数只读其中的 `id`、`dependsOn`、`writablePaths`，`name`、`owns` 供人阅读。

| 板块 ID | 名称 | 依赖 | 需求优先级 | 备注 |
|---|---|---|---|---|
| `foundation` | 地基 | — | — | 单线程，分支 `stage-0`，你合入 `main`（E1） |
| `storefront` | 独立站外壳与商品页 | foundation | ① | |
| `customize` | 图案定制与预览 | foundation | ① | |
| `content-library` | 样图库、文案库与 meme 存档工具 | foundation | ③ | |
| `checkout` | 下单、订单与运费 | storefront、customize | ① | 订单状态机唯一业主 |
| `ig-drafts` | Instagram 草稿包与登记 | content-library | ⑤（前移） | |
| `seo-geo` | SEO/GEO 基础与说明页 | storefront、content-library | ⑥ | |
| `visual-fx` | 视觉增强效果 | storefront | ⑦ | 最后优先级，失败不影响其他 |
| `payments` | 支付（Stripe 沙箱 + 加密货币） | checkout | ② | 含支付管理页 |
| `admin` | 商家后台、Semi 登录与异常提醒 | checkout | ④ | |
| `rice-points` | 稻米积分（阶段 A：DEMO 内测，仅 `/cn`） | payments | 稻米 | |
| `template-final` | 可复用模板 | 以上全部 | 需求 12.3 | 最后单独跑 |

- **没有批次，没有批次间人工步骤。** F1 一次提交整张依赖图，板块按 `dependsOn` 自动放行：有依赖的板块要等上游 PR 合入，且含上游合并提交的 `integration` 版本全量 e2e 通过才开工。板块失败时，依赖它的下游由模板自动标"跳过"（手册 3.5.3）。
- `storefront`、`customize` 只依赖地基：它们消费的"样图读取契约"由地基提供固定样本，不需要等 `content-library`。
- `payments` 与 `admin` 并行但互不依赖：**支付明细与加密退款审批页由 `payments` 自己放在 `src/app/admin/payments/**`**（用地基的 `AdminAuth`），`admin` 只读 `orders`。
- **`template-final` 依赖全部板块**，任何一个失败它都会被跳过。这是有意的：它必须最后单独跑；跳过后你在 F2 修好，再通过驾驶舱手动提交一次 `module/template-final`。
- 总时限 12 小时写死在模板 `batch-state.mjs:8`（`terminalHours = 12`）；依赖链有 5 层，**我无法估计够不够**，首夜观察后如需调整走 PR 到 `main`。

---

## 2. 地基（`foundation`）

> 分支 `stage-0`，单线程，`foundation-delivery`，审查用 3.2b。AI 只做 B.1～B.7，不做 B.8。**不提问**：没写到的选择，选最简单、可逆的标准做法，记入 `docs/stage0-report.md` 的"偏差与决定"。首个项目把 `.github/` 下新增文件放进 `stage0/github/`，不直接推工作流文件（机器账号没有 `workflow` 权限）。
> 地基的 `writablePaths` 是 `**`；除本节列的受保护路径外，凡本节没写的都归地基。

### 2.1 产出清单

| # | 产出 | 说明 |
|---|---|---|
| 1 | 项目骨架 | Next.js + TS + Tailwind + shadcn/ui；`packageManager` 锁 pnpm；`.gitattributes` 为 `* text=auto eol=lf`；B.3 的 scripts |
| 2 | **核心依赖一次预装**（板块不得擅自加） | `next-intl`、`opencc-js`（仅构建期，简繁转换）、`zod`、Neon Postgres 驱动（包名以 Neon 官方文档为准【待验证】）、`@vercel/blob`、`stripe` 官方 SDK、`sharp`、`three`、`@google/model-viewer`、`@playwright/test`、`@axe-core/playwright`、`vitest`、`secretlint`、B.3 的 ESLint 插件。PayPal、Telegram、Resend、Instagram、稻米、Semi、链上查询（公共 RPC）一律用 `fetch`，不装 SDK |
| 3 | 目录与插座 | 按 B.2；每个板块在 `src/features/<板块ID>/` 下预建占位入口，含 `jobs.ts`（2.7 的共享入口规则） |
| 4 | 外壳与区域路由 | 根布局、导航、404/错误页、Provider；`/[region]/…`（`eu`、`us`、`latam`、`me`、`cn`、`global`）；国家→区域映射表（`CN`、`HK` → `cn`）；**入口识别按 12.4 的顺序**；首页顶部栏的**地区与语言切换按钮**（手动切换写 cookie，刷新保持）；`<html dir>`、`<html lang>`；爬虫（无 cookie）落 `global`；消息文件加载器（各板块在 `src/features/<id>/messages/{en,es,ar,zh}.json` 放自己的命名空间）；`zh-Hant`：构建期用 `opencc-js`（香港用语方案）把各板块 `zh` 消息机械转换，结果提交进仓库，CI 检查一致性（12.3）。**不加区域前缀的固定路径**，中间件不得改写或重定向：`/api/**`、`/auth/**`、`/rice/return`、`/admin/**`、`/debug`、`/robots.txt`、`/sitemap.xml` |
| 5 | **插座（slots）** | `HeroFxSlot`、`PaymentMethodsSlot`、`ProductViewerSlot`、`ConsultEntrySlot`、`AdminHomeBlocksSlot`；地基各放占位实现，上层引用插座 |
| 6 | 设计变量与保底 `DESIGN.md` | `globals.css` 的 `@theme` 清空默认色板与字体，只留语义变量（含 `--font-heading`）与中性色值，`@theme inline` 映射；`DESIGN.md` ≤ 40 行（3.8 模板）；首页放一张贴合主题的大图（缺图用 `prompts/P-hero-image.md`）；样式一律用逻辑属性 |
| 7 | 共享契约 | `src/lib/contracts/`（zod，受保护），第 3 节的全部契约 |
| 8 | 数据库 | 公共契约 + **地基最小业务表**（2.3）+ 行级权限默认开启 + 类型文件；迁移放 `supabase/migrations/*_foundation_*.sql`，样本 `supabase/seed.sql`（只属地基），示例数据 `e2e/fixtures/`（**全部标"示例"**） |
| 9 | 存储 | Vercel Blob store 定义：`uploads`（私有）、`previews`（私有）、`samples-private`、`samples-public`（经我们自己的路由读取，不使用公开直链） |
| 10 | 适配器与安全闸 | `src/lib/adapters/`：`payments-intl`、`payments-crypto`、**`chain-verifier`**、`rice-points`（接口含 `createIntent`/`lookupIntent`）、`image-gen`、`moderation`、`email`、`notify`、`instagram`、`geo`、`llm`、**`admin-auth`（`AdminAuth` 接口，`semi`/`neon`/`mock` 三个实现骨架）**；每个有接口 + `mock`；除 `rice-points` 外再加 `sandbox` 骨架；真实/沙箱实现由对应板块放在 `src/features/<板块ID>/adapters/`，由地基的**适配器选择器（resolver）**按环境变量动态加载。**安全闸：** `ALLOW_MAINNET` 闸（所有环境不设）；`ALLOW_REAL_RICE` 闸（`RICE_ASSET_KIND=real` 无闸即启动失败，自动环境一律不设）；首期不存在主网实现，主网链配置一律拒绝并抛错。**强制 Mock：** 当 `TARGET_KIND=test`（自动验收预览与 CI）时，resolver 对所有第三方适配器**一律返回 `mock`，忽略任何凭据**，并维护**真实外呼计数器**，e2e 断言其为 0（6.3） |
| 11 | 调用配额 | 每个会产生费用的适配器（`image-gen`、`llm`、`moderation`、`instagram`）调用前先**原子预占**配额表额度（月度调用/金额上限，**重试也计入**），超额直接停止并通知，不自动续费；上限放 `settings`，默认值宽松但有限（6.7） |
| 12 | 任务系统 | `tasks` 表与 `/api/jobs/run`（`JOBS_SHARED_SECRET`、限流、幂等、原子认领带过期租约、一次取少量到期任务、最多重试 3 次后置 `failed` 并通知）；**测试时钟入口**（仅非生产，可传"当前时间"推进到期任务）；Vercel Cron 兜底扫描（本期不配置真实 Cron，见 6.3） |
| 13 | 限流 | 对外开放的表单和接口（留言、上传令牌、预览、查单、交易哈希提交）用 `rate_limits` 表做按 IP 哈希的基本限流 + zod 输入校验；客户端 IP 的取法见 12.4 |
| 14 | `/debug` | 见 2.4 |
| 15 | **环境清单与启动校验** | **受保护的 `env.manifest.json`**（7.2）；`.env.example`、`.ai/bin/setup-worktree.sh` 核对、D1 探针、部署校验**读同一份清单**；缺必需变量启动即报错，缺可选服务降级 Mock；本机工具 `tools/vercel-env/sync.sh`（6.3，受保护，只在你的电脑上跑） |
| 16 | `AGENTS.md` | 根目录，≤ 65 行，按 3.1 模板，另加 0.6 的三条项目规则；兼容文件 `CLAUDE.md`、`GEMINI.md` 只写"读 `AGENTS.md`"；做 `/me` 页面前读 `docs/rtl/`（这一行放进 `AGENTS.md`） |
| 17 | 检查与护栏 | `pnpm verify`、ESLint 零豁免（B.3 表）、`secretlint`、`.github/protected-paths.txt` 的追加项（2.7） |
| 18 | 锁定的验收测试与板块开关 | 为本计划每个板块建 `e2e/acceptance/delivered/<id>.json`（初始 `{"delivered": false}`）；**把第 5 节界面名称表锁进 `e2e/support/labels.ts`，并按各板块验收步骤写好锁定的 spec**；`e2e/support/required-tests.json`、`assert-target.ts`、`check-delivered.ts`（6.4、6.3）；公共断言（无页面错误、无横向溢出含 `/me`、axe、整页截图进报告） |
| 19 | CI 工作流（暂存） | `ci`、`guard`、`e2e`、`e2e-status`、`db-advisors`（改版）、`migrate`（Neon 适配）、`integration-merged`、`migrate-integration`（Neon 适配）、`prod-readonly`；全部放在 `stage0/github/`，由你在 E2 移到位（安装顺序见 6.6）；Neon 适配清单见 2.6 |
| 20 | `docs/stage0-report.md` | 做了什么、偏差与决定、**你要在 GitHub / Neon / Vercel 上点哪里的分步说明**、E3 演练哪些已自测哪些待人工；**每个检查首次何时出现、由谁触发、缺失时在哪一步终止**（6.6）；每个事件的生产者、消费者、重跑入口 |
| 21 | **三条最小真实链路样板** | 见 2.5 |
| 22 | `docs/wiring.md` | 接线表（2.8）+ 占位实现 |
| 23 | `docs/modules/rice-points.md` 的占位位置 | 目录与说明文件骨架（内容由 `rice-points` 板块写） |

### 2.2 "谁来装、怎么证明装好了"

| 护栏（附录 B） | 谁来装 | 怎么证明（对应步骤） |
|---|---|---|
| 受保护路径清单与 `guard.yml`（`pull_request_target`） | 地基写进 `stage0/github/`，**你**在 E2 动作 3 移到 `.github/` 并推送 | E3 演练 **C3**（改锁定验收测试被挡）、**C5**（删除或改坏 guard 的 PR 合不进） |
| ESLint 零豁免、`any`/`@ts-ignore` 禁用 | 地基 | E3 演练 **C1**：故意加 `eslint-disable` 的红灯 PR 不能合；`pnpm lint` 输出"怎么改" |
| `pnpm verify`、`pnpm secrets` | 地基 | E2 动作 4：地基 PR 的 `ci` 绿；演练 **C4**：新 worktree 不加手工步骤可直接 `pnpm verify` |
| `setup-worktree.sh` | 模板已有，地基核对 | 演练 **C4** |
| 行级权限默认开启与数据库体检 | 地基（迁移与体检工作流）；**你**首次触发 `bootstrap-test` | E2 动作 5 迁移成功；演练 **C2**：测试库故意有未开行级权限的表时 `db-advisors` 失败（临时表由你清掉） |
| 板块开关与验收锁定 | 地基 | E2 动作 8 勾选必备文件；演练 **C3**；`check-delivered.ts` 输出部署提交号、板块、通过数、跳过数 |
| `/debug`（`VERCEL_ENV` + 鉴权） | 地基 | E2 动作 7 三步判定：带放行密钥到达应用 → 无登录态 404 → 管理员可用 |
| `main-lock`、`production-lock`、`integration` 规则集 | **你**（B.6，网页点；`main-lock` 与 `production-lock` 已在 D2 建好） | E3 动作 1：机器账号直推 `main`、`integration` 被拒，目标 `main` 的全绿 PR 不能由机器账号合并；创建并推送 `production` 被拒 |
| `ALLOW_MAINNET`、`ALLOW_REAL_RICE` 闸 | 地基 | `vitest`：未设变量时主网实现与 `real` 稻米抛错；`payments-crypto` 拒绝主网配置；工作流和 Vercel Preview 不设这两个变量（`stage0-report.md` 逐处核对） |
| **自动预览强制 Mock** | 地基（resolver 与计数器） | `vitest` + e2e：`TARGET_KIND=test` 时即使环境里有第三方凭据，所有适配器仍是 `mock`、真实外呼计数为 0；最终核验在 E2/E3 用 `vercel env ls preview` 确认**没有未限定分支的第三方变量**，再看 `/debug` 的适配器模式与计数器 |
| 密钥分层（B.7） | 你按 D1 配；地基提供 `env.manifest.json` 与 `.env.example` | D1 凭据冒烟；`preflight --pre-run`；`secretlint` |
| 调用配额与重试计入 | 地基 | `vitest`：连续失败重试 3 次后停止，配额累计包含重试；超额返回拒绝并写 `tasks` |
| 区域路由、`dir`、爬虫落 `global` | 地基 | 锁定 spec：`/` 带测试国家头路由、手动切换后刷新保持、爬虫 UA 落 `/global`、`/me` 为 `dir="rtl"` 且无横向溢出 |
| 迁移流程 | 模板 + 地基的 Neon 适配；你先把 `migrate.yml` 等可信侧文件单独推到已锁定的 `main` | E2 动作 2、5；之后各板块迁移自动应用 |
| 三条样板 | 地基 | E3 动作 2（最小真实链路）逐条跑 |
| `prod-readonly.yml` | 地基（暂存） | G2 手动触发（本期不启用） |

### 2.3 地基交付的最小业务表

| 组 | 表 |
|---|---|
| 配置 | `regions`、`country_region_map`、`settings`（含国际订单的国内段单价、`/cn` 每单运费、汇率、稻米汇率、最小计费重量、暂停接单天数与开关、每日预览上限、各调用配额）、`shipping_rates`、`product_weights` |
| 商品 | `products`、`product_prices` |
| 身份 | `profiles`（角色）、`profile_identities`（`profile_id`、`auth_provider`、`auth_subject`，唯一键 `(auth_provider, auth_subject)`）、`audit_log` |
| 任务/通知 | `tasks`（含认领与租约字段）、`notifications_outbox`、`rate_limits` |
| 定制（最小） | `uploads`、`sample_designs`（样板与读取契约需要） |

其余表由各板块自带（6.2）。

### 2.4 `/debug`
- 仅非生产环境开放，用 `VERCEL_ENV` 判断（不用 `NODE_ENV`），**生产一律返回 404**；加鉴权：登录的管理员才可见。
- 读 `tasks`，按编号展示：编号、时间、类型、状态、尝试次数、**简短原因**。**不存原文、照片或完整入参，不显示个人信息。**
- 显示**当前适配器模式**（每个适配器是 mock / sandbox / real）与**真实外呼计数**。
- 样本数据通过独立的、同样受控的入口写入。邮件/Telegram 的 Mock 记录（`notifications_outbox`）在此可见，收件人只显示打码值。留言和支付用**脱敏记录编号**与业务记录关联（编号可见，内容不可见）。

### 2.5 最小真实链路样板
1. **大图直传：** 在 `manual-test` 预览上（E3 动作 2 人工跑；自动验收用存储桩，因为自动预览没有 Blob 令牌），游客选一张真实大小（≥ 8 MB）的图 → 浏览器直传 Vercel Blob（服务端先校验再发上传令牌）→ 写 `uploads` + `tasks` → 页面可见 → 刷新后仍在；同一幂等键重复提交只留一条。
2. **回调：** `/api/webhooks/sample`：HMAC 验签，事件 ID 唯一键去重；重投不产生重复数据、不重复触发后续动作；故意失败时按编号在 `/debug` 找到简短原因。
3. **权限与读取：** 在 `manual-test` 的真实测试栈（Neon + 服务端数据库角色 + 私有 Blob）上，用**管理员、师傅、游客**三种身份各读写一次（管理员身份来自 Mock 登录），覆盖私有文件读写和越权拒绝；交付三个读取契约和固定样本："读取已审核样图""区域英文回退""商品页元数据"。**即时触发失败 → 定时扫描补跑**这条链也在此验证（用测试时钟入口）。

### 2.6 Neon 适配清单（模板的 Supabase 绑定，读自代码，均【待验证】）

模板的 Supabase 绑定不深，要改的只有这几处；这些 `.github/` 文件在受保护路径里，由地基放进 `stage0/github/`，**你**在 E2 安装（6.6）：

| 位置 | 现状 | 要做 |
|---|---|---|
| `migrate-schema.mjs:148-153` | 连接串必须来自 `SUPABASE_PROJECT_REF` 指定的 `*.pooler.supabase.com`，且只允许 `sslmode` 一个查询参数 | 改成按 `EXPECTED_DATABASE_HOST`（Neon 主机名）核对；**迁移用 direct 连接，应用用 pooled 连接** |
| `migrate.yml`、`migrate-integration.yml` | 要求 `SUPABASE_DB_CA_CERT_BASE64` 非空并导出 CA 证书；用 `supabase gen types --db-url` 生成类型 | Neon 用公共 CA，去掉自定义证书要求；`supabase gen types --db-url` 能否对 Neon 工作以 `bootstrap-test` 首次运行为准 |
| `db-advisors.yml` | 调用 `api.supabase.com/.../advisors/security` | 改为用**只读体检角色**直接查询：所有表是否开启行级权限、有无全放开策略、应用连接的实际角色、表所有权、`BYPASSRLS`、授权范围、`USING`/`WITH CHECK`（6.8） |
| 变量与密钥 | `SUPABASE_PROJECT_REF`、`SUPABASE_ACCESS_TOKEN`、`SUPABASE_DB_CA_CERT_BASE64` | 不配；保留 `TEST_MIGRATOR_DATABASE_URL`、`SCHEMA_DATABASE_URL`、`EXPECTED_DATABASE_HOST`、`MAINTAINER_GITHUB_LOGIN`、`REVIEWED_MIGRATION_SHA`，以及 e2e 的 `TEST_VERCEL_*` 五个变量；放入位置见 7.1 |
| `supabase/setup-cli` | 工作流里装 Supabase CLI 仅为生成类型 | 类型生成可行就保留（只是命令行工具），否则换 `pg-meta` 或 `kysely-codegen`，另评估 |
| 模板约定的角色与 schema | `test_migrator`（schema 属主）、`test_web`（应用运行时）、`test_worker`（任务）、schema `business_test`；`prod_*`、`business_prod` 对应生产 | **远端角色和 schema 由维护者事先创建**（D1，`local-roles.sql` 第 1 行注释）；再加只读体检角色 |

`.github/scripts/preview-evidence.mjs` 与部署来源核对有关，地基任务开始前先读。已知：每次往 `manual-test` 推送都会触发 `test preview e2e` 并在 preview-evidence 步骤失败（红灯但不影响部署），由地基重写 `.github/` 时处理。

### 2.7 受保护路径对板块的影响（`.github/protected-paths.txt`，读自文件）

- `^src/lib/` **整体受保护**：板块不能改共享契约、适配器公共接口、数据库访问层。板块自己的适配器实现放 `src/features/<id>/adapters/`。
- `^e2e/fixtures/` 受保护：**板块的测试夹具放 `e2e/features/<id>/fixtures/**`**。
- `^supabase/` 受保护，但**迁移文件**在守卫里单独放行（追加、命名含板块 ID、在 `writablePaths` 内）。`supabase/seed.sql` 只属地基。
- `^src/features/[^/]+/jobs\.ts$` 受保护，但**所属板块逐字列出、且恰好一个板块拥有**时可改（共享入口规则）；**任务类型注册文件名是 `jobs.ts`**，地基 runner 动态加载。
- `^docs/modules\.json$`、`^\.env\.example$`、`^\.gitignore$`、`^\.ai/`、`^\.github/` 受保护。
- 模板清单**已经覆盖**：`^src/lib/`（因此契约、适配器接口与选择器、安全闸、`src/lib/crypto/addresses.ts` 都已受保护）、`^e2e/support/`（`labels.ts`、`required-tests.json`、`assert-target.ts` 等）、`^e2e/acceptance/.*\.spec\.ts$`、`^e2e/acceptance/delivered/`（板块只能翻自己的开关，由守卫核对）、`^package\.json$` 与 `^pnpm-lock\.yaml$`（所以依赖必须由地基一次预装）、`^(src/)?middleware\.ts$`、`^src/app/(layout|providers|page|error|not-found)\.tsx$`、`^src/app/debug/`、`^src/features/foundation/`、`^scripts/`、`^stage0/github/`。
- **地基要追加**的受保护项：`^src/app/\[region\]/layout\.tsx$`、`^src/app/admin/layout\.tsx$`、`^env\.manifest\.json$`、`^tools/vercel-env/`、区域路由与国家映射文件（若不在 `src/lib/` 下）、报告发布器。
- 分支命名（`guard.mjs` 的 `branchOwner`）只认 `stage-0`、`module/<id>`、`fix/<id>-<n>`；报告分支 `report/YYYY-MM-DD`；板块 PR 的目标必须是 `integration`。

### 2.8 接线表（`docs/wiring.md` + 占位实现）

地基交付一张**接线表**，每个入口写明：稳定模块名、签名、提供者、消费者、实现落点、默认值；用占位实现验证能从应用正常入口调用。**先完成接线，再发"禁止修改共享文件"的任务卡。**

| 入口 | 提供者 | 消费者 | 落点 |
|---|---|---|---|
| `transitionOrder()` | `checkout` | `payments`、`admin`、`rice-points` | `src/features/checkout/api/transition-order.ts`（地基放占位实现，`checkout` 填充） |
| 样图/文案读取 | `content-library` | `storefront`、`customize`、`ig-drafts`、`seo-geo` | 读取契约（`src/lib/contracts/`）+ 地基固定样本 |
| 商品元数据 | `storefront` | `seo-geo` | `src/features/storefront/metadata.ts`（`seo-geo` 只读调用） |
| 任务类型与处理函数 | 各板块 | `/api/jobs/run` | `src/features/<id>/jobs.ts` |
| 后台与视觉插座 | `admin`、`visual-fx`、`payments` | 地基布局 | 五个插座 |
| `AdminAuth` | 地基接口；`admin` 提供 `semi` 实现 | 后台所有页面、`payments` 的 `/admin/payments` | `src/lib/adapters/admin-auth`；`src/features/admin/adapters/auth-semi/` |
| `chain-verifier` | 地基接口；`payments` 提供真实实现 | `payments` | `src/features/payments/adapters/` |
| 稻米适配器 | 地基接口；`rice-points` 提供实现 | `rice-points` | `src/features/rice-points/adapters/` |
| 分板块消息 | 各板块 | 地基加载器 | `src/features/<id>/messages/*` |

### 2.9 地基自带的运行工具
地基在**全新 worktree** 里完成一次：安装（锁文件）、构建、Playwright 浏览器与系统依赖启动、本地 PostgreSQL 迁移复验、`sharp` 的代表性图片处理（含 Vercel 构建与运行时）、最小草稿包下载（**格式：ZIP，图片 + `captions.txt`**，用已预装依赖或 Node 内置能力，不新增依赖）；缺口并入预装清单。`docs/rtl/` 已在仓库中；缺失时地基自带**最低 RTL 规则**（逻辑属性、数字/网址保持从左到右、阿语不加字间距、行高至少 1.6）作为可执行输入。

### 2.10 夹具与素材
`e2e/fixtures/` 已有 10 张效果原型验证用的示例图和说明（`d1-preview-samples.md`）；`public/fixtures/{content-library,storefront,visual-fx}/` 已有占位素材。地基保留并引用它们，**不得删除或改写**；新增示例数据放同目录并标"示例"。

### 2.11 交付方式与时限（D3 已核对已装 Cezar 0.20.0）
- **不需要先调高超时。** 已装版本里普通 agent 节点是"30 分钟无输出才超时"，硬上限为其 8 倍（4 小时），图里没有可配置的单节点超时；只要 worker 持续有输出就不会被判超时。空闲会话超时 15 分钟（`~/.cezar/config.json` 的 `resources.idleTimeoutMinutes`）作用于会话空闲，保留。
- **预算：** 图里的 `agent.budgetUsd` 只用于 fork 子任务；地基的实现、修复、审查节点没有独立预算项。E1 用已有 CLI 账号额度，额外按需用量预算为 0；若账号额度不够，由你明确是否增加。
- **观察阈值（不是硬限）：** 实现 90 分钟、单次修复 40 分钟、独立审查 25 分钟；超过就由你看进度决定是否介入。唯一的硬限是给地基本地 `verify` 命令加 `timeout 40m`。
- **退路：** 仍超时则把 `stage-0` 拆成**顺序的两个任务**，都在 `stage-0` 分支上，第二个接着第一个的远端提交：(a) 骨架、契约、数据库、适配器与安全闸、任务系统、环境清单（并带可通过的基础验证与 `docs/stage0-report.md`）；(b) 区域路由与外壳、样板、锁定验收测试、接线表、暂存工作流、文档与报告。最小改动是给现有图的实现和审查提示加"阶段范围"。Cezar 0.20.0 的显式 `branch` 只用于 `worktree:false` 且 `newBranch:true` 的路径，所以**先在独立地基克隆里练一次同分支接续**，再交给正式 E1，不在工作主克隆里切分支。

---

## 3. 共享契约（`src/lib/contracts/`，受保护）

> 跨板块只传这些对象的 ID 或快照，不传内部结构。

| 契约 | 从 → 到 | 关键字段 | 备注 |
|---|---|---|---|
| `RegionContext` | 地基 → 所有页面 | `regionKey、locale、dir、displayCurrency、fx` | 页面只读 |
| `SampleDesign` | content-library → storefront / customize / ig-drafts | `sampleId、regionKeys[]、title、imageRoute、status(draft/approved/withdrawn)、source、approvedBy、approvedAt` | 只有 `approved` 对外；`imageRoute` 是我们自己的路由，不是 Blob 直链 |
| `CopySnippet` | content-library → ig-drafts / seo-geo | `snippetId、regionKey、locale、text、type(sellingPoint/tagline/caption)、backTranslationConfirmed、status` | 西/阿语未确认回译不可发布 |
| `PreviewSnapshot` | customize → checkout | `previewId、source(sample/upload)、seed、imageRoute、disclaimerVersion、createdAt` | 订单创建时复制一份，之后不可变 |
| `ModerationResult` | customize →（审核开关打开时）后台人工队列 | `uploadId、verdict(pass/reject/uncertain)、reasons[]、reviewedBy?` | 首期审核默认关闭 |
| `ShippingQuote` | checkout → checkout / payments | `country、region、cnDestination?、items[{category,weightKg}]、domesticLeg、internationalLeg、currency、total、quotedAt、expiresAt` | 服务端算，锁定有效期（15 分钟） |
| `Order` | checkout → payments / admin | `orderId、status、version、isTest、items、shipping、totals(baseUSD；cn 区另有人民币价)、displayCurrency/fx、cnDestination?、promisedShipBy、previewSnapshotId、buyerEmail（仅服务端/管理员）` | **状态转换只能经 `checkout` 持有的唯一入口 `transitionOrder()`** |
| `PaymentEvent` | payments → checkout | `orderId、method、amount、currency、providerEventId（唯一）、signatureVerified、receivedAt` | 重复事件只入库一次；`payments` 提交核验后的结果，由 `transitionOrder()` 处理 |
| `AdminOrderAction` | admin → checkout | `orderId、action、actorId、expectedVersion` | 人工操作同样走 `transitionOrder()`，处理并发与审计 |
| `IgDraft` | ig-drafts 内部；读 `SampleDesign`、`CopySnippet` | `draftId、sampleId、captionSnippetIds、status(pending/approved/exported/published/failed)、registeredAt` | 同一草稿只登记一次发布 |
| `Task` | 所有板块 → 地基 `/debug` | `id、type、status、attempts、lastError(简短)、idempotencyKey、runAfter` | 不含原文或完整入参 |
| `Notification` | admin / payments / ig-drafts → `notify` | `kind、severity、orderId?、taskId?、summary(脱敏)` | 不带姓名、邮箱、地址 |

**订单状态：** `pending_payment` → `paid` → `maker_review`（师傅可制作性确认，付款后 48 小时）→ `in_production` → `shipped` → `completed`；异常：`cancelled`、`refunded`（首期只记录标记，不发生真实退款）、`disputed`。`isTest` 订单不得进入 `in_production`（12.2）。

---

## 4. 各板块的范围、验收与禁区

> 验收写成"点预览链接就能照做"的操作 + 预期。**所有验收在桌面和手机两个视口都跑**；`/debug` 仅非生产环境可看。界面名称以第 5 节为准，由地基锁进验收测试。
> 每个板块的"检查命令"都是 0.5 的统一命令：`pnpm verify`、`pnpm secrets`；CI 跑 e2e。下面只写**该板块额外的专项检查**。

### 4.1 `storefront` 独立站外壳与商品页
- **范围：** 6 个区域首页；3 个品类（方巾/围巾、T 恤、帆布袋）的列表与详情（价格档、尺寸）；"效果示意""概念款"说明；法务占位页（条款、隐私、退换、投诉联系，标"待法务确认"，测试站 `noindex`）；咨询入口（WhatsApp 跳转；`/cn` 为邮箱/表单，存 `contact_messages`）；团体定制询价入口（转 WhatsApp）。区域/语言切换按钮与入口识别由**地基**实现（2.1 第 4 项），本板块的页面消费它。
- **`/cn`：** 价格显示人民币（价格档单独填人民币；没填默认 = 美元价 × 6.7 四舍五入取整）；联系页**只有邮箱/留言表单，不放微信**；页头有简繁切换按钮（12.3）。
- **验收：**
  1. 打开 `/eu`：看到首页、导航、顶部栏的"地区与语言"按钮；切到 `/me`：页面从右往左，无横向溢出。
  2. 访问 `/`，按**固定输入**（6.12）：手动选择的 cookie 优先；带中转边缘头（密钥正确）或测试国家头时按对应区域；国家头为 `HK` 或 `CN` → `/cn`；识别不出走 `/global`；爬虫 UA → `/global`；手动切换后刷新仍保持。
  3. 打开任一商品详情：看到价格档、尺寸、"制作约 7 天 + 1 天发出，国际运输另计"、关税提示；价格旁标"示例"。
  4. `/cn` 商品页价格为人民币；咨询是邮箱/表单：提交一条测试留言后，`/debug` 看到一条脱敏记录编号；同一 IP 短时间连续提交超限被拦；页面上没有微信入口。
  5. 法务页四个入口都能打开，页眉有"待法务确认"。
  6. `/cn` 页头点"繁體"→ 界面变繁体、`<html lang="zh-Hant">`，刷新保持；再点"简体"回到简体。
- **可改：** `src/app/[region]/page.tsx`、`src/app/[region]/products/**`、`src/app/[region]/(legal)/**`、`src/app/[region]/contact/**`、`src/features/storefront/**`、`supabase/migrations/*_storefront_*.sql`、`e2e/features/storefront/**`、`docs/decisions/storefront.md`。
- **不许碰：** 地基的布局、全局样式、区域路由逻辑、契约、其他板块目录。
- **专项检查：** 留言表单有输入校验和限流的单元测试。

### 4.2 `customize` 图案定制与预览
- **范围：** 样图选择（读 `SampleDesign` 读取契约）；图片直传；预览生成（确定性处理，`sharp` + 自写"扎染化"滤镜，**同一输入同一种子必得同一结果**）；预览快照；失败降级；访客日限次；上传图审核（适配器保留，**默认关闭**）；效果原型验证任务。
- **上传：** 走 Vercel Blob 客户端直传（服务端先校验再发令牌），不经 Vercel 函数；JPEG/PNG/WebP；单张上限 15 MB；长边超过 4000px 生成工作副本；HEIC：浏览器端转 JPEG，转不了就提示"请上传 JPEG 或 PNG"【待验证】。
- **验收：**
  1. 选一张样图 → 看到预览，带"效果示意"标注。
  2. 上传一张 8～12 MB 的测试图 → 不报错 → 10 秒内出预览（测试适配器，见 6.12）；刷新后预览仍在；`/debug` 看到预览任务记录。
  3. 同一张图连续提交两次 → 只有一条上传记录（幂等）。
  4. 让预览适配器故意失败 → 提示"重试或改选样图"，重试最多 3 次后停止，`/debug` 标 `failed`。
  5. 超过每日上限 → 页面有明确提示，不报错。
  6. （审核开关打开时才验）测试审核适配器标"拿不准"的图 → 提示"需要人工确认，24 小时内回复"，不出预览，可改选样图；开关关闭时同一张图直接出预览。
  7. 匿名用户直接访问他人预览或上传图的路由 → 404，不泄露信息。
- **效果原型验证：** 本板块第一个任务：用 `e2e/fixtures/` 里的 10 张典型图（风景、图案、手绘、logo 类；不含人像）跑出预览，输出一张对照图集放进报告。**这是人工窗口项，不阻塞夜间运行**：你目检前继续跑样图下单路径，并在报告记"待验项"。
- **可改：** `src/app/[region]/customize/**`、`src/app/api/customize/**`、`src/features/customize/**`、`supabase/migrations/*_customize_*.sql`、`src/features/customize/jobs.ts`、`e2e/features/customize/**`、`docs/decisions/customize.md`。
- **不许碰：** 地基、存储 store 定义、适配器公共接口、其他板块目录。
- **专项检查（上传图）：** ① 路由不返回 Blob 直链；② 令牌发放端点校验类型、大小、限流；③ 用例覆盖"无令牌""篡改令牌"；④ 日志与 `tasks` 不含原图或完整入参。

### 4.3 `content-library` 样图库、文案库与 meme 存档工具
- **范围：** 后台样图库（上传/生成入库、人工"通过"、下架、按"主题 + 地区 + 周"去重、来源/日期/审核人/地区字段）；提示词禁用词检查；各区域文案库（可用卖点清单、金句、禁用词表、发布前"回译确认"）；样图生成走 `image-gen` 适配器；`tools/meme-archive/`（本地私有存档 + 离线 HTML 浏览页）；公开样图的读取路由（下架即时生效）。
- **验收：**
  1. 后台"样图库"新增一张测试样图（草稿）→ 匿名访问其路由返回 404；点"通过"后才出现在 `/eu` 的样图选择；点"下架"后旧路由立即返回 404，并有下架日志。
  2. 提交含禁用词的提示词 → 被拒绝并提示改写。
  3. 西语/阿语文案条目没有"已确认回译"时，不能标记为"可发布"。
  4. 样图生成适配器失败 → 自动重试最多 3 次，仍失败则 `failed` 并通知，不上架半成品。
  5. 运行存档工具写入两条测试记录 → 生成的 HTML 可在本机浏览器打开；目录是 `local/meme-archive/`；`git status` 看不到它。
- **可改：** `src/app/admin/library/**`、`src/app/api/admin/library/**`、`src/app/api/library/**`、`src/features/content-library/**`、`tools/meme-archive/**`、`supabase/migrations/*_content-library_*.sql`、`src/features/content-library/jobs.ts`、`e2e/features/content-library/**`、`docs/decisions/content-library.md`。
- **不许碰：** 地基、后台外壳、其他板块目录；**不得把任何 meme 原图或存档数据写进受 Git 跟踪的路径**（`tools/meme-archive/` 的输出目录硬编码为 `local/meme-archive/`，并有测试断言）。
- **专项检查：** 样图状态机单元测试（只有 `approved` 对外）；下架后读取路由 404 的 e2e。

### 4.4 `checkout` 下单、订单与运费
- **范围：** 选品类/尺寸 → 运费计算（`shippingQuote()`）→ 勾选三项确认 → 创建订单（游客）→ **订单状态机 `transitionOrder()`（唯一业主）** → 一次性查单链接 → 交易邮件（Mock：下单确认、审核结果、发货、延期、退款）→ 取消规则 → 暂停接单与超期标记 → `/cn` 国内收货信息与发货信息。
- **国际运费：** `Σ(预估重量 × (国内段单价 + 国际段单价))`；不足 0.5kg 按 0.5kg；国际段表里没有该国 → 不可结算；服务端计算并锁定 15 分钟。国内段 20 元/kg 按固定汇率 6.7 折成美元。**参数只读自 `settings`、`shipping_rates`、`product_weights`，种子全是示例值。**
- **`/cn` 运费（你定：每单一口价 20 元）：** 运费 = `cn_shipping_flat`（默认 20 元，每单固定），**与重量、件数、品类无关**，差额你承担；**国际段为 0；全国统一，不按省份分档，没有"不可结算的省份"**。**香港与大陆同价**（你的决定：费用不变）；实际承运商能否寄香港、是否另收费由你确认。（国际订单里的国内段仍是 20 元/kg 乘重量，另算，见上一条。）
- **`/cn` 收货信息（必填）：** 先选**收货地区：中国大陆 / 香港**（存 `cn_destination`）。大陆：收货人、手机号（11 位）、省/市/区、详细地址；香港：收货人、手机号（`+852` 加 8 位）、地区（港岛/九龙/新界）、区份、详细地址（**香港没有邮编**，不要求）。手机号与地址一样，**对管理员和师傅可见**（2026-11-30 维护者决定：师傅与管理员权限相同，见 6.8），仍不进日志、`/debug`、通知；隐私声明写明。澳门、台湾不进 `/cn`，走英文区域流程。
- **发货信息：** 订单有"国内快递公司 + 运单号"字段（后台录入）；发货通知带运单号；页面另写"国内运输约 [示例 3～5 天]"。
- **取消：** 付款后 1 小时内免费取消；未发货前取消扣 20%（首期只记录标记，不发生真实退款）。**周期：** 付款起算，7 个自然日制作 + 1 天发出；暂停接单时顺延固定天数（`settings`，默认 7 天）；超期自动通知。
- **内测订单（`is_test`）：** 当支付来自测试适配器或稻米资产是 `demo` 时订单自动标 `is_test = true`（12.2）；`transitionOrder()` **拒绝**把 `is_test` 订单改为 `in_production` 并写审计。
- **订单表字段（本板块迁移必须包含）：** `version`（并发）、预览快照引用与"三项确认"记录、人民币价格与汇率快照、查单令牌的失效与消费字段、退款/取消标记、`is_test`、`cn_destination` 与国内收货字段、承运公司与运单号。契约 `Order` 增加 `version`，`AdminOrderAction.expectedVersion` 对应它。
- **验收：**
  1. 选一个品类和尺寸，目的地选美国 → 运费 = 预估重量 ×（国内段 + 国际段）；选中国大陆 → 只含国内段；选一个表里没有的国家 → 提示"暂不能结算，请咨询"，无法提交。
  2. `/cn` 选"中国大陆"→ 必填项缺失或手机号格式错被拦；运费 = 20 元（每单固定，与重量、件数无关）；切到"香港"→ 表单换成香港字段（`+852`、无邮编），运费相同。
  3. 勾选三项确认后提交 → 订单为 `pending_payment`；邮箱收到（Mock 邮件在 `/debug` 可见）一次性查单链接；换浏览器可用，篡改令牌返回"订单不存在"。
  4. 同一购物车连点两次"提交" → 只有一个订单。
  5. 用测试入口把订单置为 `paid` → 预计发货日 = 付款日 + 8 天；管理员打开"暂停接单"后，新订单的预计发货日顺延。
  6. 付款后 30 分钟内取消 → 全额退款标记；超过 1 小时到发货前取消 → 扣 20% 标记。
  7. 订单留有预览快照和"效果示意"确认记录。
  8. 非法状态转换（如 `shipped` 直接回 `pending_payment`、`is_test` 订单进入 `in_production`）被 `transitionOrder()` 拒绝并写审计。
  9. **查单链接用明确的兑换动作原子消费令牌：** 邮件客户端预取（GET）不消费；过期、并发双兑都被正确处理。
- **可改：** `src/app/[region]/checkout/**`、`src/app/[region]/orders/**`、`src/app/api/orders/**`、`src/app/api/shipping/**`、`src/features/checkout/**`、`supabase/migrations/*_checkout_*.sql`、`src/features/checkout/jobs.ts`、`e2e/features/checkout/**`、`docs/decisions/checkout.md`。
- **不许碰：** 地基、`payments` 与 `admin` 目录、其他板块的表。
- **专项检查（订单与买家数据）：** ① 状态机转换表单元测试覆盖所有合法/非法转换；② 查单令牌只存哈希，篡改/过期用例；③ 金额只在服务端计算；④ 买家邮箱、地址、手机号不出现在日志、`/debug`、`notifications_outbox` 明文中。

### 4.5 `ig-drafts` Instagram 草稿包与登记
- **范围：** 草稿队列（图 + 文案 + 标签，来自样图库和文案库）；每周生成草稿任务；状态"待审核 → 已批准 → 已导出 → 已登记发布"（失败为 `failed`）；草稿包下载；**手动发布发生在系统外，由你登记发布结果**；每日上限 1 条和"同一草稿只登记一次"在登记时校验；官方 API 适配器只放接口与 Mock（**首期不写入任何发布令牌**）。
- **验收：**
  1. 触发"生成本周草稿" → 后台队列出现若干草稿，状态"待审核"。
  2. 未点"批准"，任何方式都不会导出或登记（Mock 发布计数保持 0）。
  3. 点"批准"后点"下载草稿包" → 得到图片和文案文本；状态变"已导出"。
  4. 点"登记为已发布"一次 → 状态"已登记发布"；再点一次 → 提示已登记，计数不变。
  5. 当天第二次登记 → 被每日上限拦下。
  6. 让生成适配器连续失败 → 重试 3 次后停止并通知；`/debug` 看到 3 次尝试。
- **可改：** `src/app/admin/instagram/**`、`src/app/api/admin/instagram/**`、`src/app/api/jobs/instagram/**`、`src/features/ig-drafts/**`、`supabase/migrations/*_ig-drafts_*.sql`、`src/features/ig-drafts/jobs.ts`、`e2e/features/ig-drafts/**`、`docs/decisions/ig-drafts.md`。
- **不许碰：** 地基、适配器公共接口；**不得写入发布令牌**；**不得开启"审核开关"**（本期不做）。
- **专项检查：** 只有状态为"已批准"的草稿才能导出的单元测试。

### 4.6 `payments` 支付
- **范围：** 支付方式选择器（挂 `PaymentMethodsSlot`）；国际支付（**Stripe 沙箱 + 测试卡**；PayPal 只留接口）；**加密货币**（第 13 节：链/资产白名单、买家提交交易哈希、`chain-verifier` 验证、退款待办与审批，**本期只做测试网**）；支付回调验签、事件 ID 去重、已付未确认的主动查询；金额以服务端为准；`/admin/payments` 支付明细与退款审批页。**不采用 CryptoPay，不部署任何监听服务。**
- **回调与去重：** 见 6.1。Stripe 回调固定地址 `/api/webhooks/stripe`（`Stripe-Signature` + `whsec_…`，用原始请求体），去重键 `event.id`（`payment_events.provider_event_id` 唯一）。
- **支付回调穿过部署保护：** 自动验收用本地签名的假事件；真实 Stripe 回调联调在**你的人工窗口**、`manual-test` 预览上做（回调带放行参数，6.3）。
- **一致性（6.10）：** 支付尝试与订单唯一关联；事件处置、订单状态更新、通知 outbox 同一事务提交。
- **验收：**
  1. 下单后选"Credit or debit card" → 用测试卡 4242… 完成 → 订单变 `paid`；`/debug` 看到支付事件。（真实测试卡是 `manual-test` 上的人工用例；自动验收用模拟事件。）
  2. 同一个回调事件重投两次 → 订单只变一次，支付事件表只有一条。
  3. 篡改回调签名 → 被拒绝，`/debug` 有一条失败记录。
  4. 浏览器端改价格再提交 → 服务端仍按自己算的金额收款。
  5. 加密货币：按 13.8 的 11 步验收。
  6. 回调丢失（测试适配器吞掉回调）→ 30 分钟后定时任务主动查询并补单，或进入"已付未确认"列表（用测试时钟入口推进）；分两个输入：渠道确认已付款 → 补成 `paid`；渠道不可达 → 进入"已付未确认"。
  7. 回调与补查并发、乱序事件、事务中断后补偿重跑、**取消与支付同时到达**（共用订单版本和状态机事务，结果确定）。
  8. 配置里填入主网地址 → 启动或保存时被拒绝。
- **可改：** `src/app/[region]/pay/**`、`src/app/api/payments/**`、`src/app/api/webhooks/stripe/**`、`src/app/admin/payments/**`、`src/features/payments/**`、`supabase/migrations/*_payments_*.sql`、`src/features/payments/jobs.ts`、`e2e/features/payments/**`、`docs/decisions/payments.md`。
- **不许碰：** 地基的适配器接口与安全闸、`src/lib/crypto/addresses.ts`（收款地址，只能走 PR 并由你批准）、`checkout` 目录、任何生产密钥；**不得实现主网或真实转账**。
- **专项检查（支付）：** ① 验签失败与重放的单元测试；② 金额只来自服务端计算的单元测试；③ `payment_events`、`crypto_submissions.tx_hash` 唯一键的数据库测试；④ 配置层拒绝主网的单元测试；⑤ 同一订单重试不产生多笔有效沙箱支付。

### 4.7 `admin` 商家后台、Semi 登录与异常提醒
- **范围：** 两种角色（管理员、师傅，权限相同，2026-11-30 维护者决定）；**Semi 登录适配器**（12.5）；订单列表与详情（师傅与管理员看到相同内容，含支付金额和收货信息）；状态变更日志与乐观并发提示；**"内测订单"筛选**；国内快递公司与运单号录入；配置页（国内段单价、`/cn` 每单运费 `cn_shipping_flat`、汇率、稻米汇率与 DEMO 固定金额、运费表、产品重量、人民币价格、暂停接单开关，管理员与师傅均可，写审计）；货代联系人块（后台主页海报式块，内容占位，仅登录可见）；团体询价线索表；异常订单列表与 Telegram 提醒；软删除（可恢复 30 天）；买家撤回上传图的处理入口（立即停止访问，物理删除只标记等你确认）。
- **验收：**
  1. 师傅账号登录：与管理员权限相同，能看制作信息、上传图、支付金额和收货信息，也能进配置、线索、撤回页面（2026-11-30 维护者决定取消师傅与管理员的区分；原"看不到支付、收货信息 `in_production` 后才可见"作废，见 6.8）。
  2. 两个浏览器同时改同一订单状态 → 后者提示"This order was updated by someone else. Refresh to continue."；日志可见（谁、何时、从什么到什么）。
  3. 管理员或师傅改运费表一个数 → 审计日志多一条；买家和游客改不了。
  4. 后台主页看到货代联系人块（占位）；未登录访问后台任何页面被拦截。
  5. 造一个"已付未确认超 30 分钟"订单 → 触发扫描任务 → 通知 outbox 出现一条（脱敏，不带个人信息）；Telegram 实发是 `manual-test` 上的人工用例。
  6. 删除一条线索 → 30 天内可在"已删除"里恢复。
  7. 对一条测试上传图点"买家撤回" → 买家原图、预览副本、后台查看立即不可访问；后台出现"待你确认删除"项（6.9）。
  8. **Semi 登录（假 Semi）：** 缺失、错误、重复、过期的 `state`，跨浏览器回调，重放，过期 code，错误验证串，`redirect_uri` 不符，**均不创建会话**；未登记的 `sub` 被拒并写审计；登录成功后会话 ID 已轮换。
  9. "内测订单"筛选能单独列出 `is_test` 订单；运单号录入后发货通知带运单号。
- **可改：** `src/app/admin/page.tsx`、`src/app/admin/orders/**`、`src/app/admin/settings/**`、`src/app/admin/leads/**`、`src/app/admin/withdrawals/**`、`src/app/auth/semi/**`、`src/app/api/admin/orders/**`、`src/app/api/admin/settings/**`、`src/app/api/jobs/alerts/**`、`src/features/admin/**`（含 `adapters/auth-semi/**`）、`supabase/migrations/*_admin_*.sql`、`src/features/admin/jobs.ts`、`e2e/features/admin/**`、`docs/decisions/admin.md`。
- **不许碰：** 后台外壳与 `AdminAuth` 接口（地基）、角色与行级权限规则、`checkout` 的状态机内部（只能调用 `transitionOrder()`）、`/admin/payments`（归 `payments`）。
- **专项检查（后台权限）：** ① 角色矩阵测试（管理员/两位师傅/买家 A/买家 B/游客 × 每个读写端点，越权返回 403/404，管理员与两位师傅权限一致）；② 配置与运费表修改必写审计；③ 后台页面与 API 的鉴权在服务端，不靠前端隐藏；④ 直接测 API 与媒体路由。

### 4.8 `seo-geo` SEO/GEO 基础与说明页
- **范围：** 每区域独立 URL；`hreflang`（`alternates.languages`）；多语言 sitemap；`robots`；商品 Product JSON-LD；"我们是谁""怎么定制"说明页（6 区域）；基础元数据。**不做：** 批量低质页面、伪造评价、买链接、`llms.txt`。
- **独立的"GEO 工具试用"（不属于站点验收，不阻塞）：** 你从候选里选一个免费、无自动续费的工具手动试用一次；只记录结果、限制和是否值得继续。
- **验收：**
  1. 打开 `/sitemap.xml`：包含各区域商品和说明页，每条带语言备选。
  2. 任一商品页源码有合法的 Product JSON-LD；`/me` 页面 `<html dir="rtl">`。
  3. 各区域页面 `hreflang` 互指，`/global` 作为默认回退。
  4. 以爬虫 UA 访问 `/`：落到 `/global`，与"无国家头、无 cookie"的普通访客首次访问内容一致。
  5. 说明页在 6 个区域路径都能打开；西/阿语页面未确认回译前不进 sitemap。
  6. 测试站所有页面带 `noindex`（启用条件满足前不放开）。
- **可改：** `src/app/sitemap.ts`、`src/app/robots.ts`、`src/app/[region]/(info)/**`、`src/features/seo-geo/**`、`e2e/features/seo-geo/**`、`docs/decisions/seo-geo.md`。
- **不许碰：** 地基布局与路由逻辑、商品页（归 `storefront`）。

### 4.9 `visual-fx` 视觉增强效果
- **范围：** 首页"白布 + 鼠标蓝染"效果（挂 `HeroFxSlot`）；商品 3D 查看（挂 `ProductViewerSlot`，拖转、缩放、换花色变体）；自动降级与关闭条件；资源与加载预算。
- **规则：** 增强层、不阻塞；设备内存/核心数低、省流量、系统"减少动态效果"、WebGL 不可用、加载超时 → 自动显示朴素版；**不进入下单流程**；效果代码动态加载，总资源设预算上限（默认：首屏关键路径新增 0 KB，动态资源合计 ≤ 1.5 MB【示例值，可改】）。参考 FlagWaver、Holocloth 的手感，**只借思路，不搬代码**；模型与材质只用 CC0（Khronos、ambientCG、Poly Haven）。
- **验收：**
  1. 桌面首页：鼠标划过白色背景出现蓝染痕迹，移开后按设定淡化。
  2. 开启浏览器"减少动态效果"或用低性能模拟 → 自动显示朴素版，无报错。
  3. 商品详情页的 3D 查看器可拖转、缩放；断开 WebGL 后回退为静态图。
  4. 下单页和结账流程里**没有**任何效果组件被加载（网络请求里没有 `fx` 相关资源）。
  5. 首屏关键资源体积不因效果增加（效果为动态加载）。
- **可改：** `src/features/visual-fx/**`、`public/fx/**`、`e2e/features/visual-fx/**`、`docs/decisions/visual-fx.md`。
- **不许碰：** 地基、其他板块；**不得把重效果放进下单流程**。

### 4.10 `rice-points` 稻米积分（阶段 A：DEMO 积分内测，仅 `/cn`）
- **范围与验收：见 12.1、12.2。** 本板块提供：`/cn` 支付选择里的"用稻米购买"按钮（挂 `PaymentMethodsSlot`，其他区域没有任何稻米入口）、稻米订单创建与跳转、**固定地址 `/rice/return`** 返回页、服务端核对、后台定时对账、`rice_intents` 表。
- **可改：** `src/app/api/rice/**`、`src/app/rice/**`（返回页，不带区域前缀）、`src/app/[region]/rice/**`、`src/features/rice-points/**`、`supabase/migrations/*_rice-points_*.sql`、`src/features/rice-points/jobs.ts`、`e2e/features/rice-points/**`、`docs/modules/rice-points.md`、`docs/decisions/rice-points.md`。
- **不许碰：** 地基的适配器接口与安全闸（含 `ALLOW_REAL_RICE`）、`checkout` 与 `payments` 目录、订单状态机内部（只能调用 `transitionOrder()`）、任何真实稻米密钥进入自动环境。
- **专项检查（支付、真实资产）：** 核对金额、资产、状态、交易编号、收款钱包 ID 的单元测试；`RICE_ASSET_KIND=real` 无闸即失败；`is_test` 订单不得进入制作的测试；不得使用稻米文档里的公开账本历史接口做扣减或统计。

### 4.11 `template-final` 可复用模板（最后阶段）
- **范围：** 单线程整理轮：把商家名、品类、价格、区域、卖点、运费表、文案抽到 `config/`；写"换一位手艺人"的操作说明 `docs/template-guide.md`；**不改业务行为**；依赖全部板块（第 1 节），所以必须最后单独跑。
- **验收：** 复制一份仓库、只改 `config/` 里的商家名、品类、价格，`pnpm verify` 与全量 e2e 仍通过；按说明文档照做能得到一个不同商家的站点预览。
- **可改：** `config/**`、`docs/template-guide.md`、`e2e/features/template-final/**`、`docs/decisions/template-final.md`。**不许碰：** 业务逻辑与护栏。


---

## 5. 界面名称表（由地基锁进 `e2e/support/labels.ts`）

> 测试用角色加可访问名称选择；英文版（`/eu`、`/us`、`/global`、`/latam`、`/me`）以英文为准，`/cn` 以中文为准，西语、阿语版用同一消息键、文案由 `content-library` 之外的板块自己的消息文件提供，测试只验证存在性和方向，不验证译文。

| 位置 | 英文名称 | 中文（`/cn`） |
|---|---|---|
| 导航 | Shop / How it works / Contact | 商店 / 如何定制 / 联系我们 |
| 区域切换 | Region and language | 地区与语言 |
| 商品页主按钮 | Customize this piece | 开始定制 |
| 概念款标签 | Concept piece: made after you order | 概念款：下单后手工定制 |
| 周期说明 | Made to order: about 7 days, plus 1 day to ship. International shipping extra. | 手工定制：约 7 天，另加 1 天发出，国际运输另计 |
| 关税提示 | Duties and import taxes are paid by the buyer. | 关税与进口税由买家承担 |
| 价格示例标记 | Sample price | 示例价格 |
| 法务页 | Terms / Privacy / Returns / Report a problem | 条款 / 隐私 / 退换 / 投诉与下架 |
| 法务页眉 | Pending legal review | 待法务确认 |
| 咨询（非中国） | Chat on WhatsApp | WhatsApp 咨询（不在 `/cn` 显示） |
| 咨询（`/cn`） | Email / Message / Send message | 邮箱 / 留言 / 发送留言 |
| 团体询价 | Request a group quote | 团体定制询价 |
| 定制入口 | Pick a sample / Upload your image | 选择样图 / 上传图片 |
| 预览 | Create preview / Preview (illustration only; every hand-dyed piece is unique) | 生成预览 / 预览（仅为效果示意，每件手工扎染都不同） |
| 预览失败 | We couldn't create your preview. Try again or pick a sample. / Try again | 暂时无法生成预览，请重试或改选样图 / 重试 |
| 预览限次 | You've reached today's preview limit. | 今日预览次数已用完 |
| 人工确认 | This image needs a manual check. We'll reply within 24 hours. | 此图需要人工确认，24 小时内回复 |
| 继续下单 | Continue to order | 继续下单 |
| 下单表单 | Product / Size / Destination country / Estimated shipping | 商品 / 尺寸 / 目的地国家 / 预估运费 |
| 不可结算 | We can't ship to this destination online yet. Please contact us. | 暂不支持该目的地线上下单，请联系我们 |
| 三项确认 | I understand the preview is an illustration / I have the right to use this image / I understand duties and import taxes are my responsibility | 我理解预览仅为示意 / 我拥有该图片的使用权 / 我理解关税和进口税由我承担 |
| 提交订单 | Place order | 提交订单 |
| 订单页 | Order status | 订单状态 |
| 取消 | Cancel order | 取消订单 |
| 支付 | Payment method / Credit or debit card / Crypto / Pay now | 支付方式 / 银行卡 / 加密货币 / 立即支付 |
| 后台登录与导航 | Sign in / Orders / Settings / Leads / Library / Instagram / Withdrawals | 登录 / 订单 / 设置 / 线索 / 样图库 / Instagram / 撤回请求 |
| 订单操作 | Mark as shipped / Save settings / Pause new orders | 标记已发货 / 保存设置 / 暂停接单 |
| 并发提示 | This order was updated by someone else. Refresh to continue. | 该订单已被他人更新，请刷新 |
| 样图库操作 | New sample / Approve / Withdraw | 新增样图 / 通过 / 下架 |
| Instagram 操作 | Generate this week's drafts / Approve / Download draft pack / Register as published | 生成本周草稿 / 批准 / 下载草稿包 / 登记为已发布 |
| 撤回处理 | Buyer withdrawal / Confirm deletion | 买家撤回 / 确认删除 |
| 稻米按钮（仅 `/cn`） | — | 用稻米购买 |
| 稻米退款确认（必勾） | — | 我了解稻米支付的订单退款由人工处理 |
| 稻米订单已创建 | — | 稻米订单已创建，请在 30 分钟内完成支付 |
| 稻米返回提示 | — | 付款完成后，请点击稻米页面上的"返回应用"回到本站 |
| 稻米订单已过期 | — | 稻米订单已过期，请重新发起 |
| 内测订单标记 | Test order (not fulfilled) | 内测订单：不会发货 |
| 国内收货地区选择 | — | 收货地区：中国大陆 / 香港 |
| 国内收货表单（大陆） | — | 收货人 / 手机号 / 省 / 市 / 区 / 详细地址 |
| 香港收货表单 | — | 收货人 / 手机号（+852）/ 地区 / 区份 / 详细地址 |
| 国内运输说明 | — | 国内运输约 3～5 天（示例） |
| 简繁切换（`/cn`） | — | 繁體 / 简体（随当前语言显示另一个） |
| 后台登录（Semi） | Sign in with Semi | 使用 Semi 登录 |
| 登录被拒 | This account is not allowed. | 该账号未获授权 |
| 后台国内发货 | Carrier / Tracking number | 快递公司 / 运单号 |
| 内测订单筛选 | Test orders | 内测订单 |
| 链与资产选择 | Choose network and asset | 选择链和资产 |
| 加密货币付款方式 | Pay from my wallet / Pay from an exchange | 链上钱包转账 / 交易所转账 |
| 退款地址 | Refund address / Confirm refund address | 退款地址 / 再次输入退款地址 |
| 退款地址提示 | A wrong refund address cannot be recovered. | 退款地址填错无法找回 |
| 使用付款地址 | Refund to the address I pay from | 退款到我的付款地址 |
| 金额提示 | Send exactly this amount. | 请转入与此完全一致的金额 |
| 链提示 | Use this network only. Wrong network or token is not refundable. | 只能使用该链；付错链或错币不予退款 |
| 提交交易 | Transaction hash / Submit | 交易哈希 / 提交 |
| 退款审批 | Approve refund / Awaiting signature / Refunded | 批准退款 / 待签名 / 已退款 |

---

## 6. 跨板块工程规则

> 来自细节评审（`docs/plan-review.md` 27 条）、模板对账和后续决定，已全部并入。**不属于 plan 本身、而属于 D3/E 阶段工作流的条目**，在这里写成对 D3 和 E2/E3 的**验证项**，不在 plan 里重新设计工作流。

### 6.1 外部回调、浏览器回跳与出站调用

**所有回调必须验签（或等价鉴权）并去重；重复投递不得产生重复数据，也不得重复触发不可逆动作。**

| 入口 | 地址 | 鉴权 | 去重/一次性 | 归属 |
|---|---|---|---|---|
| Stripe 回调 | `/api/webhooks/stripe` | `Stripe-Signature` + `whsec_…`，用原始请求体 | `event.id`（`payment_events.provider_event_id` 唯一） | `payments` |
| 样板回调 | `/api/webhooks/sample` | HMAC | 事件 ID | 地基 |
| Semi 登录回跳 | `/auth/semi/callback` | `state`（绑定浏览器会话）+ PKCE | `state` 一次性、原子消费 | `admin` |
| Blob 上传完成通知（部署不支持则用服务端确认入口） | 由 `customize` 定 | 鉴权 + 所有者绑定 | 上传意图 ID；另有对账任务（Blob 已落地但库未登记时补登或清理） | `customize` |
| 稻米返回页（浏览器回跳，**不是回调**） | `/rice/return` | 不信任任何参数，服务端用稻米查询接口核对 | 订单号 + 稻米订单 ID 幂等；并发的跳回、刷新、对账只处理一次 | `rice-points` |

- 加密货币没有回调：买家提交交易哈希，服务端只查这一笔交易（13.4）。
- Instagram、Telegram、邮件、稻米创建/查询、Semi 换令牌都是**出站**调用，没有回调。
- **并发与幂等：** 订单提交、预览任务、支付事件、草稿登记、交易哈希都用幂等键或唯一键；"同一件事发生两次"的结果必须不重复。
- **上传：** 手机原图按 8～15 MB 设计；浏览器直传 Vercel Blob；函数请求体上限 4.5 MB，所以任何同步接口都不接收图片本体；耗时流程拆成可重试、可恢复的任务并记录状态。

### 6.2 迁移与表归属（模板规则，读自代码）

- **路径与命名：** `supabase/migrations/<14 位 UTC 时间戳>_<板块ID>_<名称>.sql`；板块 ID 必须出现在文件名里，且该路径落在该板块 `writablePaths` 内（`guard.mjs:80-85`）。
- **SQL 限制（`migrate-schema.mjs:20-137`）：** 只接受**追加式**纯 SQL（建表、建索引、建策略、加列、加约束、开行级权限、对业务角色授权）；**每张表必须开启行级权限并有显式策略**；不得对 `public`、`anon`、`authenticated` 授权；不得跨 schema；已执行迁移只追加；不得全放开策略。
- **自动应用：** 板块 PR 合入 `integration` → `integration-merged` → `migrate-integration.yml` 自动把增量应用到测试库并发布 `integration-schema` 状态；只有地基首次建库（`bootstrap-test`）需要你手动触发。
- **每个板块的 PR 附一张映射表：** 用例 → 表/字段 → 约束或索引 → fixture → 最早消费者。

**表归属（每张表只有一个创建者；消费者必须在依赖链下游）：**

| 创建者 | 表 |
|---|---|
| `foundation` | `regions`、`country_region_map`、`settings`、`shipping_rates`、`product_weights`、`products`、`product_prices`、`profiles`、`profile_identities`、`audit_log`、`tasks`、`notifications_outbox`、`rate_limits`、`uploads`、`sample_designs` |
| `storefront` | `contact_messages` |
| `customize` | `previews`、`moderation_reviews` |
| `content-library` | `copy_snippets`、`banned_terms` |
| `checkout` | `orders`、`order_items`、`order_events`、`order_tokens`、`cancellations` |
| `ig-drafts` | `ig_drafts`、`ig_publish_log` |
| `payments` | `payments`、`payment_events`、`crypto_assets`、`crypto_quotes`、`crypto_submissions`、`crypto_refunds` |
| `admin` | `leads`、`forwarders`、`takedown_requests`、`auth_login_states`、`sessions` |
| `rice-points` | `rice_intents` |
| `seo-geo`、`visual-fx`、`template-final` | 无 |

- 会话表归 `admin`；`payments` 的 `/admin/payments` 经地基的 `AdminAuth` 接口，其 e2e 用 Mock 适配器。
- 订单、预览、支付相关表字段要求见 4.4、4.6、12.1；"已付未确认"fixture 放 `e2e/features/admin/fixtures/`，`payments` 与 `admin` 各自验收，各自合入后跑共同场景。
- 迁移和类型文件同步；**每个板块先在本地 PostgreSQL 复验**（地基工作流已覆盖）。

### 6.3 环境隔离：自动验收 vs 真实沙箱（单个 Vercel 项目，你的决定）

- **自动验收预览**（所有 PR 预览和 `integration` 预览，`TARGET_KIND=test`）：**不注入任何第三方实测凭据**；适配器选择器强制 Mock；`/debug` 显示适配器模式与真实外呼计数；e2e 断言**零真实外呼**。GitHub 的放行密钥只用于这类预览，永远只承载合成数据。
- **人工实测预览：** 专用分支 `manual-test`（`TARGET_KIND=manual-test`）。真实沙箱凭据（Stripe 沙箱、Telegram 测试 bot、真实 Blob 大图、生图/LLM、稻米 DEMO、Semi 等）通过 **Vercel 的分支级预览变量**只给这个分支；显式开启，限定目标、次数、金额或时长。
- **脚本化配置：** 地基交付本机工具 `tools/vercel-env/sync.sh`（受保护，**只在你的电脑上运行，不给 worker，不在服务器登录 `vercel`**）：从你本机的私有文件 `local/vercel-env.txt`（已被 Git 排除）按行读取，对每个变量执行 `vercel env add <名称> --environment preview --git-branch manual-test --sensitive`，值用文件重定向传入（不经命令行、不进 shell 历史、不打印）；支持 `--list`（只列名称和分支）和 `--remove`；要求 Vercel CLI ≥ 64.6.0；变量清单读自 `env.manifest.json` 的 `manual-test` 模式。
- **写入型测试的硬门禁：** `e2e/support/assert-target.ts` 在 **Playwright 启动前**和**首次写入前**校验：`BASE_URL` 必须存在（CI 中缺失即失败，**不回落到本地服务器**）；部署事件里的**项目 ID、部署 ID、允许的环境、确切 SHA** 与期望一致；目标不在白名单即失败。应用侧首次写入前核对 Neon、Blob 的资源标识等于该部署期望值；**样本写入、测试时钟、故障注入、模拟支付**四类入口在 `TARGET_KIND` 不是测试类（`test`、`manual-test`）时一律 404。
- **放行密钥是整个项目级的（接受的风险）：** 首期该密钥只放行永远只承载合成数据的预览。**G2（本期不做）若把同一项目切为正式站：先撤销旧放行密钥并确认失效，再重新核验部署保护。** 回调 URL、请求头、trace、报告不得记录放行密钥（`secretlint` 与 e2e 报告扫描覆盖）。
- **真实定时联调推迟到上线前：** D1 已从初始化提交建立 `production` 分支并设为生产分支，`production-lock` 限制其创建、更新和删除。本期没有可运行的生产部署，也不配置 Cron；定时扫描只用**测试时钟入口**验证。
- **不进自动验收的项**（改成 `manual-test` 上的独立人工用例）：Stripe 测试卡、Telegram 实发、真实 Blob 大图、真实稻米 DEMO 支付、真实 Semi 登录、计费 API。自动验收分别用模拟事件、`notifications_outbox` 记录、存储桩和假接口。
- **测试数据隔离（F1 首轮后定稿，取代原"Neon 分支优先"）：** 每个自动测试部署（PR 预览和 `integration` 预览）在同一 Neon 测试库里使用自己的**一次性 schema（槽位）** `pr_slot_01`–`pr_slot_20`，`business_test` 只作合入后已迁移的参照。
  - **为什么不用 Neon 分支：** Vercel 预览的 `DATABASE_URL` 是项目级变量，给每个预览换库要靠 Neon–Vercel 集成或 Vercel API，改动大，免费档分支额度也未核实。保留为升级路径。
  - **为什么是固定槽位：** `migrate-schema.mjs` 的隔离检查要求迁移角色没有数据库级 CREATE，所以它建不了新 schema。由维护者用管理员角色一次性建好空槽位（`tools/acceptance-slots/create-slots.sql`），迁移角色只往槽位里填表、用完清空。
  - **流程：** 两段式：`acceptance-collect.yml`（`pull_request_target`，无密钥，不执行 PR 代码）把 PR 提交的迁移文件当**数据**读出（`collect-migrations.mjs`：只许该板块新增、名含板块 ID；报告分支不许改迁移）并附一个请求文件；`acceptance-schema.yml`（`workflow_run`，跑在 `main` 上，因为 `db-admin` 环境只允许 `main`）先用 `acceptance-request.mjs` 对照实时 PR 复核请求（同仓库、目标 `integration`、头提交仍是当前），再在 `db-admin` 环境用 `acceptance-slots.mjs` 重放全部迁移（每条仍过 `safeMigration` 的追加式 SQL 校验），再在槽位内补清理权限，发布状态 `acceptance-schema`。`integration` 预览等 `integration-schema` 成功后同样建槽位。`e2e.yml` 的 `deploy` 作业等该状态成功，缺失即失败，**不回落到 `business_test`**。
  - **应用绑定：** `withDatabase` 只在 `ACCEPTANCE_SCHEMA_MODE=disposable`、`TARGET_KIND=test`、`VERCEL_ENV=preview` 时，按 `VERCEL_GIT_COMMIT_SHA` 在 `pr_schemas` 里找 `ready` 的槽位，并断言实际 schema 等于结果；生产类目标与 `manual-test` 永不进入该模式。
  - **回收与并发：** PR 关闭（仅同仓库 PR）、被新提交取代或超过 6 小时（槽位上限 20 个）；定时作业每 2 小时回收过期槽位。已就绪的同提交槽位重跑时原样复用，不清空。每个槽位一把咨询锁：应用在每个事务里持共享锁，管理器清空或重建前持排他锁，所以回收会等在途请求，请求也不会跑在被改派的槽位上。槽位构建后灌入来自受信任检出的 `supabase/seed.sql`（同样过字面量校验）。
  - **隔离强度（已知限制）：** `test_web` 对所有槽位都有 USAGE，隔离靠 `search_path`，与现状里所有预览共用同一个 `test_web` 同级，不防恶意代码；数据只有合成数据。
- **夹具授权（应用层）：** 锁定的验收客户端经 cookie `acceptance_token` 携带**短时令牌**（Ed25519 签名，≤45 分钟，绑定部署提交号，模块范围 `*`）。**私钥** `ACCEPTANCE_SIGNING_KEY` 只放 GitHub **仓库 secret**（`browser` 作业没有绑定环境，读不到环境 secret；缺失且开启了 disposable 模式时铸造步骤直接失败，不会静默跳过），由 `e2e.yml` 的 `browser` 作业中**从 `main` 检出运行**的 `mint-acceptance-token.ts` 使用；**预览里只有公钥** `ACCEPTANCE_VERIFY_KEY`，预览中运行的 PR 代码能验证令牌，但无法签发。执行 PR 代码的步骤只拿到令牌，不拿私钥。令牌不进 Playwright 配置、trace 或报告（`scan-acceptance-output.mjs` 同样扫描）。应用侧 `authorizeFixture` 在非 `TARGET_KIND=test`、生产、**未开启 `ACCEPTANCE_SCHEMA_MODE=disposable`**、无公钥、令牌过期、提交号不符时一律 404，所以夹具写入不会落进共享的参照 schema。密钥对用 `tools/acceptance-token/keygen.mjs` 在维护者本机生成。已知限制：`e2e.yml` 由 `deployment_status` 触发，工作流文件取自被部署的提交，同仓库 PR 理论上可改写它来读取仓库 secret；这是现有 e2e 就有的信任缺口，未在本次解决。
- **夹具清理协议：** 板块的夹具端点先 `registerRun`（登记运行、所有者、到期），之后状态、控制、会话、清理都要出示同一登记；清理由板块先删自己的行，再调用 `purgeRun` 删除地基拥有的行（带 `acceptance_run` 的任务及其通知、同所有者的上传、登记本身），全部完成才返回 `204`，失败返回非 2xx 并保留回执，可重复。DELETE 权限只存在于槽位内（可信脚本逐表授予，仅限 system 角色的策略）；共享的 `business_test` 没有，所以在那里清理会明确失败。
- **任务运行器：** 带运行标记的任务，幂等键必须包含该运行 ID（幂等键全局唯一，否则第二个运行会拿到第一个运行的任务）。`jobs.ts` 可导出 `failureNotices`（任务类型 → 终态通知种类，默认 `job_failed`），重试耗尽和租约到期两条路径都用它；`runJobs(now, { types, acceptanceRun })` 只认领所列类型和该验收运行排队的任务，不带运行的调用不碰带标记的任务。
- **E3 演练：** "正式项目部署事件""测试 Preview 误接库""缺失部署 URL"三种都必须在写入前终止；两个 PR 并跑、其中一个在改了设置后被取消，另一个结果不变；一个普通 PR 预览里读不到 `manual-test` 的任何变量；`vercel env ls preview` 里没有未限定分支的第三方变量。G2 的只读 smoke（本期不做）将来要同时验证匿名与后台登录态都打不开 `/debug` 和上述四类入口。

### 6.4 可信验收证据

- 锁定 `e2e/support/required-tests.json`：每个板块的**稳定用例 ID、必跑视口（桌面 + 手机）、预期证据、允许的适配器模式**；`check-delivered.ts` 对**确切提交和部署**逐项验证"被收集、实际执行、通过"；空报告、缺视口、缺用例、结果来自另一个 SHA 均失败。
- 涉及金额、状态、权限、去重的用例必须断言**实际结果**（不能只断言页面文字）。
- `vitest` 在地基有测试后**去掉 `--passWithNoTests`**（相对手册 B.3 的偏离，记入 `stage0-report.md`）。
- **E3 补充演练：** 只翻开关；只留一个视口；故意破坏核心业务但保留页面文字；提交空报告。四种都应被拦住。

### 6.5 审查批准与合并授权（首个项目接受软关卡，你的决定）

- 现状事实：Cezar 与 worker 共用系统用户，机器账号有仓库 Write，`integration` 审批数为 0；图里的审查是软关卡，GitHub 不会拦"四项全绿但没经审查"的 PR。审查 agent 使用与写计划不同的模型家族（codex worker + claude reviewer）。
- 机器账号**永远不能合并 `main`**（影响范围只到 `integration`，你在 F2 验收后才合进 `main`）。E3 增加演练：**机器账号尝试合并 `main`、以及一个全绿但审查拒绝的 `integration` PR**，前者必须被拒；后者记录实际结果（软关卡下可能被合并，记入 `docs/field-notes.md`）。关闭使用同一 worker 凭据的备用合并通路。稳定后再评估把审查移到 GitHub Actions 并设为必过检查。

### 6.6 E2 安装顺序

1. **维护者安装（你）：** 审核确切提交后，把可信侧必需文件单独推到 `main`：`migrate.yml`、`guard.yml`、`.github/protected-paths.txt`、迁移依赖（手册 E2 动作 2）。
2. **地基验收：** 对地基 PR 的确切提交核对 `ci`、Vercel 预览、`/debug`、必备文件；**地基 PR 修改受保护路径是预期行为，`guard` 不作为地基 PR 的必过检查**，由你按 B.6 对确切提交放行。
3. **守卫生效重演：** 地基合入后，用普通板块 PR 重演 E3 的 C3、C5，证明 `guard` 在可信基线上生效。
- `stage0-report.md` 里有一张表：每个检查**首次何时出现、由谁触发、缺失时在哪一步终止**。

### 6.7 任务认领、配额与真实外呼

- **任务认领：** 数据库**原子认领**、带**过期租约**、唯一业务去重键；状态推进和通知入队同一事务；出站优先用供应商幂等能力，结果不明进入对账状态。
- **IG 每日上限：** 登记用事务同时保证草稿唯一和 **UTC 日**每日上限。
- **配额：** 对计费调用**原子预占额度**，失败和重试计入；真实上传签发、任务执行、通知也设**硬上限**（覆盖 Blob 上传与读取）。
- **真实外呼默认关闭**，由受保护的服务端入口检查当前模式、测试凭据与**目标白名单**（Telegram 固定收件目标；邮件只允许批准的测试地址）。
- **本阶段不做 G2**（真实资金、真实用户通知、扩大公开范围、主网都在范围外）；将来启用时每项单独授权并留逐项通过证据。
- **验收：** 双 worker、租约过期、发送成功但回执丢失、周任务重跑、当天两条草稿并发登记。

### 6.8 权限与行级权限（RLS）

- **三个数据库角色分离：** 迁移角色、应用运行时角色、体检角色。体检除"是否开启 RLS、有无全放开策略"外，还验应用连接的**实际角色、表所有权、`BYPASSRLS`、授权范围、`USING`/`WITH CHECK`**。
- **师傅可见范围（2026-11-30 维护者决定）：** 师傅与管理员权限相同，可见订单的全部字段（含支付金额和收货信息），可访问配置、线索、撤回页面；买家 A 看不到买家 B 的订单；游客只能凭令牌。将来雇佣不同的师傅时再恢复区分（需同时改本条、4.7 验收 1 和 3、锁定用例 `admin:order-data-visibility`、`admin:permissions-*`、`admin:shipping-audit` 与角色矩阵）。后台模块读写数据库时把师傅映射为管理员执行者，行级权限策略不需要为师傅另开。
- 连接串、Cookie 密钥、Blob 全权令牌只从受保护的 `server-only` 模块读取；构建后检查客户端产物和响应**均无这些值**。
- 验收用两名师傅、管理员、买家 A/B 和游客，**直接测 API 与媒体路由**。

### 6.9 上传、读取与撤回

- **上传意图：** 发令牌前先登记短期**上传意图**（路径、字节数、类型、所有者）；完成时核验对象与实际图片格式，再**原子**写入记录和任务；同一上传意图重复完成只登记一次；**其他访客的图片始终独立**（不做跨用户内容去重）。
- **演练：** 8～15 MB 直传、超限与伪装格式、传完后关闭浏览器、重复完成通知、大文件读取/导出；读取和导出用部署**实测支持**的流式路径，否则设大小上限。
- **撤回：** 原图、派生图（预览）、订单快照引用**同一个可撤回的访问状态**；每次读取重新授权；任务写结果前复核撤回状态；受控媒体路由用与即时撤回一致的缓存策略。验收：先取得旧 URL 和已登录会话，撤回后分别用买家、师傅、管理员读取，再让延迟任务完成，确认没有恢复访问；保留"待你确认删除"记录。**`PreviewSnapshot` 的内容不可变，访问状态独立可变。**

### 6.10 支付与订单一致性

- 建立"支付尝试 ↔ 订单"唯一关联，用稳定请求键创建支付；同一订单重试不得产生多笔有效沙箱支付；**事件去重**（`provider_event_id`）与**支付对象去重**分别建约束。
- 核验渠道对象、测试模式、订单、币种、金额后，**事件处置、订单状态更新、通知 outbox 同一事务提交**；中断后可恢复到等价结果。
- **草稿包：** "已导出"定义为服务端已生成**可重复获取的固定版本**；下载中断后可再拿到同一版本。

### 6.11 队列、检查与超时——对 D3 的验证项

模板已带四张工作流图（`.ai/cezar/workflows/`）和 `.ai/bin/*`（`smoke.sh`、`submit-modules.sh`、`wait-checks.sh`、`automerge.sh`、`wait-merged.sh`、`ci-red.sh`、`setup-worktree.sh`、`delivery.sh` 等）；台账 `~/cezar-state/<项目>/<批次>.json`、`reconcile` 状态与原因、重启恢复通知、总时限 12 小时都是模板自带的。**D3 不从零写，而是：**① 逐项核对这些文件与已装 Cezar 版本相符；② 跑 `smoke.sh` 冒烟（README 一行改动走完整链路）；③ 只对确实需要适配处改（例如 Neon），并说明理由。验证项：

- 每项**具名检查**的确切名称、发布 App、事件、SHA、合法终态、补发入口；失败按"内容失败 / 真实冲突 / 暂未出结果 / 发布失败"**分流**；平台排队和临时查询错误限次续查，**不重推**；独立 PR 在允许的基线策略下顺序合并。
- 报告、维护、普通板块 PR **各验一次**完整链路；至少排三个正确 PR，另模拟一次部署失败和一次状态漏发，验证后续任务能继续、超时有明确归因。
- 重启后先对账现存运行和 PR；**查不到的进入可见的"待对账"终态并释放槽位**，阻止同板块重复提交；每一态都有超时与终态；批次到限时列出仍活跃的运行与 PR，**阻止对同一板块开重叠返修**。
- 演练：接单响应丢失、等待 CI 时重启、权限交互无人响应、报告提交失败，验台账、草稿、通知三处结果。

### 6.12 验收固定输入

| 项 | 固定值 |
|---|---|
| 时钟 | 测试时钟入口，起点 `2026-01-05T00:00:00Z`（周一），时区 UTC |
| 汇率 | 6.7 元/美元（你定的固定汇率，测试配置同值） |
| 报价舍入 | 计算全程用整数分；最终金额四舍五入到分；`fx` 展示金额四舍五入到整数元 |
| 重量 | 方巾/围巾 0.2kg、T 恤 0.4kg、帆布袋 0.3kg；最小计费 0.5kg；国际订单的国内段 20 元/kg；`/cn` 订单每单固定 20 元（与重量无关）；国际段按区域示例单价 |
| 暂停接单 | 打开后新订单预计发货日 = 原值 + 7 天（固定增量，写入 `settings`） |
| 区域路由 | 用例固定 cookie、UA、`x-vercel-ip-country` 头、中转边缘头（正确密钥/错误密钥）：优先级 **手动 cookie > 可信边缘头 > 国家头（`CN`/`HK` → `cn`）> `/global`**；**爬虫 UA（无 cookie，不看国家头）→ `/global`**；每条验收输入明确不同 |
| 稻米金额 | 汇率 `rice_per_cny = 10`；稻米金额 = 人民币总额（分）× 10 ÷ 100，四舍五入到整数；DEMO 订单固定 10（12.1） |
| 预览耗时 | 单张 12 MB 图在测试适配器上 ≤ 10 秒（CI 超时 30 秒）；"几秒内"不再作为断言 |
| 视觉降级 | 用可控开关（`?fx=off` 在测试环境有效）+ 请求清单对照；"首屏新增 0 KB"改为"首屏 HTML 引用的脚本清单与关闭 `visual-fx` 时一致" |
| `/debug` 与业务记录 | 留言和支付用**脱敏记录编号**在 `/debug` 关联（编号可见，内容不可见） |
| 加密货币 | 全 Mock 链：夹具交易（足额、少付、多付、迟付、重复哈希、非白名单合约） |
| 模板 | 从干净副本运行，覆盖所有承诺可配置项（商家名、品类、价格、区域、卖点、运费表、文案） |
| 观感类 | 人工作品确认、真实沙箱耗时分别记录，不进自动断言 |

---

## 7. 外部服务、密钥落点与环境清单

### 7.1 密钥落点（附录 B.7 的四处）

> 本机 `.env.local` / 服务器环境文件（worker）/ Vercel 分支变量 / GitHub。**测试和生产各用独立项目**；生产项目到 G2 才建，由你亲手配置。worker 和 CI 默认走 Mock，所以第三方测试 key 只放本机和 Vercel 的 `manual-test` 分支变量，**自动预览一个都不放**。

| 服务 | 变量（示意） | 本机 | worker | 自动预览 | `manual-test` 分支 | GitHub |
|---|---|---|---|---|---|---|
| Neon 测试项目 | 应用角色连接串（pooled，仅服务端） | 有 | —（Mock worker 用本地 PostgreSQL） | 有（合成数据库，所有 Preview 分支） | 有 | — |
| Neon 迁移与体检 | 迁移角色连接串（direct）、只读体检角色连接串、项目标识 | — | — | — | — | 仅 Environment `db-admin`，限 `main` |
| Vercel Blob 测试 store（四个，各有独立令牌） | `BLOB_READ_WRITE_TOKEN` 一类（测试，仅服务端；变量名见清单 JSON） | 有 | — | **—**（创建 store 时只勾选需要的环境，否则令牌会被默认注入自动预览） | 有 | — |
| Vercel 放行密钥 | `VERCEL_AUTOMATION_BYPASS_SECRET` | — | — | — | — | 仓库级；另存中转机器环境文件（14） |
| GitHub 仓库变量 | `EXPECTED_DATABASE_HOST`、`MAINTAINER_GITHUB_LOGIN`、`REVIEWED_MIGRATION_SHA`、`TEST_VERCEL_*` 五个（I-18） | — | — | — | — | 仓库 Variables |
| Stripe 沙箱 | `sk_test_…`、**每个回调端点各自的** `whsec_…` | 有 | — | **—** | 有 | — |
| 加密货币（测试网） | 公共 RPC 地址（非机密）；一次性测试钱包（测试币，用于测试网自动退款） | 有 | — | **—** | 有 | — |
| Resend | API key（域名验证后） | 有 | — | **—** | 有 | — |
| Telegram 应用 bot | bot token、你的 chat id | 有 | — | **—** | 有 | — |
| 生图 / 审核 / LLM | API key（逐项由你放入才打开真实调用） | 有 | — | **—** | 有 | — |
| Semi OAuth | `SEMI_FRONTEND_URL`、`SEMI_ISSUER`、`SEMI_CLIENT_ID`、`SEMI_CLIENT_SECRET`、`SEMI_REDIRECT_URI` | 有 | — | **—** | 有 | — |
| 稻米（DEMO） | `RICE_API_BASE_URL`、`RICE_CHECKOUT_ORIGIN`、`RICE_POINT_ID`、`RICE_PAYMENT_KEY`、`RICE_RETURN_URL`、`RICE_PAYEE_ACCOUNT_ID`、`RICE_ASSET_KIND=demo` | 有 | — | **—** | 有 | — |
| 中转边缘密钥 | `EDGE_PROXY_SECRET`（变量名由地基定） | — | — | — | 有 | — |
| 任务路由共享密钥 | `JOBS_SHARED_SECRET` | 有 | — | 有 | 有 | — |
| Instagram | 首期不放令牌 | — | — | — | — | — |
| AWS 凭据（Route 53 与 acme.sh） | 只放中转机器的环境文件（`chmod 600`）；账号凭据只由你持有 | — | — | — | — | — |
| 主网私钥、助记词、生产密钥、`ALLOW_MAINNET`、`ALLOW_REAL_RICE` | **任何环境都不放** | — | — | — | — | — |

### 7.2 环境清单与专项说明

- **受保护的 `env.manifest.json`：** 按运行模式（`mock-worker`、`local-dev`、`preview`、`manual-test`、`production`）列必需项、可选项、**明确禁止项**、是否公开、资源标识。`.env.example`、`setup-worktree.sh`、D1 探针、部署校验**读同一份清单**。缺**可选服务**凭据时降级 Mock 仍能开工；缺**必需项**才启动失败；普通板块缺变量不改共享配置，只在决策文件记"需要地基变更"。每次新 worktree 或恢复运行校验配置版本并保留**不含值的回执**。`preview` 模式的"禁止项"列全部第三方凭据。**E3 演练：** 缺值、误接正式资源、轮换后旧副本失效、缺可选服务仍可 Mock。
- **Blob：** 每个 store 单列：名称、测试资源 ID、用途、访问级别、服务端令牌变量。`uploads`、`previews`、`samples-private` 为私有，`samples-public` 经我们自己的路由读取。`mock-worker` 与 GitHub 不持有存储高权限令牌。**自动预览没有 Blob 令牌**：自动验收里的上传用存储桩，真实大图直传是 `manual-test` 上的人工用例。
- **Stripe：** 分列服务端沙箱 key（`sk_test_…`）、**每个回调端点各自的签名 secret**（`whsec_…`，CLI 本地转发与 Dashboard 端点不同）；首期用托管 Checkout，不需要公开 key。
- **首位管理员绑定：** 你用 Semi 账号登录一次拿到稳定 `sub` 后，用一个受保护的一次性脚本把它写入 `profile_identities` 并在 `profiles` 置 `role='admin'`；撤销就是停用该条身份；登录后用 `/debug` 核对角色；测试站只允许你登记的身份登录。F1 期间后台登录走 Mock。Neon Auth（如启用）变量名以官方文档为准【待验证】，仅本机和 `manual-test`。
- **服务器（B.7）：** 机器账号令牌和 AI 工具登录在 `agent` 身份配置；Cezar 口令和**运维** Telegram（与应用的测试 bot 是两条不同链路）在服务配置；样板 HMAC 密钥放签名者和对应测试应用；`JOBS_SHARED_SECRET` 保护 `/api/jobs/run`；`CRON_SECRET` 本期不配，G2 前置项里再配并写明与手动入口的关系，记入 `stage0-report.md`。
- **`db-admin`：** 拆成测试库**迁移角色**、**只读体检角色**、测试资源标识三项，最小授权。

---

## 8. 标准档的专项检查（汇总）

| 类别 | 板块 | 追加检查 |
|---|---|---|
| 支付 | `payments` | 验签与重放；金额只来自服务端；事件与交易哈希唯一键；配置层拒绝主网；收款地址只来自受保护配置 |
| 真实资产 | `rice-points` | 金额、资产、状态、交易编号、收款钱包核对；`real` 无闸失败；`is_test` 订单不进制作 |
| 订单与买家数据 | `checkout` | 状态机转换表；令牌哈希与篡改；PII 不进日志 |
| 上传图 | `customize` | 无直链；令牌端点校验与限流；日志不含原图 |
| 后台权限 | `admin`、`content-library` | 角色矩阵；配置修改必审计；鉴权在服务端；Semi 登录各失败路径不建会话；样图状态机只有 `approved` 对外 |

**审查（3.2、3.2b 的正文存 `.ai/prompts/`）：** 审查 agent 使用与写计划不同的模型家族；地基用 3.2b，板块用 3.2。

---

## 9. 无人值守的默认值与降级（计划里没有需要你临时决定的事项）

| 可能卡住的点 | 默认处理 |
|---|---|
| 生图厂商还没选定 | `image-gen` 默认走 Mock（固定示例图）；真实调用要你把某家 key 放进 `manual-test`；开发前的 2～3 家对比和选择是**人工窗口项**，不阻塞夜间 |
| 运行时 LLM 没有 key | `llm` 走 Mock（固定示例文案）；文案功能只出草稿并标"待补卖点" |
| 可用卖点清单未补 | 文案只出草稿，状态为"待补卖点"，不可标记"可发布" |
| 西/阿语回译未确认 | 该区只发英文版；条目不可标记"可发布" |
| 价格、重量、国际段单价是示例值 | 页面一律标"示例价格"；测试入口可下单，真实收款启用条件未满足前不放开 |
| 国际段表里没有该国 | 不可结算，引导咨询 |
| 上传审核默认关闭 | 不阻塞；"不接收"的内容规则由人工在付款后 48 小时确认环节执行 |
| 上传图 HEIC 转不了 | 提示"请上传 JPEG 或 PNG"，不报错 |
| 预览效果未经你目检 | 继续跑样图下单路径，报告记"待验项" |
| 大陆经中转上传大图失败 | `/cn` 阶段 A 只开放"选择样图"，上传入口不显示（14.6） |
| 加密货币公共 RPC 不可用或测试币拿不到 | 自动验收不受影响（全 Mock 链）；真实测试网用例标"待验" |
| Stripe 沙箱真实联调、Vercel 受保护预览回调 | 夜间 CI 用本地签名的假事件；真实联调在人工窗口 |
| Semi / 稻米真实联调未做 | 自动验收用假 Semi / 假稻米；真实联调标"待验" |
| Telegram bot 没配置 | 通知写入 `notifications_outbox`，`/debug` 可见 |
| Resend 与域名未就绪 | 邮件走 Mock |
| Instagram 账号未建 | 草稿包下载 + 你手动登记，不依赖账号 |
| 调用配额超额 | 直接停止并通知，不自动续费 |
| 板块缺表或缺共享契约 | 按 0.6 搁置，写进决策文件"需要地基变更" |
| 3D 模型你没有 | 用 CC0 通用布料/毛巾模型做原型；`visual-fx` 失败不影响其他板块 |
| 域名未就绪 | 用 Vercel 自带域名；测试站 `noindex` |
| `admin` 的会话接入（4.7 验收 8、`admin:semi-session-rotation`） | 地基的 `adminIdentity()` 先认夹具会话 cookie `indigo_fixture_session`，再认 `indigo_session`，后者交给 `src/features/admin/index.ts` 导出的 `readAdminSession(token)` 查验（`admin` 自己的 `sessions` 表，轮换后旧会话立即失效，返回 null 即未登录）。`admin` 实现该函数并覆盖占位；假 Semi 留在 `admin` 自己的路径内，测试零外呼。**不需要等地基** |
| `admin` 读订单、师傅权限（4.7 验收 1） | 师傅与管理员权限相同（6.8），`admin` 以管理员执行者读取订单，不需要 `checkout` 提供按角色裁剪的读取入口；订单状态变更只调用 `transitionOrder()` |
| `admin` 夹具要用 `checkout`、`customize` 的买家路由（`admin:permissions-*`、`admin:withdraw-media`） | 已授权：`admin` 夹具用 `deriveRun(identity, "checkout")`、`deriveRun(identity, "customize")`（`src/lib/acceptance/derive.ts`）派生出各自的运行，用 `registerRun` 登记，再调用两个板块已导出的 `seedRun`、会话函数和 `cleanupRun`；`admin` 的清理要同时清理这两个派生运行。**只在 `admin` 自己的路径里写，不改 `checkout`、`customize` 的文件** |
| `admin` 的"已付未确认"提醒（`admin:paid-unconfirmed-alert`） | `checkout` 提供表 `order_signals` 和 `src/features/checkout/index.ts` 导出的 `recordOrderSignal(orderId, kind, since)`、`listOrderSignals(kind)`，只含订单编号、异常类型 `paid_unconfirmed` 和计时起点。`admin` 的 `alerts.scan` 只读该信号，超过 30 分钟生成一条脱敏通知（不含收件人、地址、手机号），`admin` 夹具构造异常订单时同样调用 `recordOrderSignal`。`payments` 查到渠道已付而本地未确认时也调用它。`admin` 不读支付明细表 |
| 稻米入口挂载（4.10、`rice-points:scope`、`rice-points:return-paid`、`rice-points:cn-only`） | `PaymentMethodsSlot` 接受可选属性 `extension`（已渲染的元素），显示在支付方式区域；支付页（`payments` 所有）把 `src/features/rice-points/index.ts` 导出的 `RiceMethod({ region, orderId })` 的渲染结果传给它，**没有订单时也渲染**（`/cn/pay` 不带订单也要有「用稻米购买」）。`RiceMethod` 在非 `/cn` 区域必须返回空。地基提供占位实现（返回空），`rice-points` 用自己的实现覆盖：按钮、退款确认勾选、支付按钮和对 `/api/rice/intents` 的调用都放在 `rice-points` 自己的目录，**不改 `payments`、`checkout` 的文件** |
| 稻米付款金额核对（12.1，`rice-points:return-paid`） | `transitionOrder({ payment, riceIntentAmount })`：稻米付款事件由 `rice-points` 在服务端核对后调用，`riceIntentAmount` 是它创建支付意图时记录的锁定积分；`checkout` 的状态机按该值核对付款金额，不再重读当前的 `settings.rice_demo_amount`（改设置只影响之后新建的意图）。不带该参数时沿用当前设置（兼容旧调用）。意图创建时的金额仍取自 `settings.rice_demo_amount`，缺省 10；意图必须把锁定金额存进自己的 `rice_intents` 表，付款核对用存下的值 |

---

## 10. 人工窗口项（你来做，夜间不阻塞）

1. 注册 Stripe（沙箱即用）；创建 Neon 测试项目和 Vercel Blob 测试 store；用 Semi 账号登录一次并绑定第一个管理员（7.2）。
2. 跑生图对比：同样 10 个提示词（含 meme 衍生类）在 2～3 家各出一轮，挑一家。
3. 目检 `customize` 的效果原型对照图集。
4. 向货代询国际段单价；向主办方确认稻米生产环境地址（阶段 B 前）；补卖点清单；向合作方问面料成分与洗护信息。
5. 真实 Stripe 回调联调、Telegram 实发、稻米 DEMO 完整流程、Semi 真实登录（均在 `manual-test` 预览上；用 `tools/vercel-env/sync.sh` 配分支变量）。**真实定时联调推迟到上线前（G2 前置项）。**
6. 大陆朋友经中转实测 `/cn`（14.6）。
7. GEO 工具试用一次（非必须）。
8. Instagram 创作者账号（非必须）。

---

## 11. 范围外（本阶段明确不做）

多商家平台；投流自动化；全自动 Instagram 发布及审核开关；AI 自动回复客户；包税；混合支付；任意商品定制；用户上传图进公共库；Instagram 之外的渠道；自动 meme 检索工作流；国内段与国际段精确运费 API；**真实稻米收款与真实发货（阶段 B）**；**加密货币主网与真实收款**（含云端密钥服务，见 `clarified-requirements.md` 第 14 节）；乡建身份登录；支付宝与微信支付；按国家自动默认繁体、简繁 `hreflang`、独立繁体路径；`llms.txt`；90 天自动到期（首期不做，撤回仍立即生效）；Stripe 稳定币支付；CryptoPay。

---

## 12. 稻米与国内渠道

> **来源与可信度：** 稻米与 Semi 的接入文档（`xjdao2025/integration` 仓库的 INDEX、point-payments、faucet-app-wallet、xjdao-oauth-login、`openapi.json`，以及测试站 `point-demo.xjdao.net` 未登录可见部分）都写明"按源码整理，未对线上环境核对"，仓库页面上看不到许可证；所以**行为以联调为准**，且**不搬运其 `demo/` 代码**，按接口自己写客户端。

### 12.1 稻米支付（`rice-points` 板块）

**阶段划分**

| 阶段 | 内容 | 条件 |
|---|---|---|
| **A（本期）** | 用 **DEMO 积分**让朋友内测稻米购买；订单标"**内测订单**"，**不通知师傅、不发货**；稻米按钮只在 `/cn`；国内下单、国内运费、国内地址手机号全部做好 | 在 `manual-test` 上用 DEMO 资产和测试收款应用联调；自动验收用假稻米接口（Mock） |
| **B（以后，本期范围外）** | 真实稻米 + 真实发货 | 满足 `plan-draft.md` 8.6 的"真实收款"启用条件，**并且**你亲手在 `manual-test` 之外的环境设置 `ALLOW_REAL_RICE=true`；任何自动环境、CI、worker、`preview` 一律不设；变量未设时 `RICE_ASSET_KIND=real` 的配置一律拒绝并抛错。生产环境的 API 与收银页地址文档没给，阶段 B 前向主办方确认 |

**接口形态（据文档）**
- 只有两个接口：`POST /v1/payment-intents`（商家服务端带 `Authorization: Bearer <应用凭据>`；`external_order_id` 用我们的订单号，1～255 字节；`amount` 为正整数字符串）、`GET /v1/payment-intents/{id}`。状态 `pending / succeeded / expired / canceled`，**没有退款、取消、回调、列表、按外部订单号查询，没有 `failed`**；订单 30 分钟过期；同单同金额重放返回同一笔，金额不同返回 409。
- 流程：创建 → 返回 `checkout_url` → 我们校验**收银页来源（`RICE_CHECKOUT_ORIGIN` 白名单）和路径 `/point-checkout/`** 后 **303 跳转** → 付款人在稻米收银页用自己的账号确认 → **付款后不会自动跳回，付款人要点"返回应用"**，回到登记的返回地址并附 `rice_order_id` → 服务端 `GET` 核对**订单号、外部订单号、积分资产 ID、金额、`succeeded` 状态、交易编号**；配置了收款钱包 ID 时，**在创建和查询两处都核对 `payee_account_id`**。全部通过才由 `transitionOrder()` 标 `paid`。
- 订单页和稻米等待页要提示"付款完成后，请点击稻米页面上的『返回应用』回到本站"；**后台对账更重要**（付款人可能不点）。

**因为没有回调：**
- **跳回时查询 + 后台定时对账**（`rice-points` 的 `jobs.ts`）；"并发的跳回、刷新、对账"只处理一次（`external_order_id` + 金额相同返回同一订单；金额不同按 409 `idempotency_conflict` 处理，我们用订单号加金额作稳定键）。`/rice/return` 不信任 URL 里的任何参数，也不持有凭据以外的状态。
- 超过 30 分钟仍是 `pending`/`expired` → 订单回到"待付款（稻米已过期）"，买家可重新发起一次新的稻米订单（新的 `external_order_id` 后缀）。
- **退款永远人工：** 你从收款钱包手动转回，系统只记退款标记；下单页对稻米路径**多一项必勾确认**："我了解稻米支付的订单退款由人工处理"。

**金额与汇率**
- `rice_per_cny = 10`（`settings`，你的决定：10 稻米 = 1 人民币）。真实资产（阶段 B）：稻米金额 = 订单人民币总额（分）× 10 ÷ 100，**四舍五入到整数稻米**；整数单位与最小单位是否另有缩放系数，待主办方确认【待验证】（配置项 `rice_unit_scale`，默认 1）。汇率改动写审计；下单时锁定 15 分钟报价，创建稻米订单后以稻米订单金额为准。
- **DEMO 模式（阶段 A）：订单用固定测试金额（配置项 `rice_demo_amount`，默认 10），不按价格折算**——DEMO 每个账号只能领一次 10 个，而价格折成稻米是几千个。

**账号与环境**
- 两个账号：**收款账号**（注册支付应用，必须已有该积分（DEMO）的、已启用的默认个人钱包）和**付款账号**（领 DEMO）；**付款人不能是收款账号**。测试次数受账号数量限制，自动验收不受影响。
- 注册入口（测试环境）：`https://xjdao.net/developer/payments`；返回地址是我们主域上的 `https://<域名>/rice/return`（HTTPS，14 节分流后落在应用上；分流就绪前的临时做法由 D1 选择并记录）。注册后得应用 ID、积分 ID、收款钱包 ID、密钥；**密钥不贴给任何人**，只放本机和 `manual-test` 分支变量。
- 变量（`env.manifest.json` 的 `manual-test` 模式）：`RICE_API_BASE_URL`、`RICE_CHECKOUT_ORIGIN`、`RICE_POINT_ID`、`RICE_PAYMENT_KEY`、`RICE_RETURN_URL`、`RICE_PAYEE_ACCOUNT_ID`、`RICE_ASSET_KIND`（`demo` | `real`）。自动预览和 worker 一个都不放，走 Mock。
- **表：** `rice_intents`（订单号、稻米订单 ID、状态、金额、过期时间、交易编号、最近核对时间）。
- **不用：** 稻米文档里的公开账本历史接口，**不得用于扣减或供应量统计**。

**自动验收（假稻米接口，不外呼）**
1. 建单 → 跳转收银页（Mock）→ 带 `rice_order_id` 跳回 → 服务端核对 → 订单 `paid`（内测订单）。
2. 重复跳回/刷新只处理一次。
3. 金额不符、资产 ID 不符、`payee_account_id` 不符、状态非 `succeeded`、缺交易编号、收银页来源或路径不符，均**不放行**。
4. 付款人关闭页面，由对账补成 `paid`。
5. 30 分钟过期后订单可重新发起。
6. 同一 `external_order_id` 金额相同返回同一订单，金额不同被拒。
7. `RICE_ASSET_KIND=real` 且无 `ALLOW_REAL_RICE` 时启动失败。
8. 稻米金额与汇率、取整的固定用例；DEMO 订单金额恒为 `rice_demo_amount`。
9. `/cn` 之外的区域没有任何稻米入口。

**人工实测（`manual-test`，DEMO 积分）：** 用 DEMO 测试账号真实走一遍：创建、收银页、付款、点"返回应用"、跳回核对；记录整数单位、过期行为、查询延迟，回写 `docs/field-notes.md`。

### 12.2 内测订单（阶段 A 的硬规则）
- 当稻米资产是 `demo`（或支付来自测试适配器、加密货币测试网）时，订单自动标 `is_test = true`，页面和订单页显示 **"Test order (not fulfilled)" / "内测订单：不会发货"**；**不进师傅的"制作"队列、不进异常提醒的真实通知、不计入业务统计**；后台有"内测订单"筛选。
- `is_test` 订单不得被改为 `in_production`（`transitionOrder()` 拒绝并写审计）；阶段 B 要发货的订单必须 `is_test = false`，且来自 `real` 资产、满足 12.1 的闸。

### 12.3 国内渠道（`/cn`，国内物流与国内发货版本要做）
- **覆盖（你的决定）：中国大陆 + 香港**。香港访客一律理解为中国，落 `/cn`（`country_region_map` 里 `CN`、`HK` → `cn`）；支持寄往香港，运费不变。澳门、台湾仍走原有英文区域流程。收货信息、运费、发货字段见 4.4。
- **价格：** `/cn` 价格档单独填人民币；没填默认 = 美元价 × 6.7（固定汇率）四舍五入取整；稻米价格由人民币价推出。
- **支付方式（`/cn`）：** 银行卡（Stripe 沙箱）、**"用稻米购买"按钮**、加密货币；**不做支付宝和微信支付**。
- **咨询：** 邮箱/留言表单；**不放微信**；不接自动回复。
- **简繁切换（你的决定）：** `/cn` 页头一个切换按钮（简体时显示"繁體"，繁体时显示"简体"）。默认简体，选择记在 cookie（和区域选择同类的功能性 cookie），**不另开路径**（测试站仍是同一个 `/cn` 页面，`noindex`）。界面语言键新增 `zh-Hant`，`<html lang>` 随之变化。繁体文案**不手写、不用大模型翻译**：地基提供构建期转换脚本，把各板块的 `zh` 消息文件用 `opencc-js`（MIT，选香港用语方案【待核实：包的许可证与版本】）机械转换成 `zh-Hant`，结果提交进仓库并带 CI 一致性检查（改了简体不重新转换会失败）。
- **访问：** 走香港托管中转（第 14 节）。Vercel 自带域名在大陆的稳定性是我听说的风险，**未核实**，所以中转是必需，不是可选。
- **国内合规（你的决定：不需要管）：** 用积分购买实物的相关规则、电商经营者登记与发票、定制商品退换规则、域名与备案——**不再作为 `/cn` 公开展示和收真实数据的启用条件**，我也不做任何判断；`W-09` 里只保留欧盟/英国隐私与 Cookie、Instagram 与目标地区对 AI 内容的披露要求。我没有核实香港节点是否涉及备案。

### 12.4 入口识别与客户端 IP（地基实现）
- **识别顺序（取第一个命中的）：**
  1. **用户手动选择**（页头"地区与语言"按钮写的 cookie）；
  2. **请求来自中转**：带正确的边缘密钥头（14.3）→ 视为大陆入口 → `/cn`；密钥错误或缺失时**完全忽略**该头；
  3. **Vercel 国家头**：`CN`、`HK` → `/cn`；其余国家按映射表到 `eu/us/latam/me`；
  4. 识别不出 → `/global`。
  **爬虫例外：** 爬虫 UA 且没有手动选择的 cookie 时，不看国家头，也不看中转头，一律 `/global`（保证搜索引擎看到的内容一致）；手动选择的 cookie 仍然优先于它。密钥错误或缺失的边缘头一律被完全忽略。
- **客户端 IP（用于限流和日志脱敏）：** 只有带正确边缘密钥头的请求才信任中转传来的真实客户端 IP 头；否则用平台提供的连接方 IP，避免伪造头绕过限流。
- **绝对地址一律用配置生成，不用请求里的 Host 或转发头：** Semi 的 `redirect_uri`、稻米的返回地址、邮件里的链接都取自环境配置（`SEMI_REDIRECT_URI`、`RICE_RETURN_URL` 等）。中转回源用的是 `.vercel.app` 的 Host，应用看到的 Host 不是买家看到的主域。
- 经中转后 Vercel 看到的国家是香港，所以边缘头必须先于国家头；用海外 DNS 解析器的大陆用户可能被分流判成海外，所以保留手动切换按钮。

### 12.5 后台登录：Semi（管理员、师傅），乡建身份登录彻底放弃
- **范围决定（你的决定）：** 后台只用 **Semi** 登录（Neon 作测试与兜底，F1 走 Mock）；乡建只接入**稻米支付**，**不做乡建身份登录**（不留适配器空壳、不加路由、不进验收、不再追问文档）。`AdminAuth` 接口保持通用即可。
- **适配器与多身份：** `AdminAuth` 接口由地基提供，`semi`/`neon`/`mock` 三个实现；`semi` 的实现放 `admin` 板块。同一个人可有多条登录身份：`profiles` 只存角色，身份放 `profile_identities`；**账号关联只能由你在后台手动添加，不按邮箱或手机号自动合并**（Semi 文档说明这些字段可能为空或未验证，自动合并有被冒用的风险）。登录页按已启用的适配器各显示一个按钮。
- **流程（据文档）：** 授权码 + PKCE S256 + 服务端 `client_secret`；`GET /auth/semi/start` 生成 `state` 与 PKCE 验证串，存服务端并绑定浏览器会话约 10 分钟 → `GET /auth/semi/callback`：先核对 `state`（属于本浏览器、未过期、未使用，原子消费，拒绝重复参数），再用表单 `grant_type=authorization_code` 换令牌（8 秒超时、不跟随重定向）→ 读 `GET /oauth/userinfo` 取 `sub` → 查 `(issuer, sub)` 对应的 `profile_identities` 行 → **轮换本地会话 ID，写我们自己的登录 Cookie**。
- **令牌：** 登录完成后**丢弃** Semi 令牌，只保留我们的会话（文档里 access token 有效期极长）；日志只记脱敏数据，密钥与令牌不进浏览器、重定向、日志。
- **名单：** 只有你登记过身份（`provider + sub`）的账号能进后台；未登记的登录成功也拒绝并写审计；撤销 = 停用该条身份；同一位师傅可同时登记 Semi 与 Neon 兜底身份。
- **`redirect_uri`** 必须与注册、授权、换令牌三处完全一致，使用主域上的回跳地址（14 节）；后台 `/admin` 也走主域（只有一个回调地址）。
- **自动验收：** 见 4.7 第 8 条（假 Semi）。**人工实测（`manual-test`）：** 管理员与一位师傅各用真实 Semi 账号登录一次。

### 12.6 已定决策一览

| 项 | 决定 |
|---|---|
| `/cn` 运费 | **每单一口价 20 元**（已确认），与重量无关，全国统一含香港；国际订单的国内段仍是 20 元/kg |
| 汇率 | 固定 6.7（全局，同时用于 `/cn` 人民币默认价与国际订单里国内段的折算） |
| 稻米汇率 | 10 稻米 = 1 人民币；DEMO 订单固定 10 |
| `/cn` 支付 | 银行卡（Stripe 沙箱）、稻米按钮、加密货币；不做支付宝/微信 |
| 手机号 | `/cn` 必填，对管理员和师傅可见（2026-11-30 决定），不进日志、诊断、通知 |
| 覆盖地区 | 中国大陆 + 香港；澳门、台湾走英文区域流程 |
| 国内访问 | 香港托管中转（第 14 节） |
| 咨询 | 邮箱/留言表单，不放微信 |
| 合规 | 国内部分不是启用条件 |
| 后台登录 | 仅 Semi（+ Neon 兜底）；乡建身份登录放弃 |

---

## 13. 加密货币支付流程与退款

> **背景：** 不用 CryptoPay（评估见 `docs/cryptopay-evaluation.md`，存档备查：它不能用于主网），不用 Stripe 稳定币，也不自写多链监听；改成"买家选方式 → 付款 → 提交交易哈希 → 我们只验证这一笔交易"。主网选项调研见 `docs/crypto-mainnet-options.md`（**仅供参考，未采用**）。**本期只做测试网；主网仍受 `ALLOW_MAINNET` 闸控制，由你亲手放开。** 依据：订单量很少、金额不同、接受实付金额带唯一尾数、金额对不上就退款、只放白名单。

### 13.1 资产白名单（配置，受保护）
- **本期（测试网）：** Sepolia 上的 USDC；比特币测试网（testnet3）的 BTC。**主网用哪条链、哪些资产，另行决定**，决定前主网链在配置里不存在。
- 白名单精确到**链 ID + 资产 + 合约地址**（BTC 无合约）。不在白名单的代币一律不识别、不退款（防假代币和粉尘攻击）。
- 收款地址放 `src/lib/crypto/addresses.ts`（`^src/lib/` 受保护，由地基交付）：**不能经管理后台修改，改地址必须走 PR 并由你批准**；e2e 断言页面显示的地址等于配置。

### 13.2 买家流程
1. 买家在 `PaymentMethodsSlot` 选"加密货币"，**先选链和资产（白名单内）**，再选**付款方式：链上钱包转账 / 交易所转账**。
2. **退款地址：** 选"交易所转账"必须手动填（交易所的来源地址通常是公用热钱包，退回去不会入买家的账）；选"链上钱包转账"时，**以太坊系和 Solana 默认使用付款地址，买家须勾选确认；比特币一律要填**（一笔交易可能有多个输入地址和找零）。按链校验地址格式和校验位，**要求填两次**，并提示"填错无法找回"。退款地址按个人数据处理，不进日志、`/debug`、通知。
3. **选好、填好之后才显示付款信息**，同时开始报价锁定计时：链、资产、收款地址、二维码、**应付金额（含唯一尾数）**、有效期倒计时、"只能用该链""金额必须完全一致""付错链或错币不退"。
4. 买家付款后**提交交易哈希**；`chain-verifier` 只验证这一笔交易，通过则订单标 `paid`（测试网订单按 12.2 标 `is_test`）。

### 13.3 金额与尾数
- 按下单时汇率换算币量，加**唯一尾数**区分订单。尾数**按资产折算为不超过配置上限的法币价值**（默认 0.5 美元），不是一律"小数点后四位"（BTC、ETH 的四位对应法币金额很大）。页面写明实付与报价的差额。
- 同一（链、资产、地址、金额）在订单有效期**加缓冲期内不复用**（默认缓冲 7 天，配置）。**比较链上区块时间与报价窗口**，窗口外的付款不自动记到任何订单。

### 13.4 验证规则（`chain-verifier`）
全部满足才算已付款：链 ID 与白名单一致；收款地址等于该订单报价的地址；代币合约在白名单；金额 **≥** 应付；确认数达到该链配置；区块时间在报价窗口内；**交易哈希在 `crypto_submissions` 里唯一**（同一哈希只能用一次）。任何一条不满足，不标 `paid`。

### 13.5 退款规则（你的决定）
- **退款：** 金额对不上（少付或多付）、迟付、重复付、对不上订单，且资产在白名单内。链上手续费从退款额里扣，下单页提前说明。
- **不退（页面提前告知）：** 付错链、付错币、非白名单代币、粉尘攻击。
- **审批：** 管理员在 `/admin/payments` 点"批准"，生成**退款待办**（收款地址取买家填的、币种、金额）。
  - **主网：服务器不持有私钥。** 待办状态"待签名"，你在硬件钱包或冷钱包里手动签名，把交易哈希填回，才变"已退款"。
  - **测试网：** 可用放在 `manual-test` 的**测试私钥**自动退款。
- 首期订单的"退款"本来就只记录标记；真实链上退款只发生在测试网。

### 13.6 密钥策略
服务器和任何自动环境**不放主网私钥或助记词**（B.7 与"生产密钥和不可逆操作永远由你亲手做"的红线不变）。以后订单多了，先用多签过渡；**云端密钥服务或托管签名服务已列入未来开发方向（`clarified-requirements.md` 第 14 节）**，先做威胁评估，本期不做。

### 13.7 表与路径
`payments` 板块自带迁移，创建 `crypto_assets`（白名单）、`crypto_quotes`（订单、链、资产、金额、尾数、地址、退款方式与退款地址、有效期、状态）、`crypto_submissions`（`tx_hash` 唯一）、`crypto_refunds`（待签名/已退款、交易哈希、批准人）。用户页在 `src/app/[region]/pay/**`，审批页在 `src/app/admin/payments/**`。**地基提供适配器接口 `chain-verifier`**（mock 返回夹具交易；真实实现在 `src/features/payments/adapters/` 用公共 RPC 的 `fetch` 查单笔交易，不装 SDK）。

### 13.8 验收（自动，全 Mock 链）
1. 选"加密货币"：先看到链/资产选择和付款方式选择，**选完之前看不到任何地址**。
2. 选"交易所转账"：不填退款地址不能继续；格式错误被拒；两次填写不一致被拒。比特币选"链上钱包转账"也必须填。
3. 选好后显示：收款地址、二维码、含尾数的应付金额、倒计时、"只能用该链"等提示；页面地址等于受保护配置。
4. 提交交易哈希（Mock 夹具）：金额足够、合约在白名单、时间在窗口内 → 订单 `paid`（内测订单）。
5. 金额不足或超出 → 不标 `paid`，生成退款待办。
6. 同一交易哈希再提交一次 → 被拒。
7. 非白名单合约或代币 → 拒绝，**不生成退款待办**，显示"不支持"。
8. 报价窗口外的付款 → 不记到任何订单，进"待处理"，可生成退款待办。
9. 管理员点"批准"→ 状态"待签名"，显示收款地址和金额；填回交易哈希 → "已退款"；测试网模式可自动完成。
10. 试图经管理后台修改收款地址 → 被拒。
11. 配置里出现主网链 → 启动或保存被拒（未设 `ALLOW_MAINNET`）。

### 13.9 仍标【待验证】
测试币能否顺利获取；公共 RPC 的可用性与限流；`chain-verifier` 对 Sepolia USDC 和比特币测试网交易的实际查询行为（人工用例，不阻塞自动验收）。

---

## 14. 香港托管中转与 DNS 分流（`/cn` 的国内访问入口）

> 复刻你上一个项目跑通的做法（Route 53 地理路由 + 香港中转 + 两张证书）。中转是**基础设施**，不是应用板块：你买机器，D1 会话用专用 SSH 密钥配置，worker 不登录它，机器上不放任何应用密钥。**我没有核实香港节点的规格、价格和是否涉及备案。** 应用侧只负责 12.4 的识别规则与边缘密钥头校验。

### 14.1 域名与 DNS
- 域名买在 Vercel；DNS 迁到 **Route 53**（**先在 Route 53 建好全部记录，再改 Vercel 里的域名服务器**）。
- 在**主域（apex）**上用 Route 53 **地理路由**：**CN → 香港中转；其他地区（含香港）→ Vercel**；必须有 **Default** 记录指向 Vercel。**CN 记录配健康检查，失败回落 Vercel**（每台机器单独检查并开 SNI；中转每分钟自检回源，连续失败 3 次让健康检查返回 503）。主域不能用 CNAME，用 A 记录，**具体地址以 Vercel 域名设置页给的为准**。
- 子域分工：`manual.<域名>` 指向 `manual-test` 部署（调试用，不分流）；Stripe 回调来自境外，走 Default 记录直达 Vercel，预览站有部署保护，回调要带放行参数。
- AWS 账号（MFA、账单告警）由你创建，凭据只由你持有，不放 Cezar 服务器、不进仓库。

### 14.2 证书
- 两张证书：Vercel 自管官网证书；中转 nginx 用 Let's Encrypt，**acme.sh 走 DNS-01（`dns_aws`）续期，成功后 reload nginx**。
- IAM 权限与上个项目保持一致（acme.sh 官方最小策略）；你已知这仍允许在整个托管区改记录，**接受此风险**，不加固。

### 14.3 回源与边缘头
- **回源 HTTPS 强制：** 校验证书、带 SNI、固定 Host；**上游用 Vercel 分支的 `.vercel.app` 别名，不要用主域本身**；超时连接 5 秒、读取 60 秒。
- **边缘密钥头：** 中转带 32 字节随机密钥头和真实客户端 IP 头（头名为通用名，由地基在 `env.manifest.json` 里定；`manual-test` 占位应用里的 `x-edge-secret`/`EDGE_PROXY_SECRET` 是**临时名字**），应用的中间件校验后标记来源（12.4）；密钥只放中转环境变量与 Vercel 变量。
- **预览受部署保护：** **回源时注入部署保护放行头**，放行密钥只存中转环境变量（项目级密钥，中转被攻破时可读本项目任意预览；阶段 A 只有合成与 DEMO 数据，接受；阶段 B 前必须重新评估）。

### 14.4 缓存与信任边界
- 我们是动态电商站：中转**不缓存动态内容**（订单、手机号、地址、上传图、撤回/下架的媒体路由）；阶段 A 最多缓存带哈希的 `_next/static`；边缘密钥头覆盖所有动态路径；尊重源站 `Cache-Control`。
- 中转终止 TLS，能看到全部明文：只做**不落盘的反向代理**；访问日志保留 7 天、不记请求体和查询参数；防火墙只放行 443 和 D1 的 SSH 来源；香港机器 Debian、按流量计费；设云账号预算告警。

### 14.5 配置方式
- 你买机器并放入公钥；D1 会话用**专用 SSH 密钥**直接配置（这把密钥只用于中转，不与 Cezar 服务器、worker 共用，可撤销，私钥内容不进仓库、日志、对话）。
- **所有机密由你直接放到服务器上**（`chmod 600` 的环境文件）：acme.sh 的 AWS 凭据、边缘密钥、放行密钥。D1 只引用文件路径，不看值。
- 配置动作记录（做了什么、改了哪些文件，**不含密钥值**）；配完向你确认是否撤销或轮换 SSH 密钥。无密钥的 nginx 配置模板与 `docs/relay.md` 由 D1 的 PR 提交，**地基不另写**。

### 14.6 验证与降级
- **验证（人工，W-13/W-07）：** 大陆朋友经主域打开 `/cn`；海外直连 Vercel 正常；完成定制预览、国内下单页、稻米跳转与跳回、管理员/师傅 Semi 登录；**8～12 MB 上传是否成功**；记录能否打开、速度。
- **大图上传在大陆是否可达是未知数【待验证】：** 浏览器直传 Vercel Blob 走 Blob 自己的域名，不经中转，可能在大陆不稳定。**默认降级：** 实测失败则 `/cn` 阶段 A 只开放"选择样图"，上传入口不显示（不报错），等找到可行通道再开。
- **风险提示（我的理解，未核实）：** 地理判断不是百分之百准；测试站会出现在主域上，**`noindex` 必须保持**，上线（G2）前再切生产；价格与成本没查。

---

## 附录 A. 旧章节号 → 新章节号

> 第 4 版及更早的 `plan.md` 用"正文 + 补丁章节"。别的文档里写旧编号时，按下表查。

| 旧编号 | 内容 | 新编号 |
|---|---|---|
| 0.1、0.2 | 档位、技术栈与偏离 | 0.1、0.2 |
| 0.3 | 批次与迁移任务（已取消） | 0.3、1 |
| 0.4、0.5、0.6 | 并行与分支、自动检查、无人值守底线 | 0.4、0.5、0.6 |
| 1 | 板块总览与批次 | 1（批次取消） |
| 2.1～2.5 | 地基产出、谁装、表、`/debug`、样板 | 2.1～2.5 |
| 3 | 共享契约与订单状态 | 3 |
| 4.1～4.11 | 各板块 | 4.1～4.11（`4.12` 迁移任务取消，表归属见 6.2） |
| 5 | 界面名称表 | 5（含原 14.8、15.10.9） |
| 6 | 外部回调、上传 | 6.1 |
| 7 | 密钥落点 | 7.1、7.2（含原 12.7） |
| 8、9、10、11 | 专项检查、默认值、人工窗口、范围外 | 8、9、10、11 |
| 12.1、12.9 | 迁移交接、表字段 | 6.2（取消中央迁移任务） |
| 12.2 | E2 安装顺序 | 6.6 |
| 12.3 | 写入型测试的环境门禁 | 6.3 |
| 12.4 | 自动验收与真实沙箱隔离 | 6.3 |
| 12.5 | 可信验收证据 | 6.4 |
| 12.6 | 审查批准与合并授权 | 6.5 |
| 12.7 | 密钥与环境清单 | 7.2 |
| 12.8 | 接线表 | 2.8 |
| 12.10 | `modules.json` 语义 | 1、2.7（多余字段取消） |
| 12.11 | 地基自带运行工具 | 2.9 |
| 12.12 | 队列、检查与超时 | 6.11 |
| 12.13 | 权限与 RLS | 6.8 |
| 12.14 | 上传、读取与撤回 | 6.9 |
| 12.15 | 支付、订单一致性 | 6.10 |
| 12.16 | 任务认领、配额与外呼 | 6.7 |
| 12.17 | 验收固定输入 | 6.12 |
| 12.18 | 评审处理结果 | 已并入各节；原始评审见 `plan-review.md` |
| 13 | 3 个决定（D-A/D-B/D-C） | 6.3、6.5、1 |
| 14.1～14.3 | 稻米阶段、支付、内测订单 | 12.1、12.2 |
| 14.4 | 国内渠道 | 4.4、12.3 |
| 14.5、14.11 | 后台登录 Semi、乡建 | 12.5 |
| 14.6、14.7、14.10、14.12 | 影响一览、8 项默认、答复记录 | 已并入各节；12.6 |
| 14.9 | 腾讯云香港中转 | 14 |
| 15.1～15.4、15.6 | 模板对账、迁移、`modules.json`、受保护路径 | 0.3、1、2.7、6.2 |
| 15.5 | Neon 适配 | 2.6 |
| 15.7 | D3 的影响 | 6.11 |
| 15.8 | 其他 | 1、2.6 |
| 15.9 | 不采用 CryptoPay | 13（开头） |
| 15.10.1～15.10.9 | 加密货币流程 | 13.1～13.9 |

