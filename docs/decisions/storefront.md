# Storefront 交付记录

## 完成内容

- 六个区域首页连接蓝染方巾、T 恤和帆布袋的目录与详情。详情展示已审核的区域样图、效果说明、尺寸、价格档、交期和关税提示，并连接区域定制入口。
- 条款、隐私、退换和投诉四页均标为待法务确认，并设置 `noindex`。
- 国际咨询和团体询价可在配置后跳转 WhatsApp。中国区通过邮箱和表单接收留言。服务端限制输入大小并验证字段，按来源限流，留言与审计编号在同一事务内写入。既有 `/debug` 仅读取审计编号。
- 测试写入按签名授权与运行范围隔离。清理只涉及认领的合成留言及关联审计记录，测试服外的夹具入口关闭。

## 决策

- 价格和尺寸使用板块内示例配置。价格接口与详情复用同一计算，人民币优先显示该档固定价，其余按计划汇率 6.7 舍入到整元。替换示例值时可更新 `catalog.ts`，无需迁移。
- 西语和阿语板块文案按计划第 9 节回退到英语，沿用地基的导航和页面方向。人工确认回译后，可补对应消息文件。
- `STOREFRONT_WHATSAPP_NUMBER`、`STOREFRONT_CONTACT_EMAIL`、`STOREFRONT_SERVICE_HOURS` 缺失时显示待配置。由维护者在受控部署中填入已确认的值。中国区仍可在已配置数据库的测试环境中提交表单。
- 留言限制为每个来源滚动一分钟两条。来源使用服务端密钥散列，同一来源的并发写入通过数据库事务锁串行处理。阈值可在板块内调整。
- 复用上一轮 storefront 实现中位于本次授权范围内的改动，并补充并发留言测试、夹具清理与写入间的事务协调，以及中国区邮箱待配置提示。

## 需要地基变更

表类型由维护者按既有流程统一同步。定制按钮消费下游拥有的区域定制路由。

## 卡点

自动交付无人工决策卡点。实际价格、联系方式、法务确认和沙箱人工联调仍属于维护者窗口。

## 验证

- Node 24.22.3、Corepack pnpm 10.28.2。通过 `timeout 40m corepack pnpm verify`（89 项单元测试）、`corepack pnpm secrets` 和繁体消息一致性检查。
- 在隔离 PostgreSQL 验证追加迁移、类型生成和 RLS。构建后对本地 Mock 应用运行 foundation 与 storefront 锁定验收和 storefront 功能用例，桌面和移动端合计 28 项通过。覆盖 RTL 横竖屏、对比度、横向溢出、人民币价格、并发限流与诊断脱敏。
- `e2e:check` 确认 storefront 锁定验收 12 项通过、零跳过。测试结束时合成留言、运行登记及留言审计记录均清理完毕。通过后才开启工作树内的 storefront 交付开关。

## 返修记录：区域首页 hreflang 与商品页 Product JSON-LD（维护者接手）

- **原因：** 计划 4.8 要求区域页面 `hreflang` 互指、商品页有 Product JSON-LD，两个页面归 storefront，`seo-geo` 按规则不能改。`seo-geo` 板块因此无法让锁定用例 `reciprocal-alternates`、`product-jsonld` 通过，被判 needs-human。
- **改动：** `src/features/storefront/seo.ts` 提供 `regionAlternates`（六区域互指，`x-default` 指向 Global 同路径）与 `productJsonLd`；区域首页和商品页输出对应的 `alternates` 与 JSON-LD 脚本。JSON-LD 转义 `<`，不含评分或评价。
- **边界：** 图片用已批准样图，没有时回退到随仓库的示例图（相对路径）；站点正式域名确定后再换成绝对地址。`seo-geo` 的 sitemap 自己生成各区域备选，与这里的映射一致但各自维护。

## 地区蓝染图库

