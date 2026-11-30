# Stage 0 接线表

金额契约用整数分，链上金额用最小单位。跨板块传 ID 或快照。共享入口的改动由地基审查，jobs.ts 的唯一所有者由 docs/modules.json 约束。

| 入口及签名 | 提供者 → 消费者 | 实现位置与地基默认值 |
|---|---|---|
| transitionOrder(input: OrderTransition) → Promise<Result> | checkout → payments / admin / rice-points | src/features/checkout/api/transition-order.ts；拒绝占位，收到任何事件都不推进业务状态 |
| readApprovedSamples(region) → Promise<SampleDesign[]> | content-library → storefront / customize / ig-drafts | src/features/content-library/read.ts；保留素材目录中的已审核示例图 |
| readApprovedCopy(region, locale) → Promise<CopySnippet[]> | content-library → ig-drafts / seo-geo | 同上；英文示例回退 |
| productMetadata(slug, region) → Promise<Metadata 或 null> | storefront → seo-geo | src/features/storefront/metadata.ts；示例方巾 |
| jobs: Record<string, JobHandler> | 每个板块 → /api/jobs/run | src/features/〈板块〉/jobs.ts；默认空，地基注册三条样板，保护层拒绝重复任务名 |
| HeroFxSlot / ProductViewerSlot / ConsultEntrySlot | visual-fx / storefront → 区域外壳 | src/features/foundation/slots.tsx 导出；visual-fx 与 storefront 各自替换本板块 slots.tsx 中的无参组件，默认渲染空 |
| PaymentMethodsSlot / AdminHomeBlocksSlot | payments / admin → 支付和后台外壳 | 从同一地基入口导出；payments 与 admin 各自替换本板块 slots.tsx。支付插座在本地样板挂载，后台插座挂在 /admin |
| AdminAuth.session(token)、begin()、complete(request) | 地基和 admin → 后台、payments | src/lib/adapters/admin-auth；Mock 使用受控签名会话，Semi/Neon 骨架拒绝登录。Semi 实现落到 src/features/admin/adapters/auth-semi/。`adminIdentity()`（src/lib/access.ts）先认夹具会话，再把 cookie `indigo_session` 交给 `src/features/admin/index.ts` 导出的 `readAdminSession(token)` 查验，占位实现返回 null |
| ChainVerifier.verify(hash, quote) → Promise<判定> | 地基和 payments → payments | src/lib/adapters/chain-verifier；Mock 可注入固定交易，未来测试网实现落到 src/features/payments/adapters/；交易哈希唯一约束由 payments 管 |
| RicePoints.createIntent(input)、lookupIntent(id) | 地基和 rice-points → rice-points | src/lib/adapters/types.ts；Mock 返回确定性意图。阶段 A 的 DEMO 实现注册到 src/features/rice-points/adapters/sandbox.ts。人工目标 manual-test 显式设置 ADAPTER_RICE_POINTS=sandbox 才会加载，空注册回退到 Mock。 |
| resolveAdapter(name) → Promise<{mode, implementation}> | 地基 → 各板块 | src/lib/adapters/resolver.ts；默认 Mock。新增沙箱实现时通过地基 PR 注册 src/features/〈板块〉/adapters/ 的惰性加载器；自动测试在加载前直接走 Mock |
| loadMessages(locale) → Promise<命名空间对象> | 各板块 → 根 Provider | src/features/〈板块〉/messages/；英文回退；corepack pnpm messages 生成香港繁体 |
| blobStore(store) → 私有 Blob 配置或 null | 地基 → customize / content-library | src/lib/blob.ts；自动预览用 Mock；人工预览核对测试资源 ID 后才允许使用对应令牌 |

## 可从应用打开的样板

- 区域首页消费 Provider、导航、原图和视觉插座。地区 How it works 页消费样图及商品元数据。
- /global/foundation 接入上传意图、浏览器直传、确认和私有回读。样图均来自公共示例目录。
- /api/webhooks/sample 接收合成事件，/api/foundation/rehearsal 和 /api/jobs/run 分别登记、推进样例任务。
- /debug 展示脱敏任务、outbox 和审计，固定路径保持无区域前缀。

## 验收契约

本节是板块接线约定。每个用例以 `<板块>:<步骤短名>` 登记在 `e2e/support/required-tests.json`，桌面和手机共用同一套固定输入，适配器只允许运行 Mock。已锁定的业务用语来自 `e2e/support/labels.ts`，以下补充该表未命名的控件。页面应提供真实可访问名称、角色和交互，API 应通过业务服务、权限与状态机。下文的快照用来查询同一份持久化业务数据；测试端点不得预写被测动作应当产生的结果。

### 计划步骤与稳定 ID

下表按计划原编号排列。每项补上所在行的板块前缀，稻米第 4.10 节直接引用 12.1。

