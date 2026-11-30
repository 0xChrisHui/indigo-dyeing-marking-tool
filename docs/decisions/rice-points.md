# 稻米积分阶段 A 暂缓交付

## 需要地基变更

- **支付方式挂载。** 计划 4.10 要求通过 `PaymentMethodsSlot` 在 `/cn/pay` 提供「用稻米购买」。该页面直接渲染 `src/features/payments/slots.tsx` 的组件。组件只处理银行卡和加密货币，入口与参数都没有供稻米板块挂载的扩展点。未带订单时页面调用无参数的插座，因此锁定用例 `rice-points:scope` 在 `/cn/pay` 也找不到按钮。请由 payments 所有者提供服务端组合入口，将区域和已经过买家权限校验的订单传给稻米组件，并支持无订单时展示入口。验收以现有的 `rice-points:scope`、`rice-points:return-paid` 和 `rice-points:cn-only` 为准。
- **付款金额快照。** 计划 12.1 规定建单后以稻米订单金额为准。`src/features/checkout/api/transition-order.ts` 的 `paymentMatches()` 对稻米事件重新读取当前 `settings.rice_demo_amount`。例如，按 10 创建意图，设置改为 11，再收到经核对的 10 积分付款，就会返回 `payment_mismatch`。请由 checkout 所有者提供契约，使状态机能核对服务端记录的意图与订单、锁定金额和已验证交易。恢复实现时应覆盖设置从 10 改为 11 后旧意图仍以 10 确认、新意图采用 11 的场景。

## 当前状态

按计划 0.3、0.6 和第 9 节的缺共享契约流程暂缓本板块。已核对唯一归属和锁定用例。交付开关为 `false`，待上游契约就绪后再实现并运行桌面和手机验收。自动验收使用模拟稻米，人工窗口的 DEMO 联调标为待验。

## 决定记录

- **决定：** 暂缓 `rice-points` 实现，交付开关保持 `false`；不自行修改 `payments`、`checkout` 目录，也不新增任何绕过上述两处契约的实现。没有可以在授权范围内自行决定的可逆测试项，因此不选择任何测试替代方案。
- **理由：** 计划 0.3、0.6 与第 9 节规定缺共享契约时搁置；`.ai/prompts/must-human.md` 同样把缺共享契约列为"做不了"。已核对 `src/app/[region]/pay/page.tsx` 直接渲染无扩展点的 `PaymentMethodsSlot`，`paymentMatches()` 对稻米事件读取当前 `rice_demo_amount`。两处都在本板块不许碰的目录内。
- **备选：** ① 在 `/cn/pay` 之外另设稻米入口页；这会让 `rice-points:scope` 找不到「用稻米购买」，改变锁定验收，不采用。② 在稻米板块内复制订单状态更新绕过 `transitionOrder()`；违反"只能调用 `transitionOrder()`"，不采用。
- **撤销：** 本决定只含文档。上游契约就绪后删除"暂缓"说明，按 4.10 与 12.1 实现，并把交付开关在锁定行为实际通过后改为 `true`。

## 需要向维护者确认

1. 是否安排 `payments` 所有者为 `PaymentMethodsSlot` 增加服务端组合入口（接收区域与已通过买家权限校验的订单，并支持无订单展示）。
2. 是否安排 `checkout` 所有者让状态机按服务端记录的稻米意图（订单、锁定金额、已验证交易）核对付款，而不是重读当前 `rice_demo_amount`。
3. 两项契约合入 integration 后，是否重新启动 `rice-points` 板块。

## 维护者待决与批次处置

- **本次运行证据。** `f1-run8` 的 Cezar 日志序号 259 记录上述两处契约缺口，序号 268 和 271 记录工作流于 2026-11-30 01:30 UTC 从 `decide` 的 `must_human` 分支进入 `needs-human`。当前基线已包含 `rice_demo_amount` 的默认种子值 10（`c573e2e`）。`src/app/[region]/pay/page.tsx:17–29` 的两个渲染分支都缺少稻米挂载点。`src/features/checkout/api/transition-order.ts:37–42,80` 仍以当前设置值校验付款，金额不同时返回 `payment_mismatch`。这些结论来自源码和锁定用例核对，稻米锁定浏览器验收尚未运行。
- **建议批准两项配套返修。** 由 `payments` 所有者在服务端接入稻米支付入口。无订单的 `/cn/pay` 也应显示入口，有订单时只传递通过买家和区域校验的订单，其他区域不展示。由 `checkout` 所有者与 `rice-points` 约定已验证意图的交接方式，由 `transitionOrder()` 在订单事务内校验订单、意图锁定金额、资产和交易编号，保留事件幂等及内测订单限制。建议用合成数据覆盖默认金额 10 创建后改为 11 的场景，旧意图仍按 10 结算，新意图采用 11。计划第 9 节的 Mock 降级继续用于自动验收，人工窗口的 DEMO 联调记为待验。
- **批准后的恢复条件。** 由各所有者分别提交返修。两项契约纳入 `integration` 且包含这些提交的版本全量 e2e 通过后，按 F2 串行重提 `rice-points`。在桌面和手机用 Mock 跑现有锁定用例及本板块回归，锁定行为实际通过后才将交付开关从 `false` 改为 `true`。
- **拒绝任一项或暂缓。** 保留本分支与 `false` 交付开关，将 `rice-points` 记为搁置，并把原因列入批次摘要。按计划第 1 节、手册 3.5.3 和 `docs/modules.json`，让依赖已满足的其他板块继续，`template-final` 因依赖稻米板块而跳过。维护者可在 F2 安排上游返修和稻米重跑。全部依赖通过后，由维护者手动重提 `module/template-final`。