- 地区首页和商品列表页共用 `src/features/storefront/gallery.ts` 的十件展示品。素材组 `cn`、`us`、`ukeu`、`latam`、`me` 分别对应站点地区 `cn`、`us`、`eu`、`latam`、`me`。暂定 `global` 沿用 `us`。
- 展示价暂定为人民币 100 元和 15 美元的基准价（按计划汇率约等于人民币 100 元）。图库和示例商品共用地区价格计算。
- 50 张图片以 Sharp 转成 1200×675、质量 80 的 WebP，存放在 `public/gallery/`，共 3.88 MB。页面保留原尺寸比例，按列宽选择图片尺寸并懒加载。
- 首页从首图下方通往现有定制预览入口。图库卡片只展示图片、编号和价格，下单接线及详情页留到 F2。
- 图库功能用例在桌面和手机竖屏检查繁体切换，并在阿语首页和商品列表页补测手机横屏。

## 首页商品布局（参照 Apple iPhone 页的气质）

- **范围：** 地区首页 `FoundationHome` 以下的图库与"蓝染系列"两块；`foundation/home.tsx`、全局样式和 `ui` 组件未动。商品列表页继续使用原网格（`RegionGallery` 默认 `grid`，首页传 `variant="showcase"`；`ProductList` 同理用 `variant="tiles"`），两页共用组件但互不影响。
- **借鉴的原则（来自 Apple DESIGN.md，MIT 许可，仅作设计资料，素材与代码均为本项目自有）：** 分区用"大标题 + 一句短说明"；区间留白 80–112px（手机 64–80px）；大图磁贴为主，磁贴圆角 18px，磁贴间距小而均匀（12px）；桌面两列、手机单列，第 1、6 张跨整行做重点磁贴（比例 2:1，其余 16:9）；价格写成 14px 灰色小字；主操作为一个胶囊按钮，次操作为带下划线的文字链接；层次靠字号、字重、留白，不加阴影和装饰渐变；一个强调色，仍用项目 `--primary` 靛蓝。
- **没有借鉴的：** Apple 蓝 `#0066cc`、SF Pro 与 Inter 等字体（用现有字体栈）、通栏深浅交替色块（会盖住底层蓝染画布）、产品投影、按钮按压缩放、Apple 的 17px 正文（沿用项目 16px）。商品磁贴没有真实商品图，所以只做文字磁贴，不借用图库图冒充商品。
- **与蓝染背景共存的规则：** 页面最底层有固定在视口的蓝染画布（`.fx-dye`，`z-index: -1`）。商品区不使用整块不透明的全宽背景；分区标题和说明直接落在画布上，用最深的前景色；磁贴卡面使用 `--surface` 的 90% 透明度和 25% 透明的边框，图片本身不透明。以后新增色块必须保持透明或半透明，并重新检查文字对比度。
- **文案：** 只新增 `gallerySubtitle`（五种语言）。其余复用 `galleryTitle`、`galleryCustomize`、`collection`、`description`、`viewProducts`、`concept`。西语与阿语的新增句子由工程侧撰写，待母语审阅。
- **阿语与回退文案：** 首页"蓝染系列"区使用英文回退文案，在阿语页给该区块加 `lang="en"` 和 `dir="ltr"`，箭头按实际方向翻转；图库价格用 `<bdi dir="ltr">`，数字与货币符号保持从左到右。
- **图片：** 首行两张取消懒加载，第一张设 `fetchPriority="high"`，其余懒加载；`sizes` 与新列宽一致（桌面重点磁贴 72rem，普通磁贴 36rem，平板 50vw，手机 100vw），不新增图片或依赖。桌面首屏高度内首行仍在主图下方，所以只给首张高优先级，避免与主图抢带宽。
- **样式落点：** 由于 lint 禁止任意值和重写按钮样式，新增 `src/features/storefront/showcase.css`（逻辑属性，`:lang()`、`:dir()` 选择器）承载这些样式，不改 `globals.css`。
- **价格格式：** 新增 `price.ts` 的 `formatPrice`，图库、商品页都经它格式化，行为不变。仍存在的不一致：图库按页面语言（`locale`）格式化，商品页按文案语言（`language`，西语、阿语回退为英语）格式化；阿语页图库价格显示为 `15.00 US$`，商品页为 `$15.00`。统一方式和欧盟币种问题交维护者决定，本次未改价格数值与币种规则。
- **测试：** `e2e/features/storefront/gallery.spec.ts` 的懒加载断言改为：首页前两张 `eager`、第一张 `fetchpriority=high`，其余及商品列表页全部 `lazy`；新增首页"蓝染系列"磁贴与阿语页英文块 `dir=ltr` 的用例。

