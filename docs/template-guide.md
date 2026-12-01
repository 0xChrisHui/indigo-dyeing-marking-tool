# 换一位手艺人的预览

1. 复制源码到一个独立工作目录。使用仓库规定的 Node 24 和 Corepack pnpm，在副本运行 `corepack pnpm install --frozen-lockfile`。
2. 打开 `config/site.json`。填写 `merchantName`，在 `categories` 找到对应的品类 `id` 并更新 `label`。保留现有商品标识与尺码分组。
3. 在 `prices` 按品类和尺寸档更新样品价。`usdCents` 和 `cnyCents` 使用相应币种的分，例如 `3700` 表示 37 美元。需要保留某个市场的定价时，使用该市场在 `regions` 下的价格配置。
4. 在 `regions` 更新英语地区选择器的标签。地区中的 `useMerchantCategoryLabels` 控制是否使用配置里的品类名。为需要展示店铺文案的地区填写 `copy.<地区>.heroDescription` 和 `sellingPoints.<地区>`。
5. 在 `shippingRates` 按目的地填入国际运费，单位为每千克多少美分。隔离 Mock 副本会在初始种子事务中读取这些设置。中国大陆和香港沿用各自的人民币运费规则。
6. 在副本运行 `corepack pnpm verify` 和 `corepack pnpm secrets`。启动本地 Mock 预览后，打开 `/global` 检查商家名、首页文案、卖点和地区选项。进入 `/global/products/sample-scarf` 检查方巾品类和价格档。

已部署站点的结账价格与运费由后台保存的设置管理，商品目录提供缺省样品价。已有地区继续使用当前路由、语言与币种规则。分别检查桌面与手机上的首页和商品页。
