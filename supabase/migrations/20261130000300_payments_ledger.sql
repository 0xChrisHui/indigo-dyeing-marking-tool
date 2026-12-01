create table payments (
  order_id uuid primary key references orders(id) on delete cascade,
  method text not null check (method in ('stripe','crypto')),
  provider_id text unique,
  reservation_id uuid not null unique default gen_random_uuid(),
  checkout_url text,
  amount integer not null check (amount > 0),
  currency text not null check (currency in ('USD','CNY')),
  status text not null check (status in ('creating','pending','expired','succeeded','needs_review')),
  exception_code text,
  created_at timestamptz not null
);

create table payment_events (
  id uuid primary key default gen_random_uuid(),
  order_id uuid references orders(id) on delete cascade,
  acceptance_run text references acceptance_runs(run_id),
  provider_event_id text not null unique,
  kind text not null,
  received_at timestamptz not null,
  fixture jsonb,
  check ((fixture is not null) = (kind = 'fixture'))
);
create index payments_events_run on payment_events (acceptance_run) where acceptance_run is not null;

create table crypto_assets (
  chain text not null check (chain in ('sepolia','bitcoin-testnet3')),
  asset text not null check (asset in ('USDC','BTC')),
  primary key (chain, asset),
  check ((chain = 'sepolia') = (asset = 'USDC'))
);

create table crypto_quotes (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references orders(id) on delete cascade,
  chain text not null,
  asset text not null,
  receiving_address text not null,
  refund_address text,
  refund_method text not null check (refund_method in ('wallet','exchange')),
  amount_atomic numeric(28,0) not null,
  tail_atomic numeric(28,0) not null check (tail_atomic > 0 and tail_atomic < amount_atomic),
  valid_from timestamptz not null,
  expires_at timestamptz not null,
  reserved_until timestamptz not null,
  foreign key (chain, asset) references crypto_assets(chain, asset),
  check (valid_from < expires_at and expires_at < reserved_until),
  check (refund_address is not null or (chain = 'sepolia' and refund_method = 'wallet'))
);
create index payments_quote_amount on crypto_quotes (chain, asset, receiving_address, amount_atomic, reserved_until);
create index payments_quote_order on crypto_quotes (order_id, expires_at);

create table crypto_submissions (
  tx_hash text primary key,
  quote_id uuid not null references crypto_quotes(id) on delete cascade,
  order_id uuid references orders(id) on delete cascade,
  code text not null check (code in ('accepted','pending_review'))
);

create table crypto_refunds (
  id uuid primary key default gen_random_uuid(),
  submission_hash text not null unique references crypto_submissions(tx_hash) on delete cascade,
  amount_atomic numeric(28,0) not null check (amount_atomic > 0),
  address text not null,
  status text not null default 'pending_approval' check (status in ('pending_approval','awaiting_signature','refunded')),
  approved_by text,
  tx_hash text unique,
  check ((status = 'pending_approval') = (approved_by is null)),
  check ((status = 'refunded') = (tx_hash is not null))
);

alter table payments enable row level security;
grant select, insert on payments to :"web_role";
create policy payments_read on payments for select to :"web_role"
  using (current_setting('indigo.actor_kind', true) = 'system');
create policy payments_insert on payments for insert to :"web_role"
  with check (current_setting('indigo.actor_kind', true) = 'system');

alter table payment_events enable row level security;
grant select, insert on payment_events to :"web_role";
create policy payment_events_read on payment_events for select to :"web_role"
  using (current_setting('indigo.actor_kind', true) = 'system');
create policy payment_events_insert on payment_events for insert to :"web_role"
  with check (current_setting('indigo.actor_kind', true) = 'system');

alter table crypto_assets enable row level security;
grant select, insert on crypto_assets to :"web_role";
create policy crypto_assets_read on crypto_assets for select to :"web_role"
  using (current_setting('indigo.actor_kind', true) = 'system');
create policy crypto_assets_insert on crypto_assets for insert to :"web_role"
  with check (current_setting('indigo.actor_kind', true) = 'system');

alter table crypto_quotes enable row level security;
grant select, insert on crypto_quotes to :"web_role";
create policy crypto_quotes_read on crypto_quotes for select to :"web_role"
  using (current_setting('indigo.actor_kind', true) = 'system');
create policy crypto_quotes_insert on crypto_quotes for insert to :"web_role"
  with check (current_setting('indigo.actor_kind', true) = 'system');

alter table crypto_submissions enable row level security;
grant select, insert on crypto_submissions to :"web_role";
create policy crypto_submissions_read on crypto_submissions for select to :"web_role"
  using (current_setting('indigo.actor_kind', true) = 'system');
create policy crypto_submissions_insert on crypto_submissions for insert to :"web_role"
  with check (current_setting('indigo.actor_kind', true) = 'system');

alter table crypto_refunds enable row level security;
grant select, insert on crypto_refunds to :"web_role";
create policy crypto_refunds_read on crypto_refunds for select to :"web_role"
  using (current_setting('indigo.actor_kind', true) = 'system');
create policy crypto_refunds_insert on crypto_refunds for insert to :"web_role"
  with check (current_setting('indigo.actor_kind', true) = 'system');

grant update (provider_id, checkout_url, status, exception_code) on payments to :"web_role";
create policy payments_update on payments for update to :"web_role"
  using (current_setting('indigo.actor_kind', true) = 'system')
  with check (current_setting('indigo.actor_kind', true) = 'system');

grant update (fixture) on payment_events to :"web_role";
create policy payment_events_update on payment_events for update to :"web_role"
  using (kind = 'fixture' and current_setting('indigo.actor_kind', true) = 'system')
  with check (kind = 'fixture' and current_setting('indigo.actor_kind', true) = 'system');

grant update (status, approved_by, tx_hash) on crypto_refunds to :"web_role";
create policy crypto_refunds_update on crypto_refunds for update to :"web_role"
  using (current_setting('indigo.actor_kind', true) = 'system')
  with check (current_setting('indigo.actor_kind', true) = 'system');
