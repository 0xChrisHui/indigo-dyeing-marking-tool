# SEO/GEO 基础与说明页

## 完成内容

- 六区 `/about` 提供蓝染工作室说明、商品集合入口和定制说明入口。页面元数据与 sitemap 共用地区语言映射。
- Sitemap 从 storefront 商品目录生成六区商品地址。地区首页、商品和已列入的说明页均提供本组语言备选，`x-default` 指向 Global 的同一页面。
- `robots.txt` 继续禁止抓取并声明 sitemap。页面沿用地基的 `noindex` meta 与响应头。

## 决策

- 按计划第 9 节，西语和阿语说明文案在确认回译前使用英文，并从说明页 sitemap 条目及其语言备选移除对应区域。中国区支持简体和繁体显示，搜索地址沿用 `zh-Hans` 和同一个 `/cn` 路径。
- 未配置正式域名时用 Vercel 部署域名生成绝对 URL。本地使用 Next.js 的监听端口和回环地址。GEO 工具试用按计划留在独立人工窗口。

## 需要地基变更

- 请地基维护者协调 `src/app/[region]/how-it-works/page.tsx` 的入口归属。它已占用 `/:region/how-it-works`，并读取已批准样图、展示工作坊样例商品和查看器。把完整说明页接到该入口时应保留这些已有用途，或授权将现有入口迁入 `(info)` 路由组。并列创建会导致 Next.js 路由冲突。
- 请协调 storefront 在 `src/app/[region]/page.tsx` 接入区域首页的 reciprocal `hreflang`，并在 `src/app/[region]/products/[slug]/page.tsx` 从页面已经读取的商品及其公开样图输出 Product JSON-LD。现有 `productMetadata` 读取契约只返回标题和简介。

## 卡点

- 锁定的 `seo-geo:indexing`、`seo-geo:reciprocal-alternates` 和 `seo-geo:product-jsonld` 依赖上述 storefront 页面接线。板块交付开关保持关闭。

## 本地验证

- `timeout 40m corepack pnpm verify` 通过，99 个单元测试通过。密钥扫描和简繁消息一致性检查通过。
- 在预热的本地 Mock 服务上串行运行 `corepack pnpm e2e e2e/features/seo-geo --workers=1`，桌面和移动端共 4 项通过。覆盖说明页语言备选、`/me/about` 的页面异常、axe 和竖屏／横屏溢出。六区 `/about` 均返回 200。
- 本地 HTTP 核对发现 `/eu` 缺少 `x-default`，且 `/eu/products/sample-scarf` 缺少 Product JSON-LD。两页均返回 200 并带 `noindex`。爬虫访问根路径返回 307，目标为 `/global`。

## 第 3 步决定记录（仅限可逆、测试层面的选择）

- **决定：** 保持 `e2e/acceptance/delivered/seo-geo.json` 为 `false`；不放宽 `seo-geo:indexing`、`seo-geo:reciprocal-alternates`、`seo-geo:product-jsonld` 的锁定用例，也不在本板块用测试替身或跳过断言来“凑通过”。
- **理由：** 这三项需要改动 `src/app/[region]/page.tsx`、`src/app/[region]/products/[slug]/page.tsx`（归 storefront）以及 `src/app/[region]/how-it-works/page.tsx`（地基已占用的入口）。计划 4.8 写明“不许碰商品页”，且 AGENTS.md 要求只改所属板块逐字列出的共享入口；改验收标准与共享入口属于必须交给维护者的事项（`.ai/prompts/must-human.md` 第 6 条及“缺共享契约属于做不了”）。计划第 9 节没有给出这类缺口的降级做法，故不能自行降级。
- **备选：** 在 `(info)` 下并列新建 `how-it-works` 页（会与现有路由冲突）；或在 seo-geo 内自行改商品页输出 JSON-LD（越权）；或把交付开关翻为 `true`（锁定行为尚未实际通过）。均未采用。
- **撤销：** 本步没有改动代码或开关，无需撤销。

## 待维护者决定（`needs-human`）

