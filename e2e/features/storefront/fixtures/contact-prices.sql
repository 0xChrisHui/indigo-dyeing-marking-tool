-- 示例：仅用于临时本地 PostgreSQL 的 storefront 浏览器与 API 复验。
set search_path to business_test, pg_catalog;

insert into product_prices (product_slug, size, usd_cents, cny_cents)
values ('sample-scarf', 'standard', 4000, null), ('sample-scarf', 'large', 7500, 29900)
on conflict (product_slug, size) do update set usd_cents = excluded.usd_cents, cny_cents = excluded.cny_cents;
