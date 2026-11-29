import { Client } from "pg";
import { pathToFileURL } from "node:url";

function clientFor(variable, role, host, pooled) {
  let url;
  try { url = new URL(process.env[variable] ?? ""); }
  catch { throw new Error("Configure " + variable + " in db-admin."); }
  const tls = url.searchParams.get("sslmode");
  if (!host || url.hostname !== host || !/^ep-[a-z0-9-]+\.[a-z0-9.-]+\.neon\.tech$/.test(host) ||
      host.split(".")[0].endsWith("-pooler") !== pooled || url.username !== role ||
      !["postgres:", "postgresql:"].includes(url.protocol) || (url.port && url.port !== "5432") ||
      !process.env.EXPECTED_DATABASE_NAME || url.pathname !== "/" + process.env.EXPECTED_DATABASE_NAME ||
      !["require", "verify-full"].includes(tls)) {
    throw new Error("Check the isolated Neon host, role and TLS in " + variable + ".");
  }
  url.search = "";
  return new Client({ connectionString: url.toString(), ssl: { rejectUnauthorized: true },
    enableChannelBinding: true, connectionTimeoutMillis: 5000, statement_timeout: 8000 });
}

export async function inspect(app, advisor) {
  await app.connect();
  const identity = await app.query("select current_user");
  if (identity.rows[0]?.current_user !== "test_web") throw new Error("Connect as the test_web runtime role.");
  await advisor.connect();
  await advisor.query("begin read only");
  const observed = await advisor.query("select current_user, current_setting('transaction_read_only') as read_only");
  if (observed.rows[0]?.current_user !== "test_advisor" || observed.rows[0]?.read_only !== "on") {
    throw new Error("Run the database check with the isolated read-only advisor role.");
  }
  const roles = await advisor.query(`
    select rolname from pg_roles where rolname in ('test_web','test_worker','test_advisor') and
      not (rolsuper or rolbypassrls or rolcreatedb or rolcreaterole or rolreplication
      or has_schema_privilege(rolname, 'business_test', 'CREATE')
      or has_database_privilege(rolname, current_database(), 'CREATE')
      or exists (select 1 from pg_roles other where other.oid <> pg_roles.oid and pg_has_role(pg_roles.oid, other.oid, 'MEMBER')))
  `);
  if (roles.rows.length !== 3) throw new Error("Remove elevated attributes, memberships and CREATE grants from test roles.");
  const memberships = await advisor.query(`
    select n.nspname from pg_namespace n where
      (n.nspname = 'business_prod' and (
        has_schema_privilege('test_web', n.oid, 'USAGE, CREATE') or
        has_schema_privilege('test_worker', n.oid, 'USAGE, CREATE') or
        has_schema_privilege('test_advisor', n.oid, 'USAGE, CREATE')))
      or (n.nspname = 'business_test' and not
        (has_schema_privilege('test_web', n.oid, 'USAGE') and has_schema_privilege('test_worker', n.oid, 'USAGE')))
  `);
  if (memberships.rowCount) throw new Error("Restrict the test roles to the expected business schema.");
  const found = await advisor.query(`
    select c.relname,
      (not c.relrowsecurity or pg_get_userbyid(c.relowner) <> 'test_migrator'
      or (c.relname not in ('_business_migrations','_business_releases') and
          not exists (select 1 from pg_policy p where p.polrelid = c.oid))
      or exists (
        select 1 from pg_policy p where p.polrelid = c.oid and (
          exists (select 1 from unnest(p.polroles) target
            where not exists (select 1 from pg_roles r where r.oid = target and r.rolname in ('test_web', 'test_worker')))
          or (p.polcmd in ('r','w','d','*') and p.polqual is null)
          or (p.polcmd in ('a','w','*') and p.polwithcheck is null)
          or btrim(lower(coalesce(pg_get_expr(p.polqual,c.oid), '')), '() ') = 'true'
          or btrim(lower(coalesce(pg_get_expr(p.polwithcheck,c.oid), '')), '() ') = 'true'
        )
      )
      or exists (
        select 1 from aclexplode(coalesce(c.relacl, acldefault('r', c.relowner))) a
        where a.grantee <> c.relowner and (
          a.is_grantable or a.privilege_type not in ('SELECT','INSERT','UPDATE','DELETE','REFERENCES')
          or not exists (select 1 from pg_roles r where r.oid = a.grantee and r.rolname in ('test_web','test_worker'))
          or c.relname in ('_business_migrations','_business_releases')
        )
      )) as unsafe
    from pg_class c join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'business_test' and c.relkind in ('r','p')
    order by c.relname
  `);
  if (found.rows.length < 15) throw new Error("Bootstrap the reviewed foundation schema before the database advisor.");
  const unsafe = found.rows.filter((row) => row.unsafe).map((row) => row.relname);
  if (unsafe.length) throw new Error("Fix RLS, grants or owner on: " + unsafe.join(", "));
  await advisor.query("rollback");
  console.log("Checked " + found.rows.length + " tables and the effective runtime role.");
}

async function run() {
  const app = clientFor("TEST_WEB_DATABASE_URL", "test_web", process.env.EXPECTED_NEON_POOLED_HOST, true);
  const advisor = clientFor("TEST_ADVISOR_DATABASE_URL", "test_advisor", process.env.EXPECTED_DATABASE_HOST, false);
  try {
    await inspect(app, advisor);
  } catch (failure) {
    if (failure.code) throw new Error("Check the test database roles and connection. SQLSTATE " + failure.code);
    throw failure;
  } finally {
    await Promise.allSettled([app.end(), advisor.end()]);
  }
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  run().catch((failure) => { console.error(failure.message); process.exitCode = 1; });
}
