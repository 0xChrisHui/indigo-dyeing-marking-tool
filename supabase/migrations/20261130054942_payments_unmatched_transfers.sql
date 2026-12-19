create table crypto_unmatched_transfers (
  id uuid primary key default gen_random_uuid(),
  chain text not null,
  asset text not null,
  tx_hash text not null,
  amount_atomic numeric(28,0) not null check (amount_atomic > 0),
  mined_at timestamptz not null,
  received_at timestamptz not null,
  acceptance_run text references acceptance_runs(run_id) on delete cascade,
  unique (chain, tx_hash),
  foreign key (chain, asset) references crypto_assets(chain, asset)
);

alter table crypto_unmatched_transfers enable row level security;
grant select, insert on crypto_unmatched_transfers to :"web_role";
create policy crypto_unmatched_transfers_read on crypto_unmatched_transfers for select to :"web_role"
  using (current_setting('indigo.actor_kind', true) = 'system');
create policy crypto_unmatched_transfers_insert on crypto_unmatched_transfers for insert to :"web_role"
  with check (current_setting('indigo.actor_kind', true) = 'system');
