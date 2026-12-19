create table orders (
  id uuid primary key default gen_random_uuid(),
  owner_key text not null,
  cart_id uuid not null,
  acceptance_run text references acceptance_runs(run_id),
  region_key text not null references regions(region_key),
  status text not null default 'pending_payment' check (status in ('pending_payment','paid','maker_review','in_production','shipped','completed','cancelled','refunded','disputed')),
  version integer not null default 1 check (version > 0),
  is_test boolean not null default false,
  buyer_email text not null,
  preview_id uuid not null,
  preview_snapshot jsonb not null,
  confirmations jsonb not null check (confirmations = '[true,true,true]'::jsonb),
  shipping jsonb not null,
  base_usd_cents integer not null check (base_usd_cents >= 0),
  base_cny_cents integer check (base_cny_cents >= 0),
  display_currency text not null,
  fx double precision not null check (fx > 0),
  cn_destination text check (cn_destination in ('mainland','hong-kong')),
  address jsonb,
  paid_at timestamptz,
  promised_ship_by timestamptz,
  carrier text,
  tracking_number text,
  created_at timestamptz not null default now(),
  unique (owner_key, cart_id),
  check ((region_key = 'cn') = (cn_destination is not null)),
  check (cn_destination is null or address is not null)
);
create index checkout_orders_run on orders (acceptance_run) where acceptance_run is not null;
alter table orders enable row level security;
grant select on orders to :"web_role", :"worker_role";
grant insert, update on orders to :"web_role";
create policy checkout_orders_read on orders for select to :"web_role", :"worker_role"
  using (current_setting('indigo.actor_kind', true) in ('system','admin')
    or (current_setting('indigo.actor_kind', true) = 'guest' and owner_key = current_setting('indigo.actor_id', true)));
create policy checkout_orders_insert on orders for insert to :"web_role"
  with check (current_setting('indigo.actor_kind', true) = 'system');
create policy checkout_orders_update on orders for update to :"web_role"
  using (current_setting('indigo.actor_kind', true) = 'system')
  with check (current_setting('indigo.actor_kind', true) = 'system');

create table order_items (
  order_id uuid not null references orders(id) on delete cascade,
  line_number integer not null check (line_number > 0),
  category text not null references product_weights(category),
  size text not null,
  quantity integer not null check (quantity between 1 and 100),
  unit_usd_cents integer not null check (unit_usd_cents >= 0),
  unit_cny_cents integer check (unit_cny_cents >= 0),
  primary key (order_id, line_number)
);
alter table order_items enable row level security;
grant select on order_items to :"web_role", :"worker_role";
grant insert on order_items to :"web_role";
create policy checkout_items_read on order_items for select to :"web_role", :"worker_role"
  using (exists (select 1 from orders where id = order_id));
create policy checkout_items_insert on order_items for insert to :"web_role"
  with check (current_setting('indigo.actor_kind', true) = 'system');

create table order_events (
  id uuid primary key default gen_random_uuid(),
  order_id uuid references orders(id) on delete cascade,
  acceptance_run text references acceptance_runs(run_id),
  kind text not null,
  actor_id text,
  from_state text,
  to_state text,
  reason text,
  provider_event_id text unique,
  at timestamptz not null,
  detail jsonb,
  check ((order_id is null) = (kind = 'fixture')),
  check (order_id is not null or acceptance_run is not null)
);
create index checkout_events_order on order_events (order_id, at);
create unique index checkout_events_fixture on order_events (acceptance_run) where kind = 'fixture';
alter table order_events enable row level security;
grant select on order_events to :"web_role", :"worker_role";
grant insert, update on order_events to :"web_role";
create policy checkout_events_read on order_events for select to :"web_role", :"worker_role"
  using (current_setting('indigo.actor_kind', true) = 'system'
    or (kind <> 'fixture' and current_setting('indigo.actor_kind', true) = 'admin'));
create policy checkout_events_insert on order_events for insert to :"web_role"
  with check (current_setting('indigo.actor_kind', true) = 'system');
create policy checkout_fixture_update on order_events for update to :"web_role"
  using (kind = 'fixture' and current_setting('indigo.actor_kind', true) = 'system')
  with check (kind = 'fixture' and current_setting('indigo.actor_kind', true) = 'system');

create table order_tokens (
  order_id uuid primary key references orders(id) on delete cascade,
  token_hash text not null unique check (token_hash ~ '^[a-f0-9]{64}$'),
  expires_at timestamptz not null,
  consumed_at timestamptz
);
alter table order_tokens enable row level security;
grant select, insert, update (consumed_at) on order_tokens to :"web_role";
create policy checkout_tokens_read on order_tokens for select to :"web_role"
  using (current_setting('indigo.actor_kind', true) = 'system');
create policy checkout_tokens_insert on order_tokens for insert to :"web_role"
  with check (current_setting('indigo.actor_kind', true) = 'system');
create policy checkout_tokens_consume on order_tokens for update to :"web_role"
  using (current_setting('indigo.actor_kind', true) = 'system' and consumed_at is null)
  with check (current_setting('indigo.actor_kind', true) = 'system' and consumed_at is not null);

create table cancellations (
  order_id uuid primary key references orders(id) on delete cascade,
  refund_basis_points integer not null check (refund_basis_points in (0,8000,10000)),
  cancelled_at timestamptz not null
);
alter table cancellations enable row level security;
grant select on cancellations to :"web_role", :"worker_role";
grant insert on cancellations to :"web_role";
create policy checkout_cancellations_read on cancellations for select to :"web_role", :"worker_role"
  using (exists (select 1 from orders where id = order_id));
create policy checkout_cancellations_insert on cancellations for insert to :"web_role"
  with check (current_setting('indigo.actor_kind', true) = 'system');
