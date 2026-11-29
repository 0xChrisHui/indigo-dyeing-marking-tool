# payments

## 完成内容

核对了计划第 4.6、6.10、9、13 节、问卷、`.ai/prompts/must-human.md`、板块路径权限、地基接线和锁定验收。板块等待下列依赖，交付开关保持 `false`。

## 决策

按计划第 9 节，自动验收使用 Mock 链和本地签名的 Stripe 事件。Stripe 沙箱回调、公共 RPC 和测试币实测留到人工窗口。模拟链交易仍须使用计划第 13.1 节指定的受保护地址配置，锁定用例从同一配置取预期地址。

## 需要地基变更

`src/lib/crypto/addresses.ts` 受 `.github/protected-paths.txt` 的 `^src/lib/` 规则保护。买家订单页归 checkout 所有。两处均在 payments 写入范围之外，分别由维护者和 checkout 所有者处理。

## 卡点

**状态 `needs-human`**

- Cezar 本次运行事件 249 记录了配置前置条件和买家入口的检查结果，事件 310、319 记录 `must_human` 判定，事件 322 确认切换为 `needs-human`。
- `src/lib/crypto/addresses.ts` 的 Sepolia USDC 合约地址、Sepolia 收款地址和比特币 testnet3 收款地址均为 `null`。直接读取配置复现了 `payments:crypto-quote-display` 的字符串前置条件失败。锁定用例还要求页面逐字显示配置里的地址。计划第 9 节允许模拟 RPC 和 Stripe 事件，地址仍须按第 13.1 节经维护者审批。
- `src/features/checkout/checkout-form.tsx` 下单后转到同地区的订单详情页。`src/app/[region]/orders/[id]/page.tsx` 已校验买家会话和地区，待付款订单缺少去往支付页的入口。checkout 已提供 `orderForPayment()` 服务端契约，本次缺口在订单页接线。

## 维护者决定与建议

1. **是否批准配置测试网资产与收款地址。** 建议由维护者核准 Sepolia USDC 合约和两条测试链的受控收款地址，通过受保护配置的 PR 审核后合入。地址和合约值通过维护者指定的渠道提交。
2. **是否批准 checkout 补齐买家支付入口。** 建议由 checkout 所有者为已授权买家的 `pending_payment` 订单提供同地区的 `/:region/pay?orderId=…` 入口，沿用已有的订单访问检查和服务端订单契约。

**两项获批后**，先将受保护配置与 checkout 接线合入 `integration`，再重提 payments。用合成数据验证普通买家下单后可进入同地区支付页，在桌面与手机运行原有支付锁定验收，通过后启用 payments 交付开关。含 payments 合并提交的 `integration` 预览通过全量 E2E 后，再按依赖顺序放行下游。

**任一项拒绝或暂缓时**，保留当前工作树与 `{"delivered": false}`。按计划第 0.6 节和 `docs/modules.json`，将 payments 及依赖它的 `rice-points`、`template-final` 记为本批搁置或跳过，其他依赖已满足的板块继续执行，包括仅依赖 checkout 的 `admin`。在批次摘要记录决定及受影响板块，待维护者确认后按返修流程重提。

## 自动验证

本步骤用 Node 24.22.3 和 Corepack pnpm 10.28.2 复验。`timeout 40m corepack pnpm verify` 通过类型检查、lint 和 129 项单元测试，`corepack pnpm secrets` 通过。支付浏览器验收待卡点解除后执行。
