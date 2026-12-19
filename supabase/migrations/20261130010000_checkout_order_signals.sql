-- Order anomaly signals other modules read without touching payment details: only the order, the kind of anomaly and
-- when it started. payments records paid_unconfirmed when the channel says paid but the order is not confirmed locally;
-- admin's alert job reads it and raises a notification after 30 minutes.
create table order_signals (
  order_id uuid not null references orders(id) on delete cascade,
  kind text not null check (kind in ('paid_unconfirmed')),
  since timestamptz not null,
  primary key (order_id, kind)
);
alter table order_signals enable row level security;
grant select, insert, delete on order_signals to :"web_role", :"worker_role";
create policy order_signals_read on order_signals for select to :"web_role", :"worker_role"
  using (current_setting('indigo.actor_kind', true) in ('system', 'admin'));
create policy order_signals_insert on order_signals for insert to :"web_role", :"worker_role"
  with check (current_setting('indigo.actor_kind', true) = 'system');
create policy order_signals_delete on order_signals for delete to :"web_role", :"worker_role"
  using (current_setting('indigo.actor_kind', true) = 'system');
