-- Throwaway drill for the acceptance schema pipeline. Never merge.
create table ig_drafts_drill (id integer primary key);
alter table ig_drafts_drill enable row level security;
grant select on ig_drafts_drill to :"web_role", :"worker_role";
create policy ig_drafts_drill_read on ig_drafts_drill for select to :"web_role", :"worker_role" using (current_setting('indigo.actor_kind', true) in ('system', 'admin'));
