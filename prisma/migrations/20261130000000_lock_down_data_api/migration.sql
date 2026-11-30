-- Security baseline: the app reaches PostgreSQL only through Prisma as the table owner, never
-- through Supabase's Data API (PostgREST). Make that explicit so a NEW environment is as locked
-- down as production already is:
--   * Row Level Security ON for every table, with no policies -> the `anon` / `authenticated`
--     roles (the publishable key) can read or write nothing. The owner role Prisma uses is not
--     subject to RLS, so the app is unaffected.
--   * No table privileges for `anon` / `authenticated`, now or for tables created later.
-- Idempotent and no-op where this is already true. Skips the role statements outside Supabase
-- (plain PostgreSQL has no `anon` / `authenticated` roles).
DO $$
DECLARE
  t record;
  has_roles boolean := EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') AND EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated');
BEGIN
  FOR t IN SELECT c.relname FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
           WHERE n.nspname = current_schema() AND c.relkind = 'r' LOOP
    EXECUTE format('ALTER TABLE %I.%I ENABLE ROW LEVEL SECURITY', current_schema(), t.relname);
    IF has_roles THEN
      EXECUTE format('REVOKE ALL ON TABLE %I.%I FROM anon, authenticated', current_schema(), t.relname);
    END IF;
  END LOOP;
  IF has_roles THEN
    EXECUTE format('ALTER DEFAULT PRIVILEGES IN SCHEMA %I REVOKE ALL ON TABLES FROM anon, authenticated', current_schema());
    EXECUTE format('ALTER DEFAULT PRIVILEGES IN SCHEMA %I REVOKE ALL ON SEQUENCES FROM anon, authenticated', current_schema());
    EXECUTE format('ALTER DEFAULT PRIVILEGES IN SCHEMA %I REVOKE ALL ON FUNCTIONS FROM anon, authenticated', current_schema());
  END IF;
END $$;
