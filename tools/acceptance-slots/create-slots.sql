-- Run once, by a database administrator role, against the isolated test database. Safe to repeat.
-- Creates the empty disposable acceptance schemas pr_slot_01 .. pr_slot_20. The migration role owns them
-- and fills them from the trusted workflow; the application roles may only use them.
-- If the CREATE SCHEMA ... AUTHORIZATION line is refused, temporarily GRANT test_migrator to the administrator
-- role, run this file, then REVOKE it again.
do $$
declare
  slot text;
begin
  for number in 1..20 loop
    slot := 'pr_slot_' || lpad(number::text, 2, '0');
    execute format('create schema if not exists %I authorization test_migrator', slot);
    execute format('revoke all on schema %I from public', slot);
    execute format('grant usage on schema %I to test_web, test_worker', slot);
  end loop;
end $$;