## 前端盘点低风险修复批（fix/foundation-23）

- **回退语言方向（盘点 #1）：** 新增 `language.ts` 的 `copyAttributes(pageLocale, copyLanguage)`，返回 `lang`，仅当文案方向与页面方向不同（阿语页上的英文）时附带 `dir="ltr"`；`storefrontRegion` 把它作为 `attrs` 一并返回。首页、`/products`、商品详情、联系页、法务页、页脚链接、商品列表和咨询入口（`ConsultEntrySlot`，客户端组件，按 `useLocale` 取值）都改为展开 `attrs`。价格、尺寸、邮箱仍用 `bdi dir="ltr"` 或 `dir="ltr"`。沿用 `lang`/`dir` 只放在容器上的做法，没有改全局方向。注意：容器按英文方向排版，但其在 RTL 外层里的整体位置不变（例如法务卡片仍靠页面起始侧），这是有意保留的。
- **首屏图片（盘点 #3）：** 商品详情主图（审核样图或示例图）改为 `loading="eager"` 加 `fetchPriority="high"`；`/products` 图库网格前 5 张（宽屏首行）`eager`，第 1 张 `high`，其余 `lazy`。首页展示布局仍是前 2 张 `eager`、第 1 张 `high`。按当前文档，`priority` 在 Next 16 已弃用，文档建议多数情况下用 `loading="eager"` 或 `fetchPriority`，因此不用 `preload`。`gallery.spec.ts` 的断言按页面区分（首页 2 张、商品页 5 张，非首张不得为 `high`）。
- **页面标题与描述（盘点 #7）：** 新增 `page-metadata.ts`。首页取地基消息的站名与一句话说明，按页面语言（五语言都已有译文）。其余页面标题为「页面名 · 站名」，描述取现有键：商品列表与详情用 `description`，联系页用 `responseTime`，法务页用 `review`（投诉页用 `reportHelp`），全部取文案语言（西语、阿语回退英语），没有新增消息键。商品详情和首页保留原有 `regionAlternates`；联系页、法务页、商品列表原来没有 alternates，这次不新增。`robots` 不动（根布局 noindex、法务布局 noindex 照旧合并）。
- **价格格式（盘点 #5）：** 确认商品列表、详情、图库只经 `price.ts` 的 `formatPrice` 格式化，没有遗漏的重复实现；图库用页面语言、详情用文案语言的差异仍在，币种与数值未动。
- **测试：** 新增 `e2e/features/storefront/page-metadata.spec.ts`（各区域标题与描述、alternates 与 noindex 仍在、阿语页英文块 `dir=ltr` 且竖横屏无横向溢出、详情主图 eager 与 high）和 `language.test.ts`。

### 本批没有做，需维护者或其他板块

- `/how-it-works` 占位页（`src/app/[region]/how-it-works/page.tsx`）不在 storefront 的 `writablePaths`，只归地基（`**`）；`/about` 在 `(info)`，归 seo-geo，它现用 `dir="auto"`，建议同样改成「回退语言与页面方向不同时设 `dir`」，并可直接 `import { copyAttributes } from "@/features/storefront/language"`。how-it-works 的建议：h1 与标题改用本地化文案键，列表用可读文字，补区域导航链接；流程文案以 plan.md 现有事实为准。
- `src/app/[region]/not-found.tsx` 与 `error.tsx` 不在 storefront 的 `writablePaths`（根的 `src/app/error.tsx`、`not-found.tsx` 受保护）。现状：任何 404 都显示根级英文「Page not found / Home」，没有导航和区域语言。建议由地基新增 `[region]/not-found.tsx`（带区域首页链接和五语言文案）与 `[region]/error.tsx`（需 `"use client"`）。
- 订单查询失败页（盘点 #14）属 checkout，未改。
- 跳转主内容链接、导航与页脚、EU 币种、全站 noindex、`metadataBase`/canonical、messages 按板块拆分载入、cookie→locale 重复逻辑抽取、新增西语/阿语文案母语审阅：仍待维护者或地基处理。
- 首页标题在 us/eu/global 等英语区域相同（都是站名）；是否按区域区分交维护者。

