# 蓝染营销工具（Indigo Dyeing Marking Tool）

> 给扎染/蓝染手工艺人用的跨境电商营销工具：让海外买家在网页上设计自己的扎染图案，再由师傅按单定制。

本项目是为黑客松准备的作品，主办方为乡建 DAO。

## 一句话看懂

扎染的魅力在于每一件都不一样，但手工艺人很难把这种"独一无二"卖到海外。这个工具把定制变成海外买家能直接操作的事：

1. 买家在独立站上传图片，或选一张样图，当场预览扎染效果。
2. 系统按地区检索当地流行的 meme，生成样图做营销素材，访客来自哪个国家就看到哪个国家的版本。
3. 有人下单才去找师傅定制，手艺人不用先囤货。

## 当前状态

> 诚实说明：十个业务板块的代码已经在 `integration` 分支完成，并通过各自的锁定验收；地基已经合入 `main`，其余板块等人工验收后再并入 `main`。自动验收全部使用模拟服务和合成数据，真实的 Semi 登录、Stripe 沙箱、稻米 DEMO、大图上传还没有联调。下表的状态取自 `e2e/acceptance/delivered/` 里每个板块的交付开关，只有该板块的验收测试实际通过后才会置为 `true`。

| 板块 | 内容 | 状态 | 锁定验收 |
|---|---|---|---|
| foundation 地基 | 区域路由、数据库与行级权限、适配器、任务队列、诊断页 | 已合入 `main` | 通过 |
| storefront 独立站 | 外壳、商品页、地区切换、法务页 | 已在 `integration` 交付 | 12 项通过 |
| customize 图案定制 | 上传、预览、审核开关、限额 | 已在 `integration` 交付 | 14 项通过 |
| content-library 素材库 | 样图库、文案库、meme 存档工具 | 已在 `integration` 交付 | 12 项通过 |
| checkout 下单 | 订单状态机、运费 | 已在 `integration` 交付 | 20 项通过 |
| payments 支付 | Stripe 沙箱、加密货币测试网 | 已在 `integration` 交付 | 40 项通过 |
| admin 商家后台 | 订单跟进、异常提醒、Semi 登录 | 已在 `integration` 交付 | 54 项通过 |
| ig-drafts Instagram | 草稿包与登记，手动发布 | 已在 `integration` 交付 | 14 项通过 |
| seo-geo | SEO/GEO 基础与说明页 | 已在 `integration` 交付 | 14 项通过 |
| visual-fx 视觉效果 | 白布蓝染鼠标交互、3D 查看 | 已在 `integration` 交付 | 通过 |
| rice-points 稻米积分 | 阶段 A：仅 `/cn` 的 DEMO 内测 | 已在 `integration` 交付 | 20 项通过 |
| template-final | 整理成可复用模板 | 待交付，排在第二阶段 | — |

演示地址：待补充（部署后填写）。

## 四条营销策略

| # | 策略 | 做法 |
|---|---|---|
| 1 | 图案定制 | 用户上传图片，或选前端提供的样图，预览扎染效果 |
| 2 | 全球 meme 检索 | 识别各地流行 meme，生成样图作营销素材；不同国家的访客看到不同内容 |
| 3 | 视觉与交互 | 白布背景加鼠标蓝染效果，PBR 3D 可交互 |
| 4 | 稻米积分支付 | 支持乡建 DAO 发行的稻米积分，当前是阶段 A 的 DEMO 内测，只在 `/cn` |

### 第一阶段刻意不做的

- 没有任何真实收款：支付走 Stripe 沙箱，加密货币只做测试网，没有主网入口。
- Instagram 只生成草稿包，由人手动发布，不自动发帖。
- 不做自动回复客户、投流自动化、包税代缴、多商家平台。

## 技术亮点

### 产品侧

- **按地区呈现**：`eu`、`us`、`latam`、`me`、`cn`、`global` 六个区域，各有默认语言和展示币种；中东区域使用阿拉伯语并整体切换为从右到左排版，中文区域提供简体和香港繁体。
- **外部服务都经"适配器"接入**：支付、稻米、链上校验、后台登录、邮件等，默认全是 Mock，真实服务只在人工验收窗口启用。
- **板块之间靠固定接线**：板块互相调用的入口、签名、默认实现都登记在 [`docs/wiring.md`](docs/wiring.md)，每个板块可以独立开发。

### 工程侧：一套无人值守的开发流程

项目主要由 AI 代理按计划分板块开发，人只负责关键决策，所以仓库里有一套护栏：

- **锁定验收**：每个板块的验收用例在 `e2e/acceptance/` 里锁定，代理不能改验收标准，只能让代码通过它。
- **受保护路径**：共享守卫、CI、数据库迁移、共享契约等路径列在 [`.github/protected-paths.txt`](.github/protected-paths.txt)，板块 PR 不能改。
- **熔断**：`verify`、CI、审查、合并冲突合计三次返修仍失败，就暂停该板块并记录证据，不无限重试。
- **必须交给人的事**：开通账号、付款、真实资金、生产操作、公开内容、权限与凭据变更，代理遇到就停下。
- **数据安全**：数据库只在服务端访问，所有表开启行级权限；上传图存放在私有 Blob；`secretlint` 扫描全仓库防止密钥入库；meme 原图和存档数据不进入 Git。

### 云端流水线的实际运行

