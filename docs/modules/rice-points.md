# 稻米积分

阶段 A 在 `/cn/pay` 提供 DEMO 积分支付。买家确认人工退款后，服务端按订单创建稻米意图并以 303 跳转到已校验的收银页。未带订单时，稻米按钮提示先创建订单。付款后请在稻米收银页点击「返回应用」。系统也会通过 `rice.reconcile` 查验未完成的意图。

`/rice/return` 只使用 `rice_order_id` 查找本地意图。服务端查询稻米后，比较意图编号、商户订单号、资产、锁定金额和已配置的收款钱包。仅在状态为 `succeeded` 且有有效交易编号时，通过 checkout 状态机确认付款，并标记为内测订单。回跳、刷新和对账共用同一事务结算路径。退款由维护者人工处理。

## 验收与数据

| 用例 | 数据与约束 | 合成夹具 | 首个消费者 |
|---|---|---|---|
| DEMO 报价、重投与冲突 | `rice_intents.amount`、`external_order_id`、每单一个开放意图 | 合成国内订单、冲突金额 | 稻米意图 API |
| 回跳核对、并发结算、对账 | `provider_id` 和 `transaction_id` 唯一，结算与状态变更在同一事务 | 成功、待付、字段错误及缺交易编号 | 稻米返回页与对账任务 |
| 过期重开 | `expires_at`、每单尝试序号唯一，重试使用新商户订单号后缀 | 合成时钟推进 31 分钟 | 意图 API 与对账任务 |
| 内测隔离 | checkout 状态机的 `is_test` 和制作门禁 | DEMO 支付订单 | checkout 与后台 |

`rice_intents` 使用 schema 相对迁移、系统执行者行级权限与模块内行类型验证。自动验收走同源 Mock 收银页，不产生外部调用。参见 [接线表](../wiring.md)。

## 人工联调

真实 DEMO 联调留给 `manual-test`。需在配置中选择 `ADAPTER_RICE_POINTS` 的 sandbox 实现并配置 `RICE_API_BASE_URL`、`RICE_CHECKOUT_ORIGIN`、`RICE_POINT_ID`、`RICE_PAYMENT_KEY`、`RICE_RETURN_URL` 与可选的 `RICE_PAYEE_ACCOUNT_ID`，且在稻米支付应用登记固定回跳路径 `/rice/return`。整数单位、过期行为和查询延迟待实测。
