-- Registry of the disposable acceptance schemas ("slots", pr_slot_01 .. pr_slot_20). The maintainer pre-creates the
-- empty slot schemas once; the trusted migration role fills one per test deployment and empties it afterwards.
-- The application role may only read which slot belongs to its own deployment revision.
create table pr_schemas (
  schema_name text primary key check (schema_name ~ '^pr_slot_[0-9]{2}$'),
  sha text unique check (sha ~ '^[a-f0-9]{40}$'),
  status text not null default 'free' check (status in ('free', 'building', 'ready')),
  expires_at timestamptz,
  updated_at timestamptz not null default now(),
  check ((status = 'free') = (sha is null))
);
alter table pr_schemas enable row level security;
grant select on pr_schemas to :"web_role", :"worker_role";
create policy pr_schemas_read on pr_schemas for select to :"web_role", :"worker_role" using (current_setting('indigo.actor_kind', true) in ('system', 'admin'));
