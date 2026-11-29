-- Tasks queued by an acceptance run carry that run's identifier, so a scoped job run, a synthetic
-- clock or an injected fault only reaches the current test case. Unscoped runs ignore tagged tasks.
alter table tasks add column acceptance_run text check (length(acceptance_run) <= 80);
create index tasks_acceptance_run_idx on tasks (acceptance_run) where acceptance_run is not null;
