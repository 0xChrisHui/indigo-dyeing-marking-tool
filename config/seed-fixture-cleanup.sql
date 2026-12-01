-- Repeat the disposable acceptance schema's purge policy in a local rehearsal database.
do $$
declare
  table_name text;
begin
  if current_user <> 'test_migrator' or current_schema() is distinct from 'business_test' or inet_server_addr() is not null then
    raise exception 'Fixture cleanup requires the isolated local rehearsal schema and migrator';
  end if;

  for table_name in
    select relation.relname
    from pg_class as relation
    join pg_namespace as namespace on namespace.oid = relation.relnamespace
    where namespace.nspname = 'business_test' and relation.relkind in ('r', 'p')
  loop
    execute format('grant delete on %I.%I to test_web, test_worker', 'business_test', table_name);
    execute format($policy$
      create policy acceptance_purge on %I.%I for delete to test_web, test_worker
      using (current_setting('indigo.actor_kind', true) = 'system')
    $policy$, 'business_test', table_name);
  end loop;
end
$$;
