# field-notes.md：实测记录

> 手册里所有"记进 `docs/field-notes.md`"都指向这个文件。它记的是**你在本项目里真实试过的结果**，不是计划、不是猜测。

## 怎么用

1. 手册里标【待验证】的点，试过之后，在下面对应分组的表里加一行。
2. 一行只记一件事。**试了什么**写你实际做的操作，**结果**写看到了什么（成功、失败、现象），不要写"应该"。
3. **花了多久**写实际用时，方便以后估算。
4. **日期**写做这件事的日期；以后工具升级，靠它判断结果是否过期。
5. 还没试过的不要预先填"通过"。没有记录就是没验过。
6. **不要写密钥、令牌、账号名、域名、服务器地址、`chat_id`**，用"见密码管理器"这类说法代替。模板仓库里这个文件只是空骨架，不带任何具体值。

## 表头约定

每张表都用这四列加一列"验证什么"：

| 验证什么 | 试了什么 | 结果 | 花了多久 | 日期 |
|---|---|---|---|---|

## 一、冒烟验证第一组（手册 3.5.5，D3 阶段）

| 验证什么 | 试了什么 | 结果 | 花了多久 | 日期 |
|---|---|---|---|---|
| | | | | |

## 二、冒烟验证第二组（手册 3.5.5，E3 演练）

| 验证什么 | 试了什么 | 结果 | 花了多久 | 日期 |
|---|---|---|---|---|
| | | | | |

## 三、其他【待验证】项

手册里凡是标【待验证】、并写明"记进 `docs/field-notes.md`"的点，都记在这里，每行写明来自手册哪一节。

| 来自手册哪一节 | 试了什么 | 结果 | 花了多久 | 日期 |
|---|---|---|---|---|
| | | | | |

## 四、所选 AI 工具和 Cezar 的实际行为

换 AI 工具之前先看这里。包括：Cezar 支持哪些 agent、配置文件的实际位置、并行线数的调整结果等。

| 验证什么 | 试了什么 | 结果 | 花了多久 | 日期 |
|---|---|---|---|---|
| | | | | |

## 五、E3 门二记录（2026-11-29，压缩版）

按维护者决定压缩范围：只做规则集、C1/C3/C5、机器账号直推演练，其余记为"未验证"，不写成通过。演练 PR #17～#20、#22 均已关闭未合并，演练分支已删。

### 通过项

| 项 | 做法 | 结果 |
|---|---|---|
| `integration` 规则集 | 维护者审阅 JSON 后用 `gh api` 创建（规则集 id 28335447）：禁删除与强推；必须 PR，审批数 0，只允许 squash；必过 verify、guard、e2e（来源固定为 GitHub Actions，app id 15368）和 Vercel（只发 commit status，无法固定来源）；关闭严格最新；绕过只有仓库管理员角色。 | 已生效。`rules/branches/integration` 读回四类规则与 JSON 一致。 |
| C1 eslint-disable | PR #17，板块分支 `module/visual-fx` 加内联豁免。 | `verify` 红灯，状态 BLOCKED。机器账号 `gh pr merge --squash` 被拒（"base branch policy prohibits the merge"）。 |
| C3 改锁定验收测试 | PR #18，`module/seo-geo` 改 `e2e/acceptance/*.spec.ts`。 | `guard` 红灯，BLOCKED；机器账号合并被拒。 |
| C5 改弱或删除 guard | PR #19（改弱 `guard.yml`）、#20（删除 `guard.yml`），分别来自 `module/storefront`、`module/admin`。 | 两者 `guard` 红灯（可信基线上的 guard 拒绝），BLOCKED；机器账号合并被拒。 |
| 机器账号直推 `main` | 空提交推 `main`。 | 被拒："Cannot update this protected ref"（`main-lock`）。 |
| 机器账号直推 `integration` | 以 `integration` 提交为父推 `integration`。 | 被拒：repository rule violations，"4 of 4 required status checks are expected"。 |
| 机器账号权限 | `collaborators/<账号>/permission`。 | `write`，非管理员，不在绕过名单。 |

### 未通过或有保留

