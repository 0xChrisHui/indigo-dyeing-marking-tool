create table ig_drafts (
  draft_id uuid primary key default gen_random_uuid(),
  sample_id text not null references sample_designs(sample_id),
  region_key text not null references regions(region_key),
  caption_snippet_id uuid references copy_snippets(snippet_id),
  caption text not null check (length(caption) between 1 and 2300),
  status text not null default 'pending' check (status in ('pending', 'approved', 'exported', 'published', 'failed')),
  week_start date not null,
  acceptance_run text references acceptance_runs(run_id),
  position integer not null check (position > 0),
  check (status in ('pending', 'failed') or caption_snippet_id is not null or acceptance_run is not null)
);
create unique index ig_drafts_week_source_idx on ig_drafts
  (coalesce(acceptance_run, ''), week_start, sample_id, region_key, position);
create index ig_drafts_queue_idx on ig_drafts (acceptance_run, week_start, position, draft_id);
alter table ig_drafts enable row level security;
grant select, insert on ig_drafts to :"web_role";
grant update (status) on ig_drafts to :"web_role";
create policy ig_drafts_read on ig_drafts for select to :"web_role"
  using (current_setting('indigo.actor_kind', true) in ('admin', 'system'));
create policy ig_drafts_insert on ig_drafts for insert to :"web_role"
  with check (current_setting('indigo.actor_kind', true) = 'system' and
    (status = 'pending' or acceptance_run is not null));
create policy ig_drafts_update on ig_drafts for update to :"web_role"
  using (current_setting('indigo.actor_kind', true) = 'admin')
  with check (current_setting('indigo.actor_kind', true) = 'admin');

create table ig_publish_log (
  draft_id uuid primary key references ig_drafts(draft_id),
  acceptance_run text references acceptance_runs(run_id),
  registered_at timestamptz not null,
  registered_by text not null,
  registered_day date not null,
  check (registered_day = (registered_at at time zone 'UTC')::date)
);
create unique index ig_publish_log_daily_idx on ig_publish_log (coalesce(acceptance_run, ''), registered_day);
create index ig_publish_log_run_idx on ig_publish_log (acceptance_run);
alter table ig_publish_log enable row level security;
grant select, insert on ig_publish_log to :"web_role";
create policy ig_publish_log_read on ig_publish_log for select to :"web_role"
  using (current_setting('indigo.actor_kind', true) in ('admin', 'system'));
create policy ig_publish_log_insert on ig_publish_log for insert to :"web_role"
  with check (current_setting('indigo.actor_kind', true) = 'admin' and registered_by = current_setting('indigo.actor_id', true));
