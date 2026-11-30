alter table payments add column stripe_idempotency_key text;
grant update (method, reservation_id, amount, currency, created_at, stripe_idempotency_key) on payments to :"web_role";

create table stripe_attempt_history (
  reservation_id uuid primary key,
  order_id uuid not null references orders(id) on delete cascade,
  provider_id text not null unique,
  checkout_url text,
  amount integer not null check (amount > 0),
  currency text not null check (currency in ('USD','CNY')),
  status text not null check (status in ('expired','needs_review')),
  exception_code text,
  created_at timestamptz not null,
  archived_at timestamptz not null
);
create index stripe_attempt_history_order on stripe_attempt_history (order_id);

alter table stripe_attempt_history enable row level security;
grant select, insert on stripe_attempt_history to :"web_role";
create policy stripe_attempt_history_read on stripe_attempt_history for select to :"web_role"
  using (current_setting('indigo.actor_kind', true) = 'system');
create policy stripe_attempt_history_insert on stripe_attempt_history for insert to :"web_role"
  with check (current_setting('indigo.actor_kind', true) = 'system');
