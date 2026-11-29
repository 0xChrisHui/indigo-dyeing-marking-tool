# 店面交付记录

## 完成内容

- 六个地区首页沿用地基的地区与语言选择。商品目录展示方巾、T 恤和帆布袋，详情展示尺寸、价格档、制作周期、效果示意和定制入口。样图来自已批准的共享读取接口。
- 条款、隐私、退换、投诉页均标为待法务确认，预览页保持 `noindex`。
- `/cn/contact` 的邮箱和留言使用同一套简繁文案。留言服务使用地基的可信客户端 IP 和数据库限流，每 IP 每分钟接受两条。留言与审计记录同一事务写入，`/debug` 所读的审计表只收到事件类型和独立编号。迁移仅向 Web 角色授予插入权限，由行级策略约束到服务端系统身份。

## 决策与待验项

- 按计划第 9 节保留示例价和概念款。优先读取地基价格表的现有价格档，缺档使用 `docs/config-values.md` 的示例值。沿用区域契约中的展示币种和汇率。`/cn` 优先用单档人民币价格，缺值按 6.7 折算并四舍五入到整数元。自动化价格样例放在本板块的功能测试目录中。
- 邮箱、WhatsApp 和服务时间缺配置时展示待配置。人工测试可通过现有 `settings` 表提供 `storefront_contact_email`、`storefront_whatsapp` 和 `storefront_contact_hours`，移除配置即可恢复占位。外部咨询链接仅在人工测试目标启用。
- 使用地基既有封面图，移动端居中裁切为 4:5。正式法务内容、预览目检、西语与阿语回译和外部咨询跳转留在人工窗口。
- 定制按钮链接到 `/:region/customize?product=<slug>`，由下游定制板块接续。现有三种商品是可独立浏览的概念款。

## 决策记录（仅限可逆的测试性选择）

| 决策 | 理由 | 备选 | 撤销方式 |
| --- | --- | --- | --- |
| 价格缺档时用 `docs/config-values.md` 示例值，`/cn` 按 6.7 折算并取整；页面标"示例价格" | 计划第 9 节"价格是示例值"的默认处理 | 缺价时隐藏商品；与第 9 节不符，未采用 | 在 `product_prices` 写入真实价格档，示例回退自动失效 |
| 邮箱、WhatsApp、服务时间缺配置时显示"待配置"；人工测试用 `settings` 表三项键覆盖 | 第 9 节与 must-human 默认值：缺信息不搁置 | 写入假联系方式；会误导访客，未采用 | 删除 `settings` 中对应键即恢复占位 |
| 自动化价格样例放 `e2e/features/storefront/fixtures/contact-prices.sql`，标"示例"，不改 `supabase/seed.sql` | must-human 规定示例数据位置 | 改受保护的种子文件；禁止 | 删除该夹具文件 |
| 留言迁移只追加 `contact_messages`，仅授 Web 角色插入，行级策略限定服务端系统身份 | must-human 数据库条款：本板块自有表的追加迁移属正常工作 | 复用他板块表；禁止 | 迁移为追加式；回退需维护者另写迁移 |

以下两项不属于可由本板块决定的测试性选择，没有自行变通。

## 必须维护者（must_human）

1. **范围守卫（规则 ⑥）。** 已复现：`path.matchesGlob("src/app/[region]/contact/page.tsx", "src/app/[region]/contact/**")` 返回 `false`，`products/**` 同理，原因是 `[region]` 被当作字符类。请问：是否批准修改 `.github/scripts/guard.mjs`，让动态路由目录按字面量匹配（如先转义 `[`、`]`），并保持原有路径范围？在此之前本板块对这几处路径的 PR 会被守卫拒绝。
2. **锁定验收 `storefront:cn-contact` 的授权接线（规则 ⑤⑥）。** 它需要管理员会话入口。请问：是否批准测试专用、绑定到合成运行的诊断授权方案（保留现有管理员限制，不开放可签发整站管理员会话的公开路由）？授权接口确定后才能接通初始化、清理和同运行快照。
3. **板块预览的迁移来源。** 请问：预览环境如何取得经审查的 `20261129160000_storefront_contact.sql`，还是按现有流程在合入 `integration` 后再启用该锁定验收？

## 数据验证映射

| 用例 | 表与字段 | 约束或索引 | 合成输入 | 首个消费者 |
| --- | --- | --- | --- | --- |
| 人民币价格与美元换算 | `product_prices` 的 `product_slug`、`size`、`usd_cents`、`cny_cents` | 商品及尺寸主键、价格非负、现有可见策略 | `e2e/features/storefront/fixtures/contact-prices.sql` | 商品详情与价格 API |
| 留言、限流与脱敏审计 | `contact_messages` 的 `id`、`email`、`body`，`rate_limits` 的窗口键和 `audit_log.subject_id` | 留言主键、长度约束、系统插入策略、既有原子窗口更新 | `contact.test.ts` 的合成留言 | `/cn/contact/message`，审计编号由 `/debug` 读取 |

## 需要地基变更

- 受保护的 `.github/scripts/guard.mjs` 通过 Node 的 `path.matchesGlob` 解释 `docs/modules.json`。其中 `[region]` 被解释成字符类，使守卫拒绝计划明确授权的 `src/app/[region]/contact/page.tsx`。商品和法务目录使用同一写法。请维护者确认按字面量匹配动态路由目录的守卫修复，并保留原有路径范围。
- 锁定的 `storefront:cn-contact` 用 `e2e/support/acceptance.ts` 在 `/cn/contact/acceptance/session` 请求管理员会话。它只发送调用方自行生成的夹具标识和角色名。现有 `/debug` 依赖地基的管理员鉴权，地基提供的 `/api/foundation/session` 需服务端共享授权。夹具所有权及预览放行本身无法证明应用管理员权限。
- 请维护者批准并提供测试专用的授权接线，将诊断权限绑定到合成运行，同时保留现有管理员访问限制。授权接口确定后再接通锁定用例的初始化、价格与限额覆盖、同运行快照和合成清理。公开夹具路由若可签发可访问整个后台的管理员会话，会扩大数据可见范围。
- 现有预览工作流在合入 `integration` 后才等待测试迁移。启用留言锁定验收前，需要维护者确认板块预览如何取得经过审查的相同 schema。

## 卡点

动态路由路径守卫待维护者修复，`storefront:cn-contact` 的锁定夹具尚待接线。交付开关保持关闭。

## 本地复验

- Node 24.22.3、Corepack pnpm 10.28.2 下通过 `timeout 40m corepack pnpm verify`（26 项）、`corepack pnpm secrets`、消息一致性检查和构建。
- 临时 PostgreSQL 应用了地基与板块迁移。合成价格按档出人民币 ¥268 和 ¥299。浏览器提交成功，同 IP 三次提交返回 201、201、429，数据库留有两条留言及对应审计。现有受控地基会话可查看脱敏编号，匿名请求返回 404，诊断正文排除了邮箱和留言。
- `e2e/features/storefront` 桌面与手机共 6 项通过。阿语商品详情覆盖手机横屏，页面错误、横向溢出和 axe 严重项均为零。
