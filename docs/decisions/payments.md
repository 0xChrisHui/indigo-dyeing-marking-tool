# 支付

## 交付内容

- 区域支付页复用 checkout 的买家授权和锁定订单总额。Stripe Checkout 使用同一订单的稳定请求键。Webhook 核对原始请求体签名、测试模式、会话、订单、币种和金额。事件和支付对象分别去重，付款确认与订单和通知共用 checkout 事务。
- `payments.reconcile` 在创建尝试 30 分钟后主动查询。渠道确认已付时补记。渠道不可达时账本和通知记录 `paid_unconfirmed`。取消先完成时保留取消状态并记录付款异常。
- 加密货币报价按白名单生成 15 分钟锁价，尾数折算上限为 0.50 美元，金额保留 7 天缓冲。买家先确认退款方式，再看到地址、可扫描二维码和精确金额。查单按币种、收款地址、转账金额、报价窗口和确认数核验。
- 后台通过地基 AdminAuth 校验管理员。退款审批与回填已验证的测试网交易分为两步。账本与受保护地址 API 没有修改收款配置的操作。

## 默认值与人工验证

- 按计划第 9 节使用合成 Stripe 事件、测试时钟与 Mock 链交易。自动验收不访问外部服务。Stripe 托管 Checkout 和 Vercel 回调待到人工窗口验证。参考 [Stripe Checkout Session](https://docs.stripe.com/api/checkout/sessions/create) 与 [Stripe 回调签名](https://docs.stripe.com/events/manage-webhook-endpoints#signature-errors)。
- 现有受保护的测试网地址是占位值，报价只在合成验收运行显示这些地址。人工窗口需由维护者配置可控接收地址、对应测试网 RPC 以及以整数美分保存的测试设置 `crypto_btc_usd_cents`。`USDC` 的示例费率为 1 美元，`BTC` 自动验收使用 100,000 美元的合成费率。
- 自动验收对模拟退款扣一最小单位。人工窗口对账需复核测试网费用，签名由维护者在受控测试钱包完成。页面显示待签名任务，通过链上记录验证回填交易的款项、收件地址、付款方及确认数。
- 简体中文与繁体中文走地基消息加载，西语与阿语按第 9 节沿用英文文案回退。已读 RTL 指南，付款地址与交易哈希以从左到右的区块展示。
- PayPal 保留地基支付事件契约，由渠道就绪后接入。

## 迁移与读取映射

| 用例 | 表和字段 | 约束或索引 | 夹具 | 最早消费者 |
| --- | --- | --- | --- | --- |
| 服务端金额与卡片重试 | `payments.order_id/provider_id/reservation_id/amount/currency` | 每单唯一、渠道对象唯一、保留编号唯一 | 合成订单总额 | 买家支付页 |
| 回调重放、回滚和补查 | `payment_events.provider_event_id`、`payments.exception_code` | 事件 ID 唯一、工作队列幂等键、订单行锁 | 本地签名、受控时钟与故障开关 | 支付回调和补查任务 |
| 资产范围与报价 | `crypto_assets.chain/asset`、`crypto_quotes.amount_atomic/reserved_until` | 白名单复合键、保留金额索引、按链事务锁 | 示例测试网地址 | 买家支付页 |
| 链上哈希、未匹配与审批 | `crypto_submissions.tx_hash`、`crypto_refunds.submission_hash/tx_hash/status` | 提交哈希唯一、每笔转账一条退款、退款交易唯一 | 足额、少付、多付、迟付、重复和错误资产 | 支付管理页 |

迁移使用 schema 相对名称，所有表开启行级权限。板块内用 Zod 验证账本读出的尝试、报价和退款行。


## 交付卡点

- 锁定用例 `payments:crypto-non-whitelisted` 在桌面和移动端均触发 Playwright 的严格定位错误。`e2e/acceptance/payments.spec.ts:323` 的全页 `getByRole("alert")` 同时匹配支付错误提示与 Next.js 16.4.6 的 App Router 路由播报器。失败前的断言已确认 API 返回 `422 unsupported_transaction`。
- 请维护者批准把该断言的定位范围收窄到支付页的 `main`，保留 `alert` 角色和原文案匹配条件。支付交付开关保留 `false`。
- 板块补充用例在 `main` 中按角色验证错误提示，同时检查错误资产、链、合约、收款地址及不足确认数均不会触发付款确认或退款。
- 修正纳入 `integration` 后，按原验收流程在桌面与移动视口复跑支付锁定用例。通过后启用支付交付开关。

## 本地验证

- Node 24.22.3 与 Corepack pnpm 10.28.2。类型检查、Lint、135 项 Vitest、秘密扫描、简繁消息和模块路径守卫通过。
- 隔离 PostgreSQL 16 从基线执行追加迁移，六张板块表通过行级权限和数据库类型检查。独立 QR 编码实现复核了两项资产的字节数据模块。
- 预编译 Mock 环境的桌面和手机共通过 44 项。两项失败均为上述锁定断言。补充版资产拒绝用例在桌面和手机额外通过 2 项。RTL 用例覆盖竖屏和横屏，检查页面异常、横向溢出和 axe。

## 决策记录（步骤 3）

- **决定：** 锁定验收用例待维护者处理，`e2e/acceptance/delivered/payments.json` 保持 `false`。板块补充用例在 `main` 内按角色检查错误提示，提供独立的回归证据。
- **理由：** `e2e/acceptance/**/*.spec.ts` 受保护，改它属于改验收标准（`.ai/prompts/must-human.md` ⑥，计划 C3 演练），计划第 9 节没有给出这类冲突的降级做法。页面侧无法消除冲突：路由播报器由 Next.js 框架注入，全页 `getByRole("alert")` 必然同时匹配。
- **备选：** 在支付页隐藏或改写错误提示的角色。会破坏可访问性要求（用角色定位 UI），且仍无法移除框架播报器，已否决。
- **撤销：** 本步骤只追加说明，没有代码改动，无需撤销。维护者批准后，改动为 `e2e/acceptance/payments.spec.ts:323` 一行，把定位改为 `page.locator("main").getByRole("alert")`，原文案断言不变。
- **需要问维护者：** 是否批准把该锁定断言的范围限定到支付页 `main`（经专门审查）？批准并合入 `integration` 后，在桌面与手机视口复跑 `payments:crypto-non-whitelisted`，通过后再把交付开关由 `false` 改为 `true`。

## 维护者待决与批次处置

- **证据。** 本次 Cezar 事件日志的第 948 条（2026-11-30 00:28 UTC）记录板块补充用例在桌面和手机均通过。第 954 条记录锁定用例在两种视口均因 Playwright 严格定位失败，浏览器测试合计 44 通过、2 失败。全页定位同时匹配支付错误提示与 `next-route-announcer`，提交接口已返回预期的 `422 unsupported_transaction`。第 1077 条记录工作流已进入 `needs-human` 模式。
- **建议批准。** 由维护者安排专门审查，在受保护的 `e2e/acceptance/payments.spec.ts:323` 将定位改为 `page.locator("main").getByRole("alert")`。保留原有的文案匹配、HTTP 状态、错误码、订单状态及退款断言。修正进入 `integration` 后，按 F2 串行提交支付返修，在桌面和手机以 Mock 重跑支付锁定验收与板块用例。锁定验收实际通过后才翻交付开关，按依赖规则等待对应集成提交的全量 e2e 通过。
- **若拒绝或暂缓。** 保留支付分支和补充用例，将 `payments` 记为搁置并维持交付开关为 `false`。按计划第 1 节与手册 3.5.3，让依赖已满足的无关板块继续，批次将 `rice-points` 和 `template-final` 标为因上游搁置而跳过，并在批次摘要记录原因。后续按 F2 处理支付，满足上游合入和全量集成验收条件后再安排跳过的板块。`template-final` 在所有依赖就绪后由维护者手动重新提交。

## 后续处理（维护者接手）

- **卡点已解除。** 锁定用例 `payments:crypto-non-whitelisted` 的定位器（`e2e/acceptance/payments.spec.ts:323`）被收窄到支付页的 `main`，由维护者批准并合入 `integration`（PR #69、#70）；告警角色、文案匹配、422 状态、错误码、订单状态和退款断言均未改变。收款地址仍是占位值（PR #61），F2 人工窗口前须由维护者换成可控的测试网地址。
- 本分支同步了包含该修正的 `integration`，并开启 `e2e/acceptance/delivered/payments.json`；全部锁定用例由 CI 在确切提交上桌面和手机各实际运行。
- "已付未确认"信号：`payments` 查到渠道已付而本地未确认时应调用 checkout 的 `recordOrderSignal`（PR #65），本分支尚未接这条，`admin` 的提醒夹具自己构造该信号，不依赖它；留给后续补接。