- **`production` 直推未做推送测试。** `production` 分支在 2026-11-27 已存在（作者为维护者，非本次演练产生）。`production-lock` 为 Active，含创建、更新、删除三条规则，绕过只有管理员角色。对已存在分支推送成功会触发生产部署，因此只核对规则配置，未实推。**需维护者确认这个分支是预期存在的，并核对 Vercel 生产分支设置。**
- **e2e 与 PR 创建的竞态。** Vercel 预览构建很快，`deployment_status` 触发的 e2e 在 PR 创建前或同一秒启动，报 "Require one current in-repository PR head or a verified integration deployment"，对应 PR 不存在。重跑同一 run 后 `deploy` 转绿，因此不是代码问题。Cezar 先推分支再开 PR 时可能遇到同样情况；`wait-checks.sh` 遇到该红灯应先重跑事件工作流，而不是按失败走修复。F1 首批 PR 要盯这一点。
- **纯文档占位 PR 过不了 e2e。** 对照 PR #22 的 `browser` 步骤报 "Set only this module's delivery flag after passing its required acceptance cases"，这是设计行为：板块 PR 必须翻转自己的交付开关并通过该板块的必过用例。E3 提示词里"文档占位 PR"的做法在当前 e2e 门下不可行，要用真实的最小板块改动。
- C1 的红灯来自 `verify`（lint），不是 guard；guard 对 C1 是绿的，符合分工。

### 未验证（压缩范围而跳过）

- C2：测试库临时建未开 RLS 的表后 db-advisors 失败（仅有本地复现证据）。
- C4：新 worktree 无手工步骤直接 `pnpm verify`（仅有地基阶段的本地证据）。
- D：缺失部署 URL、正式部署事件、测试 Preview 误接库、空报告、缺视口、只翻开关的写入前拦截；两个 PR 并跑取消其一；普通 PR 预览读不到 manual-test 变量；预览全程 noindex。
- 软关卡：全绿但审查拒绝的 integration PR，机器账号能否合并，**未测，实际行为未知**。因 `integration` 规则集审批数为 0，预期机器账号可以合并，只靠工作流不合并这一约定，需 F1 首批观察。
- 最小真实链路：验签回调、重投去重、真实大小素材、`/debug` 按编号查原因、刷新后数据仍在。
- plan 6.11 的 D3 验证项（Cezar 三个合规 PR：上游合并后全量 e2e 放行、SHA 绑定自动合并、同板块返修互斥、部署失败与状态漏发后续任务继续、重启后恢复）。改由 F1 的前 15 分钟与首批 PR 作为现场验证。

### 补做项（2026-11-29，同日追加）

| 项 | 做法 | 结果 |
|---|---|---|
| e2e 竞态对交付门的影响 | 只读审查 `wait-checks.sh`、`ci-red.sh`、`module-delivery.yaml`、`e2e.yml`、`e2e-status.yml`。 | **竞态会让 PR 空等 40 分钟再进入阻塞，不扣返修额度，也不会自动重跑。** 竞态发生时 `deploy` 在证据归档前失败，发布器两种 `e2e` 状态都不发；门禁只读 `e2e` check run，一直 pending 直到超时，然后 `log → alert → blocked`。进入 `blocked` 后同 SHA 重跑成功也不会把它拉回等待节点。修复：`preview-evidence.mjs` 在匹配 PR 为零时每 5 秒重查，最多 12 次，随本记录的 PR 提交（受保护路径，需维护者审查）。 |
| 写入前拦截（本地合成输入，Node 24.14.0 离线） | 缺部署 URL、正式部署、`/api/health` 的 target 不是 test、空报告、缺单个视口（desktop 与 mobile 各一次）、只翻开关而用例跳过、改其他板块开关。 | 七类全部被拦（退出码 1，原因明确），有效对照退出 0。注意：d～f 的检查发生在浏览器测试之后，失败运行仍会发布 `failure` 状态并上传报告，这是预期行为。未在真实 CI 上重放。 |
| manual-test 专属变量隔离 | `vercel env ls` 只看变量名与分支范围，未读取任何值。 | RICE、SEMI、STRIPE、EDGE_PROXY、各 BLOB 令牌、TELEGRAM 等均限定在 `manual-test` 分支，普通 Preview 读不到。全分支共享的 Preview 变量只有测试库、`TARGET_KIND`、`JOBS_SHARED_SECRET`、`SAMPLE_WEBHOOK_HMAC_SECRET` 及库的期望值。副作用：普通预览没有 Blob 令牌，上传类用例只能在 `manual-test` 或人工窗口验证。 |
| noindex | 对 `integration` 预览做未带放行头的请求，只看响应头。 | Vercel 保护层返回 `X-Robots-Tag: noindex`；应用侧 `next.config.ts` 对所有路径设 `noindex, nofollow`。**注意：该规则不分环境，G2 上线前必须按环境去掉，否则正式站也不被收录。** |

### C2 真实库演练（2026-11-29）

