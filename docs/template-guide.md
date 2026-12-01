# 换一位手艺人的预览

1. 复制源码到一个独立工作目录。使用仓库规定的 Node 24 和 Corepack pnpm，在副本运行 `corepack pnpm install --frozen-lockfile`。
2. 打开 `config/site.json`。填写 `merchantName`，在 `categories` 找到对应的品类 `id` 并更新 `label`。保留现有商品标识与尺码分组。
3. 在 `prices` 按品类和尺寸档更新样品价。`usdCents` 和 `cnyCents` 使用相应币种的分，例如 `3700` 表示 37 美元。需要保留某个市场的定价时，使用该市场在 `regions` 下的价格配置。
4. 在 `regions` 更新英语地区选择器的标签。地区中的 `useMerchantCategoryLabels` 控制是否使用配置里的品类名。为需要展示店铺文案的地区填写 `copy.<地区>.heroDescription` 和 `sellingPoints.<地区>`。
5. 在 `shippingRates` 按目的地填入国际运费，单位为每千克多少美分。自动彩排读取隔离副本的配置。手工预览时，按下文为新建的 Mock 数据库初始化运费。中国大陆和香港沿用既有人民币运费规则。
6. 在副本运行 `corepack pnpm verify` 和 `corepack pnpm secrets`。启动本地 Mock 预览后，打开 `/global` 检查商家名、首页文案、卖点和地区选项。进入 `/global/products/sample-scarf` 检查方巾品类和价格档。

已部署站点的结账价格与运费由后台保存的设置管理，商品目录提供缺省样品价。已有地区继续使用当前路由、语言与币种规则。分别检查桌面与手机上的首页和商品页。

## 为手工预览初始化运费

准备一个已应用默认种子的全新本地 Mock 数据库。把 `MOCK_PG_SOCKET_DIR` 和 `MOCK_PG_PORT` 指向本次新实例的本地套接字目录和端口。在首次启动应用前，从副本根目录用 Bash 执行下面的命令。

```bash
(
  set -e
  test -d "${MOCK_PG_SOCKET_DIR:?填写新 Mock 实例的本地套接字目录}"
  rates=$(node --input-type=module -e '
    import { readFileSync } from "node:fs";
    import { shippingRatesSeedInput } from "./config/shipping-seed.ts";
    const config = JSON.parse(readFileSync("config/site.json", "utf8"));
    process.stdout.write(shippingRatesSeedInput(config.shippingRates));
  ')
  psql -X --host="$MOCK_PG_SOCKET_DIR" --port="${MOCK_PG_PORT:?填写新 Mock 实例的端口}" \
    --username=postgres --dbname=postgres --single-transaction --set=ON_ERROR_STOP=1 \
    --set="template_shipping_rates=$rates" \
    -c 'set role test_migrator; set search_path to business_test, pg_catalog' \
    -f config/seed-shipping.sql
)
```
