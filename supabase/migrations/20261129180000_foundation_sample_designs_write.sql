-- Foundation contract for content-library: sample_designs gains the keys that deduplicate by
-- topic, region and week, and a minimal write path. Existing rows keep working through column
-- defaults (global region, general topic, the fixed fixture week). Schema-relative additive DDL only.
alter table sample_designs add column region_key text not null default 'global' references regions(region_key);
alter table sample_designs add column topic text not null default 'general' check (length(topic) between 1 and 80);
alter table sample_designs add column week_start date not null default '2026-01-05';
alter table sample_designs add column created_at timestamptz not null default now();
create unique index sample_designs_topic_region_week_idx on sample_designs (topic, region_key, week_start);

grant insert on sample_designs to :"web_role", :"worker_role";
create policy sample_designs_draft_insert on sample_designs for insert to :"web_role", :"worker_role"
  with check (current_setting('indigo.actor_kind', true) in ('system', 'admin') and status = 'draft' and approved_by is null and approved_at is null);

grant update on sample_designs to :"web_role", :"worker_role";
create policy sample_designs_admin_update on sample_designs for update to :"web_role", :"worker_role"
  using (current_setting('indigo.actor_kind', true) = 'admin')
  with check (current_setting('indigo.actor_kind', true) = 'admin');
create policy sample_designs_system_draft_update on sample_designs for update to :"web_role", :"worker_role"
  using (current_setting('indigo.actor_kind', true) = 'system' and status = 'draft')
  with check (current_setting('indigo.actor_kind', true) = 'system' and status = 'draft' and approved_by is null and approved_at is null);
