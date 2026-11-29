-- Stage 0: schema-relative DDL run under the trusted migration transaction.
create table regions (
  region_key text primary key,
  locale text not null,
  currency text not null,
  fx numeric not null check (fx > 0)
);
alter table regions enable row level security;
grant select on regions to :"web_role", :"worker_role";
create policy regions_read on regions for select to :"web_role", :"worker_role" using (current_setting('indigo.actor_kind', true) in ('guest', 'maker', 'admin', 'system'));

create table country_region_map (
  country_code text primary key,
  region_key text not null references regions(region_key)
);
alter table country_region_map enable row level security;
grant select on country_region_map to :"web_role", :"worker_role";
create policy country_region_map_read on country_region_map for select to :"web_role", :"worker_role" using (current_setting('indigo.actor_kind', true) in ('guest', 'maker', 'admin', 'system'));

create table settings (
  setting_key text primary key,
  value jsonb not null,
  updated_at timestamptz not null default now()
);
alter table settings enable row level security;
grant select on settings to :"web_role", :"worker_role";
create policy settings_read on settings for select to :"web_role", :"worker_role" using (current_setting('indigo.actor_kind', true) in ('guest', 'maker', 'admin', 'system'));
grant update on settings to :"web_role";
create policy settings_admin_update on settings for update to :"web_role" using (current_setting('indigo.actor_kind', true) = 'admin') with check (current_setting('indigo.actor_kind', true) = 'admin');

create table shipping_rates (
  country_code text primary key,
  region_key text not null references regions(region_key),
  cents_per_kg integer not null check (cents_per_kg >= 0),
  currency text not null
);
alter table shipping_rates enable row level security;
grant select on shipping_rates to :"web_role", :"worker_role";
create policy shipping_rates_read on shipping_rates for select to :"web_role", :"worker_role" using (current_setting('indigo.actor_kind', true) in ('guest', 'maker', 'admin', 'system'));
grant update on shipping_rates to :"web_role";
create policy shipping_rates_admin_update on shipping_rates for update to :"web_role" using (current_setting('indigo.actor_kind', true) = 'admin') with check (current_setting('indigo.actor_kind', true) = 'admin');

create table product_weights (
  category text primary key,
  grams integer not null check (grams > 0)
);
alter table product_weights enable row level security;
grant select on product_weights to :"web_role", :"worker_role";
create policy product_weights_read on product_weights for select to :"web_role", :"worker_role" using (current_setting('indigo.actor_kind', true) in ('guest', 'maker', 'admin', 'system'));
grant update on product_weights to :"web_role";
create policy product_weights_admin_update on product_weights for update to :"web_role" using (current_setting('indigo.actor_kind', true) = 'admin') with check (current_setting('indigo.actor_kind', true) = 'admin');

create table products (
  slug text primary key,
  title text not null,
  category text not null references product_weights(category),
  is_active boolean not null default false
);
alter table products enable row level security;
grant select on products to :"web_role", :"worker_role";
create policy products_read on products for select to :"web_role", :"worker_role" using (is_active);

create table product_prices (
  product_slug text not null references products(slug),
  size text not null,
  usd_cents integer not null check (usd_cents >= 0),
  cny_cents integer check (cny_cents >= 0),
  primary key (product_slug, size)
);
alter table product_prices enable row level security;
grant select on product_prices to :"web_role", :"worker_role";
create policy product_prices_read on product_prices for select to :"web_role", :"worker_role" using (exists (select 1 from products where slug = product_slug and is_active));
grant update on product_prices to :"web_role";
create policy product_prices_admin_update on product_prices for update to :"web_role" using (current_setting('indigo.actor_kind', true) = 'admin') with check (current_setting('indigo.actor_kind', true) = 'admin');

create table profiles (
  id uuid primary key default gen_random_uuid(),
  access_kind text not null check (access_kind in ('admin', 'maker')),
  active boolean not null default true
);
alter table profiles enable row level security;
grant select on profiles to :"web_role", :"worker_role";
create policy profiles_read on profiles for select to :"web_role", :"worker_role" using (current_setting('indigo.actor_kind', true) = 'admin' or id::text = current_setting('indigo.actor_id', true));

create table profile_identities (
  profile_id uuid not null references profiles(id),
  auth_provider text not null,
  auth_subject text not null,
  active boolean not null default true,
  primary key (auth_provider, auth_subject)
);
alter table profile_identities enable row level security;
grant select on profile_identities to :"web_role", :"worker_role";
create policy profile_identities_read on profile_identities for select to :"web_role", :"worker_role" using (current_setting('indigo.actor_kind', true) = 'admin' or profile_id::text = current_setting('indigo.actor_id', true));

create table audit_log (
  id uuid primary key default gen_random_uuid(),
  event_kind text not null,
  actor_id text,
  subject_id text,
  created_at timestamptz not null default now()
);
alter table audit_log enable row level security;
grant select on audit_log to :"web_role", :"worker_role";
create policy audit_log_read on audit_log for select to :"web_role", :"worker_role" using (current_setting('indigo.actor_kind', true) in ('system','admin'));
grant insert on audit_log to :"web_role", :"worker_role";
create policy audit_log_insert on audit_log for insert to :"web_role", :"worker_role" with check (current_setting('indigo.actor_kind', true) in ('system','admin'));

