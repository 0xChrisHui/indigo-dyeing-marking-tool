# 可复用模板交付记录

## 2026-12-01 接续结果

- #108、#109 完成隔离副本授权。#111、#112 提供共享配置和新 Mock 库初始化。#114、#115 接通合成管理员夹具和店铺页面。#117、#118 完成副本预编译及报告隔离。
- Linux 对组合提交 `c1a520d` 执行锁定 shell 和 config-copy。桌面及手机合计通过 4 项、跳过 0。两个变体各运行全量内层 E2E，分别通过 206 项、跳过 0。副本读取了改写的商家名、地区标签、品类、样品价、卖点、首页文案和国际运费。
- 接续 `f1-run10` 的原草稿，交付开关设为 `true`。使用 [换商家指南](../template-guide.md) 在独立 Mock 副本预览配置。结账继续优先使用后台保存的匹配价格，已有地区币种和文案审核规则继续适用。

## 2026-11-30 初次诊断

## 决定

- **决定：** `template-final` 标记为 `must_human`，本轮不添加 `config/site.json`、不写 `docs/template-guide.md`、不写板块用例，交付开关保持 `false`。
- **原因**　计划第 9 节规定，缺共享契约按 0.6 搁置并记录所需的地基变更。按 `docs/modules.json`，本板块的写入范围限于配置、指南、板块用例、决策文件和交付开关。运行时入口由其他板块或地基维护。副本的夹具授权涉及受保护的验收支持文件，须按计划 0.6 和 `.ai/prompts/must-human.md` 由维护者安排审查。
- **备选：** 先写一个无人读取的 `config/site.json` 和指南，开关仍为 `false`。不采用：配置无效，指南会误导使用者。让本板块直接改上游入口或守卫：越权，不采用。
- **撤销：** 本轮只新增本决策文件，删除即可恢复。维护者安排接线后，重跑本板块即可，不需要回退任何代码。

## 需要问维护者

1. 是否安排地基及 storefront、checkout、admin、content-library 先交付共享配置读取契约（读取 `config/site.json`，并明确数据库已存价格和运费设置的优先级）？
2. 是否批准由锁定的副本演练工具 `e2e/support/template-rehearsal.ts` 为每次演练生成临时本地签名材料，补上 `ACCEPTANCE_VERIFY_KEY` 和 `ACCEPTANCE_TOKEN`，且不放宽 `src/lib/acceptance/authorize.ts` 的检查？

## 卡点

计划 4.11 要求复制仓库后只改 `config/site.json` 就能预览另一位手艺人的站点。`template-final:config-copy` 修改隔离副本的配置后运行 `verify`，再启动本地 Mock 预览，核对商家名、品类、价格、区域显示名、卖点、首页文案和运费，最后运行副本的全量 e2e。当前基线仅在锁定验收支持代码中引用该配置路径，运行时缺少供本板块接入的配置契约。

### 工作树和运行证据

- 批次 `f1-run10` 的 `module/template-final` 以 `eecd4ec` 为基线，前序步骤的自动保存 `c567174` 只增加了本记录。工作树没有模板配置、指南或板块用例。`e2e/support/template-rehearsal.ts` 先读取指南和配置，再启动独立的 Mock 预览。仅新增两份文件仍缺少下表的运行时接线。
- 2026-11-30 UTC 的 Cezar 事件 408 记录 `decide` 给出 `must_human`，事件 411 记录 `prepare_human` 返回 `needs-human`。事件 302 记录前序 `verify` 的 49 个测试文件和 269 项测试通过。交付开关仍为 `false`，本轮未执行锁定的副本演练。夹具授权缺口来自对演练、测试初始化和服务端授权入口的静态核对。

## 需要地基变更

| 配置字段 | 当前入口和来源 | 归属 |
| --- | --- | --- |
| `merchantName`、`copy`、`sellingPoints` | `src/features/foundation/home.tsx` 从 `foundation` 消息读取标题和简介。首页尚无模板卖点入口。内容库的发布审核使用 `src/features/content-library/copy.ts` 读取已批准的数据库条目。 | 地基、storefront、content-library |
| `regions` | `src/features/foundation/navigation.tsx` 使用固定区域键和翻译，并给下拉选项加上区域代码。锁定验收按完整可访问名称查找配置里的区域显示名。 | 地基 |
| `categories`、`prices` | `src/app/[region]/products/[slug]/page.tsx` 使用 storefront 消息和 `src/features/storefront/catalog.ts` 的固定价格档。结算由 `src/features/checkout/prices.ts` 将数据库价格与商品目录合并。 | storefront、checkout |
| `shippingRates` | `src/features/checkout/shipping.ts` 读取 `shipping_rates`。现有 US 费率覆盖值来自 `src/app/api/shipping/quote/route.ts` 的合成会话夹具。后台在 `src/features/admin/settings.ts` 审计并修改数据库费率。 | 地基、checkout、admin |

建议由地基提供共享配置读取契约，由各入口所属板块接线。用模板配置初始化新副本，保留已部署站点的后台价格和运费设置优先级，以及显式的合成夹具覆盖。保留区域键、商品标识和文案审核流程。接线后核对 storefront 等板块的用例，包括固定品类名称和商家元数据断言。

地基还需核对副本的夹具授权。`e2e/support/template-rehearsal.ts` 为副本构造独立环境，其中缺少 `ACCEPTANCE_VERIFY_KEY` 和 `ACCEPTANCE_TOKEN`。`src/lib/acceptance/authorize.ts` 要求本地 Mock 的写入夹具也验证令牌，`e2e/support/target-setup.ts` 从 `ACCEPTANCE_TOKEN` 设置 Cookie。建议由锁定的副本演练工具为每次演练生成临时本地签名材料，并继续执行原有授权检查。

## 批次后续

- **批准两项工作。** 由地基和各入口所属板块分别提交接线与本地演练授权变更。待这些变更进入 `integration`，且覆盖这些合并提交的全量 e2e 通过后，从驾驶舱单独重跑 `module/template-final`。补齐配置、换商家指南和板块用例，在隔离 Mock 副本中跑通桌面和手机的锁定验收及副本全量 e2e 后，再开启本板块开关。
- **暂缓或拒绝任一项。** 在 F1 批次汇总中把 `template-final` 记为 `needs-human`、未交付，保留交付开关为 `false`。该板块没有下游依赖，其他板块按原有合并和验收结果继续，F1 可汇总并转入 F2，由维护者保留此待办。后续具备两项前置条件时，再单独重提本板块。

## 交付状态

按计划 0.6 和第 9 节记录缺失的共享契约。交付开关保持 `false`，模板行为待验证。

使用 Node 24.22.3 和 Corepack pnpm 10.28.2，`timeout 40m corepack pnpm verify` 通过（49 个测试文件，269 项测试），`corepack pnpm secrets` 通过。