开发在云端服务器上无人值守地运行：各板块按依赖关系自动开工，每个板块一个分支，经过 `verify`、独立审查和锁定验收后向 `integration` 提 PR。验收在独立的一次性数据库 schema 里运行，板块之间互不污染；每次合入后还会对 `integration` 重跑全量 e2e。

第一次完整运行的结果：十个业务板块都由真实通过的锁定验收证明，合并后的集成 schema 与集成 e2e 全绿。运行中暴露的批次门禁、验收槽位耗尽、类型生成等流程缺陷都已修复；真实收款、主网、生产发布这类操作按规则留给维护者。

## 技术栈

| 层 | 选型 |
|---|---|
| 框架 | Next.js 16（App Router）、React 19、TypeScript（严格模式） |
| 界面 | Tailwind CSS 4、shadcn/ui、next-intl |
| 3D 与图像 | three.js、`@google/model-viewer`、sharp |
| 数据 | Neon PostgreSQL、Vercel Blob（私有） |
| 支付 | Stripe（沙箱） |
| 测试 | Vitest、Playwright、axe-core |
| 部署 | Vercel |
| 国内访问 | 香港中转，DNS 地理分流，失败时回落直连，见 [`docs/relay.md`](docs/relay.md) |

### 外部集成

下列服务都通过适配器接入，没有引入各自的 SDK，而是自己写客户端。自动测试一律使用假服务，真实联调只在人工验收窗口进行，因此"真实联调"一栏目前都是待验。

| 集成 | 用途 | 当前范围 | 真实联调 |
|---|---|---|---|
| Stripe | 国际支付 | 沙箱 | 待验 |
| 加密货币 | 链上支付 | 仅测试网，没有主网入口 | 待验 |
| 稻米积分（乡建 DAO） | 支付方式之一，只在 `/cn` | 阶段 A：DEMO 内测 | 待验 |
| Semi | 商家后台登录（管理员、师傅） | 仅用于后台，买家无需登录 | 待验 |
| Telegram | 异常订单提醒 | 沙箱 | 待验 |

稻米只是支付方式之一，不影响其他支付通道。后台不接入乡建身份登录，乡建只提供稻米支付。

## 快速开始

需要 Node 24.13 及以上的 24.x 版本，并使用 `package.json` 固定的 Corepack pnpm。

```bash
corepack pnpm install --frozen-lockfile
cp .env.example .env.local   # 变量名见 .env.example 和 env.manifest.json，值请自行填写
corepack pnpm dev
```

没有真实服务凭据也能跑：适配器默认走 Mock。

| 命令 | 作用 |
|---|---|
| `corepack pnpm verify` | 类型检查、代码检查、单元测试 |
| `corepack pnpm secrets` | 扫描密钥泄露 |
| `corepack pnpm e2e` | Playwright 验收测试 |
| `corepack pnpm e2e:check` | 核对已交付板块的验收用例是否齐全 |
| `corepack pnpm messages` | 生成香港繁体消息 |

新建 git 工作树时运行 `.ai/bin/setup-worktree.sh`。

## 目录结构

```
src/
  app/            页面与接口（[region] 区域页、admin、api、debug）
  features/       十二个板块，每个板块一个目录
  lib/            共享契约、适配器、区域、限额、任务、上传
supabase/         数据库迁移与种子数据（目录名沿用模板，实际是 Neon）
e2e/              锁定验收用例、交付开关、测试支持
docs/             需求、计划、接线表、验收脚本、交接报告
.ai/              自动化开发脚本与工作流
.github/          CI 工作流与受保护路径
prompts/          开发各阶段使用的提示词
public/fixtures/  示例素材
```

## 文档地图

| 想了解 | 读 |
|---|---|
| 需求原话与澄清结果 | [`docs/requirements.md`](docs/requirements.md)、[`docs/clarified-requirements.md`](docs/clarified-requirements.md) |
| 完整开发计划 | [`docs/plan.md`](docs/plan.md) |
| 板块划分与依赖 | [`docs/modules.json`](docs/modules.json) |
| 板块之间怎么接线 | [`docs/wiring.md`](docs/wiring.md) |
| 验收怎么做 | [`docs/acceptance-script.md`](docs/acceptance-script.md) |
| 地基阶段的交接情况 | [`docs/stage0-report.md`](docs/stage0-report.md) |
| 开发流程手册 | [`docs/workflow-manual.md`](docs/workflow-manual.md) |
| 设计约定 | [`DESIGN.md`](DESIGN.md) |
| AI 代理的工作规则 | [`AGENTS.md`](AGENTS.md) |

## 路线图

1. **阶段 0：地基**（已完成）区域路由、数据库、适配器、任务队列、锁定验收。
2. **阶段 1：业务板块**（自动验收已完成）十个板块已在 `integration` 分支交付。
3. **人工验收与上线**（下一步）：真实 Semi 登录、Stripe 沙箱、稻米 DEMO 完整流程、大图直传和 Telegram 提醒的联调；把测试网占位收款地址换成真实地址；处理审查遗留项；将 `integration` 并入 `main` 并发布。
4. **阶段 2：整理成可复用模板**（`template-final`），让其他手工艺品也能用同一套流程。

## 许可证

- **代码**：[Apache-2.0](LICENSE)。
- **素材**：`public/fixtures/` 里的示例图仅用于演示，不随代码授权，使用前请先联系作者。
- **第三方内容**：`docs/rtl/` 是阿拉伯语排版参考，沿用其原作者的 MIT 许可证，见该目录下的 `LICENSE` 和 `SOURCE.md`。
