create table contact_messages (
  id uuid primary key,
  email text not null check (length(email) between 1 and 254),
  body text not null check (length(body) between 1 and 2000),
  created_at timestamptz not null default now()
);
alter table contact_messages enable row level security;
grant insert on contact_messages to :"web_role";
create policy contact_messages_insert on contact_messages for insert to :"web_role"
  with check (current_setting('indigo.actor_kind', true) = 'system');