| 计划 | 板块 | 按编号对应的 ID 后缀 |
|---|---|---|
| 4.1（1–6） | storefront | region-switch、entry-precedence、catalog、cn-contact、legal、traditional |
| 4.2（1–7） | customize | preview、large-upload、upload-idempotency、retry-limit、daily-limit、moderation-toggle、private-media |
| 4.3（1–5） | content-library | sample-lifecycle、banned-prompt、back-translation、generation-failure、offline-archive |
| 4.4（1–9） | checkout | international-shipping、cn-address、place-and-lookup、double-submit、production-dates、cancel-rules、preview-snapshot、illegal-transitions、atomic-lookup |
| 4.5（1–6） | ig-drafts | weekly-generation、pending-blocked、approved-zip、register-once、daily-cap、generation-retries |
| 4.6（1–8） | payments | card-paid、webhook-deduplication、signature-rejected、server-amount、crypto、reconcile-missing-webhook、transaction-races、mainnet-config |
| 4.7（1–9） | admin | order-data-visibility、concurrent-update、shipping-audit、private-forwarder、paid-unconfirmed-alert、restore-lead、withdraw-media、semi-session-rotation、test-orders-and-tracking |
| 4.7（8）分支 | admin | semi-missing-state、semi-wrong-state、semi-duplicate-state、semi-duplicate-code、semi-expired-state、semi-cross-browser、semi-replay、semi-expired-code、semi-wrong-verifier、semi-redirect-mismatch、semi-unregistered-subject |
| 4.8（1–6） | seo-geo | sitemap-locales、product-jsonld、reciprocal-alternates、bot-fallback、regional-info、noindex |
| 4.9（1–5） | visual-fx | hero-dye-and-fade、automatic-degradation、product-viewer、checkout-exclusion、critical-script-budget |
| 4.11 | template-final | config-copy |
| 6.8 | admin | permissions-admin、permissions-maker-a、permissions-maker-b、permissions-buyer-a、permissions-buyer-b、permissions-guest |
| 12.1（1–9） | rice-points | return-paid、return-idempotent、verification-mismatch、reconcile-without-return、expiry-and-restart、idempotency-conflict、real-asset-gate、fixed-amounts、cn-only |
| 12.4 | foundation | routing-combinations |
| 13.8（1–11） | payments | crypto-choice、crypto-refund-address-validation、crypto-quote-display、crypto-sufficient、crypto-amount-mismatch、crypto-duplicate-hash、crypto-non-whitelisted、crypto-late、crypto-refund、crypto-address-immutable、crypto-mainnet-rejected |

已有稳定 ID 继续运行，包括独立的公开读、基础鉴权和 UI 冒烟用例。4.1(2) 与地基共用路由组合输入。云端平台可能重写模拟国家头，完整优先级和拒绝边缘 IP 由本地 Vitest 直接调用生产路由函数验证，Playwright 仍检查入口重定向、缓存和不受平台国家头覆盖的断言。

### 写入夹具、隔离和恢复清理

每个有写入用例的板块在自己的路由目录下提供一组测试端点。路径 `F` 如下，`admin` 的假 Semi 也在该命名空间。单个生成的 UUID 命名空间只用于一个用例。调用前校验批准目标、确切提交、部署 ID 和 Mock 健康状态。所有写入，包括初始化、签发夹具会话、故障注入、模拟回调和清理，在应用侧校验目标与数据库及 Blob 测试资源标识，非自动测试目标一律返回 404。部署保护按既有规则执行。以下接口只接受明确列出的合成夹具选项，不能用于指定任意数据行、角色身份、URL、SQL 或文件路径。

| 所有者 | F 路径 |
|---|---|
| storefront | `/cn/contact/acceptance`，在 `[region]/contact` 内，仅区域 cn |
| customize | `/api/customize/acceptance` |
| content-library | `/api/admin/library/acceptance` |
| checkout | `/api/orders/acceptance` |
| ig-drafts | `/api/admin/instagram/acceptance` |
| payments | `/api/payments/acceptance` |
| admin | `/api/admin/orders/acceptance` |
| rice-points | `/api/rice/acceptance` |

