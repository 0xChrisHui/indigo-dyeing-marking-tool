# plan.md：最终开发计划（C3 动作 1）

> **依据：** `docs/clarified-requirements.md`（含"C2 阶段变更"附录，冲突时以附录为准）、`docs/plan-draft.md` 第 3 版（已按方向评审改过）、`docs/direction-review.md`、`docs/config-values.md`、`docs/workflow-manual.md`（附录 B 与第 3 节为护栏规格）。
> **状态：** 第 2 版。已处理细节评审（`docs/plan-review.md`，27 条），处理结果见第 12 节；第 13 节的 3 题已回答（见 13.1）。**第 14 节（稻米与国内渠道）是第 3 版变更，冲突时以第 14 节为准**；`docs/modules.json` 已按其重新生成。**第 12 节的规则与前文冲突时，以第 12 节为准。**
> **读者：** 干活的 AI、审查的 AI、你。运行期间无人在场，所以**计划里没有需要你临时决定的事项**：凡信息不全的地方，第 9 节给出了"默认值与降级"。
> **本仓库公开：** 文中不含个人账户、域名、联系方式。需要时写 `[占位]`。
> **标注：** 【待验证】= 未实跑，以实测为准；【待核实】= 需要你向第三方或官方确认；"示例值"= 占位数字。

---

## 0. 全局约定

### 0.1 档位与范围
- **开发档位：标准档（你已确认）。** 附录 B 全套护栏；对"支付、订单与买家数据、上传图、后台权限"四类板块追加专项检查（第 8 节）。真实收款前升高保障（升档与启用条件见 `plan-draft.md` 8.3、8.6，C4 之后随接入清单带入）。
- **第一阶段全部是测试/沙箱：** Stripe 沙箱、加密货币只做测试网地址演示（**首期无主网入口**）、稻米走阶段 A（DEMO 积分内测，见第 14 节）、Instagram 只出"草稿包 + 你手动发布"、邮件走 Mock、运费走公式。
- **每个板块的验收分三类记录：** 自动验收（Mock，夜间 CI）、沙箱实测（你在人工窗口）、人工确认（样图目检、回译确认、卖点批准）。缺后两类只算"待验"，不算失败。

### 0.2 技术栈与偏离
- Next.js（App Router）+ TypeScript（`strict`、`noUncheckedIndexedAccess`）+ Tailwind + shadcn/ui + next-intl；pnpm。
- **Neon Postgres + Neon Auth（Managed Better Auth）+ Vercel Blob（私有）**，部署 Vercel Pro。
- **相对手册的偏离（记入 `docs/stage0-report.md`）：** ① Supabase → Neon + Neon Auth + Vercel Blob；② `db-advisors.yml` 改为自写检查（所有表是否开启行级权限、有无全放开策略），用 `db-admin` 里的测试库连接串；③ 目录 `supabase/` → `db/`，受保护路径同步为 `^db/`；④ `migrate.yml` 改为对 Neon 测试库执行 `db/migrations/` 的追加迁移，触发方式不变；⑤ 角色用自建 `profiles` 表，不用 Neon Auth 里用户可编辑的 role 字段；⑥ B.7 补充应用运行时第三方 key 的落点（第 7 节）。
- 所有数据库访问只在服务端，**不使用 Neon Data API**；行级权限默认开启，作为第二道防线。

### 0.3 批次 = 波次，迁移任务
- 一个批次对应一个波次。批次之间你做 F2 验收、合并迁移 PR、触发 `migrate.yml`，再启动下一批。
- 迁移任务（`schema-m1`、`schema-m2`、`schema-m3`）是单线程的"受保护路径变更"任务：只改 `db/**`、`src/lib/database.types.ts`、`src/lib/contracts/**`、`e2e/fixtures/**`；PR **由你核对确切提交后合入并触发 `migrate.yml`**，不进夜间自动合并。板块不得自己加表，缺表写进决策文件的"需要地基变更"。
- 各板块在隔离的测试分支/本地 PostgreSQL 先验证迁移（`migrate.yml` 的本地复验步骤已覆盖）。

### 0.4 并行与分支
- 并行不超过 3 条线。板块分支 `module/<板块ID>`，返修 `fix/<板块ID>-<序号>`，总报告 `report/<日期>`；PR 统一提到 `integration`；合入 `integration` 用 squash，合入 `main` 用 merge commit；不 rebase、不强推。
- PR 上跑 `verify`（含 typecheck）、`guard`、`e2e`（板块 PR 跑锁定验收 + 本板块用例）和 Vercel 部署；每次合入 `integration` 后，对该提交的预览跑**全量** e2e（附录 B.5）。

### 0.5 每个任务的自动检查（统一写进任务卡）
- **worker 本地：** `pnpm verify`（= `pnpm typecheck && pnpm lint && pnpm test`）全绿；`pnpm secrets` 无命中；只把 `e2e/acceptance/delivered/<板块ID>.json` 改为 `true`，且本板块验收测试实际通过。
- **CI（只由 CI 跑）：** `ci`（`pnpm install --frozen-lockfile`、`pnpm verify`、`pnpm secrets`）、`guard`、`e2e`、Vercel 部署。`db-advisors` 在迁移 PR 后由你手动或定时触发。
- **测试分层：** **自动测试与 CI 默认全部走本地 Mock/沙箱桩**，不在高频自动重试中真实调用付费或限流的外部服务；真实调用只发生在你的人工窗口（沙箱实测）。
- **前端自动检查只做三类：** 基础可用（无未捕获页面错误）、对比度（axe：wcag2a、wcag2aa 无 `serious`/`critical`）、移动端防溢出（`scrollWidth <= innerWidth`，桌面 1440×900 与手机 390×844 各跑一遍）。整页截图只放进报告供你目检，**严禁像素级截图死对比**。
- **板块交付 PR 描述四节：** 完成内容、决策、需要地基变更、卡点（无则写"无"）。

### 0.6 无人值守的底线（写进 `AGENTS.md`）
- 熔断：`verify` 失败、CI 红、审查要求修改、合基线冲突合计最多修 3 次，再失败就搁置并通知。
- "必须你"：开通、升级、充值、超预算；真实资金、主网、任何生产操作；删数据或破坏性迁移；给真实用户发消息、公开内容、放宽数据可见范围；新外部账号、密钥、权限；改守卫、CI、规则集、审查标准；推翻你已确认的答案。遇到就搁置并通知，无关板块继续。
- 本项目额外三条（地基写进 `AGENTS.md`）：① 样图生成提示词必须先过禁用词检查；② 任何 meme 原图和存档数据不得进入受 Git 跟踪的路径；③ 任何"删除数据"的任务只标记、不执行。

---

## 1. 板块总览与顺序

| 批次 | 板块 ID | 名称 | 依赖 | 需求优先级 | 备注 |
|---|---|---|---|---|---|
| 0 | `foundation` | 板块 0：地基 | — | — | 单线程，分支 `stage-0`，你合入 `main` |
| 0.5 | `schema-m1` | 迁移任务一 | foundation | — | 你核对合入并触发 `migrate.yml` |
| 1 | `storefront` | 独立站外壳与商品页 | schema-m1 | ① | |
| 1 | `customize` | 图案定制与预览 | schema-m1 | ① | |
| 1 | `content-library` | 样图库、文案库与 meme 存档工具 | schema-m1 | ③ | |
| 1.5 | `schema-m2` | 迁移任务二 | 批次 1 全部 | — | 同上 |
| 2 | `checkout` | 下单、订单与运费 | schema-m2、storefront、customize | ① | 订单状态机唯一业主 |
| 2 | `ig-drafts` | Instagram 草稿包与登记 | schema-m2、content-library | ⑤（前移） | |
| 2.5 | `schema-m3` | 迁移任务三 | 批次 2 全部 | — | 同上 |
| 3 | `payments` | 支付 | schema-m3、checkout | ② | |
| 3 | `admin` | 商家后台与异常提醒 | schema-m3、checkout | ④ | |
| 3 | `seo-geo` | SEO/GEO 基础与说明页 | storefront、content-library | ⑥ | |
| 4 | `visual-fx` | 视觉增强效果 | storefront | ⑦ | 最后优先级，失败不影响其他 |
| b4 | `rice-points` | 稻米积分（阶段 A：DEMO 内测，仅 `/cn`） | schema-m3、payments | 稻米 | **已解除悬置**（第 14 节）；可跳过 |
| 末 | `template-final` | 可复用模板 | 本期实际交付的全部板块 | 需求 12.3 | 单线程整理轮；**不等 `rice-points`** |

- 依赖含义（手册 3.5.3）：有依赖的板块要等上游 PR 合入，且含上游合并提交的 `integration` 版本全量 e2e 通过才开工。
- `storefront` 和 `customize` 只依赖地基：它们消费的"样图读取契约"由地基提供固定样本（3.8），不需要等 `content-library`。

---

## 2. 板块 0（地基）

> 分支 `stage-0`，单线程，`foundation-delivery`，审查用 3.2b。AI 只做 B.1～B.7，不做 B.8。**不提问**：没写到的选择，选最简单、可逆的标准做法，记入 `docs/stage0-report.md` 的"偏差与决定"。首个项目把 `.github/` 下新增文件放进 `stage0/github/`，不直接推工作流文件。

### 2.1 产出清单

| # | 产出 | 说明 |
|---|---|---|
| 1 | 项目骨架 | Next.js + TS + Tailwind + shadcn/ui；`packageManager` 锁 pnpm；`.gitattributes` 为 `* text=auto eol=lf`；B.3 的 scripts |
| 2 | **核心依赖一次预装**（板块不得擅自加） | `next-intl`、`opencc-js`（仅构建期，简繁转换）、`zod`、Neon Postgres 驱动与 Neon Auth 客户端（包名以 Neon 官方文档为准【待验证】）、`@vercel/blob`、`stripe` 官方 SDK、`sharp`、`three`、`@google/model-viewer`、`@playwright/test`、`@axe-core/playwright`、`vitest`、`secretlint`、B.3 的 ESLint 插件。PayPal、Telegram、Resend、Instagram、CryptoPay 回调一律用 `fetch`，不装 SDK |
| 3 | 目录与插座 | 按 B.2；每个板块在 `src/features/<板块ID>/` 下预建占位入口 |
| 4 | 外壳与区域路由 | 根布局、导航、404/错误页、Provider；`/[region]/…`（`eu`、`us`、`latam`、`me`、`cn`、`global`）；国家→区域映射表；区域/语言 cookie；`<html dir>`；爬虫（无 cookie）落 `global`；消息文件加载器（各板块在 `src/features/<id>/messages/{en,es,ar,zh}.json` 放自己的命名空间） |
| 5 | **插座（slots）** | `HeroFxSlot`、`PaymentMethodsSlot`、`ProductViewerSlot`、`ConsultEntrySlot`、`AdminHomeBlocksSlot`；地基各放占位实现，上层引用插座 |
| 6 | 设计变量与保底 `DESIGN.md` | `globals.css` 的 `@theme` 清空默认色板与字体，只留语义变量（含 `--font-heading`）与中性色值，`@theme inline` 映射；`DESIGN.md` ≤ 40 行（3.8 模板）；首页放一张贴合主题的大图（缺图用 `prompts/P-hero-image.md`）；样式一律用逻辑属性 |
| 7 | 共享契约 | `src/lib/contracts/`（zod，受保护），第 3 节的全部契约 |
| 8 | 数据库 | 公共契约 + **最小业务表**（见 2.3）+ 行级权限默认开启 + 类型文件；迁移在 `db/migrations/`，样本 `db/seed.sql`，示例数据 `e2e/fixtures/`（**全部标"示例"**） |
| 9 | 存储 | Vercel Blob store 定义：`uploads`（私有）、`previews`（私有）、`samples-private`、`samples-public`（经我们自己的路由读取，不使用公开直链） |
| 10 | 适配器与安全闸 | `src/lib/adapters/`：`payments-intl`、`payments-crypto`、`rice-points`、`image-gen`、`moderation`、`email`、`notify`、`instagram`、`geo`、`llm`；每个有接口 + `mock`；除 `rice-points` 外再加 `sandbox` 骨架；真实/沙箱实现由对应板块放在 `src/features/<板块ID>/adapters/`，由地基选择逻辑按环境变量动态加载；`ALLOW_MAINNET` 闸原样实现，**所有环境不设**；**首期不存在主网实现**（`payments-crypto` 只接受测试网地址配置，主网配置一律拒绝并抛错） |
| 11 | 调用配额 | 每个会产生费用的适配器（`image-gen`、`llm`、`moderation`、`instagram`）调用前先检查配额表（月度调用/金额上限，**重试也计入**），超额直接停止并通知，不自动续费；上限放 `settings`，默认值宽松但有限 |
| 12 | 任务系统 | `tasks` 表与 `/api/jobs/run`（共享密钥、限流、幂等、一次取少量到期任务、最多重试 3 次后置 `failed` 并通知）；**测试时钟入口**（仅非生产，可传"当前时间"推进到期任务）；Vercel Cron 兜底扫描 |
| 13 | 限流 | 对外开放的表单和接口（留言、上传令牌、预览、查单）用 `rate_limits` 表做按 IP 哈希的基本限流 + zod 输入校验 |
| 14 | `/debug` | 见 2.4 |
| 15 | `.env.example` 与启动校验 | 列全部变量、每个一行说明、不填值；缺必需变量启动即报错；`.ai/bin/setup-worktree.sh`（从本机指定环境文件或服务器 `~/secrets/<项目名>.env.local` 复制，不建软链） |
| 16 | `AGENTS.md` | 根目录，≤ 65 行，按 3.1 模板，另加 0.6 的三条项目规则；兼容文件 `CLAUDE.md`、`GEMINI.md` 只写"读 `AGENTS.md`"；做 `/me` 页面前读 `docs/rtl/`（这一行放进 `AGENTS.md`） |
| 17 | 检查与护栏 | `pnpm verify`、ESLint 零豁免（B.3 表）、`secretlint`、`.github/protected-paths.txt`（B.2 清单，`supabase/` 换为 `db/`，并追加：`^src/lib/adapters/`、`^src/lib/contracts/`、`^src/lib/slots/`、`^src/app/\[region\]/layout\.tsx$`、`^src/app/admin/layout\.tsx$`、区域路由与国家映射文件、`^e2e/fixtures/`、适配器选择逻辑与 `ALLOW_MAINNET` 闸的文件名） |
| 18 | 锁定的验收测试与板块开关 | 为本计划每个板块建 `e2e/acceptance/delivered/<id>.json`（初始 `{"delivered": false}`，`rice-points` 保持 false）；**把第 5 节"界面名称表"锁进 `e2e/support/labels.ts`，并按各板块验收步骤写好锁定的 spec**；公共断言（无页面错误、无横向溢出含 `/me`、axe、整页截图进报告）；开关核对脚本 `e2e/support/check-delivered.ts` |
| 19 | CI 工作流（暂存） | `ci`、`guard`、`e2e`、`e2e-status`、`db-advisors`（改版）、`migrate`（改版）、`integration-merged`、`migrate-integration`、`prod-readonly`；全部放在 `stage0/github/`，由你在 E2 移到位（安装顺序见 12.2） |
| 20 | `docs/stage0-report.md` | 做了什么、偏差与决定、**你要在 GitHub / Neon / Vercel 上点哪里的分步说明**、E3 演练哪些已自测哪些待人工 |
| 21 | **三条最小真实链路样板** | 见 2.5 |
| 22 | `docs/modules/rice-points.md` 的占位位置 | 目录与说明文件骨架（内容由 `rice-points` 板块写） |

