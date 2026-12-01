# 换一位手艺人的预览

1. 复制源码到一个独立工作目录。使用仓库规定的 Node 24 和 Corepack pnpm，在副本运行 `corepack pnpm install --frozen-lockfile`。
2. 打开 `config/site.json`。填写 `merchantName`，在 `categories` 找到对应的品类 `id` 并更新 `label`。保留现有商品标识与尺码分组。
3. 在 `prices` 按品类和尺寸档更新样品价。`usdCents` 和 `cnyCents` 使用相应币种的分，例如 `3700` 表示 37 美元。需要保留某个市场的定价时，使用该市场在 `regions` 下的价格配置。
4. 在 `regions` 更新英语地区选择器的标签。地区中的 `useMerchantCategoryLabels` 控制是否使用配置里的品类名。为需要展示店铺文案的地区填写 `copy.<地区>.heroDescription` 和 `sellingPoints.<地区>`。
5. 在 `shippingRates` 按目的地填入国际运费，单位为每千克多少美分。手工预览使用下文的新建本地 Mock 数据库。中国大陆和香港沿用既有人民币运费规则。
6. 在副本运行 `corepack pnpm verify` 和 `corepack pnpm secrets`。完成下文的数据库初始化后启动预览，打开 `/global` 检查商家名、首页文案、卖点和地区选项。进入 `/global/products/sample-scarf` 检查方巾品类和价格档。

已部署站点的结账价格与运费由后台保存的设置管理，商品目录提供缺省样品价。已有地区继续使用当前路由、语言与币种规则。分别检查桌面与手机上的首页和商品页。

## 从空库启动本地 Mock 预览

在有 Unix 套接字和 PostgreSQL 工具 `initdb`、`pg_ctl`、`psql` 的开发环境，从副本根目录打开 Bash，执行下面整段命令。按 Ctrl+C 退出预览时会停止这次新建的数据库。

```bash
(
set -e
umask 077
MOCK_PG_SOCKET_DIR=$(mktemp -d)
stop_mock() {
  rm -f -- "$MOCK_PG_SOCKET_DIR/pg-auth"
  if pg_ctl -D "$MOCK_PG_SOCKET_DIR/data" status >/dev/null 2>&1; then
    pg_ctl -D "$MOCK_PG_SOCKET_DIR/data" -w stop -m fast
  fi
}
trap stop_mock EXIT
trap 'exit 130' INT
MOCK_PG_PORT=$(node --input-type=module -e '
  import { createServer } from "node:net";
  const server = createServer().listen(0, "localhost", () => {
    console.log(server.address().port);
    server.close();
  });
')
mock_password=$(node -e 'process.stdout.write(require("node:crypto").randomBytes(24).toString("hex"))')
printf '%s\n' "$mock_password" > "$MOCK_PG_SOCKET_DIR/pg-auth"
initdb -D "$MOCK_PG_SOCKET_DIR/data" -U postgres --auth-local=trust \
  --auth-host=scram-sha-256 --pwfile="$MOCK_PG_SOCKET_DIR/pg-auth"
rm -f -- "$MOCK_PG_SOCKET_DIR/pg-auth"
pg_ctl -D "$MOCK_PG_SOCKET_DIR/data" -w -l "$MOCK_PG_SOCKET_DIR/postgres.log" \
  -o "-h localhost -p $MOCK_PG_PORT -k '$MOCK_PG_SOCKET_DIR'" start

mock_psql=(psql -X --host="$MOCK_PG_SOCKET_DIR" --port="$MOCK_PG_PORT" \
  --username=postgres --dbname=postgres --set=ON_ERROR_STOP=1)
"${mock_psql[@]}" -f .github/scripts/local-roles.sql
printf "alter role test_web login password '%s';\n" "$mock_password" | "${mock_psql[@]}"
rates=$(node --input-type=module -e '
  import { readFileSync } from "node:fs";
  import { shippingRatesSeedInput } from "./config/shipping-seed.ts";
  const config = JSON.parse(readFileSync("config/site.json", "utf8"));
  process.stdout.write(shippingRatesSeedInput(config.shippingRates));
')
migrations=()
for migration in supabase/migrations/*.sql; do migrations+=(-f "$migration"); done
"${mock_psql[@]}" --single-transaction --set=web_role=test_web --set=worker_role=test_worker \
  --set="template_shipping_rates=$rates" \
  -c 'set role test_migrator; set search_path to business_test, pg_catalog' \
  "${migrations[@]}" -f supabase/seed.sql -f config/seed-shipping.sql

DATABASE_URL=$(MOCK_DB_PASSWORD="$mock_password" MOCK_DB_PORT="$MOCK_PG_PORT" node --input-type=module -e '
  const connection = new URL("postgresql://localhost/postgres");
  connection.username = "test_web";
  connection.password = process.env.MOCK_DB_PASSWORD;
  connection.port = process.env.MOCK_DB_PORT;
  process.stdout.write(connection.href);
')
export DATABASE_URL
unset mock_password
TARGET_KIND=test corepack pnpm dev --hostname localhost
)
```