| 路径 | 方法 | 入参 | 预期 |
|---|---|---|---|
| `F` | POST | `{runId, owner, expiresAt, origin, clock, input}` | 201 `{ids, resources:{database,blob}}`。建不可变夹具登记，数据库和对象存储标识为测试目标内的对应编号，纯 Mock 存储也返回合成资源编号。各 `ids` 值指向已种的真实合成记录或 Mock 提供方输入 |
| `F/session` | POST | `x-acceptance-run`、`x-acceptance-owner` 及 `{actor}` | 204 并发放同源、仅本夹具使用的 HttpOnly 会话。角色为 admin、maker-a、maker-b、buyer-a、buyer-b、guest。guest 只有运行范围 Cookie，无业务身份；两位师傅角色同权、主体不同，A/B 私有数据互斥。后台页面需要适配现有 Mock 布局鉴权 |
| `F` | GET | 同上两个夹具头 | 200，按模块返回下文和锁定 spec 读取的持久化快照，按创建顺序返回。空集合返回 `[]`。不得返回真实数据、凭据、原图地址或非夹具身份 |
| `F` | PATCH | 同上两个夹具头及 `{clock?, fault?:{adapter,mode}, runJobs?}` | 204。只影响该运行，按时钟、故障、扫描的顺序应用。扫描调用真实注册的 jobs handler，等该轮结束后返回。故障只影响 Mock 依赖和明确约定的单次事务中断 |
| `F` | DELETE | `{runId,owner,expiresAt,origin,expiredOnly}` | 204。核对服务器登记的所有者、真实过期时间与数据库/Blob 资源，逐项清理带服务器合成标记及该运行前缀的记录和对象；未知或已清理范围幂等 204。若 `expiredOnly=true`，未到期无操作。异常重试从尚未清理的条目继续 |

业务请求从已绑定的 Cookie 取运行作用域。无会话的固定回调或查单兑换，通过已登记的测试事件、意图 ID 或令牌关联同一运行。模拟 Stripe 可同时带两个夹具头定位签名夹具，验签和业务权限仍执行。合成上传、生成物、订单、设置与模拟事件均挂到该登记。Mock 状态与设置按运行覆盖，禁止改共享默认行。Blob 路径至少带 `acceptance/<runId>/` 前缀，清理的对象必须同时命中登记的存储资源、生成标记和所有者。业务撤回仅记录待确认删除；验收夹具回收只针对合成数据。自动 teardown 针对本次运行；中断后由过期登记支持服务器侧续清。测试端在忽略的 `local/acceptance-runs/` 写私有回收凭据，正常回收后移除。手工续清用 `node e2e/support/cleanup-fixtures.ts <板块> <私有凭据文件>`，沿用验收目标配置，只请求过期范围。调用方不上传凭据到报告，也不提供任意删除路径。

固定业务时钟为 UTC `2026-01-05T00:00:00.000Z`，运行凭据过期使用独立的服务器墙钟（1 小时）。金额为整数分，链上金额为整数字符串。国际国内段 2000 CNY 分/kg，汇率 6.7，计费重量至少 500 g，重量分别为方巾 200 g、T 恤 400 g、帆布袋 300 g。大陆和香港一律每单 2000 CNY 分。默认 US 运费种子 1000 USD 分/kg，专门计算用例覆写至 1800。运费等报价锁 15 分钟；暂停接单增加 7 天。封闭测试域名用 `example.invalid`，所有角色、联系方式、钱包数据均合成。含敏感字段的业务对象只在授权的合成接线读回，`/debug` 对应主体/事件/任务记录仅显示脱敏编号，保留当前的管理员访问限制。

### 店面、定制和样图库

