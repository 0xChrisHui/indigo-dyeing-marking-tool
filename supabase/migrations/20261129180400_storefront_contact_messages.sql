create table contact_messages (
  id uuid primary key,
  email text not null check (length(email) between 3 and 254),
  body text not null check (length(body) between 1 and 2000),
  sender_hash text not null check (sender_hash ~ '^[0-9a-f]{64}$'),
  acceptance_run text references acceptance_runs (run_id),
  created_at timestamptz not null default now()
);

create index contact_messages_sender_window on contact_messages (sender_hash, created_at);
create index contact_messages_acceptance_run on contact_messages (acceptance_run, created_at, id);

alter table contact_messages enable row level security;
grant select, insert on contact_messages to :"web_role";
create policy contact_messages_read on contact_messages for select to :"web_role"
  using (current_setting('indigo.actor_kind', true) = 'system');
create policy contact_messages_insert on contact_messages for insert to :"web_role"
  with check (current_setting('indigo.actor_kind', true) = 'system');
