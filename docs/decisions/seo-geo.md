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
- 请协调 storefront 在 `src/app/[region]/page.tsx` 接入区域首页的 reciprocal `hreflang`，并在 `src/app/[region]/products/[slug]/page.tsx` 从实际商品及其公开样图输出 Product JSON-LD。现有 `productMetadata` 读取契约只返回标题和简介，无法替页面渲染结构化数据。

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
- **撤销：** 本步没有改动代码或开关，无需撤销。维护者协调完成后，只需重跑 `e2e/features/seo-geo` 并在锁定行为通过后把开关改为 `true`。

## 需要向维护者确认

1. 是否授权 storefront 在 `src/app/[region]/page.tsx` 接入区域首页 reciprocal `hreflang`（含 `/eu` 的 `x-default`）？
2. 是否授权 storefront 在商品页根据实际商品及公开样图输出 Product JSON-LD，并扩展 `productMetadata` 的读取契约？
3. `/[region]/how-it-works` 的归属：保留现有页并由 seo-geo 只提供说明内容，还是授权把现有入口迁入 `(info)` 路由组？
