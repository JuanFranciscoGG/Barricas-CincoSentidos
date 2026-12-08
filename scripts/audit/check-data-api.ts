// Audit 2026-12: READ-ONLY check of the `public` schema exposure to Supabase's Data API roles.
// Runs only catalog SELECTs (pg_class / has_table_privilege). Changes nothing.
//   npx tsx scripts/audit/check-data-api.ts
import "dotenv/config";
import { Client } from "pg";
import { SUPABASE_CA } from "../../src/lib/supabase-ca";

async function main() {
  const u = new URL(process.env.DIRECT_URL!);
  u.searchParams.delete("pgbouncer");
  const c = new Client({ connectionString: u.toString(), ssl: { ca: SUPABASE_CA } });
  await c.connect();
  await c.query("SET default_transaction_read_only = on");
  const { rows } = await c.query(`
    SELECT c.relname AS table, c.relrowsecurity AS rls,
           has_table_privilege('anon', c.oid, 'SELECT') AS anon_select,
           has_table_privilege('authenticated', c.oid, 'SELECT') AS auth_select,
           has_table_privilege('anon', c.oid, 'INSERT') AS anon_insert
    FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE n.nspname = 'public' AND c.relkind = 'r' ORDER BY c.relname`);
  const exposed = rows.filter((r) => !r.rls || r.anon_select || r.auth_select || r.anon_insert);
  const applied = await c.query(`SELECT migration_name FROM public."_prisma_migrations" WHERE finished_at IS NOT NULL ORDER BY migration_name`).catch(() => ({ rows: [] as { migration_name: string }[] }));
  console.log(JSON.stringify({ tables: rows.length, withoutRlsOrWithGrants: exposed, appliedMigrations: applied.rows.map((r) => r.migration_name) }, null, 1));
  await c.end();
}
main().catch((e) => { console.error(e.message); process.exit(1); });