2026-11-29 UTC 的 Cezar 事件日志显示，`decide` 在事件 656 给出 `must_human`，`prepare_human` 在事件 668 返回 `needs-human`。工作树基线 `4ab01cc` 与前序本地 HTTP 核对一致：区域首页入口没有设置 `hreflang`，商品详情页没有渲染 Product JSON-LD。`docs/modules.json` 将这两个入口分给 storefront。地基已经占用 `/:region/how-it-works`，content-library 的验收也通过该入口读取已批准样图。计划第 9 节规定，缺共享契约时搁置相关板块。

1. **区域首页。** 请决定是否安排 storefront 补齐六区互指的 `hreflang` 和指向 `/global` 的 `x-default`。建议由 storefront 负责首页接线，并与 SEO/GEO 的 sitemap 共用同一套区域语言映射，保留测试站 `noindex`。
2. **商品详情。** 请决定是否安排 storefront 输出 Product JSON-LD。建议直接复用详情页已有的本地化商品名和该区已批准的公开样图，保留现有 `productMetadata` 读取契约。如需扩展共享契约，再交由地基维护者审查。
3. **定制说明。** 请确认现有入口的归属和接线方式。建议由地基保留唯一的 `/:region/how-it-works` 路由，接入 SEO/GEO 提供的说明与元数据，保留已批准样图、工作坊样例和查看器。若决定迁入 `(info)`，请由维护者协调一次性迁移入口，并复验 content-library 的样图路径。

## 批次后续

- **批准接线。** 由相应入口的维护者完成并将变更合入 `integration`。SEO/GEO 基于更新后的 `integration` 继续，使用 Mock 重跑本板块用例，并在隔离的本地验证副本启用本板块开关以运行锁定验收。核对六区说明、首页 `hreflang`、商品 JSON-LD 及测试站 `noindex`。锁定行为通过后再提交 `delivered: true`。
- **拒绝或本批暂缓。** 保留现有分支及 `delivered: false`，将 SEO/GEO 记为待维护者处理。批次按依赖图继续放行无关板块，`template-final` 随未交付依赖跳过。维护者可在 F2 安排接线，待 SEO/GEO 通过验收并合入后，再手动提交 `module/template-final`。

## 后续处理（维护者接手）

- **卡点已解除。** 上文所述的区域首页 `hreflang` 与商品页 Product JSON-LD 缺口，已由 storefront 的修复分支补上（`fix/storefront-1`，PR #53，合入 `integration`）。两个页面仍归 storefront，本板块没有改动它们，符合计划 4.8。
- 本分支同步了包含该修复的 `integration`，并开启 `e2e/acceptance/delivered/seo-geo.json`；锁定用例 `seo-geo:indexing`、`seo-geo:reciprocal-alternates`、`seo-geo:product-jsonld` 由 CI 在确切提交上实际运行。
- 站点 sitemap 的区域备选由本板块自己生成，与 storefront 页面里的语言映射一致但各自维护；将来任一边改映射，需要同步另一边。
- **独立审查（Codex，替代被跳过的 Cezar 审查）：** 发现 sitemap 把西语、阿语区域的首页和商品页也列了出来，而这些页面目前是英文（storefront 只有英文和中文文案），已修：sitemap 只列已确认的 eu、us、cn、global，并加回归测试。页面里的 `hreflang` 仍保持六区域互指（锁定用例要求）。
- **后续事项（不阻塞本次交付，需维护者决定）：**
  1. `/:region/how-it-works` 仍是地基占用的示例页（样图和商品查看器），"怎么定制"的说明内容尚未放进去。该入口同时被 content-library 使用，归属需要维护者定；锁定验收只要求页面能打开且有一级标题。
  2. sitemap 和 robots 的主机地址在构建时确定：Vercel 上取部署地址，本地取构建时的端口；正式域名确定后应改为受信任的站点地址配置，并在测试里单独断言。

## S4 返修

- `SEO_SITE_URL` 是供维护者决定启用的可选服务端配置。填写绝对 HTTP(S) 站点 origin，允许端口和末尾根斜杠。sitemap 的条目与语言备选、robots 的 sitemap 地址及说明页的 canonical 共用该值。
- 缺失或格式无效时，沿用 Vercel 部署地址，再回退到本地端口。sitemap 和 robots 可继续在构建时缓存。启用时请在构建和运行环境中提供同一值。正式值和 `env.manifest.json` 的登记由维护者决定。
- `/:region/how-it-works` 由地基示例页提供，content-library 的验收借该入口读取样图。入口归属待维护者决定。
