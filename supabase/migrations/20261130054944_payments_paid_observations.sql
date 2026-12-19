alter table payments add column paid_unconfirmed_since timestamptz;
alter table stripe_attempt_history add column paid_unconfirmed_since timestamptz;
grant update (paid_unconfirmed_since) on payments to :"web_role";
grant update (status, exception_code, paid_unconfirmed_since) on stripe_attempt_history to :"web_role";
create policy stripe_attempt_history_update on stripe_attempt_history for update to :"web_role"
  using (current_setting('indigo.actor_kind', true) = 'system')
  with check (current_setting('indigo.actor_kind', true) = 'system');
