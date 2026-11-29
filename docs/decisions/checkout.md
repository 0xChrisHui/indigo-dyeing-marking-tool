# checkout

## 完成内容

- 结算页接收定制板块的预览 ID。服务端核对预览归属，保存预览快照、三项确认、价格和汇率。相同买家及购物车 ID 的提交在一个订单上收敛。
- 国际运费从地基配置读取费率、重量、最小计费重量和汇率。大陆与香港每单使用同一个国内一口价。报价签名绑定商品、件数、目的地和验收运行，15 分钟到期。
- 订单状态由 `transitionOrder()` 在事务中更新。状态、版本、付款事件 ID、审计、退款标记、通知和截止任务一起提交。付款后 48 小时检查制作审核，付款后第 8 天检查发货，暂停接单时按配置顺延。
- 查单 GET 检查令牌可用性。提交兑换时原子写入消费时间，签发仅适用于该订单的会话。数据库记录令牌哈希，Mock 验收按授权的订单范围生成相对查单路径。诊断页通过已有审计和 outbox 展示脱敏订单编号与邮件事件。
- 大陆手机号与省市区经过服务端验证。香港包含独立的地区、区份、手机号与详细地址，页面有示例运输时长。买家 API 只返回订单状态、发货和退款标记等展示字段。

## 决策

- 按计划第 9 节沿用示例价格、重量与运费种子。配置价格优先，同板块价格缺项时使用店面已发布的示例价，页面标明「示例价格」。费率未配置的目的地引导咨询。大陆城市和区县提供示例建议并允许输入实际名称。
- 西语和阿语使用地基英文回退。大陆使用简体中文，香港可切换地基加载的繁体中文。
- 首期交易邮件记录在 Mock outbox，取消和退款只有状态及计费标记。样图目检、香港承运商实测和邮件服务待人工窗口。
- `orderForPayment()` 提供由买家会话授权的服务端订单契约。支付调用方可把已有的系统事务传给 `transitionOrder()`，以便原子处置其核验事件。稻米阶段 A 只接受经核验的国内 DEMO 积分结果。
- 自动验收只使用签名授权的合成运行。夹具时钟与价格覆写保存在独立运行的事件记录，回收仅清理登记归属一致的合成数据。

## 迁移与读取映射

| 用例 | 表和字段 | 约束或索引 | 示例 | 最早消费者 |
| --- | --- | --- | --- | --- |
| 重复提交、预览与价格锁定 | `orders.owner_key/cart_id/preview_snapshot/confirmations/shipping`、`order_items` | 买家与购物车唯一键、事务锁、订单行号主键 | 合成方巾订单 | checkout、payments |
| 运费与国内地址 | `orders.cn_destination/address`、`orders.shipping` | 国内区域与目的地检查、应用层地址验证 | 大陆与香港表单夹具 | checkout、admin |
| 查单 | `order_tokens.token_hash/expires_at/consumed_at` | 哈希唯一索引、原子兑换条件 | 按合成订单生成的短时链接 | checkout |
| 版本冲突、状态审计及付款去重 | `orders.version/status/is_test`、`order_events.provider_event_id/from_state/to_state` | 订单行锁、事件唯一键 | 夹具管理者和测试订单 | checkout、payments、admin |
| 取消和超期 | `cancellations.refund_basis_points`、`orders.paid_at/promised_ship_by`、地基任务与 outbox | 每单一条取消记录、截止任务与通知幂等键 | 受控测试时钟 | checkout、admin |

## 需要地基变更

受保护的验收名称表需要维护者勘误，见下节。迁移全程使用相对表名和既有业务角色。工作树的旧类型生成器不识别定制板块已有的数组列。隔离 PostgreSQL 演练采用 `origin/main` 已合入的可信类型生成器版本复核全部迁移与 checkout 的五张表。

## 卡点

**状态** `needs-human`

- **复现证据。** Cezar 事件 1215 记录了桌面和移动端的 `checkout:cn-address` 失败。`e2e/support/labels.ts:160` 的「香港收货表单」在 `手机号（+852）/ 地区` 的斜线前缺一个空格。`e2e/support/acceptance.ts:14` 的 `names()` 按 `" / "` 拆分，导致锁定用例在 `e2e/acceptance/checkout.spec.ts:77` 查找名称为 `手机号（+852）/ 地区` 的文本框，后续还会把「详细地址」当作组合框。事件 1302 的补充验收通过 6 项，其中桌面和移动端的板块用例均以独立字段完成香港下单并检查联系信息的可见范围。事件 1370 记录前序判定 `must_human`，事件 1382 确认流程进入 `needs-human`。
- **请维护者决定是否批准修正受保护的名称表。** 建议由维护者按地基返修流程，在 `e2e/support/labels.ts` 的香港条目仅补一个空格，改为 `手机号（+852） / 地区`。计划第 4.4 节明确要求独立的收货人、手机号、地区、区份和详细地址。同一处排版错误在计划第 5 节界面名称表第 432 行，建议同步勘误。第 9 节没有适用于锁定验收数据的降级办法。名称表受 `.github/protected-paths.txt` 保护，按 `.ai/prompts/must-human.md` 第⑥条由维护者处理。
- **批准后的恢复条件。** 等修正合入 `integration`，按原断言在桌面和移动端复跑 `checkout:cn-address` 与 checkout 全套锁定验收。通过后由 checkout 返修任务将交付开关从 `false` 改为 `true`。含 checkout 合并提交的 `integration` 预览通过全量 E2E 后，批次再放行下游。
- **拒绝或暂缓后的批次处理。** 保留 checkout 实现及 `false` 交付状态。按 `docs/modules.json` 继续运行依赖已满足的无关板块，跳过直接依赖 checkout 的 `payments`、`admin`，以及间接依赖的 `rice-points` 和汇总板块 `template-final`。将搁置原因和跳过项纳入批次摘要，待维护者确认合规修法后按 F2 重提受影响板块。

## 自动验证

- Node 24.22.3 和 Corepack pnpm 10.28.2。生产构建、`timeout 40m corepack pnpm verify`（109 项）、`corepack pnpm secrets`、简繁消息和改动范围检查通过。
- 隔离 PostgreSQL 16 应用迁移及示例种子，复核五张订单表的类型与行级权限。普通访客从定制样图生成预览后完成下单。
- 完整浏览器运行中，地基锁定验收通过 10 项，checkout 锁定验收通过 18 项。唯一受保护的失败用例为 `checkout:cn-address`，在桌面与移动端各失败一次。交付开关仍为 `false`。
- 最终构建的补充复验通过 6 项。桌面与移动端的国际运费、香港下单及隐私检查均通过。修复由 Node 和 Chromium 地区名称差异引起的水合错误后，`/me` 竖屏与横屏通过控制台异常、横向溢出及 axe 检查。

## 后续处理（维护者接手）

- **卡点已解除。** 锁定名称表 `e2e/support/labels.ts` 香港收货表单一处排版笔误（`手机号（+852）/ 地区` 少一个空格）已由维护者修正并合入 `integration`（PR #57）。计划第 5 节同一处笔误另在 `main` 上勘误。
- 本分支同步了包含该修正的 `integration`，并开启 `e2e/acceptance/delivered/checkout.json`；锁定用例（含 `checkout:cn-address`）由 CI 在确切提交上桌面和手机各实际运行。