### 2.2 "谁来装、怎么证明装好了"

| 护栏（附录 B） | 谁来装 | 怎么证明（对应步骤） |
|---|---|---|
| 受保护路径清单与 `guard.yml`（`pull_request_target`） | 地基写进 `stage0/github/`，**你**在 E2 动作 3 移到 `.github/` 并推送 | E3 演练 **C3**（改锁定验收测试被挡）、**C5**（删除或改坏 guard 的 PR 合不进） |
| ESLint 零豁免、`any`/`@ts-ignore` 禁用 | 地基 | E3 演练 **C1**：故意加 `eslint-disable` 的红灯 PR 不能合；`pnpm lint` 输出"怎么改" |
| `pnpm verify`、`pnpm secrets` | 地基 | E2 动作 4：地基 PR 的 `ci` 绿；演练 **C4**：新 worktree 不加手工步骤可直接 `pnpm verify` |
| `setup-worktree.sh` | 地基 | 演练 **C4** |
| 行级权限默认开启与数据库体检 | 地基（迁移）；**你**触发 `migrate.yml` | E2 动作 5 迁移成功；演练 **C2**：测试库故意有未开行级权限的表时 `db-advisors` 失败（临时表由你清掉） |
| 板块开关与验收锁定 | 地基 | E2 动作 8 勾选必备文件；演练 **C3**；`check-delivered.ts` 输出部署提交号、板块、通过数、跳过数 |
| `/debug`（`VERCEL_ENV` + 鉴权） | 地基 | E2 动作 7 三步判定：带放行密钥到达应用 → 无登录态 404 → 管理员可用 |
| `main-lock`、`production-lock`、`integration` 规则集 | **你**（B.6，网页点） | D2 / E3 动作 1；E3 机器账号直推 `main`、`integration` 被拒，目标 `main` 的全绿 PR 不能由机器账号合并；创建并推送 `production` 被拒 |
| `ALLOW_MAINNET` 闸 | 地基 | `vitest`：未设变量时主网实现抛错；`payments-crypto` 拒绝主网配置；工作流和 Vercel Preview 不设该变量（`stage0-report.md` 逐处核对） |
| 密钥分层（B.7） | 你按 D1 配；地基提供 `.env.example` | D1 凭据冒烟；`preflight --pre-run`；`secretlint` |
| 调用配额与重试计入 | 地基 | `vitest`：连续失败重试 3 次后停止，配额累计包含重试；超额返回拒绝并写 `tasks` |
| 区域路由、`dir`、爬虫落 `global` | 地基 | 锁定 spec：`/` 带测试国家头路由、手动切换后刷新保持、爬虫 UA 落 `/global`、`/me` 为 `dir="rtl"` 且无横向溢出 |
| 迁移流程（`migrate.yml`） | 地基（暂存）；你先把它单独推到已锁定的 `main` | E2 动作 2、5；以后每个迁移任务 PR 同流程 |
| 三条样板 | 地基 | E3 动作 2（最小真实链路）逐条跑 |
| `prod-readonly.yml` | 地基（暂存） | G2 手动触发（本期不启用） |

### 2.3 数据库：地基交付的最小业务表

| 组 | 表 |
|---|---|
| 配置 | `regions`、`country_region_map`、`settings`（含国内段单价、汇率、最小计费重量、暂停接单开关、每日预览上限、各调用配额）、`shipping_rates`、`product_weights` |
| 商品 | `products`、`product_prices` |
| 后台 | `profiles`（角色）、`audit_log` |
| 任务/通知 | `tasks`、`notifications_outbox`、`rate_limits` |
| 定制（最小） | `uploads`、`sample_designs`（样板与读取契约需要） |

### 2.4 `/debug`
- 仅非生产环境开放，用 `VERCEL_ENV` 判断（不用 `NODE_ENV`），**生产一律返回 404**；加鉴权：登录的管理员才可见。
- 读 `tasks`，按编号展示：编号、时间、类型、状态、尝试次数、**简短原因**。**不存原文、照片或完整入参，不显示个人信息。**
- 样本数据通过独立的、同样受控的入口写入。邮件/Telegram 的 Mock 记录（`notifications_outbox`）在此可见，收件人只显示打码值。

### 2.5 最小真实链路样板
1. **大图直传：** 在测试预览上，游客选一张真实大小（≥ 8 MB）的图 → 浏览器直传 Vercel Blob（服务端先校验再发上传令牌）→ 写 `uploads` + `tasks` → 页面可见 → 刷新后仍在；同一幂等键重复提交只留一条。
2. **回调：** `/api/webhooks/sample`：HMAC 验签，事件 ID 唯一键去重；重投不产生重复数据、不重复触发后续动作；故意失败时按编号在 `/debug` 找到简短原因。
3. **权限与读取：** 在真实测试栈（Neon Auth + 服务端数据库角色 + 私有 Blob）上，用**管理员、师傅、游客**三种身份各读写一次，覆盖私有文件读写和越权拒绝；交付三个读取契约和固定样本："读取已审核样图""区域英文回退""商品页元数据"。**即时触发失败 → 定时扫描补跑**这条链也在此验证（用测试时钟入口）。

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
| `ShippingQuote` | checkout → checkout / payments | `country、region、items[{category,weightKg}]、domesticLeg、internationalLeg、currency、total、quotedAt、expiresAt` | 服务端算，锁定有效期（15 分钟） |
| `Order` | checkout → payments / admin | `orderId、status、items、shipping、totals(baseUSD)、displayCurrency/fx、promisedShipBy、previewSnapshotId、buyerEmail（仅服务端/管理员）` | **状态转换只能经 `checkout` 持有的唯一入口 `transitionOrder()`** |
| `PaymentEvent` | payments → checkout | `orderId、method、amount、currency、providerEventId（唯一）、signatureVerified、receivedAt` | 重复事件只入库一次；`payments` 提交核验后的结果，由 `transitionOrder()` 处理 |
| `AdminOrderAction` | admin → checkout | `orderId、action、actorId、expectedVersion` | 人工操作同样走 `transitionOrder()`，处理并发与审计 |
| `IgDraft` | ig-drafts 内部；读 `SampleDesign`、`CopySnippet` | `draftId、sampleId、captionSnippetIds、status(pending/approved/exported/published/failed)、registeredAt` | 同一草稿只登记一次发布 |
| `Task` | 所有板块 → 地基 `/debug` | `id、type、status、attempts、lastError(简短)、idempotencyKey、runAfter` | 不含原文或完整入参 |
| `Notification` | admin / payments / ig-drafts → `notify` | `kind、severity、orderId?、taskId?、summary(脱敏)` | 不带姓名、邮箱、地址 |

**订单状态：** `pending_payment` → `paid` → `maker_review`（师傅可制作性确认，付款后 48 小时）→ `in_production` → `shipped` → `completed`；异常：`cancelled`、`refunded`（首期只记录标记，不发生真实退款）、`disputed`。

---

## 4. 各板块的范围、验收与禁区

> 验收写成"点预览链接就能照做"的操作 + 预期。**所有验收在桌面和手机两个视口都跑**；`/debug` 仅非生产环境可看。界面名称以第 5 节为准，由地基锁进验收测试。
> 每个板块的"检查命令"都是 0.5 的统一命令：`pnpm verify`、`pnpm secrets`；CI 跑 e2e。下面只写**该板块额外的专项检查**。

### 4.1 `storefront` 独立站外壳与商品页
- **范围：** 6 个区域首页；区域/语言切换；3 个品类（方巾/围巾、T 恤、帆布袋）的列表与详情（价格档、尺寸）；"效果示意""概念款"说明；法务占位页（条款、隐私、退换、投诉联系，标"待法务确认"，测试站 `noindex`）；咨询入口（WhatsApp 跳转；中国版为邮箱/表单，存 `contact_messages`）；团体定制询价入口（转 WhatsApp）。
- **验收：**
  1. 打开 `/eu`：看到首页、导航、区域切换；切到 `/me`：页面从右往左，无横向溢出。
  2. 访问 `/`（测试用国家头）：按国家路由到对应区域；识别不出走 `/global`；手动切换后刷新仍保持。
  3. 打开任一商品详情：看到价格档、尺寸、"制作约 7 天 + 1 天发出，国际运输另计"、关税提示；价格旁标"示例"。
  4. `/cn` 的咨询是邮箱/表单：提交一条测试留言后，`/debug` 看到一条记录；同一 IP 短时间连续提交超限被拦。
  5. 法务页四个入口都能打开，页眉有"待法务确认"。
- **可改：** `src/app/[region]/page.tsx`、`src/app/[region]/products/**`、`src/app/[region]/(legal)/**`、`src/app/[region]/contact/**`、`src/features/storefront/**`、`e2e/features/storefront/**`。
- **不许碰：** 地基的布局、全局样式、区域路由逻辑、数据库迁移、契约、其他板块目录。
- **专项检查：** 留言表单有输入校验和限流的单元测试。

### 4.2 `customize` 图案定制与预览
- **范围：** 样图选择（读 `SampleDesign` 读取契约）；图片直传；预览生成（确定性处理，`sharp` + 自写"扎染化"滤镜，**同一输入同一种子必得同一结果**）；预览快照；失败降级；访客日限次；上传图审核（适配器保留，**默认关闭**）；效果原型验证任务。
- **上传：** 走 Vercel Blob 客户端直传（服务端先校验再发令牌），不经 Vercel 函数；JPEG/PNG/WebP；单张上限 15 MB；长边超过 4000px 生成工作副本；HEIC：浏览器端转 JPEG，转不了就提示"请上传 JPEG 或 PNG"【待验证】。
- **验收：**
  1. 选一张样图 → 看到预览，带"效果示意"标注。
  2. 上传一张 8～12 MB 的测试图 → 不报错 → 几秒内出预览；刷新后预览仍在；`/debug` 看到预览任务记录。
  3. 同一张图连续提交两次 → 只有一条上传记录（幂等）。
  4. 让预览适配器故意失败 → 提示"重试或改选样图"，重试最多 3 次后停止，`/debug` 标 `failed`。
  5. 超过每日上限 → 页面有明确提示，不报错。
  6. （审核开关打开时才验）测试审核适配器标"拿不准"的图 → 提示"需要人工确认，24 小时内回复"，不出预览，可改选样图；开关关闭时同一张图直接出预览。
  7. 匿名用户直接访问他人预览或上传图的路由 → 404，不泄露信息。
- **效果原型验证：** 本板块第一个任务：用 `e2e/fixtures/` 里的 10 张典型图（风景、图案、手绘、logo 类；不含人像）跑出预览，输出一张对照图集放进报告。**这是人工窗口项，不阻塞夜间运行**：你目检前继续跑样图下单路径，并在报告记"待验项"。
- **可改：** `src/app/[region]/customize/**`、`src/app/api/customize/**`、`src/features/customize/**`、`e2e/features/customize/**`。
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
- **可改：** `src/app/admin/library/**`、`src/app/api/admin/library/**`、`src/app/api/library/**`、`src/features/content-library/**`、`tools/meme-archive/**`、`e2e/features/content-library/**`。
- **不许碰：** 地基、后台外壳、其他板块目录；**不得把任何 meme 原图或存档数据写进受 Git 跟踪的路径**（`tools/meme-archive/` 的输出目录硬编码为 `local/meme-archive/`，并有测试断言）。
- **专项检查：** 样图状态机单元测试（只有 `approved` 对外）；下架后读取路由 404 的 e2e。

### 4.4 `checkout` 下单、订单与运费
- **范围：** 选品类/尺寸 → 运费计算（`shippingQuote()`）→ 勾选三项确认 → 创建订单（游客）→ **订单状态机 `transitionOrder()`（唯一业主）** → 一次性查单链接 → 交易邮件（Mock：下单确认、审核结果、发货、延期、退款）→ 取消规则 → 暂停接单与超期标记。
- **运费：** `Σ(预估重量 × (国内段单价 + 国际段单价))`；目的地中国大陆国际段为 0；不足 0.5kg 按 0.5kg；国际段表里没有该国 → 不可结算；服务端计算并锁定 15 分钟。**参数只读自 `settings`、`shipping_rates`、`product_weights`，种子全是示例值。**
- **取消：** 付款后 1 小时内免费取消；未发货前取消扣 20%（首期只记录标记，不发生真实退款）。**周期：** 付款起算，7 个自然日制作 + 1 天发出；暂停接单时顺延；超期自动通知。
- **验收：**
  1. 选一个品类和尺寸，目的地选美国 → 运费 = 预估重量 ×（国内段 + 国际段）；选中国大陆 → 只含国内段；选一个表里没有的国家 → 提示"暂不能结算，请咨询"，无法提交。
  2. 勾选三项确认后提交 → 订单为 `pending_payment`；邮箱收到（Mock 邮件在 `/debug` 可见）一次性查单链接；换浏览器可用，篡改令牌返回"订单不存在"。
  3. 同一购物车连点两次"提交" → 只有一个订单。
  4. 用测试入口把订单置为 `paid` → 预计发货日 = 付款日 + 8 天；管理员打开"暂停接单"后，新订单的预计发货日顺延。
  5. 付款后 30 分钟内取消 → 全额退款标记；超过 1 小时到发货前取消 → 扣 20% 标记。
  6. 订单留有预览快照和"效果示意"确认记录。
  7. 非法状态转换（如 `shipped` 直接回 `pending_payment`）被 `transitionOrder()` 拒绝并写审计。
- **可改：** `src/app/[region]/checkout/**`、`src/app/[region]/orders/**`、`src/app/api/orders/**`、`src/app/api/shipping/**`、`src/features/checkout/**`、`e2e/features/checkout/**`。
- **不许碰：** 地基、`payments` 与 `admin` 目录、订单/任务表结构（走"需要地基变更"）。
- **专项检查（订单与买家数据）：** ① 状态机转换表单元测试覆盖所有合法/非法转换；② 查单令牌只存哈希，篡改/过期用例；③ 金额只在服务端计算；④ 买家邮箱、地址不出现在日志、`/debug`、`notifications_outbox` 明文中。

