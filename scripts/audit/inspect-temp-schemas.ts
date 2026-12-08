// READ-ONLY inspection of leftover temporary schemas (test_*, preview_*, audit_*) in the Supabase project.
// Runs only catalog/SELECT queries inside a read-only transaction. Changes nothing.
//   npx tsx scripts/audit/inspect-temp-schemas.ts
import "dotenv/config";
import { Client } from "pg";
import { SUPABASE_CA } from "../../src/lib/supabase-ca";

const NAME = /^(test_[0-9a-f]{12}|test_\d{10}_[0-9a-f]{8}|preview_[a-z]+|audit_e2e)$/;
const SYNTHETIC_EMAIL = /@(test\.local|example\.(com|test|org)|cincosentidos\.test)$/i;

async function main() {
  const u = new URL(process.env.DIRECT_URL!);
  u.searchParams.delete("pgbouncer");
  const c = new Client({ connectionString: u.toString(), ssl: { ca: SUPABASE_CA } });
  await c.connect();
  await c.query("BEGIN READ ONLY");
  const { rows: schemas } = await c.query(
    `SELECT n.nspname, r.rolname AS owner FROM pg_namespace n JOIN pg_roles r ON r.oid = n.nspowner
     WHERE n.nspname ~ '^(test_|preview_|audit_)' ORDER BY 1`
  );
  // PostgREST exposed schemas (if this project overrides them on the authenticator role).
  const { rows: pgrst } = await c.query(`SELECT unnest(setconfig) AS s FROM pg_db_role_setting WHERE setconfig::text ILIKE '%pgrst%'`);
  const report = [];
  for (const { nspname: s, owner } of schemas) {
    const r: Record<string, unknown> = { schema: s, owner, nameMatchesTestPattern: NAME.test(s) };
    // Objects in OTHER schemas that depend on objects in this one (views, FKs, functions, types…).
    const { rows: dep } = await c.query(
      `SELECT DISTINCT dn.nspname AS dependent_schema, d.classid::regclass::text AS kind
       FROM pg_depend d
       JOIN pg_class rc ON rc.oid = d.refobjid AND d.refclassid = 'pg_class'::regclass
       JOIN pg_namespace rn ON rn.oid = rc.relnamespace AND rn.nspname = $1
       LEFT JOIN pg_class dc ON d.classid = 'pg_class'::regclass AND dc.oid = d.objid
       LEFT JOIN pg_rewrite rw ON d.classid = 'pg_rewrite'::regclass AND rw.oid = d.objid
       LEFT JOIN pg_class rwc ON rwc.oid = rw.ev_class
       LEFT JOIN pg_constraint con ON d.classid = 'pg_constraint'::regclass AND con.oid = d.objid
       LEFT JOIN pg_class conc ON conc.oid = con.conrelid
       JOIN pg_namespace dn ON dn.oid = COALESCE(dc.relnamespace, rwc.relnamespace, conc.relnamespace)
       WHERE dn.nspname <> $1`,
      [s]
    );
    r.externalDependents = dep;
    const { rows: fk } = await c.query(
      `SELECT con.conname, cn.nspname AS from_schema, fn.nspname AS to_schema FROM pg_constraint con
       JOIN pg_class cc ON cc.oid = con.conrelid JOIN pg_namespace cn ON cn.oid = cc.relnamespace
       JOIN pg_class fc ON fc.oid = con.confrelid JOIN pg_namespace fn ON fn.oid = fc.relnamespace
       WHERE con.contype = 'f' AND (cn.nspname = $1) <> (fn.nspname = $1)`,
      [s]
    );
    r.crossSchemaForeignKeys = fk;
    const { rows: objs } = await c.query(
      `SELECT c.relkind, count(*)::int AS n FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace WHERE n.nspname = $1 GROUP BY 1 ORDER BY 1`,
      [s]
    );
    r.objects = Object.fromEntries(objs.map((o) => [o.relkind, o.n]));
    const { rows: fns } = await c.query(`SELECT count(*)::int AS n FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace WHERE n.nspname = $1`, [s]);
    r.functions = fns[0].n;
    const { rows: tbls } = await c.query(`SELECT c.relname FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace WHERE n.nspname = $1 AND c.relkind = 'r'`, [s]);
    const names = new Set(tbls.map((t) => t.relname));
    const counts: Record<string, number> = {};
    for (const t of ["Customer", "Owner", "User", "Barrel", "WineProject", "FinCharge", "FinPayment", "Gift", "MediaItem", "AuditLog"]) {
      if (names.has(t)) counts[t] = (await c.query(`SELECT count(*)::int AS n FROM "${s}"."${t}"`)).rows[0].n;
    }
    r.rowCounts = counts;
    // Synthetic-data check: every email / name must look fictional.
    const emails: string[] = [];
    for (const t of ["Customer", "Owner", "User"]) {
      if (names.has(t)) emails.push(...(await c.query(`SELECT email FROM "${s}"."${t}" WHERE email IS NOT NULL`)).rows.map((x) => x.email as string));
    }
    r.nonSyntheticEmails = emails.filter((e) => !SYNTHETIC_EMAIL.test(e)).map((e) => e.replace(/^(.).*@/, "$1***@"));
    const people: string[] = [];
    for (const t of ["Customer", "Owner"]) if (names.has(t)) people.push(...(await c.query(`SELECT name FROM "${s}"."${t}"`)).rows.map((x) => x.name as string));
    r.personNames = [...new Set(people)];
    report.push(r);
  }
  await c.query("ROLLBACK");
  await c.end();
  console.log(JSON.stringify({ postgrestSettings: pgrst.map((p) => p.s), schemas: report }, null, 1));
}
main().catch((e) => {
  console.error(e.message);
  process.exit(1);
});