create table tasks (
  id uuid primary key default gen_random_uuid(),
  task_type text not null,
  status text not null default 'pending' check (status in ('pending','running','succeeded','failed')),
  attempts integer not null default 0 check (attempts between 0 and 3),
  last_error text check (length(last_error) <= 160),
  idempotency_key text not null unique,
  run_after timestamptz not null default now(),
  lease_until timestamptz,
  lease_token uuid,
  created_at timestamptz not null default now()
);
alter table tasks enable row level security;
grant select on tasks to :"web_role", :"worker_role";
create policy tasks_read on tasks for select to :"web_role", :"worker_role" using (current_setting('indigo.actor_kind', true) in ('system','admin'));
grant insert on tasks to :"web_role", :"worker_role";
create policy tasks_insert on tasks for insert to :"web_role", :"worker_role" with check (current_setting('indigo.actor_kind', true) in ('system','admin'));
grant update on tasks to :"web_role", :"worker_role";
create policy tasks_update on tasks for update to :"web_role", :"worker_role" using (current_setting('indigo.actor_kind', true) in ('system','admin')) with check (current_setting('indigo.actor_kind', true) in ('system','admin'));

create table notifications_outbox (
  id uuid primary key default gen_random_uuid(),
  kind text not null,
  severity text not null,
  task_id uuid references tasks(id),
  order_id text,
  summary text not null check (length(summary) <= 160),
  deduplication_key text not null unique,
  created_at timestamptz not null default now()
);
alter table notifications_outbox enable row level security;
grant select on notifications_outbox to :"web_role", :"worker_role";
create policy notifications_outbox_read on notifications_outbox for select to :"web_role", :"worker_role" using (current_setting('indigo.actor_kind', true) in ('system','admin'));
grant insert on notifications_outbox to :"web_role", :"worker_role";
create policy notifications_outbox_insert on notifications_outbox for insert to :"web_role", :"worker_role" with check (current_setting('indigo.actor_kind', true) in ('system','admin'));

create table rate_limits (
  bucket text not null,
  subject_hash text not null,
  window_start timestamptz not null,
  hits integer not null check (hits > 0),
  reserved_cents integer not null default 0 check (reserved_cents >= 0),
  primary key (bucket, subject_hash, window_start)
);
alter table rate_limits enable row level security;
grant select on rate_limits to :"web_role", :"worker_role";
create policy rate_limits_read on rate_limits for select to :"web_role", :"worker_role" using (current_setting('indigo.actor_kind', true) = 'system');
grant insert on rate_limits to :"web_role", :"worker_role";
create policy rate_limits_insert on rate_limits for insert to :"web_role", :"worker_role" with check (current_setting('indigo.actor_kind', true) = 'system');
grant update on rate_limits to :"web_role", :"worker_role";
create policy rate_limits_update on rate_limits for update to :"web_role", :"worker_role" using (current_setting('indigo.actor_kind', true) = 'system') with check (current_setting('indigo.actor_kind', true) = 'system');

create table uploads (
  id uuid primary key default gen_random_uuid(),
  owner_key text not null,
  request_key text not null,
  pathname text not null unique,
  content_type text not null,
  byte_size integer not null check (byte_size between 1 and 15728640),
  status text not null default 'intent' check (status in ('intent','ready','withdrawn')),
  created_at timestamptz not null default now(),
  expires_at timestamptz not null,
  unique (owner_key, request_key)
);
alter table uploads enable row level security;
grant select on uploads to :"web_role", :"worker_role";
create policy uploads_read on uploads for select to :"web_role", :"worker_role" using (owner_key = current_setting('indigo.actor_id', true) or current_setting('indigo.actor_kind', true) in ('system','admin'));
grant insert on uploads to :"web_role", :"worker_role";
create policy uploads_insert on uploads for insert to :"web_role", :"worker_role" with check (owner_key = current_setting('indigo.actor_id', true) or current_setting('indigo.actor_kind', true) in ('system','admin'));
grant update on uploads to :"web_role", :"worker_role";
create policy uploads_update on uploads for update to :"web_role", :"worker_role" using (owner_key = current_setting('indigo.actor_id', true) or current_setting('indigo.actor_kind', true) in ('system','admin')) with check (owner_key = current_setting('indigo.actor_id', true) or current_setting('indigo.actor_kind', true) in ('system','admin'));

create table sample_designs (
  sample_id text primary key,
  title text not null,
  image_route text not null,
  status text not null check (status in ('draft','approved','withdrawn')),
  source text not null,
  approved_by text,
  approved_at timestamptz
);
alter table sample_designs enable row level security;
grant select on sample_designs to :"web_role", :"worker_role";
create policy sample_designs_read on sample_designs for select to :"web_role", :"worker_role" using (status = 'approved' or current_setting('indigo.actor_kind', true) in ('system','admin'));

create index tasks_ready_idx on tasks (run_after, id) where status in ('pending', 'running');
