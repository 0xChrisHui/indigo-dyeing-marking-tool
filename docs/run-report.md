# F1 运行报告（2026-11-30）

## 结论

F1 的开发目标完成：10 个板块里有 10 个的代码合并进 `integration`，每个板块都由真实通过的锁定验收证明；`template-final` 按维护者决定留到 F2。合并后的集成 schema 与集成 e2e 全绿。这只是自动验收通过，人工实测窗口（真实 Semi、Stripe 沙箱、稻米 DEMO、大图上传）和 `main`/生产发布都在 F2。

## 各板块结局

| 板块 | PR | 锁定用例（passed / skipped） | 说明 |
|---|---|---|---|
| storefront | #46 | 12 / 0 | 首轮合并 |
| content-library | #47 | 12 / 0 | |
| customize | #48 | 14 / 0 | `last-upload` 因 `next/image` 加 `?dpl=` 被拒，修后通过 |
| visual-fx | #49 | — | 由 Cezar 合并 |
| ig-drafts | #51 | 14 / 0 | |
| seo-geo | #52 | 14 / 0 | |
| checkout | #54 | 20 / 0 | 另有 #79 验收订单种子契约 |
| payments | #68 | 40 / 0 | 锁定定位器经批准改为 `main` 内的 alert |
| rice-points | #80、#85 | 20 / 0 | #80 搁置原因是订单详情页无扩展点，维护者决定交付开关在锁定用例真实通过后翻开；#85 修真实 DEMO 响应缺 `payee_account_id` |
| admin（含 Semi 登录） | #86 | 54 / 0 | 由维护者另开会话完成；旧草稿 #71 已关闭 |
| template-final | — | — | 留 F2（依赖稻米，现已满足） |

## 本轮发现并修复的根因

- 批次门禁、账本重复键、`integration` 被误删、验收槽位耗尽（含回收）、集成 schema 类型生成（`text[]`）等 F1 流程缺陷，均已修复。
- 地基契约补齐：admin 会话入口与派生运行、`order_signals`、`PaymentMethodsSlot` 的 `extension`、`transitionOrder({ payment, riceIntentAmount })`、`settings.rice_demo_amount` 种子。
- 维护者决定：师傅权限等同管理员（同权限、同读取路径）。

## F2 待办

**必须先做**
- 把测试网占位收款地址换成真实地址。
- 稻米订单详情页的「返回应用」提示（计划 12.1；属 checkout 页面，需单独返修）。
- 人工窗口：真实 Semi 登录、Stripe 沙箱、稻米 DEMO（固定 10 DEMO 的完整流程、钱包字段核对、匿名回跳）、大图直传、Telegram。
- `template-final`。
- `integration` 并入 `main`、`production` 发布与域名切换（目前域名绑在 `manual-test` 分支，生产分支停在初始提交）。

**审查遗留**
- payments：审查意见 1 到 7，其中两条高优先级涉及真实测试网转账。
- checkout：7 项。
- ig-drafts：4 项。
- rice-points：Codex 审查 7 条中除 `payee_account_id` 外的 6 条：同一订单经 Stripe 与稻米各收一笔、本地提前判定过期造成双意图、创建响应丢失后卡在 `creating`、对账重试耗尽后不再轮询、订单取消后收到的稻米付款被记成意图取消、验收收银页缺少运行有效性检查。
- seo-geo：`/how-it-works` 仍是地基示例页，sitemap 的站点来源。

**数据与工具**
- 长期共享测试库没有 `rice_demo_amount` 种子（admin 设置页读不到按 10 显示；写入需经迁移评估）。
- `database.types.ts` 同步。
- 验收槽位的定时回收从未被观察到触发。
- plan.md 第 5 节标签表有一处笔误（在 `main` 上）。
- 锁定的 `admin.spec.ts` 经维护者批准修改了合成手机号与应付金额的断言（`main` 的 #81、#83，已同步到 `integration`）。

**展示相关（维护者发起）**
- 各地区首页的蓝染图库（每地区 10 件、展示价 ¥100）：交接提示词已备好，尚未开工；`global` 沿用 `us` 与展示价换算为待确认假设。
- 对外演示站：需要独立的 Vercel 项目跟随 `integration`，不能直接关闭当前项目的预览保护。

## 流程备注

- 批次自带的总报告任务因 `blocked` 失败，本文件代替它。
- #80 的合并标题沿用了 Cezar 的「Draft: delivery blocked」，实际内容是稻米交付，以本表为准。
- 所有合并均先扫描改动中的域名、密钥与主网开关；未设置 `ALLOW_MAINNET`、`ALLOW_REAL_RICE`。

