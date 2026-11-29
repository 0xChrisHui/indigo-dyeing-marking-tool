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
| AdminAuth.session(token)、begin()、complete(request) | 地基和 admin → 后台、payments | src/lib/adapters/admin-auth；Mock 使用受控签名会话，Semi/Neon 骨架拒绝登录。Semi 实现落到 src/features/admin/adapters/auth-semi/ |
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
