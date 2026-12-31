-- Pre-authentication cases stay unassigned and invisible to app users.
ALTER TABLE muletrace.cases ADD COLUMN IF NOT EXISTS owner_id uuid;
CREATE INDEX IF NOT EXISTS cases_by_owner ON muletrace.cases(owner_id, updated_at DESC);

-- The Neon database owner can bypass RLS. Switch to this role for every request.
DO $$
BEGIN
    IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname='muletrace_investigator') THEN
        CREATE ROLE muletrace_investigator NOLOGIN NOBYPASSRLS;
    END IF;
END $$;
GRANT muletrace_investigator TO CURRENT_USER;
GRANT USAGE ON SCHEMA muletrace TO muletrace_investigator;
GRANT SELECT, INSERT, UPDATE ON muletrace.cases TO muletrace_investigator;
GRANT SELECT, INSERT, DELETE ON muletrace.accounts, muletrace.transactions TO muletrace_investigator;
GRANT SELECT, INSERT ON muletrace.reports TO muletrace_investigator;

ALTER TABLE muletrace.cases ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS own_cases ON muletrace.cases;
CREATE POLICY own_cases ON muletrace.cases FOR ALL TO muletrace_investigator
    USING (owner_id = NULLIF(current_setting('muletrace.owner',true),'')::uuid)
    WITH CHECK (owner_id = NULLIF(current_setting('muletrace.owner',true),'')::uuid);

DO $$
DECLARE child text;
BEGIN
    FOREACH child IN ARRAY ARRAY['accounts','transactions','reports'] LOOP
        EXECUTE format('ALTER TABLE muletrace.%I ENABLE ROW LEVEL SECURITY', child);
        EXECUTE format('DROP POLICY IF EXISTS own_records ON muletrace.%I', child);
        EXECUTE format('CREATE POLICY own_records ON muletrace.%I FOR ALL TO muletrace_investigator
            USING (EXISTS (SELECT 1 FROM muletrace.cases WHERE id=case_id))', child);
    END LOOP;
END $$;