### 4.5 `ig-drafts` Instagram 草稿包与登记
- **范围：** 草稿队列（图 + 文案 + 标签，来自样图库和文案库）；每周生成草稿任务；状态"待审核 → 已批准 → 已导出 → 已登记发布"（失败为 `failed`）；草稿包下载；**手动发布发生在系统外，由你登记发布结果**；每日上限 1 条和"同一草稿只登记一次"在登记时校验；官方 API 适配器只放接口与 Mock（**首期不写入任何发布令牌**）。
- **验收：**
  1. 触发"生成本周草稿" → 后台队列出现若干草稿，状态"待审核"。
  2. 未点"批准"，任何方式都不会导出或登记（Mock 发布计数保持 0）。
  3. 点"批准"后点"下载草稿包" → 得到图片和文案文本；状态变"已导出"。
  4. 点"登记为已发布"一次 → 状态"已登记发布"；再点一次 → 提示已登记，计数不变。
  5. 当天第二次登记 → 被每日上限拦下。
  6. 让生成适配器连续失败 → 重试 3 次后停止并通知；`/debug` 看到 3 次尝试。
- **可改：** `src/app/admin/instagram/**`、`src/app/api/admin/instagram/**`、`src/app/api/jobs/instagram/**`、`src/features/ig-drafts/**`、`e2e/features/ig-drafts/**`。
- **不许碰：** 地基、适配器公共接口；**不得写入发布令牌**；**不得开启"审核开关"**（本期不做）。
- **专项检查：** 只有状态为"已批准"的草稿才能导出的单元测试。

### 4.6 `payments` 支付
- **范围：** 支付方式选择器（挂 `PaymentMethodsSlot`）；国际支付（**Stripe 沙箱 + 测试卡**；PayPal 只留接口）；加密货币（测试网地址演示；`payments-crypto` 适配器；另设**一个限时验证任务**评估 CryptoPay，通过才接测试网监听，通不过保持演示）；稻米灰态；支付回调验签、事件 ID 去重、已付未确认的主动查询；金额以服务端为准。
- **回调与去重：**

| 回调 | 固定地址（`integration` 稳定预览域名 + 路径，域名 `[占位]`） | 验签 | 去重键 |
|---|---|---|---|
| Stripe | `/api/webhooks/stripe` | `Stripe-Signature` + `whsec_…`，用原始请求体 | `event.id`（`payment_events.provider_event_id` 唯一） |
| CryptoPay（评估通过才启用） | `/api/webhooks/cryptopay` | 服务方的签名机制，评估任务确认后写入决策文件 | 链上交易标识 + 输出序号 |
| 样板 | `/api/webhooks/sample` | HMAC | 事件 ID |

- **支付回调穿过部署保护：** 用 Vercel 自动化放行密钥只放行测试预览；真实 Stripe 回调联调在**你的人工窗口**做，夜间 CI 用本地签名的假事件。
- **验收：**
  1. 下单后选"Credit or debit card" → 用测试卡 4242… 完成 → 订单变 `paid`；`/debug` 看到支付事件。
  2. 同一个回调事件重投两次 → 订单只变一次，支付事件表只有一条。
  3. 篡改回调签名 → 被拒绝，`/debug` 有一条失败记录。
  4. 浏览器端改价格再提交 → 服务端仍按自己算的金额收款。
  5. 选"Crypto (demo)" → 看到测试网收款地址和"Demo mode: payments are not confirmed"；订单状态不变。
  6. （已作废，见 14.2）稻米不再是灰态选项：只在 `/cn` 有"用稻米购买"按钮，其他区域没有稻米入口。
  7. 回调丢失（测试适配器吞掉回调）→ 30 分钟后定时任务主动查询并补单，或进入"已付未确认"列表（用测试时钟入口推进）。
  8. 配置里填入主网地址 → 启动或保存时被拒绝。
- **可改：** `src/app/api/payments/**`、`src/app/api/webhooks/cryptopay/**`、`src/app/api/webhooks/stripe/**`、`src/features/payments/**`、`e2e/features/payments/**`。
- **不许碰：** 地基的适配器接口与安全闸、`checkout` 目录、任何生产密钥；**不得实现主网或真实转账**。
- **专项检查（支付）：** ① 验签失败与重放的单元测试；② 金额只来自服务端计算的单元测试；③ `payment_events` 唯一键的数据库测试；④ 配置层拒绝主网的单元测试。

### 4.7 `admin` 商家后台与异常提醒
- **范围：** 两种角色（管理员、师傅）；订单列表与详情（按角色隐藏支付细节和客户个人信息）；状态变更日志与乐观并发提示；配置页（国内段单价、汇率、运费表、产品重量、暂停接单开关，仅管理员，写审计）；货代联系人块（后台主页海报式块，内容占位，仅登录可见）；团体询价线索表；异常订单列表与 Telegram 提醒；软删除（可恢复 30 天）；买家撤回上传图的处理入口（立即停止访问，物理删除只标记等你确认）。
- **验收：**
  1. 师傅账号登录：能看制作信息和上传图，**看不到**支付金额明细和客户个人信息以外的支付字段；管理员全部可见。
  2. 两个浏览器同时改同一订单状态 → 后者提示"This order was updated by someone else. Refresh to continue."；日志可见（谁、何时、从什么到什么）。
  3. 管理员改运费表一个数 → 审计日志多一条；师傅账号改不了。
  4. 后台主页看到货代联系人块（占位）；未登录访问后台任何页面被拦截。
  5. 造一个"已付未确认超 30 分钟"订单 → 触发扫描任务 → Telegram 测试 bot 收到一条（脱敏，不带个人信息）；未配置 bot 时写入 `notifications_outbox`。
  6. 删除一条线索 → 30 天内可在"已删除"里恢复。
  7. 对一条测试上传图点"买家撤回" → 买家原图、预览副本、后台查看立即不可访问；后台出现"待你确认删除"项。
- **可改：** `src/app/admin/page.tsx`、`src/app/admin/orders/**`、`src/app/admin/settings/**`、`src/app/admin/leads/**`、`src/app/admin/withdrawals/**`、`src/app/api/admin/orders/**`、`src/app/api/admin/settings/**`、`src/app/api/jobs/alerts/**`、`src/features/admin/**`、`e2e/features/admin/**`。
- **不许碰：** 后台外壳与登录（地基）、角色与行级权限规则、数据库迁移、`checkout` 的状态机内部（只能调用 `transitionOrder()`）。
- **专项检查（后台权限）：** ① 角色矩阵测试（管理员/师傅/游客 × 每个读写端点，越权返回 403/404）；② 配置与运费表修改必写审计；③ 后台页面与 API 的鉴权在服务端，不靠前端隐藏。

### 4.8 `seo-geo` SEO/GEO 基础与说明页
- **范围：** 每区域独立 URL；`hreflang`（`alternates.languages`）；多语言 sitemap；`robots`；商品 Product JSON-LD；"我们是谁""怎么定制"说明页（6 区域）；基础元数据。**不做：** 批量低质页面、伪造评价、买链接、`llms.txt`。
- **独立的"GEO 工具试用"（不属于站点验收，不阻塞）：** 你从候选里选一个免费、无自动续费的工具手动试用一次；只记录结果、限制和是否值得继续。
- **验收：**
  1. 打开 `/sitemap.xml`：包含各区域商品和说明页，每条带语言备选。
  2. 任一商品页源码有合法的 Product JSON-LD；`/me` 页面 `<html dir="rtl">`。
  3. 各区域页面 `hreflang` 互指，`/global` 作为默认回退。
  4. 以爬虫 UA 访问 `/`：落到 `/global`，与普通访客首次访问内容一致。
  5. 说明页在 6 个区域路径都能打开；西/阿语页面未确认回译前不进 sitemap。
  6. 测试站所有页面带 `noindex`（启用条件满足前不放开）。
- **可改：** `src/app/sitemap.ts`、`src/app/robots.ts`、`src/app/[region]/(info)/**`、`src/features/seo-geo/**`、`e2e/features/seo-geo/**`。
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
- **可改：** `src/features/visual-fx/**`、`public/fx/**`、`e2e/features/visual-fx/**`。
- **不许碰：** 地基、其他板块；**不得把重效果放进下单流程**。

### 4.10 `rice-points` 稻米积分（阶段 A：DEMO 积分内测，仅 `/cn`）
- **范围与验收：见 14.2、14.3。** 原"悬置、只写说明文档"作废。
- **可改：** `src/app/api/rice/**`、`src/app/[region]/rice/**`、`src/features/rice-points/**`、`e2e/features/rice-points/**`、`docs/modules/rice-points.md`、`docs/decisions/rice-points.md`。
- **不许碰：** 地基的适配器接口与安全闸（含 `ALLOW_REAL_RICE`）、`checkout` 与 `payments` 目录、订单状态机内部（只能调用 `transitionOrder()`）、任何真实稻米密钥进入自动环境。
- **专项检查（支付、真实资产）：** 核对金额、资产、状态、交易编号的单元测试；`RICE_ASSET_KIND=real` 无闸即失败；`is_test` 订单不得进入制作的测试；不得使用文档第 9 节的账本历史接口做扣减或统计。

### 4.11 `template-final` 可复用模板（最后阶段）
- **范围：** 单线程整理轮：把商家名、品类、价格、区域、卖点、运费表、文案抽到 `config/`；写"换一位手艺人"的操作说明 `docs/template-guide.md`；**不改业务行为**；只依赖本期实际交付的板块。
- **验收：** 复制一份仓库、只改 `config/` 里的商家名、品类、价格，`pnpm verify` 与全量 e2e 仍通过；按说明文档照做能得到一个不同商家的站点预览。
- **可改：** `config/**`、`docs/template-guide.md`，以及任务卡逐项列出的文件。**不许碰：** 业务逻辑与护栏。

### 4.12 `schema-m1`、`schema-m2`、`schema-m3` 迁移任务
| 任务 | 新增表 |
|---|---|
| `schema-m1` | `previews`、`moderation_reviews`、`copy_snippets`、`banned_terms`、`contact_messages`、`takedown_requests` |
| `schema-m2` | `orders`、`order_items`、`order_events`、`order_tokens`（只存哈希）、`cancellations`、`ig_drafts`、`ig_publish_log` |
| `schema-m3` | `payments`、`payment_events`（`provider_event_id` 唯一）、`crypto_demo_addresses`、`leads`、`forwarders` |

- 每个迁移只追加；`YYYYMMDDhhmmss_<名称>.sql`；行级权限默认开启，不得全放开；同步类型文件和契约；示例数据进 `e2e/fixtures/`；PR 由你核对确切提交、合入后从 `main` 触发 `migrate.yml` 并填确认过的提交号，之后 `db-advisors` 通过。
- 验收：迁移在本地 PostgreSQL 复验通过；`db-advisors` 无 error；`pnpm verify` 全绿。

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
| 支付 | Payment method / Credit or debit card / Crypto (demo) / Rice points (coming soon) / Pay now | 支付方式 / 银行卡 / 加密货币（演示）/ 稻米积分（即将开放）/ 立即支付 |
| 加密货币演示说明 | Demo mode: payments are not confirmed. | 演示模式：不会确认到账 |
| 后台登录与导航 | Sign in / Orders / Settings / Leads / Library / Instagram / Withdrawals | 登录 / 订单 / 设置 / 线索 / 样图库 / Instagram / 撤回请求 |
| 订单操作 | Mark as shipped / Save settings / Pause new orders | 标记已发货 / 保存设置 / 暂停接单 |
| 并发提示 | This order was updated by someone else. Refresh to continue. | 该订单已被他人更新，请刷新 |
| 样图库操作 | New sample / Approve / Withdraw | 新增样图 / 通过 / 下架 |
| Instagram 操作 | Generate this week's drafts / Approve / Download draft pack / Register as published | 生成本周草稿 / 批准 / 下载草稿包 / 登记为已发布 |
| 撤回处理 | Buyer withdrawal / Confirm deletion | 买家撤回 / 确认删除 |

---

## 6. 外部回调、上传与大文件（汇总）

- **外部回调（只有三个入口）：** Stripe、CryptoPay（评估通过才启用）、样板。固定地址、验签方式、去重键见 4.6。所有回调必须验签并按事件 ID 唯一键去重；重复投递不得产生重复数据，也不得重复触发不可逆动作（首期不存在不可逆动作）。Instagram、Telegram、邮件是**出站**调用，没有回调。
- **上传：** 手机原图按 8～15 MB 设计；浏览器直传 Vercel Blob；函数请求体上限 4.5 MB，所以任何同步接口都不接收图片本体；耗时流程拆成可重试、可恢复的任务并记录状态。
- **并发与幂等：** 订单提交、预览任务、支付事件、草稿登记都用幂等键或唯一键；"同一件事发生两次"的结果必须不重复。

---

## 7. 外部服务与密钥落点（附录 B.7 的四处）

> 本机 `.env.local` / 服务器环境文件（worker）/ Vercel Preview / GitHub Secrets。**测试和生产各用独立项目**；生产项目到 G2 才建，由你亲手配置。worker 和 CI 默认走 Mock，所以第三方测试 key 只放本机和 Vercel Preview。

| 服务 | 变量（示意） | 本机 | worker | Vercel Preview | GitHub |
|---|---|---|---|---|---|
| Neon 测试项目 | 连接串（测试，仅服务端） | 有 | 有 | 有 | — |
| Vercel Blob 测试 store | `BLOB_READ_WRITE_TOKEN`（测试，仅服务端） | 有 | 按需，仅服务端 | 有 | — |
| `db-admin` | Neon 管理凭据、迁移连接串、项目标识 | — | — | — | 仅 Environment `db-admin`，限 `main` |
| Vercel 放行密钥 | `VERCEL_AUTOMATION_BYPASS_SECRET` | — | — | — | 仓库级 |
| Stripe 沙箱 | `sk_test_…`、`whsec_…` | 有 | — | 有 | — |
| CryptoPay（评估通过才有） | 回调签名密钥（只含只读监听用的公开 xpub，**不含私钥**） | 有 | — | 有 | — |
| Resend | API key | 有（买域名后） | — | 有（同） | — |
| Telegram 测试 bot | bot token、你的 chat id | 有 | — | 有 | — |
| 生图 / 审核 / LLM | API key（逐项由你放入才打开真实调用） | 有 | — | 有 | — |
| Instagram | 首期不放令牌 | — | — | — | — |
| 任务路由共享密钥 | `JOBS_SHARED_SECRET` | 有 | — | 有 | — |
| 后台账号 | 由 Neon Auth 管理；第一个管理员在 Neon 控制台指定 | — | — | — | — |
| 主网私钥、助记词、生产密钥、`ALLOW_MAINNET` | **任何环境都不放** | — | — | — | — |
| 稻米接口凭据 | **悬置，暂不配置** | — | — | — | — |

---

## 8. 标准档的专项检查（汇总）

| 类别 | 板块 | 追加检查 |
|---|---|---|
| 支付 | `payments` | 验签与重放；金额只来自服务端；事件唯一键；配置层拒绝主网 |
| 订单与买家数据 | `checkout` | 状态机转换表；令牌哈希与篡改；PII 不进日志 |
| 上传图 | `customize` | 无直链；令牌端点校验与限流；日志不含原图 |
| 后台权限 | `admin`、`content-library` | 角色矩阵；配置修改必审计；鉴权在服务端；样图状态机只有 `approved` 对外 |