## 2026-11-30 下午更新

### 人工验收已通过（`manual-test`，维护者执行）
- 真实 Semi 登录经中转完成授权，首位管理员通过受保护的一次性工具绑定，复登后进入后台。师傅账号登录待验。
- 稻米 DEMO：10 DEMO 建单与查单通过，按维护者决定以 1 DEMO 完成支付和回跳，订单标为已付款的内测单。真实响应不带 `payee_account_id`，且订单放在 `data` 对象里，已由 #85、#95 兼容。
- Stripe 回调穿过部署保护并验签通过。

### 并行修复（均已合并到 `integration`）
- #89、#90：admin 的 Semi 登录。`sub` 可能是整数；经中转的来源校验；首位管理员绑定工具。
- #91 checkout、#92 ig-drafts、#93 payments、#94 seo-geo、#95 稻米 DEMO 兼容：各自的审查遗留。
- #96：前端大修（鼠标蓝染留痕、首页磁贴与 Playground、按钮与地区菜单、各地区图库）。foundation 分支在 PR 上没有 e2e（守卫红会让验收收集和 e2e 一并跳过），这次靠合并后的集成 e2e 验证。

### 维护者决定
- checkout 第 5 项（收回 worker 对 `orders` 的整表读权限）：**生产发布和真实买家之前必须完成**，现在不做。做法需要先放行一类"只收窄权限"的 `REVOKE` 语句并改受保护的迁移校验器，再提迁移；任务交接见 `local/S5-orders-revoke-session-prompt.md`。
- `SEO_SITE_URL`：正式发布时再启用，需要在 `env.manifest.json` 登记并填值。域名已购买。
- `/:region/how-it-works`：继续由地基持有，seo-geo 提供说明与元数据，"怎么定制"的说明文字以后补。
- 真实邮件发送：域名已购买，待维护者在 Resend 注册并配置域名，再接沙箱适配器和模板。

### 仍未完成
- 稻米资金一致性（重复收款、过期重开出现双意图、创建响应丢失后卡住、对账重试耗尽、取消后收到的付款、验收收银页有效期）和订单详情页的"返回应用"提示（后者依赖前者导出组件）。
- 占位收款地址换成真实地址；`template-final`；`integration` 并入 `main`、`production` 发布与域名切换。
- 人工窗口剩余：师傅账号 Semi 登录、Checkout Session 过期、大图上传经中转、Telegram 真实发送、Stripe 测试卡完整付款。
- 前端：西语和阿语新增文案需母语审阅；阿语页价格写法不统一；EU 币种规则未定；需要署名的 CC BY、CC BY-SA 图片与 MIT 版权声明待核对；Playground 的 meme 原图许可未知，维护者已豁免 AGENTS.md 对应一条并承担风险。

## 2026-12-18 F2 验收进展

- 发布链 #103 恢复。随后 #108、#109、#111、#112、#117、#118 完成测试副本授权和模板接线修复。S5 通过 #113、#116 收回 worker 对 orders 的整表读取权限，保留经验证的必要列，测试库可信迁移通过。
- #104 接入订单详情稻米返回提示，#105 统一阿语商品价格格式，#106 记录测试网地址配置位置。#107 完成 `template-final`，合入 `48bb833`，原批次账本 11 项均为已合并。集成全量 E2E `46695583974` 通过 226 项，全部 `skipped=0`。
- #120 增加一次性 Semi 邀请功能，合入 `0395151`。回报时 `integration` 与 `manual-test` 均为该修订，可信集成 schema、验收 schema、Vercel 和 E2E 状态成功，全量 E2E `47967574873` 通过 226 项。foundation 10、storefront 12、customize 14、content-library 12、checkout 20、ig-drafts 14、payments 40、admin 54、seo-geo 14、visual-fx 12、rice-points 20、template-final 4，均 `skipped=0`。

### 维护者人工验收回报

以下结果为 2026-12-18 收到的维护者确认。首批师傅登录和大陆上传的实际测试时刻、修订号及脱敏编号未随回报提供。其余四项均在 `manual-test` 的 `0395151` 实测，所列时间为北京时间。

| 项目 | 结果 |
| --- | --- |
| 师傅 Semi 登录 | 通过，维护者确认已完成 |
| Stripe Checkout Session 过期 | 23:02 重测通过，尾号 30bf |
| 大陆网络 8～12 MB 大图上传 | 通过，维护者确认可用 |
| Telegram 真实测试私聊投递 | 22:59 通过，尾号 ca2e |
| Stripe 测试卡完整付款 | 20:14 通过，尾号 0241 |
| Resend 沙箱确认邮件与一次性查单 | 23:03 通过，尾号 4329、5a72 |
| 稻米 DEMO 实付与匿名回跳 | 取消，维护者决定无需接入 DEMO |