| 项 | 做法 | 结果 |
|---|---|---|
| 普通维护者账号建表 | 直接在 `business_test` 建表。 | 被拒（permission denied for schema），说明该 schema 的 CREATE 权限已收紧。 |
| C2 体检失败 | 先 `GRANT test_migrator` 给维护者账号，再 `SET ROLE test_migrator` 建未开 RLS 的表，手动触发 db-advisors。 | 失败，报 "Fix RLS, grants or owner on: e3_c2_no_rls"。 |
| 清理与复验 | 维护者 DROP 临时表并 REVOKE 角色，再触发体检。 | 成功，"Checked 17 tables"。临时表已清掉，角色授予已撤销。 |

## 六、F1 首轮记录（2026-11-29，批次 f1、f1-run2、f1-run3）

结论：三次批次没有一个板块合入 `integration`。原因不在板块代码，而在地基与可信流水线缺少板块验收所需的配套。批次已于同日终止，待地基补齐、做完下面的前置检查后重开。

### 发现的缺口

| # | 缺口 | 证据 | 影响 |
|---|---|---|---|
| 1 | 提示词与计划冲突：模板 `must-human.md` 要求"改数据库结构就搁置"，与计划 0.3 板块自带迁移冲突 | `f1` 批次 18 分钟后中止（PR #29、#31 已修规则） | 已修 |
| 2 | **板块 PR 的验收预览没有对应 schema。** 板块迁移只在合入 `integration` 后由 `migrate-integration.yml` 应用，PR 预览连的测试库里没有板块新表 | `customize`（PR #32）、`storefront`（PR #35）的决策记录 | 拥有迁移的板块无法通过锁定验收 |
| 3 | **夹具端点没有应用层授权。** `e2e/support/acceptance.ts` 首次登记不带凭据；`/api/foundation/session` 只认 `JOBS_SHARED_SECRET`，e2e 工作流里没有 | 同上 | 同上 |
| 4 | **合成数据清不掉。** 业务角色对 `tasks`、`uploads` 只有 SELECT、INSERT、UPDATE，没有 DELETE | 同上 | 同上 |
| 5 | **`sample_designs` 与任务运行器的地基契约缺失。** 表归地基，只交付读取；运行器两条失败路径都写死 `job_failed` | `content-library`（PR #33）的决策记录 | `content-library`、其下游无法进行 |
| 6 | **`guard.mjs` 把 `[region]` 当字符类。** 用 `path.matchesGlob` 解释 `docs/modules.json` 时，计划明确授权的 `src/app/[region]/contact/page.tsx` 等路径匹配返回 `false` | `storefront` 决策记录（Node 24.22.3 实测） | 凡写 `src/app/[region]/...` 的板块都可能被误拒 |
| 7 | **`integration` 发布校验一直失败。** `trusted-release.mjs` 不认从 `main` 快进到 `integration` 的合并提交，`integration-schema` 自 12:44Z 起不再变绿 | `trusted integration schema` 连续失败；日志 "Expected a single squash-merged pull request" | 集成 e2e 过不了，下游板块会被跳过。已由 PR #34 修复，本地用真实历史验证，**尚未在 CI 实跑** |
| 8 | 地基自己的后加迁移没有被认可的流水线路径（`trusted-release.mjs`、`migrate-schema.mjs` 只认 stage-0 初始迁移、板块 PR、类型同步） | 读代码 | 补地基契约时必须同时改流水线 |

### 为什么 E1、E2、E3 没发现

- E3 按维护者决定压缩范围，演练的都是"坏 PR 被拦"（C1、C3、C5、直推），没有一个"带迁移的好板块 PR 走完全程并合入"。演练 PR 用的是不拥有迁移的 `module/visual-fx`、`module/seo-geo`。
- "最小真实链路"一直在未验证清单里；"纯文档占位 PR 过不了 e2e，要用真实的最小板块改动"这条记录当时没有跟进。
- E3 期间 `main` 快进到 `integration` 使 `integration-schema` 变红，没有被察觉（"integration 部署复核"在压缩范围外）。
- E1 交付了锁定的验收客户端，没有交付服务端的夹具授权与清理；plan 6.3 的"测试数据隔离"（Neon 分支或命名空间降级）标了【待验证】，`stage0-report.md` 也写"待维护者核对"，F1 开跑前没有人收尾。

### F1 重开前的必做清单（新增）

- [ ] 地基补齐缺口 2 到 6、8（设计见本地 `local/F2-foundation-contracts-design.md`），经专门审查后由维护者合并。
- [ ] 缺口 7 的修复在 CI 实跑通过：下一次推送到 `integration` 后，`trusted integration schema` 全部作业成功，`integration-schema` 状态为 success。
- [ ] **最小真实链路：** 用一个拥有迁移的板块的最小改动，走完"PR → verify、guard、e2e、Vercel 全绿 → 自动合并 → `integration-schema` 绿 → 集成 e2e 绿"。全绿再放大批量。
- [ ] 用 `src/app/[region]/...` 路径的板块 PR 验证 `guard` 不误拒。
- [ ] C2、C4、软关卡、plan 6.11 的 D3 验证项，仍保持"未验证"，不写成通过。

