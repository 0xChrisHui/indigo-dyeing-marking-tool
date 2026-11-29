-- Registry of synthetic acceptance runs. A fixture endpoint registers a run before seeding; later state,
-- control, session and cleanup calls must present the same run and owner. Rows are removed by the
-- cleanup protocol, which only has DELETE rights inside a disposable per-deployment schema.
create table acceptance_runs (
  run_id text primary key check (length(run_id) between 8 and 80),
  owner text not null check (length(owner) between 8 and 80),
  module text not null check (length(module) between 1 and 40),
  expires_at timestamptz not null,
  created_at timestamptz not null default now()
);
alter table acceptance_runs enable row level security;
grant select, insert on acceptance_runs to :"web_role", :"worker_role";
create policy acceptance_runs_read on acceptance_runs for select to :"web_role", :"worker_role" using (current_setting('indigo.actor_kind', true) in ('system', 'admin'));
create policy acceptance_runs_insert on acceptance_runs for insert to :"web_role", :"worker_role" with check (current_setting('indigo.actor_kind', true) = 'system');
