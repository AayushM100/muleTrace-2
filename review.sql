CREATE TABLE IF NOT EXISTS muletrace.review_boards (
    id uuid PRIMARY KEY,
    body jsonb NOT NULL CHECK (jsonb_typeof(body->'members') = 'object')
);
ALTER TABLE muletrace.review_boards ENABLE ROW LEVEL SECURITY;
DO $policy$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname='muletrace'
        AND tablename='review_boards' AND policyname='board_member') THEN
        CREATE POLICY board_member ON muletrace.review_boards
        FOR ALL TO muletrace_investigator
        USING (body->'members' ? NULLIF(current_setting('muletrace.owner',true),''))
        WITH CHECK (body->'members' ? NULLIF(current_setting('muletrace.owner',true),''));
    END IF;
END $policy$;
GRANT SELECT, INSERT, UPDATE ON muletrace.review_boards TO muletrace_investigator;
