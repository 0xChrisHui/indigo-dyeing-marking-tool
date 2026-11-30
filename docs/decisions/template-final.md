# 可复用模板交付记录

## 决定

- **决定：** `template-final` 标记为 `must_human`，本轮不添加 `config/site.json`、不写 `docs/template-guide.md`、不写板块用例，交付开关保持 `false`。
- **原因：** 计划第 9 节规定"板块缺表或缺共享契约"按 0.6 搁置并写入"需要地基变更"。本板块可写路径只有 `config/**`、模板指南、`e2e/features/template-final/**`、决策文件和交付开关，无法修改首页、商品页、区域选择、运费接口等运行时入口；只加配置文件不会让锁定验收通过，还会让交付开关与行为不符。副本的夹具授权缺口涉及验收令牌和验证公钥，属于守卫与凭据范围，计划 0.7 和 `.ai/prompts/must-human.md` 第 ⑤⑥ 项要求交给维护者。
- **备选：** 先写一个无人读取的 `config/site.json` 和指南，开关仍为 `false`。不采用：配置无效，指南会误导使用者。让本板块直接改上游入口或守卫：越权，不采用。
- **撤销：** 本轮只新增本决策文件，删除即可恢复。维护者安排接线后，重跑本板块即可，不需要回退任何代码。

## 需要问维护者

1. 是否安排地基及 storefront、checkout、admin、content-library 先交付共享配置读取契约（读取 `config/site.json`，并明确数据库已存价格和运费设置的优先级）？
2. 是否批准由锁定的副本演练工具 `e2e/support/template-rehearsal.ts` 为每次演练生成临时本地签名材料，补上 `ACCEPTANCE_VERIFY_KEY` 和 `ACCEPTANCE_TOKEN`，且不放宽 `src/lib/acceptance/authorize.ts` 的检查？

## 卡点

计划 4.11 要求复制仓库后只改 `config/site.json` 就能预览另一位手艺人的站点。`template-final:config-copy` 在隔离的本地 Mock 副本里检查商家名、品类、价格、区域显示名、卖点、首页文案和运费，之后运行副本的 `verify` 和全量 e2e。当前基线只有锁定测试读取这个文件，运行时缺少供本板块接入的配置契约。

## 需要地基变更

| 配置字段 | 当前入口和来源 | 归属 |
| --- | --- | --- |
| `merchantName`、`copy`、`sellingPoints` | `src/features/foundation/home.tsx` 从 `foundation` 消息读取标题和简介。首页尚无模板卖点入口。内容库的发布审核使用 `src/features/content-library/copy.ts` 读取已批准的数据库条目。 | 地基、storefront、content-library |
| `regions` | `src/features/foundation/navigation.tsx` 使用固定区域键和翻译，并给下拉选项加上区域代码。锁定验收按完整可访问名称查找配置里的区域显示名。 | 地基 |
| `categories`、`prices` | `src/app/[region]/products/[slug]/page.tsx` 使用 storefront 消息和 `src/features/storefront/catalog.ts` 的固定价格档。结算由 `src/features/checkout/prices.ts` 将数据库价格与商品目录合并。 | storefront、checkout |
| `shippingRates` | `src/features/checkout/shipping.ts` 读取 `shipping_rates`。现有 US 费率覆盖值来自 `src/app/api/shipping/quote/route.ts` 的合成会话夹具。后台在 `src/features/admin/settings.ts` 审计并修改数据库费率。 | 地基、checkout、admin |

请维护者决定是否安排地基与各入口所属板块先交付共享配置读取契约。建议把模板配置作为独立副本的初始值，明确数据库中已保存的价格和运费设置如何优先，并保留区域键、商品标识、审核流程和合成夹具覆盖规则。接线时还需核对其他板块的全量用例，例如 storefront 用例中按固定品类名称和商家元数据查找的断言。

地基还需核对副本的夹具授权。`e2e/support/template-rehearsal.ts` 为副本构造独立环境，其中缺少 `ACCEPTANCE_VERIFY_KEY` 和 `ACCEPTANCE_TOKEN`。`src/lib/acceptance/authorize.ts` 要求本地 Mock 的写入夹具也验证令牌，`e2e/support/target-setup.ts` 从 `ACCEPTANCE_TOKEN` 设置 Cookie。建议由锁定的副本演练工具为每次演练生成临时本地签名材料，并继续执行原有授权检查。

契约接线进入 `integration` 后，可重跑本板块，添加配置、换商家指南和板块用例，并在桌面和手机的锁定验收实际通过后开启本板块开关。若暂缓地基与上游接线，本板块继续搁置。

## 交付状态

按计划 0.6 和第 9 节记录缺失的共享契约。交付开关保持 `false`，模板行为待验证。

使用 Node 24.22.3 和 Corepack pnpm 10.28.2，`timeout 40m corepack pnpm verify` 通过（49 个测试文件，269 项测试），`corepack pnpm secrets` 通过。