## Playground（首页定制预览，fix/foundation-23）

- **范围：** 地区首页在 `FoundationHome` 之后、图库之前新增 `Playground`（`playground.tsx` 服务端外壳 + `playground-client.tsx` 客户端 + `playground.css` + `playground-data.ts` 拆分表 + `playground-api.ts` 接口客户端）。`/{region}/customize` 页面本身保留，后端接口一行未改。

### 布局与交互

- 中间一个 16:9 动态展示区，左右各三个图案格，共六格：五格是样图，第六格（末位）是上传位。≥64rem 为三栏（左三、右三；右下角为上传位，用 CSS subgrid 让格子决定行高、展示区填满三行）；平板与手机为展示区在上、说明条、再下面 3×2 网格（上传位在网格末格）。矮横屏手机（≤32rem 高）改为左侧展示区与说明、右侧两列六格。全部用逻辑属性，/me 镜像后上传位在 inline-end/block-end（即左下角），DOM 顺序不变。
- 六格用 `button` + `aria-pressed`（不用 radiogroup：上传位是动作而不是互斥选项，且 radiogroup 要求格子相邻 DOM）。容器 `role="group"`，Tab 可达，方向键与 Home/End 在格子间移动焦点（左右键按页面方向取反），Enter/空格选中。触控目标均 ≥44px。选中态为靛蓝描边加 3px 外环；焦点环另用 5px 偏移的前景色轮廓。
- 展示区：五张样图叠放，选中的一张交叉淡入并从轻微放大、上移回到原位（像布料落定），旧图在被完全盖住后才关闭，避免中途露底；每次切换播放一次高光扫过，另有顶部柔光与边缘暗角。`prefers-reduced-motion` 下关闭过渡、高光与旋转。无新依赖、无 3D、无新资源。首张样图 `eager` + `fetchPriority="high"`，其余层与缩略图 `lazy`，`sizes` 与列宽一致。
- 说明条（`aria-live="polite"`）：编号名 + 价格 + 纹样名 + 效果示意免责。价格用 `priceForRegion` / `formatPrice`（¥100.00 / $15.00 / €15.00，阿语页 `15.00 US$`），包在 `<bdi dir="ltr">`。生成结果展示时同样标价（展示价，非定制件定价；真实价格由商品档位与下单流程决定）。
- 首页图库标题区的主按钮已移除，改为 Playground 标题区一个次要文字链接「打开完整定制页」→ `/{region}/customize`（新键 `playground.full`）。`galleryCustomize` 键因此不再使用，保留未删。

### 十张拆成五加五（固定写死，不在运行时随机）

分配表在 `playground-data.ts` 的 `gallerySplit`（global 沿用 us）。拆分用系统随机数一次性抽出后写死；`regionGallery()` 仍输出十张给 `/products`，新增 `homeGallery()` 与 `playgroundItems()`。编号（如「靛蓝 · 03」）跟文件编码走，不随位置变。

| 区域 | 首页图库 | Playground 样图格 |
|---|---|---|
| cn | 02 03 05 06 09 | 01 04 07 08 10 |
| us / global | 06 07 08 09 10 | 01 02 03 04 05 |
| eu | 01 03 05 07 10 | 02 04 06 08 09 |
| latam | 02 04 05 08 09 | 01 03 06 07 10 |
| me | 01 03 06 08 10 | 02 04 05 07 09 |

首页图库因此在 Playground 之下、整体离首屏更远：首页图库图片全部 `lazy`，不再设高优先级（取代上文「首页前 2 张 eager、第 1 张 high」的写法）；`/products` 不变（前 5 张 eager，第 1 张 high）。五张的展示布局为第 1 张跨整行，其余两两并排。

### 素材方向修正：周围格是原图，中间是蓝染图（2026-11-30，取代上文"样图格=首页让出的五张场景图"与原奶蛙平铺图做法）

