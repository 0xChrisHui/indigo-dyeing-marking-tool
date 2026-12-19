revoke select on orders from :"worker_role";
grant select (id, status, is_test, acceptance_run) on orders to :"worker_role";
