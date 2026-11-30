# admin 交付搁置

本次在 `module/admin` 的基线 `cd79a2c` 核对计划 4.7、6.8、6.9 和第 9 节。会话查询入口、派生运行、订单状态转换和异常信号接口已接入地基或 checkout，可以沿用。交付开关为 `false`，锁定验收未执行。

## 需要地基变更

1. **请安排 checkout 提供只在签名验收运行内启用的订单种子契约。** `src/features/checkout/acceptance.ts` 的 `seedRun` 使用固定的 US 运费报价和 `fixturePreview`，只接受状态、内测标记、运费和暂停天数。它未传入收货信息，`src/features/checkout/orders.ts` 的 `insertOrder` 会将地址写为 SQL NULL。锁定用例 `admin:order-data-visibility` 要求管理员与两位师傅从真实订单读取合成收货数据。普通下单只在国内目的地校验并保存地址，也不接受用例指定的合成手机号。另一个锁定用例 `admin:withdraw-media` 要求买家和后台读取同一上传及预览，并在撤回后对原 URL 返回 404。现有 checkout 种子把订单快照指向静态样图，即使另设 customize 运行生成了上传及预览，订单也没有指向它。建议由 checkout 扩展现有 `seedRun`，验证并持久化合成收货信息及对同一受控上传预览的引用，保持现有调用默认值与清理接口。admin 按计划第 9 节调用两边种子与清理接口。
2. **请由地基初始化共享配置 `rice_demo_amount`。** 计划 4.7 要求两类后台人员可修改该金额并记录审计，12.1 已定默认值为 10。受保护的 `supabase/seed.sql` 目前只初始化了 `rice_per_cny` 等配置，checkout 读取不到 DEMO 金额时使用 10。地基对 `settings` 只给运行时 web 角色 UPDATE，更新缺失行将影响零行。用现有 `safeMigration` 校验器复核，板块迁移中的 INSERT 被拒绝。建议地基按受审的数据初始化流程补齐配置行，继续使用现有管理员更新权限。

按计划 0.3 和第 9 节，等待上游契约进入集成基线后再恢复 admin 实现及桌面、手机锁定验收。若暂缓，保留 false 交付状态，无关板块继续。

## 本地验证

Node 24.22.3、Corepack pnpm 10.28.2。 `timeout 40m corepack pnpm verify` 通过，含类型检查、lint 和 150 项测试。 `corepack pnpm secrets` 通过。以上为基线检查。

## 决策记录（第 3 步，2026-11-30）

依据：计划 0.3、0.6、6.2、第 9 节，以及 `.ai/prompts/must-human.md`（"缺共享契约属于做不了，同样搁置"；改别的板块的表需要维护者）。已重新核对基线 `cd79a2c`，与 `main` 一致：`seedRun` 仍无收货信息与上传预览入参，`supabase/seed.sql` 仍无 `rice_demo_amount`，`settings` 对 web 角色仍只授 UPDATE。

**已定（可逆、仅限测试与文档）：**

- **决定：** admin 板块保持搁置，`e2e/acceptance/delivered/admin.json` 保持 `{"delivered": false}`，不写实现代码，不运行锁定验收 `admin:order-data-visibility`、`admin:withdraw-media`、设置页 DEMO 金额用例。
- **理由：** 第 9 节只授权 admin 夹具调用 checkout、customize 已导出的 `seedRun`、会话函数和 `cleanupRun`，且不得改它们的文件。这两处契约缺口在授权路径内无合规绕法。
- **备选（已否决）：** ① 在 `e2e/features/admin/fixtures/` 里直接 SQL 向 `orders` 插入带收货信息的行，这等于写 checkout 名下的表，并绕过其种子清理契约。② 让夹具或 admin 迁移向 `settings` 插入 `rice_demo_amount`，迁移校验器会拒绝，运行时角色也无 INSERT。③ 在 admin 里自造 `rice_demo_amount` 的存储位置，会与 checkout 读取的 `settings` 分叉。④ 只做不依赖这两项的页面，但交付开关不能翻为 true，半成品的返修次数还会消耗配额，而且无法验证订单页的收货信息展示。
- **撤销：** 上游两项变更进入集成基线后，恢复 admin 实现；本节无代码改动，无需回滚。

## must_human：请向维护者确认

1. **checkout 扩展 `seedRun`（及其 `seedInput`）：** 请安排 checkout 板块（或维护者授权）增加仅在签名验收运行内有效的可选入参，用于合成收货信息（姓名、国内地址、合成手机号）和对同一上传预览的引用，调用默认值与清理接口不变。请问：由 checkout 做，还是授权 admin 触碰 `src/features/checkout/acceptance.ts`？
2. **地基补齐 `rice_demo_amount` 初始行：** 请由维护者经受审的数据初始化流程，向 `settings` 增加 `('rice_demo_amount','10')`，且沿用现有管理员 UPDATE 权限。请问：改 `supabase/seed.sql` 与是否对已建测试库补数据，是否接受？这涉及受保护文件和共享守卫。

这两项落地并合入 integration 前，请保持 admin 暂停；其余板块不受影响。
