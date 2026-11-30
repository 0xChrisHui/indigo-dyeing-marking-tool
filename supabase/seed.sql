-- 示例：基础区域、示例重量与默认测试配置，可重复执行。
insert into regions (region_key, locale, currency, fx) values
  ('global','en','USD',1), ('eu','en','EUR',1), ('us','en','USD',1),
  ('latam','es','USD',1), ('me','ar','USD',1), ('cn','zh','CNY',6.7)
on conflict do nothing;
insert into country_region_map (country_code, region_key) values
  ('AT','eu'),
  ('BE','eu'),
  ('BG','eu'),
  ('HR','eu'),
  ('CY','eu'),
  ('CZ','eu'),
  ('DE','eu'),
  ('DK','eu'),
  ('EE','eu'),
  ('ES','eu'),
  ('FI','eu'),
  ('FR','eu'),
  ('GB','eu'),
  ('GR','eu'),
  ('HU','eu'),
  ('IE','eu'),
  ('IS','eu'),
  ('IT','eu'),
  ('LI','eu'),
  ('LT','eu'),
  ('LU','eu'),
  ('LV','eu'),
  ('MT','eu'),
  ('NL','eu'),
  ('NO','eu'),
  ('PL','eu'),
  ('PT','eu'),
  ('RO','eu'),
  ('SE','eu'),
  ('SI','eu'),
  ('SK','eu'),
  ('CH','eu'),
  ('US','us'),
  ('CA','us'),
  ('AR','latam'),
  ('BO','latam'),
  ('BR','latam'),
  ('CL','latam'),
  ('CO','latam'),
  ('CR','latam'),
  ('CU','latam'),
  ('DO','latam'),
  ('EC','latam'),
  ('GT','latam'),
  ('HN','latam'),
  ('MX','latam'),
  ('NI','latam'),
  ('PA','latam'),
  ('PE','latam'),
  ('PR','latam'),
  ('PY','latam'),
  ('SV','latam'),
  ('UY','latam'),
  ('VE','latam'),
  ('AE','me'),
  ('BH','me'),
  ('EG','me'),
  ('IQ','me'),
  ('JO','me'),
  ('KW','me'),
  ('LB','me'),
  ('OM','me'),
  ('PS','me'),
  ('QA','me'),
  ('SA','me'),
  ('SY','me'),
  ('YE','me'),
  ('CN','cn'),
  ('HK','cn')
on conflict do nothing;
insert into product_weights (category, grams) values ('scarf',200), ('t-shirt',400), ('tote',300)
on conflict do nothing;
insert into products (slug, title, category, is_active) values ('sample-scarf','示例 · Indigo scarf','scarf',true)
on conflict do nothing;
insert into product_prices (product_slug, size, usd_cents, cny_cents) values ('sample-scarf','standard',2500,16800)
on conflict do nothing;
insert into shipping_rates (country_code, region_key, cents_per_kg, currency) values
  ('US','us',1000,'USD'), ('CN','cn',0,'CNY'), ('HK','cn',0,'CNY')
on conflict do nothing;
insert into settings (setting_key, value) values
  ('international_domestic_cny_cents_per_kg','2000'), ('cn_shipping_flat','2000'),
  ('usd_to_cny','6.7'), ('rice_per_cny','10'), ('rice_demo_amount','10'), ('minimum_billable_weight_grams','500'),
  ('order_pause_days','7'), ('order_pause_enabled','false'), ('daily_preview_limit','10'),
  ('quota_image-gen','{"calls":1000,"cents":5000}'), ('quota_llm','{"calls":1000,"cents":5000}'),
  ('quota_moderation','{"calls":1000,"cents":5000}'), ('quota_instagram','{"calls":1000,"cents":5000}')
on conflict do nothing;
insert into sample_designs (sample_id, title, image_route, status, source, approved_by, approved_at) values
  ('fixture-rings','示例 · Indigo rings','/fixtures/content-library/rings-sample.jpg','approved','fixture','fixture-admin','2026-01-05T00:00:00Z')
on conflict do nothing;