**审查（3.2、3.2b 的正文存 `.ai/prompts/`）：** 审查 agent 使用与写计划不同的模型家族；地基用 3.2b，板块用 3.2。

---

## 9. 无人值守的默认值与降级（计划里没有需要你临时决定的事项）

| 可能卡住的点 | 默认处理 |
|---|---|
| 生图厂商还没选定 | `image-gen` 默认走 Mock（固定示例图）；真实调用要你把某家 key 放进环境；开发前的 2～3 家对比和选择是**人工窗口项**，不阻塞夜间 |
| 运行时 LLM 没有 key | `llm` 走 Mock（固定示例文案）；文案功能只出草稿并标"待补卖点" |
| 可用卖点清单未补 | 文案只出草稿，状态为"待补卖点"，不可标记"可发布" |
| 西/阿语回译未确认 | 该区只发英文版；条目不可标记"可发布" |
| 价格、重量、国际段单价是示例值 | 页面一律标"示例价格"；测试入口可下单，真实收款启用条件未满足前不放开 |
| 国际段表里没有该国 | 不可结算，引导咨询 |
| 上传审核默认关闭 | 不阻塞；"不接收"的内容规则由人工在付款后 48 小时确认环节执行 |
| 上传图 HEIC 转不了 | 提示"请上传 JPEG 或 PNG"，不报错 |
| 预览效果未经你目检 | 继续跑样图下单路径，报告记"待验项" |
| CryptoPay 评估不通过 | 保持测试网地址演示；自建监听不在本期 |
| Stripe 沙箱真实联调、Vercel 受保护预览回调 | 夜间 CI 用本地签名的假事件；真实联调在人工窗口 |
| Telegram bot 没配置 | 通知写入 `notifications_outbox`，`/debug` 可见 |
| Resend 与域名未就绪 | 邮件走 Mock |
| Instagram 账号未建 | 草稿包下载 + 你手动登记，不依赖账号 |
| 调用配额超额 | 直接停止并通知，不自动续费 |
| 稻米接口没到 | `rice-points` 悬置；下单页灰态 |
| 板块缺表或缺共享契约 | 按 0.6 搁置，写进决策文件"需要地基变更" |
| 3D 模型你没有 | 用 CC0 通用布料/毛巾模型做原型；`visual-fx` 失败不影响其他板块 |
| 域名未买 | 用 Vercel 自带域名；测试站 `noindex` |

---

## 10. 人工窗口项（你来做，夜间不阻塞）

1. 注册 Stripe（沙箱即用）；创建 Neon 测试项目和 Vercel Blob 测试 store；在 Neon 控制台指定第一个管理员。
2. 跑生图对比：同样 10 个提示词（含 meme 衍生类）在 2～3 家各出一轮，挑一家。
3. 目检 `customize` 的效果原型对照图集。
4. 向货代询国际段单价；向主办方问稻米接口 4 件事；补卖点清单；向合作方问面料成分与洗护信息。
5. 复制 `arabic-rtl-skill` 的 `SKILL.md` 与 `references/web.md`、`copy.md`、`numbers-dates.md` 到 `docs/rtl/`（我先读过内容再让你放；这是第三方文字，不是可执行代码）。
6. 真实 Stripe 回调联调（在 `manual-test` 分支预览上）；用 `tools/vercel-env/sync.sh` 配分支变量。**真实定时联调推迟到上线前（G2 前置项）。**
7. GEO 工具试用一次（非必须）。
8. Instagram 创作者账号（非必须）。

---

## 11. 范围外（本阶段明确不做）

多商家平台；投流自动化；全自动 Instagram 发布及审核开关；AI 自动回复客户；包税；混合支付；任意商品定制；用户上传图进公共库；Instagram 之外的渠道；自动 meme 检索工作流；国内段与国际段精确运费 API；**真实稻米收款与真实发货（阶段 B，第 14.1 节）**；加密货币主网与真实收款；支付宝与微信支付；`llms.txt`；90 天自动到期（首期不做，撤回仍立即生效）。

---

## 12. 细节评审的采纳（第 2 版新增规则，冲突时以本节为准）

> 编号 N = `plan-review.md` 第 N 条。**不属于 plan 本身、而属于 D3/E 阶段工作流的条目**（2、16、27 及 6 的执行侧），在这里写成对 `P-D3-write` 和 E2/E3 的**验证项要求**，不在 plan 里重新设计工作流。

### 12.1 迁移任务如何送进 `integration`（评审 1）
每个 `schema-m*` 任务按同一顺序交接，**同一份 SQL 只由 `migrate.yml` 执行一次**：
1. 迁移任务的 PR 目标是 `main`（受保护路径）；**你**核对确切提交后合入。
2. **你**从 `main` 手动触发 `migrate.yml`，填审核过的提交号和 PR 编号；成功后在运行摘要里记录：迁移版本号、校验和、测试库项目标识。
3. **你**把 `main` 合进 `integration`（merge commit，规则集绕过名单只有你）；该提交的**全量 e2e** 通过后，`migrate-integration.yml` 只核对测试库迁移版本等于该提交里的迁移（**不再应用**），并发布与完整提交号绑定的 `integration-schema` 状态。
4. 批次台账记录这个 `integration` 提交号；下游板块以它为起点开工。
- 补齐 `integration-merged.yml`（见 2.1 第 19 项）；每个事件写明生产者、消费者、重跑入口（写进 `stage0-report.md`）。
- **演练：** 用 `schema-m1 → storefront` 做一次端到端交接，作为首批开跑前的人工验证项。

### 12.2 E2 的安装顺序（评审 2）
1. **维护者安装（你）：** 审核确切提交后，把可信侧必需文件单独推到 `main`：`migrate.yml`、`guard.yml`、`.github/protected-paths.txt`、迁移依赖（手册 E2 动作 2）。
2. **地基验收：** 对地基 PR 的确切提交核对 `ci`、Vercel 预览、`/debug`、必备文件；**地基 PR 修改受保护路径是预期行为，`guard` 不作为地基 PR 的必过检查**，由你按 B.6 对确切提交放行。
3. **守卫生效重演：** 地基合入后，用普通板块 PR 重演 E3 的 C3、C5，证明 `guard` 在可信基线上生效。
- `stage0-report.md` 增加一张表：每个检查**首次何时出现、由谁触发、缺失时在哪一步终止**。

### 12.3 写入型浏览器测试的环境硬门禁（评审 3）
- `e2e/support/assert-target.ts`（锁定）在 **Playwright 启动前**和**首次写入前**校验：`BASE_URL` 必须存在（CI 中缺失即失败，**不回落到本地服务器**）；部署事件里的**项目 ID、部署 ID、允许的环境、确切 SHA** 与期望一致；目标不在白名单即失败。
- 应用侧用 `TARGET_KIND`（`test` / `manual-test` / `production`）和资源标识：首次写入前核对 Neon、Neon Auth、Blob 的资源标识等于该部署期望值；**样本写入、测试时钟、故障注入、模拟支付**这四类入口在 `TARGET_KIND` 不是测试类时一律 404。
- **E3 补充演练：** "正式项目部署事件""测试 Preview 误接库""缺失部署 URL"——三种都必须在写入前终止。G2 的只读 smoke（本期不做）将来要同时验证匿名与后台登录态都打不开 `/debug` 和上述四类入口。

