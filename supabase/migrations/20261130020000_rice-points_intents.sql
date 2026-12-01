create table rice_intents (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references orders(id) on delete cascade,
  attempt integer not null check (attempt > 0),
  provider_id text unique,
  external_order_id text not null unique,
  amount bigint check (amount > 0 and amount <= 9007199254740991),
  asset_id text,
  payee_id text,
  mode text check (mode in ('mock','sandbox')),
  status text not null check (status in ('creating','pending','succeeded','expired','canceled')),
  created_at timestamptz not null,
  expires_at timestamptz,
  checkout_url text,
  transaction_id text unique,
  last_checked_at timestamptz,
  fixture jsonb,
  mock_posts jsonb not null default '{}'::jsonb,
  unique (order_id, attempt),
  check (fixture is null or attempt = 1),
  check (status = 'creating' or (provider_id is not null and checkout_url is not null)),
  check ((status = 'succeeded') = (transaction_id is not null)),
  check (amount is not null or (fixture is not null and status = 'creating')),
  check ((amount is null) = (asset_id is null)),
  check ((amount is null) = (mode is null)),
  check ((amount is null) = (expires_at is null))
);
create unique index rice_intents_one_open on rice_intents (order_id) where status in ('creating','pending');

alter table rice_intents enable row level security;
grant select, insert on rice_intents to :"web_role";
grant update (provider_id, amount, asset_id, payee_id, mode, status, created_at, expires_at,
  checkout_url, transaction_id, last_checked_at, fixture, mock_posts) on rice_intents to :"web_role";
create policy rice_intents_read on rice_intents for select to :"web_role"
  using (current_setting('indigo.actor_kind', true) = 'system');
create policy rice_intents_insert on rice_intents for insert to :"web_role"
  with check (current_setting('indigo.actor_kind', true) = 'system');
create policy rice_intents_update on rice_intents for update to :"web_role"
  using (current_setting('indigo.actor_kind', true) = 'system')
  with check (current_setting('indigo.actor_kind', true) = 'system');