- **三步流水线：** ① 原始素材图（report 里叫"参考图"）→ ② gen6 纯净蓝染图（只有图案）→ ③ gen8 场景图（实景）。**Playground 周围五格显示 ①，点哪格中间显示该条目的 ②**；③ 只用于首页图库（每区保留的五张）和 `/products`（十张），不再出现在 Playground。上传位、生成流程、价格、"效果示意"免责、布局、动画、a11y 不变；上传结果仍显示在中间。
- **条目表：** `playground-data.ts` 的 `playgroundEntries`（固定写死，SSR 稳定；global 沿用 us）。条目 = `gallerySplit[区].playground` 的五个编号 → `gen8/g8-<区>-NN.json` 的 `designId`（eu 对应 `g8-ukeu-NN`）→ `gen6/<id>`。每条含 `credit`、`license`、`url`（来源页，可缺），不含本地路径。`playgroundItems(region)` 返回 `sourceSrc`、`indigoSrc` 与署名数据。
- **文件：** `public/playground/<区>/<id>-source.webp`（原图，长边 ≤ 800，不放大，透明底衬 #F6F3EC）与 `<id>-indigo.webp`（蓝染图，长边 ≤ 1200，质量 80，不裁切），共 50 个 WebP，约 5.1 MB（仓库内只放这批 WebP，不放原大图、PNG、存档）。素材放在 `public/playground/`、`public/gallery/cn/03.webp` 不在 storefront 的 `writablePaths`，但本分支可写 `**`。
- **展示：** 周围格 4:3、`object-fit: contain`、浅色面板底，alt 为"原始素材：纹样名"（`playground.sourceAlt`）。中间 16:9 框内蓝染图 `contain` 居中，不裁切（方图、竖图完整显示），底为浅色面板。桌面三栏列宽改为 1fr / 4.2fr / 1fr，使 4:3 的格子配三行后展示区仍近似 16:9。说明条：图案名、价格、免责，下方一行小字"原图来源：作者 · 许可证"，有来源页 URL 时作者部分整行是链接（`rel="noopener noreferrer"`）；许可未知写"许可待核对"，公有领域写"公有领域"。首张蓝染图 `eager` + `fetchPriority="high"`，其余层与原图格 `lazy`。

### 奶蛙（中国区，修订）

- cn 的 Playground 五格原为 cn-01 04 07 08 10；**随机抽到 cn-04（银杏叶，g6-090）被奶蛙顶掉**（`Math.random` 一次，写死）。奶蛙条目为 `cn-naiwa`（gen6 `g6-002`，参考图 `cache/thumbs/c675403757df510c126dea6c.png`，成品 `gen6/g6-002.png`），排第一并默认选中，进入 /cn 先看到它。银杏叶的场景图 `cn/04.webp` 仍在 `/products` 的十张里。
- **`public/gallery/cn/03.webp` 已恢复为提交里的盘龙场景图，`galleryMotifs.cn-03` 恢复为盘龙五语言文案**；原先"奶蛙平铺图占用 cn-03"的做法（含暖米色底合成图）作废。奶蛙新增键 `galleryMotifs.cn-naiwa`（奶蛙 / 奶蛙 / Naiwa frog / rana Naiwa / ضفدع نايوا）。
- 奶蛙参考图来源：中国奶龙协会档案页（`ipCaution=true`，权利待判），见下方豁免。

### 原图入库的豁免与权利待办（维护者口头明确，2026-11-30）

