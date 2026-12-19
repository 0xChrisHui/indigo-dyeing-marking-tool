create table previews (
  id uuid primary key default gen_random_uuid(),
  owner_key text not null,
  acceptance_run text references acceptance_runs(run_id),
  region_key text references regions(region_key),
  upload_id uuid unique references uploads(id),
  sample_id text,
  seed integer,
  disclaimer_version text,
  requested_at timestamptz,
  created_at timestamptz not null default now(),
  ready_at timestamptz,
  work_image bytea,
  mock_chunk_0 bytea,
  mock_chunk_1 bytea,
  mock_chunk_2 bytea,
  mock_chunk_3 bytea,
  image_bytes bytea,
  image_path text,
  fixture jsonb,
  check (
    (fixture is not null and acceptance_run is not null and region_key is null and upload_id is null and sample_id is null)
    or (fixture is null and region_key is not null and (upload_id is null) <> (sample_id is null))
  ),
  check (ready_at is null or ((image_bytes is null) <> (image_path is null)
    and seed is not null and disclaimer_version is not null and requested_at is not null))
);
create unique index previews_fixture_idx on previews (acceptance_run) where fixture is not null;
create index previews_owner_requested_idx on previews (owner_key, requested_at);
create index previews_acceptance_idx on previews (acceptance_run);

alter table previews enable row level security;
grant select, insert, update on previews to :"web_role", :"worker_role";
create policy previews_read on previews for select to :"web_role", :"worker_role"
  using ((fixture is null and owner_key = current_setting('indigo.actor_id', true))
    or current_setting('indigo.actor_kind', true) = 'system');
create policy previews_insert on previews for insert to :"web_role", :"worker_role"
  with check (current_setting('indigo.actor_kind', true) = 'system');
create policy previews_update on previews for update to :"web_role", :"worker_role"
  using (current_setting('indigo.actor_kind', true) = 'system')
  with check (current_setting('indigo.actor_kind', true) = 'system');

create table moderation_reviews (
  upload_id uuid primary key references uploads(id),
  verdict text not null check (verdict in ('pass', 'reject', 'uncertain')),
  reasons text[] not null,
  reviewed_at timestamptz not null default now()
);
alter table moderation_reviews enable row level security;
grant select, insert on moderation_reviews to :"web_role", :"worker_role";
create policy moderation_reviews_read on moderation_reviews for select to :"web_role", :"worker_role"
  using (current_setting('indigo.actor_kind', true) in ('system','admin'));
create policy moderation_reviews_insert on moderation_reviews for insert to :"web_role", :"worker_role"
  with check (current_setting('indigo.actor_kind', true) = 'system');