### 12.4 自动验收与真实沙箱隔离，放行密钥作用域（评审 4、10、24）——**已按 D-A 轻量方案定稿**
- **单个 Vercel 项目，用分支变量隔离真实沙箱凭据（你的决定）：**
  - **自动验收预览**（所有 PR 预览和 `integration` 预览）：**不注入任何第三方实测凭据**，适配器强制 Mock，应用记录当前适配器模式，e2e 断言**零真实外呼**。GitHub 的放行密钥只用于这类预览，永远只承载合成数据。
  - **人工实测预览**：专用分支 `manual-test`。真实沙箱凭据（Stripe 沙箱、Telegram 测试 bot、真实 Blob 大图、生图/LLM 等）通过 **Vercel 的分支级预览变量**只给这个分支，`TARGET_KIND=manual-test`；显式开启，限定目标、次数、金额或时长。
  - **域名等待项**：D1 期间继续使用 Vercel 预览域名和 Mock 邮件，不向自动环境配置 Resend。W-07 必须在 `/cn` 中转联调前完成，S-07 在域名验证后再做真实发信联调。
  - **脚本化配置：** 地基交付本机工具 `tools/vercel-env/sync.sh`（加入受保护路径，**只在你的电脑上运行，不给 worker，不在服务器登录 `vercel`**）。它从你本机的私有文件 `local/vercel-env.txt`（已被 Git 排除）按行读取，对每个变量执行 `vercel env add <名称> --environment preview --git-branch manual-test --sensitive`，值用文件重定向传入（不经命令行、不进 shell 历史、不打印）；支持 `--list`（只列名称和分支，不显示值）和 `--remove`；要求 Vercel CLI ≥ 64.6.0（依据 [vercel env 文档](https://vercel.com/docs/cli/env)）。变量清单读自 `env.manifest.json` 的 `manual-test` 模式。
- **放行密钥是整个项目级的（接受的风险）：** 手册 B.7 已接受"执行 PR 代码的 e2e 能读到放行密钥"；首期该密钥只放行永远只承载合成数据的预览。**G2（本期不做）若把同一项目切为正式站：先撤销旧放行密钥并确认失效，再按正式项目重新核验部署保护。** 回调 URL、请求头、trace、报告不得记录放行密钥（`secretlint` 与 e2e 报告扫描覆盖）。
- **真实定时联调推迟到上线前：** Vercel 要求生产分支已存在，因此 D1 从初始化提交建立 `production`，再设为生产分支。`production-lock` 限制该分支的创建、更新和删除。本期没有可运行的生产部署，也不配置 Cron。定时扫描只用**测试时钟入口**验证；真实 Cron 联调留到 G2。
- 自动验收里的 Stripe 测试卡、Telegram 实发、真实 Blob 大图、计费 API **不写进自动验收**，改成 `manual-test` 上的**独立人工用例**（4.6 验收 1 的"测试卡"、4.7 验收 5 的 Telegram 实发、`customize` 的大图都按此处理；自动验收分别用模拟事件、`notifications_outbox` 记录和存储桩）。
- **测试数据隔离：** 优先用 **Neon 分支**：每次 CI e2e 从测试主分支建一个临时数据库分支、结束后删除；Blob 路径用运行 ID 前缀；这需要一个**仅限该 Neon 项目的 API 令牌**放进 GitHub Secrets【待验证：Neon 免费档分支额度；需要你放入令牌，见第 10 节】。不可用时降级为：全局设置用运行命名空间或串行锁；fixture 带运行 ID、所有者、过期时间；清理只处理程序生成的合成对象，限定资源标识和命名空间，可中断续清、可重复执行。
- **演练：** 两个 PR 并跑、其中一个在改了设置后被取消，另一个结果不变；再验证一个普通 PR 预览里读不到 `manual-test` 的任何变量。

### 12.5 可信验收证据（评审 5）
- 锁定 `e2e/support/required-tests.json`：每个板块的**稳定用例 ID、必跑视口（桌面 + 手机）、预期证据、允许的适配器模式**；`check-delivered.ts` 对**确切提交和部署**逐项验证"被收集、实际执行、通过"；空报告、缺视口、缺用例、结果来自另一个 SHA 均失败。
- 涉及金额、状态、权限、去重的用例必须断言**实际结果**（不能只断言页面文字）。
- `vitest` 在地基有测试后**去掉 `--passWithNoTests`**（相对手册 B.3 的偏离，记入 `stage0-report.md`）。
- 受保护路径追加：`^e2e/support/required-tests\.json$`、`^e2e/support/assert-target\.ts$`、`^env\.manifest\.json$`、报告发布器与模块清单。
- **E3 补充演练：** 只翻开关；只留一个视口；故意破坏核心业务但保留页面文字；提交空报告。四种都应被拦住。

### 12.6 审查批准与合并授权（评审 6）——**已按 D-B 推荐定稿：首个项目接受软关卡**
- 现状事实：Cezar 与 worker 共用系统用户，机器账号有仓库 Write，`integration` 审批数为 0；图里的审查是软关卡，GitHub 不会拦"四项全绿但没经审查"的 PR。
- 机器账号**永远不能合并 `main`**（只影响 `integration`，你在 F2 验收后才合进 `main`）。E3 增加演练：**机器账号尝试合并 `main`、以及一个全绿但审查拒绝的 `integration` PR**，前者必须被拒；后者记录实际结果（软关卡下可能被合并，记入 `docs/field-notes.md`）。关闭使用同一 worker 凭据的备用合并通路。稳定后再评估把审查移到 GitHub Actions 并设为必过检查。

### 12.7 密钥落点补全与环境清单（评审 7、8、9、11）
- **受保护的 `env.manifest.json`：** 按运行模式（`mock-worker`、`local-dev`、`preview`、`manual-test`、`production`）列必需项、可选项、**明确禁止项**、是否公开、资源标识。`.env.example`、`setup-worktree.sh`、D1 探针、部署校验**读同一份清单**。缺**可选服务**凭据时降级 Mock 仍能开工；缺**必需项**才启动失败；普通板块缺变量不改共享配置，只在决策文件记"需要地基变更"。每次新 worktree 或恢复运行校验配置版本并保留**不含值的回执**。**E3 演练：** 缺值、误接正式资源、轮换后旧副本失效、缺可选服务仍可 Mock。
- **Neon Auth：** 本机和 `manual-test` 需要 SDK 所需变量（名称以 Neon 官方文档为准，例如 `NEON_AUTH_BASE_URL`、`NEON_AUTH_COOKIE_SECRET`【待验证】）；`mock-worker` 与 GitHub 不放。**首位管理员绑定：** 你在 Neon 控制台创建合成测试用户后，用一个受保护的一次性脚本把其稳定 Auth ID 写入 `profiles(role='admin')`；撤销就是把该行置为停用；登录后用 `/debug` 核对角色；测试站只允许你登记的邮箱登录。
- **Blob：** 每个 store 单列：名称、测试资源 ID、用途、访问级别、服务端令牌变量。`uploads`、`previews`、`samples-private` 为私有，`samples-public` 经我们自己的路由读取。本机和 `manual-test` 只配所需 store；`mock-worker` 与 GitHub 不持有存储高权限令牌。
- **Stripe：** 分列服务端沙箱 key（`sk_test_…`）、**每个回调端点各自的签名 secret**（`whsec_…`，CLI 本地转发与 Dashboard 端点不同）、以及选用嵌入式支付时的公开测试 key；首期用托管 Checkout，不需要公开 key。
- **CryptoPay（评估通过才启用）：** 分列测试网标识、公开派生材料（xpub）、**独立的供应商验签配置**；缺任何一项就留在演示。
- **服务器（B.7）：** 机器账号令牌和 AI 工具登录在 `agent` 身份配置；Cezar 口令和**运维** Telegram（与应用的测试 bot 是两条不同链路）在服务配置；样板 HMAC 密钥放签名者和对应测试应用；`JOBS_SHARED_SECRET` 保护 `/api/jobs/run`（测试时钟入口和 CI 使用）；`CRON_SECRET` 本期不配，G2 前置项里再配并写明与手动入口的关系，记入 `stage0-report.md`。
- **`db-admin`：** 拆成测试库**迁移角色**、**只读体检角色**、测试资源标识三项，最小授权。

### 12.8 接线表（评审 12）
地基交付一张**接线表**（`docs/wiring.md` + 对应占位实现），每个入口写明：稳定模块名、签名、提供者、消费者、实现落点、默认值；用占位实现验证能从应用正常入口调用。**先完成接线，再发"禁止修改共享文件"的任务卡。**

| 入口 | 提供者 | 消费者 | 落点 |
|---|---|---|---|
| `transitionOrder()` | `checkout` | `payments`、`admin` | `src/features/checkout/api/transition-order.ts`（地基放占位实现，`checkout` 填充） |
| 样图/文案读取 | `content-library` | `storefront`、`customize`、`ig-drafts`、`seo-geo` | 读取契约（`src/lib/contracts/`）+ 地基固定样本 |
| 商品元数据 | `storefront` | `seo-geo` | `src/features/storefront/metadata.ts`（`seo-geo` 只读调用） |
| 任务类型与处理函数 | 各板块 | `/api/jobs/run` | 注册表 `src/features/<id>/tasks.ts`，地基的 runner 动态加载 |
| 后台与视觉插座 | `admin`、`visual-fx` | 地基布局 | 五个插座 |
| 分板块消息 | 各板块 | 地基加载器 | `src/features/<id>/messages/*` |

### 12.9 迁移表字段与 fixture（评审 13）
- 每次 schema 审核附一张映射表：**用例 → 表/字段 → 约束或索引 → fixture → 最早消费者**。
- `schema-m2` 必须包含：`orders.version`（并发）、预览快照与"三项确认"记录、查单令牌的失效与消费字段、退款/取消标记、任务认领字段（见 12.16）；契约 `Order` 增加 `version`，`AdminOrderAction.expectedVersion` 对应它。
- `schema-m3` 同时交付 `admin` 需要的"已付未确认"fixture；`payments` 与 `admin` 各自验收，合入后跑共同场景。

### 12.10 `modules.json` 语义（评审 14）
- `writable` 匹配语义：**glob**，`**` 匹配任意层级，`*` 匹配单层；方括号 `[region]` 与圆括号 `(legal)` 按**字面字符**匹配，不是正则字符类；清单里给出正反例。
- 交付开关：每个板块**精确**授予 `e2e/acceptance/delivered/<id>.json`，且只允许 `false → true`（返修时保持 `true`）。
- 任务类型显式声明：`foundation`、`schema`、`module`、`report`、`fix`、`template`、`suspended`；`report` 分支按**批次 ID** 命名（`report/<批次ID>`），不用日期。
- **同一板块的返修串行**：同一时间只允许一个 `fix/<板块ID>-*` 分支；或合并为同一 PR 汇总修复。
- `template-final` 的 `writable` 只能是已在清单声明的路径；`rice-points` 的文档路径单独声明。
- C3 重生成清单后，用每类任务的合法样例差异跑一次 `guard`。

### 12.11 地基自带的运行工具（评审 15）
地基在**全新 worktree** 里完成一次：安装（锁文件）、构建、Playwright 浏览器与系统依赖启动、本地 PostgreSQL 迁移复验、`sharp` 的代表性图片处理（含 Vercel 构建与运行时）、最小草稿包下载（**格式：ZIP，图片 + `captions.txt`**，用已预装依赖或 Node 内置能力，不新增依赖）；缺口并入预装清单。`docs/rtl/` 在派单前由你放入；缺失时地基自带**最低 RTL 规则**（逻辑属性、数字/网址保持从左到右、阿语不加字间距、行高至少 1.6）作为可执行输入。

### 12.12 队列、检查与超时（评审 16、27）——写给 D3 的 `P-D3-write` 验证项
- E3/D3 固化每项**具名检查**的确切名称、发布 App、事件、SHA、合法终态、补发入口；失败按"内容失败 / 真实冲突 / 暂未出结果 / 发布失败"**分流**；平台排队和临时查询错误限次续查，**不重推**；独立 PR 在允许的基线策略下顺序合并。
- 报告、维护、普通板块 PR **各验一次**完整链路；至少排三个正确 PR，另模拟一次部署失败和一次状态漏发，验证后续任务能继续、超时有明确归因。
- 提交标识用**批次 ID + 板块 ID + 尝试号**；项目级互斥；重启后先对账现存运行和 PR；**查不到的进入可见的"待对账"终态并释放槽位**，阻止同板块重复提交；每一态（实现、修复、审查、代决、通知、失败记录、状态查询、合并等待）都有超时与终态；批次到限时列出仍活跃的运行与 PR，**阻止对同一板块开重叠返修**。
- D3 演练：接单响应丢失、等待 CI 时重启、权限交互无人响应、报告提交失败，验台账、草稿、通知三处结果。

### 12.13 权限与 RLS（评审 18）
- **三个数据库角色分离：** 迁移角色、应用运行时角色、体检角色。体检除"是否开启 RLS、有无全放开策略"外，还验应用连接的**实际角色、表所有权、`BYPASSRLS`、授权范围、`USING`/`WITH CHECK`**。
- **师傅可见范围（默认，可在配置中改）：** 师傅只看**制作相关字段**（品类、尺寸、预览与上传图、状态、备注），**看不到支付与金额**；收货姓名和地址**仅在订单进入 `in_production` 及之后**可见；两位师傅权限相同，角色矩阵里用"另一位师傅"验证一致性；买家 A 看不到买家 B 的订单；游客只能凭令牌。
- 连接串、Cookie 密钥、Blob 全权令牌只从受保护的 `server-only` 模块读取；构建后检查客户端产物和响应**均无这些值**。
- 验收用两名师傅、管理员、买家 A/B 和游客，**直接测 API 与媒体路由**。

### 12.14 上传、读取与撤回（评审 19、23）
- **上传意图：** 发令牌前先登记短期**上传意图**（路径、字节数、类型、所有者）；完成时核验对象与实际图片格式，再**原子**写入记录和任务；同一上传意图重复完成只登记一次；**其他访客的图片始终独立**（不做跨用户内容去重）。
- **完成通知：** 用 Blob SDK 的完成回调（若部署不支持则用服务端确认入口）；规定其鉴权、所有者绑定和**对账任务**（Blob 已落地但库未登记时由定时任务补登或清理）。这个入口是第四个回调，**补进 §6 的入口列表**。
- **演练：** 8～15 MB 直传、超限与伪装格式、传完后关闭浏览器、重复完成通知、大文件读取/导出；读取和导出用部署**实测支持**的流式路径，否则设大小上限。
- **撤回：** 原图、派生图（预览）、订单快照引用**同一个可撤回的访问状态**；每次读取重新授权；任务写结果前复核撤回状态；受控媒体路由用与即时撤回一致的缓存策略。验收：先取得旧 URL 和已登录会话，撤回后分别用买家、师傅、管理员读取，再让延迟任务完成，确认没有恢复访问；保留"待你确认删除"记录。**`PreviewSnapshot` 的内容不可变，访问状态独立可变。**

### 12.15 支付、订单一致性（评审 20、26）
- 建立"支付尝试 ↔ 订单"唯一关联，用稳定请求键创建支付；同一订单重试不得产生多笔有效沙箱支付；事件去重（`provider_event_id`）和**支付对象去重**分别建约束。
- 核验渠道对象、测试模式、订单、币种、金额后，**事件处置、订单状态更新、通知 outbox 同一事务提交**；中断后可恢复到等价结果。
- 用例补充：回调与补查并发、乱序事件、事务中断后补偿重跑、**取消与支付同时到达**（共用订单版本和状态机事务，结果确定）。CryptoPay 只有在服务侧测试网证据可靠时才启用。
- **查单链接：** 用明确的**兑换动作**原子消费令牌；验邮件客户端预取（GET 不消费）、过期、并发双兑。
- **草稿包：** "已导出"定义为服务端已生成**可重复获取的固定版本**；下载中断后可再拿到同一版本。

### 12.16 任务认领、配额与真实外呼（评审 21、22）
- **任务认领：** 数据库**原子认领**、带**过期租约**、唯一业务去重键；状态推进和通知入队同一事务；出站优先用供应商幂等能力，结果不明进入对账状态；`tasks` 增加认领与租约字段（写进 `schema` 映射）。
- **IG 每日上限：** 登记用事务同时保证草稿唯一和**指定时区（UTC）**每日上限。
- **配额：** 对计费调用**原子预占额度**，失败和重试计入；真实上传签发、任务执行、通知也设**硬上限**（覆盖 Blob 上传与读取）。
- **真实外呼默认关闭**，由受保护的服务端入口检查当前模式、测试凭据与**目标白名单**（Telegram 固定收件目标；邮件只允许批准的测试地址）。
- **G2 的本项目子集：** 本阶段**不做 G2**（真实资金、真实用户通知、扩大公开范围、主网都在范围外）；将来启用时每项单独授权并留逐项通过证据。
- **验收：** 双 worker、租约过期、发送成功但回执丢失、周任务重跑、当天两条草稿并发登记。

### 12.17 验收固定输入（评审 25）
| 项 | 固定值 |
|---|---|
| 时钟 | 测试时钟入口，起点 `2026-01-05T00:00:00Z`（周一），时区 UTC |
| 汇率 | 6.7 元/美元（你定的固定汇率，测试配置同值） |
| 报价舍入 | 计算全程用整数分；最终金额四舍五入到分；`fx` 展示金额四舍五入到整数元 |
| 重量 | 方巾/围巾 0.2kg、T 恤 0.4kg、帆布袋 0.3kg；最小计费 0.5kg；国内段 20 元/kg；国际段按区域示例单价 |
| 暂停接单 | 打开后新订单预计发货日 = 原值 + 7 天（固定增量，写入 `settings`） |
| 区域路由 | 用例固定 cookie、UA、`x-vercel-ip-country` 头：**普通访客 + 国家头 → 对应区域**；**爬虫 UA（无 cookie，不看国家头）→ `/global`**；两条验收输入明确不同 |
| 预览耗时 | 单张 12 MB 图在测试适配器上 ≤ 10 秒（CI 超时 30 秒）；"几秒内"不再作为断言 |
| 视觉降级 | 用可控开关（`?fx=off` 在测试环境有效）+ 请求清单对照；"首屏新增 0 KB"改为"首屏 HTML 引用的脚本清单与关闭 `visual-fx` 时一致" |
| `/debug` 与业务记录 | 留言和支付用**脱敏记录编号**在 `/debug` 关联（编号可见，内容不可见） |
| 支付补查 | 分两个输入：渠道确认已付款 → 补单为 `paid`；渠道不可达 → 进入"已付未确认"列表 |
| 模板 | 从干净副本运行，覆盖所有承诺可配置项（商家名、品类、价格、区域、卖点、运费表、文案） |
| 观感类 | 人工作品确认、真实沙箱耗时分别记录，不进自动断言 |

### 12.18 评审处理结果（P-C3-adopt）

| # | 处理 | 落在哪 |
|---|---|---|
| 1 | 采纳 | 12.1 |
| 2 | 采纳（交给 E2 / 地基验证项） | 12.2 |
| 3 | 采纳 | 12.3 |
| 4 | 采纳（D-A 轻量方案） | 12.4 |
| 5 | 采纳 | 12.5 |
| 6 | 采纳（D-B 推荐：软关卡） | 12.6 |
| 7 | 采纳 | 12.7 |
| 8 | 采纳 | 12.7 |
| 9 | 采纳 | 12.7 |
| 10 | 采纳（项目级放行密钥为接受的风险，G2 重发） | 12.4 |
| 11 | 采纳 | 12.7 |
| 12 | 采纳 | 12.8 |
| 13 | 采纳 | 12.9 |
| 14 | 采纳（重生成 `modules.json` 时落实） | 12.10 |
| 15 | 采纳 | 12.11 |
| 16 | 采纳（交给 D3 的 `P-D3-write` 验证项） | 12.12 |
| 17 | 采纳（D-C 推荐） | 13.1、`modules.json` |
| 18 | 采纳 | 12.13 |
| 19 | 采纳 | 12.14 |
| 20 | 采纳 | 12.15 |
| 21 | 采纳 | 12.16 |
| 22 | 采纳 | 12.16 |
| 23 | 采纳 | 12.14 |
| 24 | 采纳 | 12.4 |
| 25 | 采纳 | 12.17 |
| 26 | 采纳 | 12.15 |
| 27 | 采纳（交给 D3） | 12.12 |

---

## 13. 需要你决定的 3 题（P-C3-adopt）

> 每题带推荐答案，同意就写"同意"。答完我据此重新生成 `docs/modules.json`，C3 即告完成。

### D-A ⭐ 自动验收和真实沙箱要不要分成两个 Vercel 项目？（评审 4、10）
- 问题：PR、合入后的全量 e2e、两个视口和重试都会打预览。如果预览里放了真实沙箱凭据（Stripe、Telegram、生图/LLM），你刚开通的真实服务可能被整轮 CI 调用，额度和费用不可控；放行密钥又是整个 Vercel 项目级的，将来切成正式站时旧密钥的信任范围会扩大。
- **推荐：** 分成两个项目——`preview`（自动验收，不放任何第三方实测凭据，强制 Mock，放行密钥只对它有效）和 `manual-test`（你的人工窗口，真实沙箱显式开启，独立放行密钥，也是真实定时联调的 Production 部署）。你已有 Vercel Pro，多一个项目的费用以 Vercel 价格页为准【待核实】。
- 不同意的代价：要接受 CI 可能消耗真实沙箱额度，并靠"开关"自觉避免。

我的答案：

### D-B ⭐ 审查批准要不要有 GitHub 层的硬约束？（评审 6）
- 事实：机器账号和 Cezar 共用系统用户，有仓库写权限，`integration` 的 GitHub 审批数是 0。图里的"审查"是软关卡，GitHub 不会拦住"四项全绿但没经审查"的 PR。**但机器账号永远不能合并 `main`，所以影响范围是 `integration`，你在 F2 验收后才会把它合进 `main`。**
- **推荐：** **首个项目接受软关卡**（与手册 3.9 一致），E3 增加演练证明机器账号"不能合并 `main`"，并关闭备用合并通路；稳定后再评估把审查移到 GitHub Actions 并设为必过检查。
- 备选：由你本人合并每个 PR（失去夜间自动合并）。

我的答案：

### D-C 哪些依赖是硬依赖？跳过的板块怎么处理？（评审 17）
- 问题：`schema-m2` 静态依赖批次 1 全部，`schema-m3` 依赖批次 2 全部。所以只是 Instagram 草稿搁置，也会挡住支付和后台。`template-final` 静态依赖全部普通板块，运行时又要"只依赖实际交付的"，冲突。
- **推荐：** 按**实际契约**写硬依赖——`schema-m2` 只依赖 `customize`、`content-library`；`schema-m3` 只依赖 `checkout`；`payments`、`admin` 依赖 `schema-m3` 和 `checkout`；`seo-geo` 依赖 `storefront`、`content-library`。批次之间的"人工验收"是**流程边界**，不是机器依赖。`template-final` 的输入由你在每批交接时登记的"已交付/可跳过"台账生成，并在报告里列出未交付项；`ig-drafts`、`visual-fx` 可跳过，`checkout`、`payments`、`admin`、`customize`、`storefront`、`content-library` **不可跳过**。

我的答案：

### 13.1 答复记录（2026-11-28）

| 题 | 你的决定 | 落点 |
|---|---|---|
| D-A | **轻量方案**：单个 Vercel 项目 + `manual-test` 分支级预览变量 + 脚本配置；不建第二个项目；真实 Cron 联调推迟到上线前 | 12.4、12.7、第 10 节 |
| D-B | 按推荐：首个项目接受软关卡，机器账号不能合并 `main`，E3 演练验证 | 12.6 |
| D-C | 按推荐：按实际契约写硬依赖；批次之间的人工验收是流程边界；`ig-drafts`、`visual-fx` 可跳过，`checkout`、`payments`、`admin`、`customize`、`storefront`、`content-library` 不可跳过；`seo-geo` 没在推荐里提到，**我按"可跳过"处理**（它不是任何板块的硬依赖） | `modules.json` |

---

## 14. 稻米与国内渠道（第 3 版变更，冲突时以本节为准）

> **来源：** 你在 2026-11-28 的补充：稻米接入文档（`xjdao2025/integration` 仓库的 README、`semi-oauth-login.md`、`INDEX.md`，我只读到网页摘要，**`openapi.json` 和 `demo/` 未读**）；你的决定：国内物流与国内发货版本要做、中文入口负责国内；稻米单独给中国用户开一个购买按钮；Semi 登录限定于后台（管理员、师傅），师傅有 Semi 账号；**10 稻米 = 1 人民币**；DEMO 积分和测试账户你正在向主办方要；先做阶段 A（DEMO 积分内测，订单标"内测订单"）。**你没回答的 8 个问题（国内运费表、人民币定价、支付方式、手机号、覆盖地区、国内访问、咨询入口、合规）按我的推荐处理**，列在 14.7。
> **文档自己的提醒：** 稻米与 Semi 的文档都写明"按源码整理，未对线上环境核对"，仓库页面上看不到许可证；所以**行为以联调为准**，且**不搬运其 `demo/` 代码**，按接口自己写客户端。

### 14.1 阶段划分
| 阶段 | 内容 | 条件 |
|---|---|---|
| **A（本期）** | 用 **DEMO 积分**让朋友内测稻米购买；订单标"**内测订单**"，**不通知师傅、不发货**；稻米按钮只在 `/cn`；国内下单、国内运费、国内地址手机号全部做好；Semi 登录用于后台 | 拿到 DEMO 资产和测试收款应用后在 `manual-test` 联调；自动验收用假稻米接口（Mock） |
| **B（以后）** | 真实稻米 + 真实发货 | 满足 `plan-draft.md` 8.6 的"真实收款"启用条件，**并且**你亲手在 `manual-test` 之外的环境设置 `ALLOW_REAL_RICE=true`（与 `ALLOW_MAINNET` 同类的闸：任何自动环境、CI、worker、`preview` 一律不设；变量未设时，`RICE_ASSET_KIND=real` 的配置一律拒绝并抛错） |

### 14.2 稻米支付（`rice-points` 板块，解除悬置，批次 b4，可跳过）
- **接口形态（据文档）：** 商家服务端带 `Authorization: Bearer <应用凭据>` 调 `POST /v1/payment-intents`（`external_order_id` 用我们的订单号；`amount` 为正整数字符串）→ 返回 `checkout_url` → 我们校验收银页的来源和路径后 **303 跳转** → 付款人在稻米收银页用自己的稻米账号确认 → 跳回我们登记的返回地址并附 `rice_order_id` → 服务端 `GET /v1/payment-intents/{id}` 核对**订单号、外部订单号、积分资产 ID、金额、`succeeded` 状态、交易编号**，通过才算已付款。
- **没有回调、没有退款、没有取消、没有失败状态；订单 30 分钟过期。** 所以：
  - **跳回时查询 + 后台定时对账**（覆盖付款人关了页面的情况）；只有 `succeeded` 且交易编号存在才由 `transitionOrder()` 标记 `paid`；"并发的跳回、刷新、对账"只能处理一次（幂等：`external_order_id` + 金额相同返回同一订单；金额不同返回 409 `idempotency_conflict`，我们按订单号加金额作稳定键）。
  - 超过 30 分钟仍是 `pending`/`expired` → 我们的订单回到"待付款（稻米已过期）"，买家可重新发起一次新的稻米订单（新的 `external_order_id` 后缀）。
  - **退款永远人工：** 你从收款钱包手动转回，系统只记退款标记；下单页对稻米路径**多一项必勾确认**："我了解稻米支付的订单退款由人工处理"。
- **汇率：** `rice_per_cny = 10`（配置，`settings`）。稻米金额 = 该订单人民币总额（分）× 10 ÷ 100，**四舍五入到整数稻米**；**整数单位与最小单位是否另有缩放系数，待主办方确认【待验证】**（配置项 `rice_unit_scale`，默认 1）。汇率改动要记审计日志；下单时锁定 15 分钟报价，创建稻米订单后以稻米订单金额为准。
- **身份：** 付款人的稻米账号与我们的订单没有强绑定（买家仍是游客，凭一次性令牌查单）。**订单号 ↔ 稻米交易编号**的对应关系存库，对账时逐笔核对，不信任浏览器传来的金额或状态。
- **环境变量（`env.manifest.json` 的 `manual-test` 模式）：** `RICE_API_BASE_URL`、`RICE_CHECKOUT_ORIGIN`（允许的收银页来源白名单）、`RICE_POINT_ID`、`RICE_PAYMENT_KEY`（服务端密钥，只放本机和 `manual-test` 分支）、`RICE_RETURN_URL`（登记的 HTTPS 返回地址）、`RICE_PAYEE_ACCOUNT_ID`（可选）、`RICE_ASSET_KIND`（`demo` | `real`）。自动预览和 worker 一个都不放，走 Mock。
- **不用：** 文档第 9 节的公开账本历史接口，**不得用于扣减或供应量统计**。
- **自动验收（假稻米接口，不外呼）：** ① 建单 → 跳转收银页（Mock）→ 带 `rice_order_id` 跳回 → 服务端核对 → 订单 `paid`；② 重复跳回/刷新只处理一次；③ 金额不符、资产 ID 不符、状态非 `succeeded`、缺交易编号均**不放行**；④ 付款人关闭页面，由对账补成 `paid`；⑤ 30 分钟过期后订单可重新发起；⑥ 同一 `external_order_id` 金额相同返回同一订单，金额不同被拒；⑦ `RICE_ASSET_KIND=real` 且无 `ALLOW_REAL_RICE` 时启动失败；⑧ 稻米订单金额与汇率、取整的固定用例（见 12.17 扩展）。
- **人工实测（`manual-test`，DEMO 积分）：** 用 DEMO 测试账号真实走一遍收银页与跳回；记录整数单位、过期行为、查询延迟；这些回写 `docs/field-notes.md`。

### 14.3 内测订单（阶段 A 的硬规则）
- 当稻米资产是 `demo`（或支付来自测试适配器）时，订单自动标 `is_test = true`，页面和订单页显示 **"Test order (not fulfilled)" / "内测订单：不会发货"**；**不发给师傅的"制作"队列、不进异常提醒的真实通知、不计入业务统计**；后台有一个"内测订单"筛选。
- `is_test` 订单不得被改为 `in_production`（`transitionOrder()` 拒绝并写审计）；阶段 B 要发货的订单必须是 `is_test = false`，且来自 `real` 资产、满足 14.1 的闸。

### 14.4 国内渠道（`/cn`，国内物流与国内发货版本要做）
- **覆盖（你的决定）：中国大陆 + 香港**。来自香港的访客一律理解为中国，落 `/cn`（`country_region_map` 里 `CN`、`HK` → `cn`）；**支持寄往香港，运费不变**（同样 20 元/kg × 预估重量，国际段为 0）。澳门、台湾仍走原有英文区域流程，不进 `/cn`。
- **价格：** `/cn` 的价格档**单独填人民币**；没填时默认 = 美元价 × **6.7**（你定的固定汇率）四舍五入取整；稻米价格由人民币价推出（14.2）。
- **国内运费（你定：固定 20 元）：** `shippingQuote()` 增加国内分支：**运费 = 预估重量 × 20 元/kg**（配置项 `cn_shipping_per_kg`，默认 20），不足 0.5kg 按 0.5kg 计（即最低 10 元），一口价、差额你承担；**国际段为 0；全国统一，不按省份分档，没有"不可结算的省份"**（因此不需要国内运费表）。我把"固定 20 元"理解为 **20 元/kg**，与你之前给的国内段口径一致；如果你的意思是每单一口价 20 元，告诉我。原国际订单里的国内段 20 元/kg 另按汇率折成美元，不受影响。 香港目的地与大陆**同价**（你的决定：费用不变）；实际承运商是否能寄香港、是否另收费用由你确认，差额你承担。
- **收货信息（`/cn` 必填）：** 先选**收货地区：中国大陆 / 香港**（存 `cn_destination`）。大陆：收货人、手机号（11 位）、省/市/区、详细地址；香港：收货人、手机号（`+852` 加 8 位）、地区（港岛/九龙/新界）、区份、详细地址（**香港没有邮编**，不要求）。手机号与地址一样，**仅在订单进入 `in_production` 及之后对师傅可见**，不进日志、`/debug`、通知；隐私声明要写明。
- **支付方式（`/cn`）：** 银行卡（Stripe 沙箱）、**"用稻米购买"按钮**、加密货币演示；**不做支付宝和微信支付**（待你核实合规后再议）。
- **发货与跟踪：** 后台增加"国内快递公司 + 运单号"字段；发货通知（人工点确认后发）带运单号；周期不变（付款后 7 个自然日制作 + 1 天发出），页面另写"国内运输约 [示例 3～5 天]"。
- **咨询：** 邮箱/留言表单；**先不放微信**（你的决定）；不接自动回复。
- **简繁切换（你的决定）：** `/cn` 页头加一个切换按钮（简体时显示"繁體"，繁体时显示"简体"）。默认简体，选择记在 cookie（和区域选择同类的功能性 cookie），**不另开路径**（因此测试站仍是同一个 `/cn` 页面，无重复页面，`noindex`）。界面语言键新增 `zh-Hant`，`<html lang>` 随之变为 `zh-Hant`。繁体文案**不手写、不用大模型翻译**：地基提供构建期转换脚本，把各板块的 `zh` 消息文件机械转换成 `zh-Hant`（用 `opencc-js`，MIT，选香港用语方案，【待核实：包的许可证与版本】），转换结果提交进仓库并带 CI 一致性检查（改了简体不重新转换会失败）。**不做**：按国家自动默认繁体（只做按钮；你要的话再加）、`hreflang` 区分简繁、独立的繁体路径。
- **访问：** 走**腾讯云香港托管中转**（你的决定），见 14.9；Vercel 自带域名在大陆的稳定性是我听说的风险，**未核实**，所以中转是必需，不是可选。
- **国内合规（你的决定：不需要管）：** 用积分购买实物的相关规则、电商经营者登记与发票、定制商品退换规则、域名与备案——**不再作为 `/cn` 公开展示和收真实数据的启用条件**，我也不做任何判断；`W-09` 里只保留欧盟/英国隐私与 Cookie、Instagram 与目标地区对 AI 内容的披露要求。我没有核实香港节点是否涉及备案。

### 14.5 后台登录：Semi（管理员、师傅），Neon Auth 保留测试与兜底
- **认证适配器与多身份：** 地基交付 `AdminAuth` 接口，**每个登录方式是一个适配器**：`semi`（管理员、师傅的正式登录）、`neon`（测试与兜底）、Mock（CI）。**乡建只接入稻米，不做乡建身份登录**（你的决定，见 14.11）。同一个人可以有**多条登录身份**：`profiles` 只存角色，身份放 **`profile_identities`**（`profile_id`、`auth_provider`、`auth_subject`，唯一键 `(auth_provider, auth_subject)`）；**账号关联只能由你在后台手动添加，不按邮箱或手机号自动合并**（Semi 文档说明这些字段可能为空或未验证，自动合并有被冒用的风险）。登录页按已启用的适配器各显示一个按钮。
- **流程（据文档）：** 授权码 + PKCE S256 + 服务端 `client_secret`；`GET /auth/semi/start` 生成 `state` 与 PKCE 验证串，存服务端并绑定浏览器会话约 10 分钟 → 回调 `GET /auth/semi/callback`：先核对 `state`（属于本浏览器、未过期、未使用，原子消费，拒绝重复参数），再用表单 `grant_type=authorization_code` 换令牌（8 秒超时、不跟随重定向）→ 读 `GET /oauth/userinfo` 取 `sub` → 查/建 `(issuer, sub)` 对应的 `profiles` 行 → **轮换本地会话 ID，写我们自己的登录 Cookie**。
- **令牌：** 登录完成后**丢弃** Semi 令牌，只保留我们的会话（文档里 access token 有效期极长）；日志只记脱敏数据，密钥与令牌不进浏览器、重定向、日志。
- **名单：** 只有你登记过身份（`provider + sub`）的账号能进后台；未登记的登录成功也拒绝并写审计；第一个管理员仍由你绑定；撤销 = 停用该条身份。同一位师傅可以同时登记 Semi 身份和 Neon 兜底身份，任一方式都能进。
- **环境变量：** `SEMI_FRONTEND_URL`、`SEMI_ISSUER`、`SEMI_CLIENT_ID`、`SEMI_CLIENT_SECRET`、`SEMI_REDIRECT_URI`（`manual-test` 与本机，不进自动预览；`redirect_uri` 必须与注册、授权、换令牌三处完全一致）。
- **新增回调入口（出站换令牌不是回调，但登录回跳是）：** 补进 §6：`/auth/semi/callback`（鉴权方式：`state` + PKCE，去重：`state` 一次性）。
- **自动验收（假 Semi）：** 缺失/错误/重复/过期的 `state`、跨浏览器回调、重放、过期 code、错误验证串、`redirect_uri` 不符，**均不创建会话**；未登记的 `sub` 被拒；登录成功后会话 ID 已轮换。
- **人工实测（`manual-test`）：** 管理员与一位师傅各用真实 Semi 账号登录一次。
- **板块归属：** 实现放 `admin`（`src/features/admin/adapters/auth-semi/**`、`src/app/auth/semi/**`），接口和选择逻辑由地基提供。

### 14.6 对计划各处的影响（落在哪）
| 位置 | 变化 |
|---|---|
| 2.1 地基 | 新增 `AdminAuth` 接口与 `neon`/`semi`/Mock 三实现骨架；`ALLOW_REAL_RICE` 闸与 `RICE_ASSET_KIND` 校验；`is_test` 与 `transitionOrder()` 的拒绝规则；`rice-points` 适配器接口升级为含 `createIntent`/`lookupIntent`；`env.manifest.json` 加 `RICE_*`、`SEMI_*` |
| 2.3 / 4.12 迁移 | `schema-m2`：人民币价格列、订单的国内收货字段（收货人、手机号、地区、省市区/区份、详细地址、**`cn_destination`：mainland | hk**）、`is_test`、承运公司与运单号（**不再需要 `cn_shipping_rates`**，`cn_shipping_per_kg` 放 `settings`）；`schema-m3`：`rice_intents`（订单号、稻米订单 ID、状态、金额、过期时间、交易编号、最近核对时间）、`auth_login_states`（含 `provider`）、`sessions`（只存哈希）、**`profile_identities`（取代 `profiles` 上的 `auth_provider`/`auth_subject` 两列）** |
| 4.1 storefront | `/cn` 的联系页只有邮箱/留言表单（**不放微信**）；`/cn` 价格显示人民币；`CN_ENTRY_HOST`（中转域名）按 Host 固定落 `/cn`（14.9） |
| 4.4 checkout | `/cn` 的国内地址表单与国内运费；稻米路径的第四项确认；`is_test` 标记；国内发货信息 |
| 4.6 payments | `PaymentMethodsSlot` 在 `/cn` 额外挂"用稻米购买"按钮；其他区域不显示稻米；原"稻米灰态"验收第 6 条**作废**，改见 14.2 |
| 4.7 admin | Semi 登录适配器；内测订单筛选；国内快递公司与运单号；人民币价格与 `cn_shipping_per_kg` 的编辑页 |
| 4.10 rice-points | 见 14.2、14.3，原"悬置"作废 |
| 第 6 节回调 | 稻米没有回调（跳回 + 对账）；补 `/auth/semi/callback` |
| 第 7 节密钥 | 增加 `RICE_*`、`SEMI_*` 两组，只放本机与 `manual-test` |
| 第 11 节范围外 | 删除"国内物流与国内发货版本""稻米真实对接"中的阶段 A 部分；**阶段 B（真实稻米 + 真实发货）仍在范围外** |
| `modules.json` | `rice-points` 解除悬置，批次 b4，依赖 `schema-m3`、`payments`，可跳过；`admin` 增加 Semi 路径；`template-final` 可选依赖加入 `rice-points` |

### 14.7 你没回答、按推荐处理的 8 项
| # | 项 | 采用的默认 |
|---|---|---|
| 1 | 国内运费怎么算 | **你定：固定 20 元**，按 20 元/kg × 预估重量、不足 0.5kg 按 0.5kg，全国统一（14.4） |
| 2 | 人民币价格 | **你定：固定汇率 6.7**；`/cn` 单独填人民币价，没填默认 = 美元价 × 6.7 取整 |
| 3 | `/cn` 支付方式 | 银行卡（Stripe 沙箱）、稻米按钮、加密货币演示；不做支付宝/微信 |
| 4 | 手机号 | `/cn` 必填，仅制作阶段对师傅可见 |
| 5 | 覆盖地区 | **你改为：中国大陆 + 香港**（香港访客一律落 `/cn`，寄香港费用不变）；澳门、台湾走英文区域流程 |
| 6 | 国内访问 | **你定：腾讯云香港托管中转**（14.9） |
| 7 | 咨询入口 | **你定：先不放微信**，只有邮箱/留言表单 |
| 8 | 合规 | **你定：不需要管**（国内部分不再是启用条件，14.4） |

### 14.8 新增界面名称（追加到第 5 节，由地基锁进 `e2e/support/labels.ts`）
| 位置 | 英文名称（`/cn` 以外不出现稻米与国内表单） | 中文（`/cn`） |
|---|---|---|
| 稻米按钮（仅 `/cn`） | — | 用稻米购买 |
| 稻米退款确认（必勾） | — | 我了解稻米支付的订单退款由人工处理 |
| 稻米订单已创建 | — | 稻米订单已创建，请在 30 分钟内完成支付 |
| 稻米订单已过期 | — | 稻米订单已过期，请重新发起 |
| 内测订单标记 | Test order (not fulfilled) | 内测订单：不会发货 |
| 国内收货表单 | — | 收货人 / 手机号 / 省 / 市 / 区 / 详细地址 |
| 国内运输说明（提示） | — | 国内运费全国统一，无"不可结算省份"（原"国内不可结算"名称作废） |
| 国内运输说明 | — | 国内运输约 3～5 天（示例） |
| 后台登录（Semi） | Sign in with Semi | 使用 Semi 登录 |
| 登录被拒 | This account is not allowed. | 该账号未获授权 |
| 后台国内发货 | Carrier / Tracking number | 快递公司 / 运单号 |
| 内测订单筛选 | Test orders | 内测订单 |
| 收货地区选择（`/cn`） | — | 收货地区：中国大陆 / 香港 |
| 香港地址表单 | — | 收货人 / 手机号（+852）/ 地区 / 区份 / 详细地址 |
| 简繁切换（`/cn`） | — | 繁體 / 简体（随当前语言显示另一个） |

### 14.9 腾讯云香港托管中转（`/cn` 的国内访问入口）
> 你的决定：国内用户通过**腾讯云香港**的一台托管中转访问站点。中转是**基础设施**，不是应用板块；你自己开通和配置，worker 不登录它，也不放任何应用密钥。地基只交付 `docs/relay.md`（配置要点）和一份**不含任何密钥的反向代理配置模板**（`tools/relay/`，受保护路径）。**我没有核实腾讯云香港的规格、价格和是否需要备案。**
- **域名（现在是必需项）：** 中转要对外提供 HTTPS，所以需要一个你自己的域名（W-07 由"不着急"改为"`/cn` 联调前必须"）；证书用免费证书。
- **应用如何认出国内入口：** 配置 `CN_ENTRY_HOST`（中转域名）。请求的 `Host` 等于它时，应用**固定使用 `cn` 区域**，**不使用 `x-vercel-ip-country`**（经中转后 Vercel 看到的是香港）；爬虫与手动切换规则不变。
- **转发头与限流：** 中转转发 `X-Forwarded-For`、`X-Forwarded-Host`、`X-Forwarded-Proto`；应用仅在 `TRUSTED_PROXY_HOSTS` 命中时信任 `X-Forwarded-For` 作为客户端 IP（用于限流和日志脱敏），否则一律用连接方 IP，避免伪造头绕过限流。
- **回调域名必须是买家浏览器实际访问的域名：** 稻米的返回地址 `RICE_RETURN_URL` 和 Semi 的 `SEMI_REDIRECT_URI` 都用**中转域名**，且注册、授权、换令牌三处完全一致；后台 `/admin` 也走这个域名（只有一个回调地址）。**Stripe 回调不走中转**，直接打 Vercel 的固定地址。
- **预览受部署保护的问题（需要你选，已给默认）：** `manual-test` 的预览默认受 Vercel 部署保护，中转要访问它就得带放行头。默认方案：**中转注入放行头**，放行密钥只存在中转的环境变量里，不进仓库、不进日志；这是项目级密钥，风险是中转被攻破时可读本项目任意预览（阶段 A 只有合成与 DEMO 数据，接受）；阶段 B 前必须重新评估。备选：对 `manual-test` 分支关闭部署保护（站点公开但带 `noindex`，仅合成数据）。
- **缓存：** 静态资源可缓存；HTML、API、订单、上传、后台路径一律不缓存，尊重源站的 `Cache-Control`；撤回/下架的媒体路由必须不缓存。
- **信任边界：** 中转终止 TLS，能看到全部明文（含收货人、手机号、地址、上传图），所以只做**不落盘的反向代理**：不存请求体，访问日志不含查询参数和 PII；中转机器只由你登录。
- **大图上传在大陆是否可达是未知数【待验证】：** 浏览器直传 Vercel Blob 走的是 Blob 自己的域名，不经过中转，可能在大陆不稳定。W-13 的实测要覆盖 8～12 MB 的真实上传。**默认降级：** 如果实测失败，`/cn` 在阶段 A 只开放"选择样图"路径，上传路径关闭（不报错，入口不显示），等找到可行的上传通道再开。
- **验收（人工实测，W-13）：** 大陆朋友经中转域名打开 `/cn`、完成定制预览、国内下单页、稻米跳转与跳回、管理员/师傅 Semi 登录；记录能否打开、速度、上传是否成功。

### 14.10 2026-11-28 补充答复记录
| 项 | 你的答复 | 落点 |
|---|---|---|
| 国内运费 | 固定 20 元（按 20 元/kg 理解，待你确认） | 14.4 |
| 汇率 | 固定 6.7（全局，同时用于 `/cn` 人民币默认价与国际订单里国内段的折算） | 12.17、14.4、`config-values.md` |
| 国内访问 | 腾讯云香港托管中转 | 14.9 |
| 微信 | 先不放 | 14.4 |
| 国内合规 | 不需要管 | 14.4 |
| 其余未回复项（3 支付方式、4 手机号必填、5 仅中国大陆） | 按推荐 | 14.7 |

### 14.11 乡建身份登录：本期不做（你的决定：乡建只接入稻米）
- **范围决定：** 乡建只通过**稻米积分支付**接入；后台登录只用 **Semi**（外加 Neon 测试与兜底）。不做独立的乡建/AT Protocol 身份登录，也不再向主办方追问相关文档。
- **依据（供以后参考）：** `xjdao2025/integration` 仓库和 `xjdao.xyz` 都没有给第三方的乡建账号登录入口（`xjdao-article-sharing.md` 明说没有）；黑客松幻灯片（页码按我数的，第 10、11 页大致对应）把官方"数字身份登录"指向 Semi；幻灯片第 18、19 页我读不到。底层身份疑似 AT Protocol，这是推断，我没有读相关仓库的代码。
- **保留的余地：** `AdminAuth` 适配器接口和 `profile_identities` 表保持通用，以后真有官方的第三方登录合同时，可以新增适配器而不改表结构。**本期不留空壳、不加路由、不进验收。**

### 14.12 2026-11-28 再补充
| 项 | 你的答复/我的核对 | 落点 |
|---|---|---|
| 简繁切换 | 加一个按钮就好 | 14.4、14.8、`acceptance-script.md` |
| 乡建身份登录 | **本期不做，乡建只接入稻米**（你的决定） | 14.11 |


---

## 15. 与模板对账后的修订（第 4 版，**冲突时以本节为准，取代下列旧规则**）

> **来源：** 2026-11-28 读了 `main` 上 `template-v1` 带来的 `.ai/bin/*`、`.github/workflows/*`、`.github/scripts/*`、`.github/protected-paths.txt` 的**代码**，并用模板自己的校验函数实测。此前写第 0～14 节时我**没有先盘点模板**，这是疏漏。下面每条结论都有代码位置，**读自代码、未在真实运行中验证的标【待验证】**。

### 15.1 取代关系

| 被取代的旧规则 | 原因（代码依据） | 新规则 |
|---|---|---|
| 0.3、12.1、12.9、4.12 的**三个中央迁移任务** `schema-m1/m2/m3` 与 `db/` 目录 | `guard.mjs` 的 `branchOwner` 只认 `stage-0`、`module/<id>`、`fix/<id>-<n>`，`schema/<id>` 分支会被拒；迁移路径写死 `supabase/migrations/`（`guard.mjs:15`、`migrate-schema.mjs:11`）；`trusted-release.mjs:106` 对无法识别的合入直接报错。实测见 15.6 | **迁移由各板块自带**（15.2）。去掉全部 `schema-m*` 任务；目录保持 `supabase/`（只是目录名，与 Neon 无关，**反转** `plan.md` 0.2 偏离项 ③） |
| 第 1 节的批次 b0～b4、"批次之间由你合并迁移 PR 并启动下一批" | 模板的"批次"只是 `submit-modules.sh <批次ID>` 的运行标识，一次提交整张依赖图；板块按 `dependsOn` 自动放行 | **F1 一次提交整个计划**，没有批次间人工步骤；`modules.json` 不再有批次字段 |
| 12.10 的 `kind`、`skippable`、`optional_deps`、交接台账 `handover_registry`、`report/<批次ID>` 分支名 | `readPlan`/`verifyModules` 只读 `id`、`dependsOn`、`writablePaths`（`batch-state.mjs:17-34`）；`guard.mjs` 的报告分支是 `report/YYYY-MM-DD` | 一律不用。板块失败时，依赖它的下游由模板自动标"跳过"（手册 3.5.3） |
| 12.9 的"迁移表字段映射、`admin` 已付未确认 fixture 放 `schema-m3`" | 同上 | 各板块在自己的迁移里建自己的表；fixture 见 15.4 |
| 12.8、12.16 里的任务注册文件名 `src/features/<id>/tasks.ts` | 模板约定的共享入口是 **`src/features/<id>/jobs.ts`**（`guard.mjs:17` 的 `sharedEntry`），必须在所属板块的 `writablePaths` 里**逐字列出**，且恰好一个板块拥有 | 改名为 `jobs.ts` |
| 12.12 里要求 D3 **新写**的"待对账"终态、台账、重启恢复、超时 | 模板已有：台账 `~/cezar-state/<项目>/<批次>.json`、`reconcile` 状态与原因、重启恢复通知、总时限 12 小时（`batch-state.mjs:8,132-148`、`submit-modules.mjs`） | D3 改为**核对与适配**，不重写（见 15.7） |

### 15.2 迁移与表归属（模板规则）

- **路径与命名：** `supabase/migrations/<14 位 UTC 时间戳>_<板块ID>_<名称>.sql`；板块 ID 必须出现在文件名里，且该路径要落在该板块 `writablePaths` 内（`guard.mjs:80-85`）。每个板块的 `writablePaths` 因此含 `supabase/migrations/*_<板块ID>_*.sql`。`supabase/seed.sql` 只属于地基。
- **SQL 限制（`migrate-schema.mjs:20-137`，读自代码）：** 只接受**追加式**纯 SQL（建表、建索引、建策略、加列、加约束、开行级权限、对业务角色授权）；**每张表必须开启行级权限并有显式策略**；不得对 `public`、`anon`、`authenticated` 授权；不得跨 schema；已执行迁移只追加。
- **自动应用：** 板块 PR 合入 `integration` 后，`integration-merged` → `migrate-integration.yml` **自动**把增量应用到测试库（`business_test`）并发布 `integration-schema` 状态；**只有地基首次建库（`migrate.yml` 的 `bootstrap-test`）需要你手动触发一次**。这就去掉了 F1 里全部的迁移人工步骤。
- **数据库角色与 schema（模板约定）：** `test_migrator`（schema 属主）、`test_web`（应用运行时）、`test_worker`（任务）、schema `business_test`；`prod_*`、`business_prod` 对应生产。**远端的这些角色和 schema 要维护者事先创建**（`local-roles.sql` 第 1 行注释）→ 列入 D1。

**表归属（每张表只有一个创建者；消费者必须在依赖链下游）：**

| 创建者 | 表 |
|---|---|
| `foundation` | `regions`、`country_region_map`、`settings`、`shipping_rates`、`product_weights`、`products`、`product_prices`、`profiles`、`profile_identities`、`audit_log`、`tasks`、`notifications_outbox`、`rate_limits`、`uploads`、`sample_designs` |
| `storefront` | `contact_messages` |
| `customize` | `previews`、`moderation_reviews` |
| `content-library` | `copy_snippets`、`banned_terms` |
| `checkout` | `orders`、`order_items`、`order_events`、`order_tokens`、`cancellations` |
| `ig-drafts` | `ig_drafts`、`ig_publish_log` |
| `payments` | `payments`、`payment_events`、`crypto_demo_addresses` |
| `admin` | `leads`、`forwarders`、`takedown_requests`、`auth_login_states`、`sessions` |
| `rice-points` | `rice_intents` |
| `seo-geo`、`visual-fx`、`template-final` | 无 |

**`payments` 与 `admin` 并行但互不依赖：** 为避免 `admin` 读 `payments` 的表，**支付明细页由 `payments` 自己在 `src/app/admin/payments/**` 提供**（用地基的 `AdminAuth`），`admin` 只读 `orders`。

### 15.3 `modules.json`（第 4 版，已用模板函数验证）

- 字段只有 `id`、`dependsOn`、`writablePaths`（必需）与 `name`、`owns`（供人读）。依赖图：`foundation` → `storefront`、`customize`、`content-library` → `checkout`（storefront、customize）、`ig-drafts`（content-library）、`seo-geo`（storefront、content-library）、`visual-fx`（storefront）→ `payments`、`admin`（checkout）→ `rice-points`（payments）→ `template-final`（全部）。
- **`template-final` 依赖全部板块**，所以任何一个板块失败它都会被跳过。这是有意的：它必须最后单独跑。跳过后你在 F2 修好，再通过驾驶舱手动提交一次 `module/template-final`。
- `docs/modules.json` 本身在受保护路径里，只能经 PR 合入 `main`。

### 15.4 受保护路径对板块的影响（`.github/protected-paths.txt`，读自文件）

- `^src/lib/` **整体受保护**：板块不能改共享契约、适配器、数据库访问层。板块自己的适配器实现放 `src/features/<id>/adapters/`。
- `^e2e/fixtures/` 受保护：**板块的测试夹具放 `e2e/features/<id>/fixtures/**`**。
- `^supabase/` 受保护，但**迁移文件**在守卫里单独放行（追加、命名含板块 ID、在 `writablePaths` 内）。
- `^src/features/[^/]+/jobs\.ts$` 受保护，但**所属板块逐字列出后**可改（共享入口规则）。
- `^docs/modules.json$`、`^\.env\.example$`、`^\.gitignore$`、`^\.ai/`、`^\.github/` 受保护。

### 15.5 地基必须交付的 Neon 适配（给 `foundation-delivery` 任务和 E2 维护者安装的清单，**读自代码、均【待验证】**）

模板的 Supabase 绑定其实不深，要改的只有这几处：

| 位置 | 现状 | 要做 |
|---|---|---|
| `migrate-schema.mjs:148-153` | 连接串必须来自 `SUPABASE_PROJECT_REF` 指定的 `*.pooler.supabase.com`，且只允许 `sslmode` 一个查询参数 | 改成按 `EXPECTED_DATABASE_HOST`（Neon 主机名）核对；**迁移用 direct 连接，应用用 pooled 连接** |
| `migrate.yml`、`migrate-integration.yml` | 要求 `SUPABASE_DB_CA_CERT_BASE64` 非空并导出 CA 证书；用 `supabase gen types --db-url` 生成类型 | Neon 用公共 CA，去掉自定义证书要求；`supabase gen types --db-url` 能否对 Neon 工作【待验证，以 bootstrap-test 首次运行为准】 |
| `db-advisors.yml` | 调用 `api.supabase.com/.../advisors/security` | 改为用只读体检角色直接查询：所有表是否开启行级权限、有无全放开策略、应用角色是否为属主或带 `BYPASSRLS`（见 12.13） |
| 变量与密钥 | `SUPABASE_PROJECT_REF`、`SUPABASE_ACCESS_TOKEN`、`SUPABASE_DB_CA_CERT_BASE64` | 不配；保留 `TEST_MIGRATOR_DATABASE_URL`、`SCHEMA_DATABASE_URL`、`EXPECTED_DATABASE_HOST`、`MAINTAINER_GITHUB_LOGIN`、`REVIEWED_MIGRATION_SHA`，以及 e2e 的 `TEST_VERCEL_*` 五个变量 |
| `supabase/setup-cli` | 工作流里装 Supabase CLI 仅为生成类型 | 若上面的类型生成可行就保留（只是个命令行工具），否则换 `pg-meta` 或 `kysely-codegen` 之类，另评估 |

**这些 `.github/` 文件都在受保护路径里**，机器账号没有 `workflow` 权限，所以由地基放进 `stage0/github/`，**你**在 E2 动作 2～3 安装（与 12.2 一致）。

### 15.6 验证记录（已执行）

- 用模板的 `verifyModules`（`.ai/bin/batch-state.mjs`）跑**旧** `modules.json`（`main` 当前版本）→ **拒绝**："Invalid plan record for foundation"（字段名 `depends_on`/`writable` 不被识别）。
- 用同一函数跑第 4 版 → **通过**（12 个板块，无环）。
- 用模板守卫的 `checkChanges` 模拟板块 PR：自有路径加自有迁移加 `jobs.ts` 加开关 → **通过**；迁移文件名含他人板块 ID、改 `e2e/fixtures/`、改他人板块代码、`schema/<id>` 分支、板块 PR 指向 `main` → **全部被拒**。
- **未验证：** 迁移 SQL 校验器对我们将来的 SQL 的实际行为、`supabase gen types` 对 Neon、`migrate-integration` 的自动应用、`submit-modules` 对新依赖图的实际放行。

### 15.7 对 D3 的影响

模板**已经带了**四张工作流图（`.ai/cezar/workflows/`）和 `.ai/bin/*`（含 `smoke.sh`、`submit-modules.sh`、`wait-checks.sh`、`automerge.sh`、`wait-merged.sh`、`ci-red.sh`、`setup-worktree.sh`、`delivery.sh` 等）。**`P-D3-write` 的"从零写"不再适用**：D3 改为①逐项核对这些文件与已装 Cezar 版本相符，②跑 `smoke.sh` 冒烟，③只对确实需要适配的地方改（例如 Neon），并说明理由。`setup-worktree.sh` 模板已有，地基只需核对。

### 15.8 其他

- **总时限 12 小时**写死在 `batch-state.mjs:8`（`terminalHours = 12`）。依赖链有 5 层，**我无法估计 12 小时够不够**；首夜观察后如需调整，要改这个受保护文件，走 PR 到 `main`。
- 12.5 的 `required-tests.json`、12.3 的 `assert-target.ts`、12.7 的 `env.manifest.json` 仍由地基交付（它们不与模板冲突，但模板是否已有同类机制我**没读**：`.github/scripts/preview-evidence.mjs` 看起来与部署来源核对有关，地基任务开始前先读）。

### 15.9 加密货币：不采用 CryptoPay（2026-11-29 决定，取代 4.6、第 6/7 节、12.7、14 里所有 CryptoPay 的写法）

- **决定：** 不部署、不对接 CryptoPay。理由：它不能用于主网（评估见 `docs/cryptopay-evaluation.md`，已存档备查），仅为测试网演示单独部署和加固一台服务不值得。`payments` 板块里原来的 `src/app/api/webhooks/cryptopay/**` 路径、"评估任务"、CryptoPay 的密钥与回调地址一并删除。
- **本期加密货币的做法：** `payments-crypto` 适配器保持，默认模式是**地址展示演示**（展示测试网收款地址和二维码，订单状态不变，页面标"演示模式，不会确认到账"，表 `crypto_demo_addresses`）。**不部署任何监听服务。**
- **主网路径（待你决定，D1 前不阻塞）：** 候选与已核实的事实见 `docs/crypto-mainnet-options.md`。核心结论：Stripe 的加密支付**只有稳定币**（USDC/USDP/USDG），且商户所在地有限制；要 BTC/ETH/SOL 原生币的主网收款需要自托管（BTCPay）或第三方网关，各有取舍。选定前，主网入口保持不存在（`ALLOW_MAINNET` 闸不变）。
- **D1 要做的唯一一件事：** 在你的 Stripe 账号的 Dashboard → 支付方式里，**确认"稳定币支付"对你的收款主体是否可开通**。这一步零成本，并且决定主网路径能不能走 Stripe。

### 15.10 加密货币支付流程与退款（2026-11-29 决定，取代 15.9 里"只做地址展示演示"的临时写法，以及 4.6、第 5 节里 Crypto (demo) 的写法）

> **背景：** 不用 CryptoPay，也不自写多链监听；改成"买家选方式 → 付款 → 提交交易哈希 → 我们只验证这一笔交易"。**本期只做测试网；主网仍受 `ALLOW_MAINNET` 闸控制，由你亲手放开。** 这套设计的依据是 2026-11-29 与你的讨论：订单量很少、金额不同、接受实付金额带唯一尾数、金额对不上就退款、只放白名单。

**15.10.1 资产白名单（配置，受保护）**
- **本期（测试网）：** Sepolia 上的 USDC；比特币测试网（testnet3）的 BTC。**主网用哪条链、哪些资产，另行决定**，决定前主网链在配置里不存在。
- 白名单精确到**链 ID + 资产 + 合约地址**（BTC 无合约）。不在白名单的代币一律不识别、不退款（防假代币和粉尘攻击）。
- 收款地址放 `src/lib/crypto/addresses.ts`（`^src/lib/` 受保护，由地基交付）：**不能经管理后台修改，改地址必须走 PR 并由你批准**；e2e 断言页面显示的地址等于配置。

**15.10.2 买家流程**
1. 买家在 `PaymentMethodsSlot` 选"加密货币"，**先选链和资产（白名单内）**，再选**付款方式：链上钱包转账 / 交易所转账**。
2. **退款地址：**
   - 选"交易所转账"：**必须手动填退款地址**（交易所的来源地址通常是公用热钱包，退回去不会入买家的账）。
   - 选"链上钱包转账"：**以太坊系和 Solana 默认使用付款地址，买家须勾选确认；比特币一律要填**（一笔交易可能有多个输入地址和找零）。
   - 按链校验地址格式和校验位，**要求填两次**，并提示"填错无法找回"。退款地址按个人数据处理，不进日志、`/debug`、通知。
3. **选好、填好之后才显示付款信息**，同时开始报价锁定计时：链、资产、收款地址、二维码、**应付金额（含唯一尾数）**、有效期倒计时、"只能用该链""金额必须完全一致""付错链或错币不退"。
4. 买家付款后**提交交易哈希**；我们用 `chain-verifier` 适配器只验证这一笔交易，通过则订单标 `paid`（测试网订单按 14.3 标 `is_test`）。

**15.10.3 金额与尾数**
- 按下单时汇率换算币量，加**唯一尾数**区分订单。尾数**按资产折算为不超过配置上限的法币价值**（默认 0.5 美元），不是一律"小数点后四位"（BTC、ETH 的四位对应法币金额很大）。页面写明实付与报价的差额。
- 同一（链、资产、地址、金额）在订单有效期**加缓冲期内不复用**（默认缓冲 7 天，配置）。**比较链上区块时间与报价窗口**，窗口外的付款不自动记到任何订单。

**15.10.4 验证规则（`chain-verifier`）**
全部满足才算已付款：链 ID 与白名单一致；收款地址等于该订单报价的地址；代币合约在白名单；金额 **≥** 应付；确认数达到该链配置；区块时间在报价窗口内；**交易哈希在 `crypto_submissions` 里唯一**（同一哈希只能用一次）。任何一条不满足，不标 `paid`。

**15.10.5 退款规则（你的决定）**
- **退款：** 金额对不上（少付或多付）、迟付、重复付、对不上订单，且资产在白名单内。链上手续费从退款额里扣，下单页提前说明。
- **不退（页面提前告知）：** 付错链、付错币、非白名单代币、粉尘攻击。
- **审批：** 管理员在支付管理页点"批准"，生成**退款待办**（收款地址取买家填的、币种、金额）。
  - **主网：服务器不持有私钥。** 待办状态"待签名"，你在硬件钱包或冷钱包里手动签名，把交易哈希填回，才变"已退款"。
  - **测试网：** 可用放在 `manual-test` 的**测试私钥**自动退款（密钥分层表允许）。
- 首期订单的"退款"本来就只记录标记；真实链上退款只发生在测试网。

**15.10.6 密钥策略**
服务器和任何自动环境**不放主网私钥或助记词**（B.7 与"生产密钥和不可逆操作永远由你亲手做"的红线不变）。以后订单多了，先用多签过渡；**云端密钥服务或托管签名服务已列入未来开发方向（`clarified-requirements.md` 第 14 节）**，先做威胁评估，本期不做。

**15.10.7 表与路径（`modules.json` 已同步）**
`payments` 板块自带迁移，创建 `crypto_assets`（白名单）、`crypto_quotes`（订单、链、资产、金额、尾数、地址、退款方式与退款地址、有效期、状态）、`crypto_submissions`（`tx_hash` 唯一）、`crypto_refunds`（待签名/已退款、交易哈希、批准人）。`crypto_demo_addresses` 取消。用户页在 `src/app/[region]/pay/**`，审批页在 `src/app/admin/payments/**`。**地基新增适配器接口 `chain-verifier`**（mock 返回夹具交易；真实实现在 `src/features/payments/adapters/` 用公共 RPC 查单笔交易）。

**15.10.8 验收（自动，全 Mock 链；取代 4.6 第 5、8 条）**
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

**15.10.9 新增界面名称（地基锁进 `e2e/support/labels.ts`）**
| 位置 | 英文 | 中文（`/cn`） |
|---|---|---|
| 链与资产选择 | Choose network and asset | 选择链和资产 |
| 付款方式 | Pay from my wallet / Pay from an exchange | 链上钱包转账 / 交易所转账 |
| 退款地址 | Refund address / Confirm refund address | 退款地址 / 再次输入退款地址 |
| 退款地址提示 | A wrong refund address cannot be recovered. | 退款地址填错无法找回 |
| 使用付款地址 | Refund to the address I pay from | 退款到我的付款地址 |
| 金额提示 | Send exactly this amount. | 请转入与此完全一致的金额 |
| 链提示 | Use this network only. Wrong network or token is not refundable. | 只能使用该链；付错链或错币不予退款 |
| 提交交易 | Transaction hash / Submit | 交易哈希 / 提交 |
| 退款审批 | Approve refund / Awaiting signature / Refunded | 批准退款 / 待签名 / 已退款 |

**15.10.10 仍标【待验证】：** 测试币能否顺利获取；公共 RPC 的可用性与限流；`chain-verifier` 对 Sepolia USDC 和比特币测试网交易的实际查询行为。