- **豁免：** AGENTS.md 规定"meme 原图与存档数据留在 Git 追踪路径之外"。维护者于 2026-11-30 **口头明确豁免该条**，范围**仅限 Playground 周围格的这批原图**（`public/playground/*/*-source.webp` 共 25 张），权利风险由维护者承担，"未来再打补丁"补权利核查。AGENTS.md 未改。除这 25 张外，meme-scout 的存档数据（rows.json、list.json、judged、cache 等）与其他原图仍不得入库。
- **许可未知或需核对的条目：**
  - 奶蛙 `g6-002`：`ipCaution=true`，品牌或现役权利待判，来源页为第三方档案站。
  - 哈基米 `g6-038`（cn-01）：来源为新浪文章页，无许可信息（"许可待核对"）。
  - 背手负鼠 `g6-005`（cn-07）：来源为新浪财经文章页，rights-unknown（"许可待核对"）。
  - 阿拉伯咖啡壶 `g6-086`（me-04）：Icon Pantry 的"免费商用许可"，需核对原文（据记录允许商用与改色、免署名，限制单独销售与重新上传至图标或素材站；蓝染成品是否落入限制由维护者判断）。
  - CC BY / CC BY-SA 条目需署名：us-04 野生火鸡（CC BY 4.0）、eu-09 荷兰风车（CC BY 3.0）、latam-01 墨西哥钝口螈与 latam-10 水豚（CC BY 3.0，game-icons.net）；eu-08 雅典娜的猫头鹰（BY-SA 3.0）、latam-03 安第斯阶梯十字（BY-SA 2.5）、me-02 吉萨金字塔群（BY-SA 4.0）、me-07 安卡（BY-SA 3.0）。**BY-SA 的"相同方式共享"是否适用于蓝染成品，待维护者判断**；页面现只显示作者与许可证文字，未列"改动说明"。latam-07 马黛杯（MIT）需随分发保留版权声明。
  - 其余 CC0 / 公有领域条目署名为礼貌性标注；eu-02（苏格兰纹章蓟）作者字段在存档里有乱码，需回查 Gutenberg 页。
- **后续补丁待办：** 逐条核对许可与署名（含上面各项）、补全署名与改动说明、替换或下架有问题的原图（下架只需删除 `playgroundEntries` 里的条目与对应两个 WebP，并用同区另一个编号补位）；再判断原图展示是否需要整体改为只在点选后显示或改用自绘示意。


### 上传位与 /cn

- /cn 的上传位：接口不接受 cn 上传（`previewInput` 与 `uploadIntent` 的 `region` 都排除 `cn`；customize 页面也用 `region !== "cn"` 隐藏上传）。原因见 plan 14.6：大陆经中转直传 Vercel Blob 是否可达未验证，默认降级为只开放样图。因此 /cn 的上传位保留版位但不可用：`aria-disabled`，写「暂未开放」，点击在展示区说明原因并给完整定制页链接，**不发任何接口请求**。plan 原文是「上传入口不显示」，这里为了保住六格版式改成可见但说明的占位，请维护者确认；若要完全隐藏，把 `uploadAvailable("cn")` 的占位改为不渲染该格即可。
- 其余区域：加号图标（内联 SVG）+ 可访问名称「上传你的图片」，虚线圆角边框；点击打开隐藏的文件选择（`accept` 与 customize 一致，含 HEIC/HEIF，浏览器端转 JPEG）。选择后依次：客户端校验类型/大小 → 上传 → 创建预览 → 展示区「生成中」（`role="status"`，带不定进度条、取消按钮；格子里同时显示转圈）→ 就绪后在展示区显示生成图（私有路由，`unoptimized` + `overrideSrc`，与 customize 页同法）并标价，上传格变成结果缩略图。失败（还可重试时给「重试」）、拒绝、不确定、日限额、超时、网络与格式/大小错误各有文案（`role="alert"` 或 `status`）。若用户在生成期间切去看样图，生成继续，完成时由隐藏的 `role="status"` 播报，上传格显示缩略图。
- 不在前端存放任何令牌或密钥；会话由后端的 httpOnly cookie 承担。不做刷新后恢复（避免首页每次多一次请求）；刷新后用户可在完整定制页恢复最近一次预览。

### 前端依赖的接口契约（后端换成 Codex 生图时前端不用改）

