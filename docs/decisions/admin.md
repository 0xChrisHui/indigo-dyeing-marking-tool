# admin

## 完成内容

以计划提交 `13f98ef` 为基线，核对第 0.3、0.6、4.7、6.8、6.9、9 和 12.5 节、锁定验收及工作树现有接线。前序提交 `110bfde` 只包含本决策文件。admin 交付开关为 `false`。

## 决策

- 货代块按第 9 节使用「待配置」，价格、重量和运费继续使用标明「示例」的配置。
- Semi 实测和 Telegram 实发留在人工窗口。自动验收使用假 Semi，未配置 Telegram 时把脱敏通知写入 outbox。这两项降级已由计划确定。

### 决策记录（决定 / 原因 / 替代 / 回退）

| 决定 | 原因 | 替代方案 | 回退方式 |
| --- | --- | --- | --- |
| 货代块显示「待配置」，价格、重量、运费使用标「示例」的夹具 | 计划第 9 节已给出降级做法，`must-human.md` 要求照做不搁置 | 等待维护者提供真实货代与运费 | 把夹具替换为真实配置，去掉「示例」标记，无需改代码结构 |
| 自动验收使用假 Semi，Telegram 写 outbox | 计划已确定，保持零外呼 | 真实 Semi 与 Telegram 实发 | 人工窗口接入真实密钥后切换适配器，夹具仍可保留 |
| 由共享入口的所有者补齐契约，admin 等待接线 | 入口涉及受保护文件或其他板块；`must-human.md` 将缺共享契约列为搁置条件 | 由维护者暂缓该板块，批次继续处理已满足依赖的板块 | 契约合入后重提 admin 返修并复跑锁定用例 |

## 需要地基变更

1. **地基与 admin 的会话契约。** 锁定用例 `admin:semi-session-rotation` 要求轮换 `indigo_session`、拒绝旧会话并允许新会话读取订单。受保护的 `src/lib/access.ts` 只向解析器选定的适配器传入 `indigo_fixture_session`。`TARGET_KIND=test` 固定选择 Mock，Mock 验证角色、过期时间和签名，板块拥有的 `sessions` 未接入该入口。建议由地基接通统一后台鉴权，让假 Semi 签发的本地会话可查验、可撤销，测试保持零外呼。
2. **checkout 的师傅订单读取契约。** `checkout_orders_read` 只允许 system、admin 和订单所属访客读取，`order_items` 继承订单访问范围，`order_events` 缺师傅读取策略。现有 `orderForPayment()` 服务于买家与支付。建议由 checkout 提供按角色限制字段的后台只读入口。师傅可读取制作、日志及媒体引用，收货信息只在计划 4.7、6.8 允许的状态返回，支付明细从师傅视图排除。订单状态变更继续走 `transitionOrder()`。
3. **跨板块合成运行接线。** `admin:permissions-*` 和 `admin:withdraw-media` 从 admin 合成夹具直接请求 checkout 和 customize 的买家路由。两者的会话读取器各自用 `requireRun()` 校验所属板块，地基 `registerRun()` 将每个运行 ID 绑定到一个板块。建议确认由 checkout 和 customize 提供各自登记与会话的受控接线，沿用现有归属校验。若需要单一运行 ID，则请地基定义显式、仅限合成验收的跨板块授权。
4. **「已付未确认」的脱敏信号。** 计划 4.6 由 payments 主动查询支付渠道，4.7 由 admin 在超过 30 分钟后提醒。`docs/wiring.md` 定义了异常夹具，但计划 2.8 和第 3 节缺少业务信号的接线。checkout 的 `paid_at` 在订单转为 `paid` 时写入，无法区分待付款与渠道已付但本地未确认。建议由 payments 与 checkout 提供可从订单只读入口取得的脱敏信号，仅含订单编号、异常类型及 30 分钟计时起点。admin 不需要支付明细表权限。

## 卡点

**状态** `needs-human`

- **判定依据。** 本次运行的 Cezar 事件 408 记录四项共享契约缺口，事件 417 记录前序判定 `must_human`，事件 420 确认进入 `needs-human`。计划第 9 节已有示例数据、假 Semi 和 outbox 降级。共享契约缺口适用第 0.3、0.6 节及 `.ai/prompts/must-human.md` 的搁置规则。
- **请维护者决定是否批准上述契约及对应责任板块。** 建议先由地基与 admin 对齐会话、由 checkout 提供限字段读取，再由各夹具所有者接通跨板块验收，并由 payments 与 checkout 对齐脱敏异常信号。涉及共享鉴权、角色权限或验收接线的调整走维护者审查。
- **批准后的恢复条件。** 待相关变更合入 `integration`，在 Mock 环境以桌面和手机复跑原锁定验收及 admin 回归。验证角色可见范围、旧会话撤销、撤回后媒体拒绝访问及 30 分钟提醒去重。通过后由 admin 返修任务开启交付开关。
- **拒绝或暂缓后的批次处理。** 保留现有分支与 `false` 交付状态，在批次汇总记录卡点。按 `docs/modules.json` 继续依赖已满足的板块。payments 只依赖 checkout，rice-points 在 payments 满足放行条件后可继续。依赖 admin 的 `template-final` 跳过，待维护者在 F2 解决卡点后按计划重提。

## 自动验证

- 前序使用 Node 24.22.3、Corepack pnpm 10.28.2。`timeout 40m corepack pnpm verify` 通过，22 个测试文件共 129 项通过（事件 337）。`corepack pnpm secrets` 通过。
- Playwright 首次等待本地开发服务超时（事件 262）。改为显式绑定本地地址并等待健康端点后，测试启动成功，健康检查确认适配器均为 Mock、真实外呼数为 0（事件 278）。锁定的 `admin:guest-denied` 在桌面和手机均因交付开关关闭而跳过（事件 355），admin 锁定验收仍待执行。