#### 沙箱回传详情

- Stripe 过期首测 20:07（尾号 84db）失败。沙箱回调原先只订阅 `checkout.session.completed`，补订阅 `checkout.session.expired` 后，新订单重测通过。旧会话无法付款，重新支付仅生成一个可用新会话，订单保持待付款。兜底对账任务首轮在 30 分钟后执行，需要运行任务入口。
- Telegram 使用站内取消、沙箱付款产生的 `paid_unconfirmed` 信号。超过 30 分钟后扫描新增 1 条，再次扫描新增 0 条，维护者确认私聊收到恰好一条。
- Stripe 付款金额为 3149 美分。订单在付款后一分钟内经回调变为已付款。重投回调状态不变，再次发起支付返回 `409 order_not_payable`，渠道仅有一笔付款。观察到支付回跳使用部署专属域，导致买家会话丢失；后续修复见收尾记录。
- Resend 的两张测试订单各收到恰好一封确认邮件，批准的 `order-confirmation-v1` 双语主题、正文、24 小时有效期和同域链接均相符。打开链接未兑换，点击查单兑换后再次打开失效。4329 首次兑换后未跳转，5a72 完整通过兑换、跳转和重复打开验证。
- 本次人工配置经维护者授权。Stripe 沙箱订阅 completed 和 expired，Telegram 与邮件适配器在 `manual-test` 分支设为 sandbox，邮件每日上限 3。Resend 限定发信子域及发信权限，收件白名单仅含维护者测试邮箱。批准摘要绑定站点 origin。重新部署同一修订 `0395151` 后健康检查通过。保留或清理这些沙箱配置由维护者决定。
- 测试订单保留状态为 0241 已付款，ca2e 已取消但渠道已付款，84db 与 30bf 待付款（84db 会话已过期），4329 与 5a72 待付款且查单链接已兑换。

### 2026-12-19 收尾

- 阿语首页与商品详情价格格式一致。欧洲站显示 EUR，国际运费和 Stripe 沙箱实付按 USD。测试卡验收记录金额时需核对展示与结算币种。
- 九项署名素材的原始许可已核对。完整 MIT 声明随素材保留、部分署名复核和相应展示说明仍需处理。西语和阿语 36 项经独立 AI 语言审阅，修订 PR #125 合入 `720f33b`，storefront 12、foundation 10，通过且 `skipped=0`。真人母语审阅者的独立确认尚未取得。
- #121 合入后的集成运行 `50286781336` 首轮被验收产物凭据扫描拦截，上传步骤跳过。同一运行第二次尝试通过 226 项、0 跳过，并恢复可信 E2E 状态。
- #122 将 Stripe 回跳 origin 白名单纳入主线环境清单，合入 `3a5e91f`。#123 原样同步两份清单文件到集成，合入 `237030e`。受控 `manual-test` 分支的白名单新增两个已验证的人工入口。
- #124 修复 Stripe 回跳的买家 origin、跨站 Strict cookie 与重试时的 origin 一致性，合入 `0b8e5a9`。新增返回落地页、origin 持久化迁移及桌面、移动端 E2E；首次验收失败于无障碍按钮名，修正后完整 PR E2E `50345978940` 通过并按门禁合并。旧会话与回调的实付证据仍对应此前人工验收修订。
- #126 将已批准的七项邮件和 Telegram 沙箱配置名称纳入主线清单，合入 `e38f470`。本地 136 项通过，凭据扫描通过，独立审查通过，#127 将两份清单的主线原样内容同步到集成，合入 `f339bba`，本地 276 项通过且凭据扫描成功。
- #124 的新迁移由可信集成发布 `50348436291` 完成 verify、rehearse、migrate、advisors、publish 全部步骤。#127 后的可信运行 `50350353911` 同样全绿。两次类型快照完全相同。
- #128 同步唯一生成类型文件，合入 `604f77a`。本地首次一个既有 mock 测试 5 秒超时，重跑 276 项通过、凭据扫描通过。独立审查及最新可信类型产物逐字比对通过。
- `f339bba` 的全量集成 E2E `50350335034` 通过 226 项（foundation 10、storefront 12、customize 14、content-library 12、checkout 20、ig-drafts 14、payments 40、admin 54、seo-geo 14、visual-fx 12、rice-points 20、template-final 4），全部 `skipped=0`，无失败、无 flaky。
- 主线候选 PR #119 为草稿。六项人工验收已通过，稻米 DEMO 项取消。待核对最终集成修订及人工测试部署后合并。