- **上传**（`playground-api.ts` 复刻 `customize/client-upload.ts` 的协议，不 import customize 内部）：`POST /api/customize/uploads/intent` 体 `{region, digest(SHA-256 十六进制), bytes, contentType}` → `{id, state: "intent"|"ready", mode: "blob"|"mock", pathname?, received: number[]}`；429 → 限流（`limit`），422 → 格式，其他非 2xx → `uploadError`。`mode=blob`：`@vercel/blob/client` 的 `upload(pathname, file, {access:"private", handleUploadUrl:"/api/customize/uploads/token", clientPayload: id, multipart: >5MB})`，抛错时先走 `complete` 对账；`mode=mock`（仅测试目标）：每 4,000,000 字节一块 `PUT /uploads/{id}/chunk?offset=`，末块响应头 `X-Customize-Upload: ready|invalid`。最后 `POST /uploads/{id}/complete` → 204；422 `{code:"invalid_image"}` → 格式。单张 ≤ 15 MB，JPEG/PNG/WebP。
- **预览**：`POST /api/customize/previews` 体 `{region, source:"upload", id: uploadId}`；`GET /api/customize/previews?region=&id=`；`PATCH /api/customize/previews` 体 `{region, id}`（重试）。响应均为 `{uploadId, preview?: {id, state, attempts, imageRoute?}}`。`state`：`pending`（继续轮询）、`ready`（带 `imageRoute`，必须匹配 `/api/customize/previews/{id}` 的同源私有路由，否则按错误处理）、`failed`（`attempts < 3` 可 PATCH 重试，否则「多次尝试仍失败」）、`uncertain`（人工确认，24 小时内回复）、`rejected`。429 且 `{code:"daily_limit"}` → 日限额文案（不可重试）；其他非 2xx → `previewError`。额外字段被忽略，所以后端可新增（例如进度）而不破坏前端。
- **时序**：首次轮询在 1.2 s 后（沿用 customize 页），之后每次 ×1.3、上限 5 s；20 s 起提示「比平时慢」并继续等（customize 页在 20 s 就报错，对分钟级生成不适用，这是有意的差别）；10 分钟硬上限 → `timeout`（可「重试」继续等，或去完整定制页）；连续 3 次轮询失败才算网络错误。单次请求超时：intent/complete/chunk 20 s，Blob 直传 120 s，POST/PATCH 25 s，轮询 15 s。
- **取消**：只停止前端等待并回到样图；后端任务继续并占用日额度。
- **与 customize 重复、需同步维护的常量**：上传上限与允许类型、分块大小、端点路径、`attempts<3`、`imageRoute` 路径形态。
- **边界取舍：** eslint 没有板块边界规则，但 plan 4.2 把其他板块目录列为「不许碰」，指示也不要深层 import。`src/lib/contracts` 没有上传客户端，所以在 storefront 内写了只对接 HTTP 接口的最小客户端（约 200 行，含单元测试）。代价是协议重复；好处是 customize 内部重构不会连带首页。接口客户端按需动态加载（点击上传时才取），Blob 客户端同样是动态导入。

### 文案

- 新增 `playground` 文案块（五语言；zh-Hant 由 `corepack pnpm messages` 生成），另改 `gallerySubtitle`（「十款」→「五款」），新增 `galleryMotifs.cn-naiwa`，`galleryMotifs.cn-03` 保持盘龙原文。素材方向修正后新增键：`playground.sourceAlt`、`indigoAlt`、`sourceLine`、`licenseUnknown`、`licensePublic`。文案全部在服务端解析后以属性传给客户端，客户端不带消息目录，也不依赖 customize 的消息键（含义沿用 customize 的 `uploading/generating/previewError/retry/dailyLimit/uncertain/rejected/heic/format/size/limit/uploadError/description`）。
- 西语和阿语：沿用图库的做法，由工程侧撰写、**待母语审阅**（与「设计内英文降级」不同：Playground 与图库同属一个区块，页面是西语/阿语时展示西语/阿语更自然，且不用在容器上切 `lang`/`dir`）。需审阅的新增键：`playground.*` 全部（title、lead、leadSamples、full、group、upload、uploadSoon、unavailable、another、yours、resultAlt、disclaimer、uploading、generating、generatingHint、slow、cancel、retry、ready、errors.{heic,format,size,limit,uploadError,dailyLimit,previewError,timeout,uncertain,rejected,failedFinal}），以及已改的 `gallerySubtitle`、新增的 `galleryMotifs.cn-naiwa`（rana Naiwa / ضفدع نايوا，音译待确认）。阿语错误句已尽量避免性别化动词，但命令式「اختر/ارفع」仍待审。customize 自己的页面仍是英文回退，未动。

### 性能与首屏脚本

