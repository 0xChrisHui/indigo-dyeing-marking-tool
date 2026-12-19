create table copy_snippets (
  snippet_id uuid primary key default gen_random_uuid(),
  region_key text not null references regions(region_key),
  locale text not null check (locale in ('en', 'es', 'ar', 'zh', 'zh-Hant')),
  text text not null check (length(text) between 1 and 2000),
  source text not null check (length(source) between 1 and 300),
  snippet_type text not null check (snippet_type in ('sellingPoint', 'tagline', 'caption')),
  status text not null default 'draft' check (status in ('draft', 'approved', 'withdrawn')),
  back_translation text check (length(back_translation) between 1 and 2000),
  back_translation_confirmed boolean not null default false,
  acceptance_run text references acceptance_runs(run_id),
  created_at timestamptz not null default now(),
  check (not back_translation_confirmed or back_translation is not null),
  check (status <> 'approved' or locale not in ('es', 'ar') or back_translation_confirmed)
);
create index copy_snippets_read_idx on copy_snippets (region_key, locale) where status = 'approved';
create index copy_snippets_run_idx on copy_snippets (acceptance_run) where acceptance_run is not null;
alter table copy_snippets enable row level security;
grant select, insert on copy_snippets to :"web_role";
grant update (status, back_translation_confirmed) on copy_snippets to :"web_role";
create policy copy_snippets_read on copy_snippets for select to :"web_role"
  using (current_setting('indigo.actor_kind', true) in ('system', 'admin') or (status = 'approved' and acceptance_run is null));
create policy copy_snippets_insert on copy_snippets for insert to :"web_role"
  with check (status = 'draft' and not back_translation_confirmed and
    (current_setting('indigo.actor_kind', true) = 'admin' or
    (current_setting('indigo.actor_kind', true) = 'system' and acceptance_run is not null)));
create policy copy_snippets_review on copy_snippets for update to :"web_role"
  using (current_setting('indigo.actor_kind', true) = 'admin')
  with check (current_setting('indigo.actor_kind', true) = 'admin');

create table banned_terms (
  term_id uuid primary key default gen_random_uuid(),
  term text not null check (length(term) between 1 and 100),
  region_key text references regions(region_key),
  active boolean not null default true,
  acceptance_run text references acceptance_runs(run_id)
);
create unique index banned_terms_scope_idx on banned_terms
  (term, coalesce(region_key, ''), coalesce(acceptance_run, ''));
create index banned_terms_run_idx on banned_terms (acceptance_run) where acceptance_run is not null;
alter table banned_terms enable row level security;
grant select, insert on banned_terms to :"web_role";
grant update (active) on banned_terms to :"web_role";
create policy banned_terms_read on banned_terms for select to :"web_role"
  using (current_setting('indigo.actor_kind', true) in ('system', 'admin'));
create policy banned_terms_insert on banned_terms for insert to :"web_role"
  with check (current_setting('indigo.actor_kind', true) = 'admin' or
    (current_setting('indigo.actor_kind', true) = 'system' and acceptance_run is not null));
create policy banned_terms_update on banned_terms for update to :"web_role"
  using (current_setting('indigo.actor_kind', true) = 'admin')
  with check (current_setting('indigo.actor_kind', true) = 'admin');