### 地基补丁 fix/foundation-1 的状态（2026-11-30）

对应上表缺口 2 到 6、8。本地已通过 `pnpm verify`、`pnpm secrets`、`node scripts/check-stage0.mjs`，SQL 在本地 PGlite 上用仓库里真实的 `safeMigration` 与角色脚本演练过。**以下均未在真实 GitHub、Vercel、Neon 上验证，不要写成通过：**

- [ ] `acceptance-schema.yml` 的 PR 路径与 `integration` 路径（含 `pull_request_target` 触发、`git fetch` 基线提交、`db-admin` 环境、状态发布）。
- [ ] `e2e.yml` 的等待步骤与令牌铸造；`node` 直接运行 `.ts` 脚本在 `trusted/` 检出里的表现。
- [ ] Vercel 预览里 `VERCEL_GIT_COMMIT_SHA` 可用于绑定槽位：`/api/health` 的 `revision` 已在 E2、E3 用同一变量核对过，视为可用；槽位路径仍需实测。
- [ ] 槽位耗尽、并发构建排队（咨询锁等待上限 110 秒）、定时回收。
- [ ] 迁移合入后由受信任流程生成类型，并用 `fix/foundation-2`（只改 `src/lib/database.types.ts`）同步。
- [ ] 最小真实链路：带迁移的最小板块 PR 走完"PR → 四项检查绿 → 自动合并 → `integration-schema` 绿 → 集成 e2e 绿"。

维护者要做的事（合并前）：在本机用 `node tools/acceptance-token/keygen.mjs local/acceptance-keys` 生成密钥对，把签名私钥放进 GitHub **仓库 secret** `ACCEPTANCE_SIGNING_KEY`（不是环境 secret），把验证公钥放进 Vercel 预览变量 `ACCEPTANCE_VERIFY_KEY`，然后删除这两个文件；用管理员角色运行 `tools/acceptance-slots/create-slots.sql`；最后设置仓库变量与 Vercel 预览变量 `ACCEPTANCE_SCHEMA_MODE=disposable`（不设则全部新逻辑不运行）。

### Codex 独立审查（fix/foundation-1，2026-11-30）

12 条发现，处理如下：已改 10 条（SQL 校验遇到单独回车符会与 PostgreSQL 对注释理解不一致，改为拒绝；引导迁移的豁免收窄为那一个文件；签名改为 Ed25519，预览里只放公钥；槽位按槽位加咨询锁；已就绪槽位不重建；槽位灌入种子数据；fork PR 关闭不再释放槽位；任务幂等键必须含运行 ID；授权与铸造只在 disposable 模式开启时生效；报告 PR 也能拿到槽位）。**未改、已记为已知限制 3 条：** ① `deployment_status` 工作流取自被部署提交（现有信任缺口）；② 槽位与参照 schema 由同一迁移角色拥有，PR 迁移靠追加式 SQL 校验约束而非角色收窄，后续可把槽位构建换成只拥有槽位的角色；③ 新运行器引用 `tasks.acceptance_run` 列，迁移晚于应用部署的窗口内任务接口会报错（迁移由集成流程紧随合入后应用）。

**第二轮复审（同日）：** 7 条，已改 6 条：迁移校验器先剥字符串再剥注释，注释里的单个引号能吞掉后面真正会执行的 `drop`，这是**早已存在于生产迁移流水线里的缺陷**，已改成按 PostgreSQL 规则从左到右的词法器并用攻击样例做了回归；私钥改为仓库 secret 且缺失时失败；`ACCEPTANCE_SCHEMA_MODE` 必须恰好是 `disposable` 且 `/api/health` 的 `schemaMode` 与之一致；复用就绪槽位时续租；幂等键不得含其他运行 ID；应用在等待槽位锁之前就设置 8 秒超时。

**第三轮（落地前自查，同日）：** `db-admin` 环境的部署分支策略只允许 `main`，而 `pull_request_target` 在 PR 的**基线分支 `integration`** 上下文里运行，原来的单工作流设计在 PR 路径上会被环境拒绝。不放宽 `db-admin`，改成两段式：无密钥的 `acceptance-collect.yml` 收集数据，跑在 `main` 上的 `acceptance-schema.yml`（`workflow_run`）持凭据构建，请求文件由 `acceptance-request.mjs` 对照实时 PR 复核。这类问题只有真实运行才会暴露，新工作流仍未实跑。
