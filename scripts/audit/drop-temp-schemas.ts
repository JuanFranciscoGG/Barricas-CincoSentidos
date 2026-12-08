// Drops an EXPLICIT list of verified temporary schemas, one at a time, each in its own transaction.
// Before each drop it re-checks: name in the list + strict pattern, not a protected schema, owner,
// and no dependent object outside the schema except its own pg_toast storage.
//   npx tsx scripts/audit/drop-temp-schemas.ts <schema> [<schema> ...]
import "dotenv/config";
import { Client } from "pg";
import { SUPABASE_CA } from "../../src/lib/supabase-ca";

const PATTERN = /^(test_[0-9a-f]{12}|test_\d{10}_[0-9a-f]{8}|preview_fin)$/;
const PROTECTED = new Set(["public", "auth", "storage", "extensions", "graphql", "graphql_public", "realtime", "vault", "pgbouncer", "supabase_functions", "supabase_migrations", "net", "cron", "pg_catalog", "information_schema", "pg_toast"]);

async function main() {
  const names = process.argv.slice(2);
  if (!names.length) throw new Error("No schemas given");
  const u = new URL(process.env.DIRECT_URL!); u.searchParams.delete("pgbouncer");
  const c = new Client({ connectionString: u.toString(), ssl: { ca: SUPABASE_CA } });
  await c.connect();
  const result: { schema: string; status: string; reason?: string }[] = [];
  for (const s of names) {
    try {
      if (!PATTERN.test(s) || PROTECTED.has(s)) throw new Error("name not allowed");
      await c.query("BEGIN");
      const own = await c.query(`SELECT r.rolname FROM pg_namespace n JOIN pg_roles r ON r.oid=n.nspowner WHERE n.nspname=$1`, [s]);
      if (!own.rows.length) throw new Error("does not exist");
      if (own.rows[0].rolname !== "postgres") throw new Error("unexpected owner " + own.rows[0].rolname);
      const dep = await c.query(`
        SELECT DISTINCT dn.nspname FROM pg_depend d
        JOIN pg_class rc ON rc.oid=d.refobjid AND d.refclassid='pg_class'::regclass
        JOIN pg_namespace rn ON rn.oid=rc.relnamespace AND rn.nspname=$1
        LEFT JOIN pg_class dc ON d.classid='pg_class'::regclass AND dc.oid=d.objid
        LEFT JOIN pg_rewrite rw ON d.classid='pg_rewrite'::regclass AND rw.oid=d.objid
        LEFT JOIN pg_class rwc ON rwc.oid=rw.ev_class
        LEFT JOIN pg_constraint con ON d.classid='pg_constraint'::regclass AND con.oid=d.objid
        LEFT JOIN pg_class conc ON conc.oid=con.conrelid
        JOIN pg_namespace dn ON dn.oid=COALESCE(dc.relnamespace,rwc.relnamespace,conc.relnamespace)
        WHERE dn.nspname NOT IN ($1,'pg_toast')`, [s]);
      if (dep.rows.length) throw new Error("external dependents in " + dep.rows.map((r) => r.nspname).join(","));
      const fk = await c.query(`SELECT 1 FROM pg_constraint con JOIN pg_class cc ON cc.oid=con.conrelid JOIN pg_namespace cn ON cn.oid=cc.relnamespace
        JOIN pg_class fc ON fc.oid=con.confrelid JOIN pg_namespace fn ON fn.oid=fc.relnamespace
        WHERE con.contype='f' AND (cn.nspname=$1) <> (fn.nspname=$1)`, [s]);
      if (fk.rows.length) throw new Error("cross-schema foreign keys");
      await c.query(`DROP SCHEMA "${s}" CASCADE`);
      await c.query("COMMIT");
      result.push({ schema: s, status: "dropped" });
    } catch (e) {
      await c.query("ROLLBACK").catch(() => {});
      result.push({ schema: s, status: "kept", reason: (e as Error).message });
    }
  }
  await c.end();
  console.table(result);
}
main().catch((e) => { console.error(e.message); process.exit(1); });
