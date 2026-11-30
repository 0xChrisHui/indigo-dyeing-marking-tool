create table admin_fixture_runs (
  run_id text primary key references acceptance_runs(run_id) on delete cascade,
  owner_key text not null,
  origin text not null,
  actor_id uuid not null default gen_random_uuid(),
  clock timestamptz not null,
  semi_subject text check (semi_subject in ('registered','unregistered')),
  semi_fault text check (semi_fault in ('expired-code','wrong-verifier','redirect-mismatch')),
  order_ids uuid[] not null default '{}',
  upload_id uuid,
  preview_id uuid,
  settings jsonb not null default '{}'
);
alter table admin_fixture_runs enable row level security;
grant select, insert on admin_fixture_runs to :"web_role";
grant update (clock, semi_fault, order_ids, upload_id, preview_id, settings) on admin_fixture_runs to :"web_role";
create policy admin_fixture_system on admin_fixture_runs to :"web_role"
  using (current_setting('indigo.actor_kind', true) = 'system')
  with check (current_setting('indigo.actor_kind', true) = 'system');

create table sessions (
  token_hash text primary key check (length(token_hash) = 64),
  actor_id uuid,
  access_kind text check (access_kind in ('admin','maker')),
  provider text,
  subject text,
  run_id text references admin_fixture_runs(run_id) on delete cascade,
  browser_hash text,
  expires_at timestamptz not null,
  revoked_at timestamptz,
  check ((actor_id is null) = (access_kind is null)),
  check ((provider is null) = (subject is null)),
  check (run_id is not null or provider is not null)
);
create index admin_sessions_browser on sessions (browser_hash) where revoked_at is null;
alter table sessions enable row level security;
grant select, insert, update (revoked_at) on sessions to :"web_role";
create policy admin_sessions_system on sessions to :"web_role"
  using (current_setting('indigo.actor_kind', true) = 'system')
  with check (current_setting('indigo.actor_kind', true) = 'system');

create table auth_login_states (
  state_hash text primary key check (length(state_hash) = 64),
  browser_hash text not null check (length(browser_hash) = 64),
  verifier text not null check (length(verifier) = 43),
  run_id text references admin_fixture_runs(run_id) on delete cascade,
  expires_at timestamptz not null,
  consumed_at timestamptz,
  mock_code_hash text,
  mock_challenge text,
  mock_code_expires timestamptz,
  mock_code_consumed_at timestamptz
);
alter table auth_login_states enable row level security;
grant select, insert on auth_login_states to :"web_role";
grant update (consumed_at, mock_code_hash, mock_challenge, mock_code_expires, mock_code_consumed_at) on auth_login_states to :"web_role";
create policy admin_login_system on auth_login_states to :"web_role"
  using (current_setting('indigo.actor_kind', true) = 'system')
  with check (current_setting('indigo.actor_kind', true) = 'system');

create table leads (
  id uuid primary key default gen_random_uuid(),
  run_id text references admin_fixture_runs(run_id) on delete cascade,
  name text not null,
  detail text not null,
  created_at timestamptz not null default now(),
  deleted_at timestamptz
);
alter table leads enable row level security;
grant select, insert, update (deleted_at) on leads to :"web_role";
create policy admin_leads_staff on leads to :"web_role"
  using (current_setting('indigo.actor_kind', true) in ('admin','system'))
  with check (current_setting('indigo.actor_kind', true) in ('admin','system'));

create table takedown_requests (
  upload_id uuid primary key references uploads(id) on delete cascade,
  run_id text references admin_fixture_runs(run_id) on delete cascade,
  actor_id text not null,
  requested_at timestamptz not null default now()
);
alter table takedown_requests enable row level security;
grant select, insert on takedown_requests to :"web_role";
create policy admin_takedowns_staff on takedown_requests to :"web_role"
  using (current_setting('indigo.actor_kind', true) in ('admin','system'))
  with check (current_setting('indigo.actor_kind', true) in ('admin','system'));

create table admin_activity (
  id uuid primary key default gen_random_uuid(),
  run_id text references admin_fixture_runs(run_id) on delete cascade,
  actor_id text,
  subject_id text,
  kind text not null,
  reason text,
  at timestamptz not null,
  recorded_at timestamptz not null default clock_timestamp()
);
alter table admin_activity enable row level security;
grant select, insert on admin_activity to :"web_role";
create policy admin_activity_staff on admin_activity to :"web_role"
  using (current_setting('indigo.actor_kind', true) in ('admin','system'))
  with check (current_setting('indigo.actor_kind', true) in ('admin','system'));
