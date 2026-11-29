# payments

## 完成内容

核对了计划第 4.6、6.10、9、13 节、问卷、`.ai/prompts/must-human.md`、板块路径权限、地基接线和锁定验收。板块等待下列依赖，交付开关保持 `false`。

## 决策

**可自行决定（可逆、仅测试）：** 按计划第 9 节，自动验收使用 Mock 链和本地签名的 Stripe 事件；Stripe 沙箱回调、公共 RPC 和测试币实测留到人工窗口。

- 原因：第 9 节对"公共 RPC 不可用或测试币拿不到"和"Stripe 真实联调"已给出降级，必须按此处理，不搁置。
- 备选：在板块内伪造一个示例收款地址让页面显示。否决：13.1 规定地址只来自受保护配置，e2e 断言页面地址等于配置。
- 撤销：人工窗口补做沙箱实测后，去掉 Mock 链，改回真实适配器即可，不涉及数据迁移。

**不能自行决定（必须你）：** 提供 Sepolia USDC 合约地址与两条测试链（Sepolia、比特币 testnet3）的收款地址。

- 原因：`payments:crypto-quote-display` 断言 `testAssets.sepolia.address` 是维护者批准的字符串，并逐字比对页面地址。`src/lib/crypto/addresses.ts` 属受保护路径（`^src/lib/`），当前三处均为 `null`。收款地址属于新外部账号与权限（must-human 第 5 项），且计划 13.1 要求改地址必须走 PR 并由维护者批准。
- 不采用的做法：在 e2e fixtures 中放示例地址，或让页面在配置为 `null` 时回退到示例地址。这会绕过锁定断言和 13.1 的受保护配置约束（must-human 第 6、7 项）。

## 需要地基变更

- 请维护者按第 13.1 节在 PR 中审核并提供 `src/lib/crypto/addresses.ts` 所需的 Sepolia USDC 合约和两条测试链的受控收款地址。自动验收继续使用合成交易。
- 请维护者安排 checkout 接线，将买家待付款订单页连到同一区域的 `/:region/pay?orderId=…`。当前下单表单转到 `/:region/orders/:id`，订单页没有支付入口；`PaymentMethodsSlot` 的外部调用位于地基演练页。相关调用方均在本板块写入范围之外。

## 卡点

用 Node 直接导入配置并复现该断言，得到 `typeof null === "object"`，预期为 `"string"`。第 9 节的降级无法满足这条锁定断言。

恢复条件为受保护配置及 checkout 接线通过维护者审核并合入基线。随后按原断言验证普通买家支付入口，以及桌面和手机上的支付锁定验收，再启用本板块交付开关。

## 需要向维护者确认

1. 用于 Sepolia USDC 测试的合约地址，以及 Sepolia 与比特币 testnet3 的测试收款地址是哪几个？这些必须是只收测试币的受控地址，不得是主网地址。
2. 是否同意由你在 PR 中修改 `src/lib/crypto/addresses.ts`，并安排 checkout 到 `/:region/pay` 的接线？

## 自动验证

Node 24.22.3、Corepack pnpm 10.28.2。`timeout 40m corepack pnpm verify` 通过类型、lint 和 129 项单元测试，`corepack pnpm secrets` 通过。收款地址前置断言已复现失败，未运行支付浏览器验收。