- 客户端组件体量小；上传协议与 Blob 客户端按需加载。首屏脚本清单与特效开/关一致的锁定断言和 1,500,000 字节预算的验证结果见下方「验证」。Playground 样图与缩略图是新增的图片请求（均为已有 WebP 的优化版本，没有新增资源文件）。

### 第二期后端待办（前端不需要改）

- 先由维护者拍板生成式预览的 4 个冲突（`local/workflow-pack/2-preview-generation/HANDOFF.md` 第 2 节，仅引用）。
- 生成式后：`pending` 要能持续数分钟；可选增加 `progress` 字段（前端会忽略未知字段，要显示确定进度时再接）；提供取消接口以便停止计费的生成（目前取消只停止等待）；额度预占要把重试计入；审核开关在该路径下默认开时 `uncertain/rejected` 流程已就绪；是否开放 `/cn` 上传取决于大陆直传验证（见 plan 14.6）；展示价与真实定制价的关系由下单流程定（现在两处都用图库展示价）。

### 需要维护者决定

- 奶蛙及上面「豁免与权利待办」各条的权利判断与后续补丁。
- /cn 上传位是「可见但暂未开放」还是完全隐藏。
- 西语/阿语 Playground 文案母语审阅（上面的键）。
- 阿语页价格 `15.00 US$` 与商品页 `$15.00` 的不一致（延续上文，未处理）。

### 验证

- **素材方向修正后（2026-11-30）：** tsc、全仓 eslint、`messages --check`、secrets、vitest（33 个文件 188 项）通过；storefront 功能用例 playground、gallery、page-metadata 在桌面与手机共 64 项通过；锁定验收 storefront/foundation/seo-geo/visual-fx 44/48（失败为 cn-contact 夹具两项与基线相同，catalog 桌面单独重跑通过，legal 手机端偶发重复 robots meta，见报告）。完整 verify 与整套 e2e 由集成后统一重跑。截图保存在仓库之外。

以下为修正前的验证记录（数字对应旧版实现）：

- 本地 dev 预览（复用已有进程，Mock 目标，无数据库）：新增 `e2e/features/storefront/playground.spec.ts` 20 条用例在桌面与手机各通过（共 40）：六区域点格子切换/选中态/价格、首页五加五拆分、奶蛙、/cn 上传位说明且零接口请求、键盘（含阿语方向）、上传位在末位且按方向落在 inline-end/block-end、交叉淡入与减弱动效、拦截接口的 pending→ready、失败重试、末次失败无重试、拒绝/不确定/日限额、客户端类型与大小拒绝、取消、桌面与手机（含阿语横屏）axe/溢出/控制台无异常。storefront 功能用例整体 68 通过，2 个失败是「并发留言限额」夹具用例（本环境无数据库与夹具授权，与本次无关）。
- 锁定验收：storefront 10/12（`cn-contact` 两项夹具缺授权，与基线相同；`catalog` 在首次编译负载下偶发一次失败，单独重跑通过）；foundation、seo-geo、visual-fx 锁定验收全部通过（含首屏脚本清单与特效开/关一致、资源预算 ≤1,500,000 字节）；template-final 未交付，按开关跳过。visual-fx、seo-geo 功能用例通过。
- `tsc`、全仓 eslint、`corepack pnpm messages --check`、`corepack pnpm secrets`、vitest（33 个文件 187 项，含新增 `playground.test.ts` 的拆分表不变量、五语言键一致、接口客户端状态机）、`timeout 40m corepack pnpm verify` 均通过。
- 未验证：真实后端（Blob 直传、真实预览生成、HEIC 转换、日限额真实触发）——本环境没有数据库，全部用拦截接口模拟；真实 iOS/Android 触控、屏幕阅读器实听。

## F2 西语与阿语文案复核

- 独立 AI 语言审阅按墨西哥西语和现代标准阿语核对 Playground 的新增文案和图库副标题。中、英、西、阿四种语言的 36 个范围内键及 `{motif}`、`{credit}`、`{license}` 占位符一致。实际母语审阅者的独立确认尚未取得。
- 修正西语人工回复期限为 24 小时内，统一西语与阿语的审核拒绝、效果示意、来源署名表达，并优化阿语图库副标题。上传限流窗口为 60 秒，保留现有一分钟后重试文案。