| 所有者 | 路径 | 方法 | 入参 | 预期 |
|---|---|---|---|---|
| storefront | `/:region/products`、`/:region/products/sample-scarf` | GET | 区域、示例方巾 slug `sample-scarf` | 200；商品链接、价格档表（`Price tiers` / `价格档`）、尺寸列表（`Sizes`）、示例及周期和关税文案、定制按钮。CN 夹具一档 USD 4000 分未填 CNY 字段，显示 268 元，另一档显式 299 元 |
| storefront | `/cn/products/sample-scarf/prices` | GET | CN 合成价格夹具会话 | 200 `{currency:"CNY",fx:6.7,tiers:[{source:"fx",usdCents:4000,amount:26800},{source:"configured",amount:29900}]}`；与页面共用同一个服务端价格计算 |
| storefront | `/:region/{terms,privacy,returns,report}` | GET | 四个法务链接按标签表顺序 | 200；“待法务确认”页眉、noindex |
| storefront | `/cn/contact`、`/cn/contact/message` | GET、POST | 留言 API `{email,message}`，夹具 `contactLimit:2` | 页面仅邮箱/留言表单；同客户端前两条 201，第三条 429。快照 `messages:[{id,body}]` 含两条合成留言，`/debug` 关联脱敏 ID |
| customize | `/eu/customize` | GET | 夹具可给 `previewSource:"upload"`（一个本运行的预选上传，只种输入）、`previewLimit:1`、`moderation:true/false` | 200；有带标签的样图和直传控件。相同文件按内容去重；预览图用锁定的示意 alt 文案，刷新保持。每日上限和人工确认通过业务服务处理 |
| customize | `/api/customize/uploads/:id`、`/api/customize/previews/:id` | GET | 私有上传或预览 ID | 所有者 200 + image/*；越权 404，且无重定向 |
| customize | `F` | GET、PATCH | `preview:always-fail`、`moderation:uncertain` | 快照 `uploads:[{id,mediaRoute}],previews:[{id,imageRoute}],jobs:[{id,status,attempts}]`。预览失败原始尝试加两次重试共 3 次，记录 failed |
| content-library | `/admin/library` | GET | 管理员；新样图用 `Title`、`Image`、`Save draft` | 200；可新建、通过、下架。行显示 Approved 或 Withdrawn，新增默认 draft |
| content-library | `/api/library/samples?region=eu`、`/api/library/samples/:id/image`、`/eu/how-it-works` | GET | 区域或样图 ID | 公开样图列表仅 approved；真实图像 200 + image/*，草稿和下架 404。地基现有说明页通过共享读取契约展示 EU 可选样图，customize 也消费相同读取契约 |
| content-library | `/api/admin/library/generate` | POST | `{prompt,region}`；夹具 `{bannedTerm:"fixture-forbidden"}` | 含禁用词 422 `{code:"banned_prompt",message}`，提示改写且不排任务。正常 202；可注入 `image-gen:always-fail`，任务名 `library.generate`，至多 3 次，通知 `sample_generation_failed` |
| content-library | `/api/admin/library/copy/:id/publish` | POST | 夹具 `copy:["es","ar"]` 返回相应的 `ids.es`、`ids.ar` | 无回译确认返回 422 `{code:"back_translation_required"}`；仍是 draft |
| content-library | `F` | GET | 运行凭据 | 快照 `samples:[{id,title,status,imageRoute}],copy:[{locale,status,backTranslationConfirmed}],tasks:[{status,attempts}],audit:[{kind,subjectId}],outbox:[{kind}]`。下架审计事件 `sample_withdrawn` |
| content-library | `tools/meme-archive/cli.mjs` | Node CLI | `add --run <合成运行ID> --title <标题> --image <既有夹具>`，`build --run <合成运行ID>` | 只在 `local/meme-archive/<运行ID>/` 生成含两条记录的 `index.html`；图片 alt 等于标题，Git 忽略目录 |

### 下单、运费与 Instagram

| 所有者 | 路径 | 方法 | 入参 | 预期 |
|---|---|---|---|---|
| checkout | `/:region/checkout` | GET | 运行已种购物车时预选 scarf、standard、US；CN 默认大陆 | 200，下单表单和三项确认；`收货地区` 的选项值 mainland / hong-kong，香港手机号与地区有专用标签，无邮编。US 报价以 `Estimated shipping` 命名状态区展示 |
| checkout | `/api/shipping/quote` | GET | `region,country,cnDestination?,category,quantity` | 200 `{currency,fx,billableGrams,domesticLeg,internationalLeg,total,expiresAt}`。US 1800 分/kg 时方巾一件为 149 + 900 = 1049，CN/HK 为 2000 + 0 = 2000；不支持目的地不能提交 |
| checkout | `/api/orders` | POST | `{cartId,product,size,country,quantity,previewId,confirmations,email,region?,cnDestination?,address?}`。大陆地址键 `recipient,phone,province,city,district,detail`，香港用 `recipient,phone,area,district,detail` | 201 `{id,state,version}`，原样重复 200 同 ID，仅一条记录和一封邮件。不支持国家或无效地址 422，分别 `destination_unsupported`、`invalid_address` |
| checkout | `/:region/orders/:id`、`/api/orders/:id` | GET | 订单 ID，买家会话或兑换后授权 | 200 显示订单和取消操作，其他买家/游客直接访问 API 为 403/404 |
| checkout | `/:region/orders/lookup?token=…`、`/api/orders/lookup/redeem` | GET、POST | 页面提供 `Look up order`；POST `{token}` | GET 预取只打开页面，POST 原子兑换。有效首个 200，篡改、过期 24 小时或重复为 404，页面显示 `Order not found`。Mock 邮件应返回相对页面路径，同一令牌数据库只存哈希 |
| checkout | `/api/orders/:id/transition` | POST | `{state,expectedVersion}`；唯一在 Mock 中开放的夹具已付入口须是夹具管理员 | 200 经过 `transitionOrder()`，支付日 +8 天或暂停时 +15 天。非法状态或内测制作 409，代码 `invalid_transition`/ `test_order`，写 `order_transition_rejected` |
| checkout | `/api/orders/:id/cancel` | POST | 订单 ID，`{expectedVersion}`，本单买家 | 200 真实状态机取消，超时的版本冲突 409。付款后 30 分钟退 10000 基点，61 分钟退 8000 基点；UI 显示 cancelled |
| checkout | `F` | POST、GET | 默认种 `ids.cart,ids.preview`；`usRateCentsPerKg,pauseDays,orderState,isTest` 为可选前置，指定订单状态时另返回 `ids.order` | 快照 `orders:[{id,state,version,expectedShipAt,previewId,previewSnapshot:{imageRoute},confirmations,cnDestination,refundBasisPoints}],emails:[{kind,lookupPath}],orderTokens:[{consumed,storedAsHash}],audits:[{action,reason}]`；确认邮件 kind 为 `order_confirmation`；诊断展示订单关联编号 |
| ig-drafts | `/admin/instagram` | GET | 管理员会话，操作与标签表同名 | 200，草稿行包含 ID，状态文案 `Pending review`、`Approved`、`Registered as published` |
| ig-drafts | `/api/admin/instagram/drafts/:id/download` | GET | 草稿 ID | 未登录 401/403，未批准 409，批准后 200 application/zip；包含 store 格式 `image.jpg` 和 `caption.txt`，CRC 有效，业务状态变 exported |
| ig-drafts | `/api/admin/instagram/drafts/:id/register` | POST | 已导出草稿 ID | 首次 200，状态 published；同一草稿重复 409 `already_registered`，同日下一条 409 `daily_limit`，pending 409。自动 Mock 发布计数始终为零 |
| ig-drafts | `F` | POST、GET、PATCH | 可种 `drafts:["pending" 或 "exported",…]`，返回 `draft1`、`draft2`；无参数提供可生成草稿的已审核内容输入。任务 `instagram.generate`，故障 `instagram:always-fail` | 快照 `drafts:[{id,status,caption}],registrations:[{draftId}],mockPublishCalls,tasks:[{id,status,attempts}],outbox:[{kind}]`；三次后 failed 并通知 `instagram_generation_failed` |

### 支付、加密货币与稻米

| 所有者 | 路径 | 方法 | 入参 | 预期 |
|---|---|---|---|---|
| payments | `/:region/pay?orderId=…&quoteId=…` | GET | 当前买家订单；quoteId 可选 | 200，可访问的支付方式选择和付款按钮。无订单时返回可读选择外壳。加密货币地址和二维码只在完整选择后展示 |
| payments | `/api/payments/stripe/intents` | POST | `{orderId}`，容忍但忽略客户端 amount / currency | 201 `{attemptId,amount}`；使用服务端固定付款金额 2500 USD 分 |
| payments | `/api/webhooks/stripe` | POST | 固定路径；`Stripe-Signature` 对原始 JSON 字节验签，Mock HMAC 来自运行生成的 `stripeSigningValue` 和独立时钟。事件含 `id,type,data.object.id,client_reference_id,amount_total,currency,payment_status`（后四项在 object 内） | 正确及幂等重投 200；错误签名 400 并写 `stripe_signature_rejected`；单次事务中断 503，事件、状态、通知均尚未提交，重跑后原子提交 |
| payments | `F` | POST、GET、PATCH | 可选 `orderAmount,orderCount,stripeSigningValue,usdcUsdRate,cryptoTransactions,refundTransaction`；默认种 `ids.order`，第二单为 `ids.order2`。任务 `payments.reconcile`，故障 `stripe:paid-without-webhook` / `stripe:unreachable`、`payment-transaction:abort-once-before-commit` | 快照 `orders:[{id,state,version,isTest}],payments:[{orderId,amount,currency,status}],events:[{eventId,id}],outbox:[{kind}],audits:[{kind,id}],orderEvents:[{to}],exceptions:[{code}],submissions:[{hash,orderId,code}],refunds:[{id,status,amountAtomic,address,txHash}],quotes:[{id,address,amountAtomic,tailAtomic}]` |
| payments | `/api/payments/crypto/quotes` | POST | `{orderId,chain,asset,method,useSender,refundAddress?,confirmRefundAddress?}`。链资产选项值 `sepolia:USDC` / `bitcoin-testnet3:BTC`。method 为 wallet / exchange | 201 `{id,address,amountAtomic,tailAtomic,expiresAt}`，15 分钟。缺失、格式错误、不一致或非测试链 422，代码 `refund_address_required`、`refund_address_invalid`、`refund_address_mismatch`、`unsupported_network` |
| payments | `/api/payments/crypto/submissions` | POST | `{quoteId,hash}`；夹具给每个 `cryptoTransactions` 样本返回同名 hash | exact 200（paid/isTest），重复 409 `duplicate_hash`。short / excess 为应付最小单位 −/+1，422 `underpaid` / `overpaid` 并挂退款待办。late 的区块时间在有效期之外，422 `outside_quote_window`，记录 `orderId:null,code:"pending_review"` 并可生成待办。wrong-contract / wrong-asset / wrong-chain / wrong-recipient 为 422 `unsupported_transaction`，页面 alert 显示不支持，low-confirmations 为 422 `insufficient_confirmations`，均无退款待办 |
| payments | `/admin/payments` | GET | 管理员会话；允许批准、填回 Mock 退款交易哈希（`ids.refundHash`） | 显示地址、金额、待签名，再进入 refunded；审批前为 pending_approval，审批后为 awaiting_signature。本夹具手续费为 1 最小单位；这里只写合成状态 |
| payments | `/api/payments/crypto/assets/sepolia` | GET、PATCH | 管理员、`{address}` | 读 200 且地址等于受保护配置；改 403 `protected_config`，配置不变 |
| rice-points | `/api/rice/intents`、`/api/rice/quote?orderId=…` | POST、GET | POST `{orderId,refundAcknowledged}`，夹具 `cnyTotal,orderRegion` 默认 cn | 同单同额 303 到同一 Mock 收银页，金额冲突 409 `idempotency_conflict`；未确认 422 `refund_confirmation_required`，海外 422 `rice_cn_only`，来源、路径、创建收款方异常 502 且无 Location。报价 200 `{cnyTotal,ricePerCny,calculated,amount,assetKind,expiresAt}`，DEMO amount 字符串 `"10"` |
| rice-points | `/rice/point-checkout/:id`（同源 Mock） | GET | 合成稻米意图 ID | 200，显示创建与返回说明，`返回应用` 链接指向固定回跳。实现落在稻米拥有的路由内，见下文适配说明 |
| rice-points | `/rice/return?rice_order_id=…` | GET | 稻米意图 ID，不可信任其他查询字段 | 200 等待、成功或过期；核对数据错误 422。回跳、刷新、对账并发只有一次 paid 事件。过期后重开新意图，externalOrderId 使用原订单号前缀 |
| rice-points | `F` | POST、GET、PATCH | 返回 `ids.order`；任务 `rice.reconcile`；故障适配器 `rice-points`，模式为 `succeeded,wrong-amount,wrong-asset,wrong-payee,wrong-external-order,wrong-intent-id,pending,missing-transaction,wrong-origin,wrong-path,wrong-create-payee,conflicting-amount-for-key` | 快照 `orders:[{id,state,isTest,version}],intents:[{id,amount,status,externalOrderId}],orderEvents:[{to}],mockCalls:[{method,externalOrderId,amount,status}],outbox:[{kind}],productionQueue:[订单ID]`。核对失败不推进；成功为内测订单、无制作任务和师傅通知 |
| payments | 扩展点 | `PaymentMethodsSlot` 的 `extension` 属性，值来自 `src/features/rice-points/index.ts` 的 `RiceMethod({ region, orderId })` | 稻米入口 | 支付页无论有无订单都渲染它；非 `/cn` 区域返回空；占位实现返回空，`rice-points` 交付时覆盖 |
| checkout | 状态机 | `transitionOrder({ payment, riceIntentAmount })` | 稻米付款事件加建意图时锁定的积分 | 付款金额与 `riceIntentAmount` 比对；缺省时用当前 `settings.rice_demo_amount`；金额为正整数 |

Stripe 丢回调在 29 分钟仍待付款，31 分钟查询。不可达记录 `paid_unconfirmed`；确认已付只生成一条 `payment_confirmed` 通知。付款与取消共享并发版本：先取消则保持 cancelled、记录 `payment_after_cancellation`，先付款则旧版本取消 409。迟到的 expired 不逆转订单；两条不同的已处理事件仍可审计。Mock 请求按当前测试时钟签名，乱序通过较早的事件创建时间模拟。实际反馈以服务端词条和标准错误响应为准。

加密货币页补充可访问名称 `Receiving address`（status）、`Amount due`（status）、`Payment QR code`（img）、`Show payment details`（button），倒计时用 timer；合规地址来自受保护的 `src/lib/crypto/addresses.ts`。固定 USDC 汇率 $1，2500 分转成 25000000 最小单位，再加不大于 500000 的唯一尾数。假链在提交时用报价生成足额/少付等交易数据；不访问 RPC 或发送任何交易。

稻米 Mock 收银路径可放在已授权的 `/rice/point-checkout/:id`，验收以 `/point-checkout/:id` 结尾并要求同源。真实沙箱仍按 12.1 对登记的收银 origin 及根路径 `/point-checkout/` 校验，不能从 Mock 推导外部地址。应用启动安全闸由受保护的 `assertSafety()` 和 `assertTestChain()` 验证。

### 后台与假 Semi

| 所有者 | 路径 | 方法 | 入参 | 预期 |
|---|---|---|---|---|
| admin | `/admin`、`/admin/orders`、`/admin/orders/:id` | GET | 后台会话 | 管理员与两位师傅 200；非后台身份 403/404。主页联系人区名 `Freight forwarder`；订单行含 ID |
| admin | `/api/admin/orders?isTest=true`、`/api/admin/orders/:id` | GET | 可选内测筛选，订单 ID | 筛选返回 `{items}`，仅 isTest；详情管理员和师傅都可读 `payment:{amount}` 和 `address:{recipient,phone,address}`（2026-11-30 决定：师傅与管理员权限相同） |
| admin | `/api/admin/orders/:id/media` | GET | 订单 ID；后台鉴权 | 允许时 200 + image/*；不允许或已撤回时 403/404，无跳转 |
| admin | `/api/admin/orders/:id/ship` | POST | `{expectedVersion,carrier,trackingNumber}`，管理员或师傅 | 首次 200 进入 shipped，旧版本 409 显示锁定并发提示。审计含 actor、at、from、to；通知 `order_shipped` 含订单 ID 和运单号 |
| admin | `/admin/settings`、`/api/admin/settings`、`/api/admin/settings/shipping-rates/US` | GET、PATCH | 管理员或师傅；`{cnShippingFlat}` 或 `{centsPerKg}`；页面数字输入名 `US shipping cents per kg` | 读写成功 200，审计 `shipping_rate_updated`，买家和游客不能写。测试更改仅本运行可见 |
| admin | `/admin/leads`、`/admin/withdrawals` | GET | 管理员或师傅；线索行含 ID，按钮 `Delete`、`Restore`，链接 `Deleted leads` | 200。软删除设置 deletedAt，29 天可恢复。撤回后原图、预览和后台读取都 404；出现 `Confirm deletion`，记录 `pending_deletion_confirmation`，physicallyDeleted 为 false |
| admin | `/admin/leads/records`、`/admin/withdrawals/records` | GET | 管理员或师傅 | 200，当前范围的记录；买家和游客 403/404 |
| admin | `/admin/leads/records/:id/{delete,restore}`、`/admin/withdrawals/records/:uploadId/request` | POST | 管理员或师傅，线索或上传 ID | 200；软删除/恢复只更改 deletedAt，撤回只标记待删除。买家和游客 403/404 |
| admin | `F` | POST、GET、PATCH | `orders` 预置 `paid,in_production,pending_payment,paid_unconfirmed`（最后一项表示未确认的异常夹具），可给 `testOrderIndex,lead,withdrawal,matrix,semiSubject`（registered/unregistered） | 默认提供隔离后台身份；根据选项返回 `ids.admin,order,order2,lead,upload,preview`。快照 `orders:[{id,state,version,isTest,mediaRoute,previewRoute,carrier,trackingNumber}],audit:[{actor,at,from,to,kind,reason}],outbox:[{kind,orderId,trackingNumber}],settings:{cnShippingFlat,usdToCny,shippingRates:{US}},leads:[{id,deletedAt}],withdrawals:[{status,uploadId,physicallyDeleted}],sessions:[{actor}]` |
| admin | `F` | PATCH | `{clock,runJobs:"alerts.scan"}`，以 29、31、32 分钟推进 | 超过 30 分钟的同一合成未确认订单只产生一条 `paid_unconfirmed` 通知，不含收件人、地址、手机号。信号来自 checkout 的 `listOrderSignals("paid_unconfirmed")`，夹具用 `recordOrderSignal` 构造 |
| admin | `F` | 跨板块 | checkout、customize 夹具 | admin 夹具用 `deriveRun(identity, "checkout")`、`deriveRun(identity, "customize")` 派生并 `registerRun` 登记各自的运行，调用两个板块导出的 `seedRun`、会话函数、`cleanupRun`；买家路由用各自板块的会话 cookie，清理同时清理派生运行 |
| checkout | 信号 | `recordOrderSignal(orderId, kind, since)`、`listOrderSignals(kind)` | 订单编号、`paid_unconfirmed`、起点 | 只含这三项；重复记录同一订单同一类型保持最早起点；订单删除时信号一并删除。`payments` 与 `admin` 的夹具调用写入，`admin` 的提醒任务读取 |
| admin | `/auth/semi`、`/auth/semi/start` | GET | 前者为入口，链接名 `Sign in with Semi`；从测试运行读取已绑定的匿名浏览器 | 登录入口 200。start 302 至同源 Mock authorize，携带 state、配置 redirect_uri、43 字符 challenge 和 `code_challenge_method=S256` |
| admin | `F/semi/authorize` | GET | 上一步的 OAuth 参数 | 测试专用假提供方，302 到 `/auth/semi/callback?state=…&code=…`。服务端模拟 exchange/userinfo；验证 code、PKCE 和注册 redirect_uri，无外呼 |
| admin | `/auth/semi/callback` | GET | code、state，各只许一次；绑定相同浏览器 | 合法为 303 到 `/admin`，轮换 `indigo_session`，写 HttpOnly Cookie 和一条本地会话；旧编号失效。错误、缺失、重复、过期状态、跨浏览器、重放、过期 code、验证串错误、redirect_uri 不符为 400，拒绝建会话。未登记 sub 为 403，显示锁定拒绝文案，写 `semi_unregistered_subject` |
| admin | `F` | PATCH | `{fault:{adapter:"semi",mode:"expired-code" 或 "wrong-verifier" 或 "redirect-mismatch"}}` | 从假提供方的输入侧使兑换失败，业务回调仍经过真实验证流程，拒绝审计 `semi_exchange_rejected` 带对应短原因 |

6.8 角色矩阵的端点与命中角色写在 `e2e/support/admin-matrix.ts`。角色分六个独立用例，每个用例有自己的订单 A（已付）和 B（制作中）、A 的原图和预览、一个可恢复的合成线索。后台页面与订单列表、详情、后台媒体、配置、线索、撤回页面都允许管理员和两位师傅（2026-11-30 决定：师傅与管理员权限相同）。买家只可从自己的前台 API 读取订单；A 可以取消自己的订单和读取自己的原图、预览；两个买家均不能用后台路由。游客必须通过有效查单令牌。拒绝为 403 或 404，且无私有媒体体或跳转。直接调用写端点后重新读数据库状态及版本，检查无权限的写入未落库。板块逐步交付时，跨板块媒体与读取契约由其所属板块实现，权限矩阵在 admin 交付时开始执行。

### SEO、视觉及可复制模板

| 所有者 | 路径 | 方法 | 入参 | 预期 |
|---|---|---|---|---|
| seo-geo | `/:region/about`、`/:region/how-it-works` | GET | 六个区域 | 前台均返回 200，含一级标题；未确认回译的 ES/AR 说明不进 sitemap |
| seo-geo | `/sitemap.xml`、`/robots.txt`、`/:region`、`/:region/products/sample-scarf` | GET | 公开页面，无会话 | sitemap 使用 XHTML alternates，已确认 URL 和 alternates 对应；区域首页映射 EU en-GB、US en-US、LATAM es、ME ar、CN zh-Hans、Global en；x-default 指向 Global 同路径。详情含 Product JSON-LD；测试站 meta 或响应头 noindex，robots 阻止索引。测试站页面覆盖首页、商品、说明、咨询和法务 |
| visual-fx | `/eu?fx=on`、`/eu?fx=off` | GET | 测试覆盖开关、系统 reduce、低内存与核心数 | 首屏脚本/preload 清单一致；on 的交互 canvas 用 img 角色 `Interactive indigo dye`，可对实际像素检查染色与淡出；关闭或自动降级保留 `Example indigo textile` 静态图 |
| visual-fx | `/eu/products/sample-scarf?fx=on` | GET | `View in 3D`、`Zoom in`、`Pattern`（选项值 waves） | 按需加载 `3D product viewer`（img，提供 model-viewer 相机及变体 API）；WebGL 失效时显示 `Static product image`。只在增强路径加载可识别的 `/fx/` 或带 `visual-fx` 的资源，总字节 ≤1500000 |
| visual-fx | `/eu/{customize,checkout,pay}?fx=on` | GET | 追踪可识别的视觉资源请求 | 不渲染效果并且无视觉资源请求。该业务页面交付后须返回 200；交付前以同路径的 404 回退验证没有加载增强层 |
| template-final | `config/site.json`、`docs/template-guide.md` | 文件 | JSON 键 `merchantName,categories,prices,regions,sellingPoints,shippingRates,copy`；其中 categories 内 `{id:"scarf",label}`，价格 `prices.scarf.standard.usdCents` | 文档说明如何换商家，实际消费配置。验收复制一份干净源码，改商家名、方巾品类标签和价格，并改 `regions.global.label`、`sellingPoints.global`、`shippingRates.US`、`copy.global.heroDescription`，运行 verify 及嵌套全量 e2e；只排除递归入口本身 |
| template-final | `/global`、`/global/products/sample-scarf` | GET | 读取副本改后的配置 | 导航到本机隔离 Mock 预览，标题分别为 `Synthetic Template Workshop` 与 `Synthetic Indigo Scarf`，价格 $37.00。区域选择显示 `Synthetic Global`，首页显示改后的卖点和文案，US 示例国际段为 700 分、运费合计 849 分。副本不读取部署变量，使用临时本地 PostgreSQL 和 Mock Blob；运行机须提供 `pg_config`、`initdb`、`pg_ctl` 和 `psql` |

两个外层视口独立在各自副本运行对应的嵌套验收，一起覆盖双视口全量，要求零失败、零跳过。外层已运行的复制用例由嵌套命令显式排除。和其他写入用例一样，使用独立的合成运行命名空间，关闭进程和临时库后清理临时目录。真实供应商、生产环境与维护者审批的资源仍留在人工窗口。
