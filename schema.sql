CREATE SCHEMA IF NOT EXISTS muletrace;

CREATE TABLE IF NOT EXISTS muletrace.cases (
    id uuid PRIMARY KEY,
    name text NOT NULL CHECK (length(name) BETWEEN 1 AND 120),
    source_text text NOT NULL,
    seed text NOT NULL,
    policy text NOT NULL CHECK (policy IN ('disputed','other')),
    notes text NOT NULL,
    revision integer NOT NULL CHECK (revision > 0),
    remaining numeric(18,2) NOT NULL CHECK (remaining >= 0),
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS cases_by_update ON muletrace.cases(updated_at DESC);

CREATE TABLE IF NOT EXISTS muletrace.accounts (
    case_id uuid REFERENCES muletrace.cases ON DELETE CASCADE,
    account_id text NOT NULL,
    cluster integer NOT NULL,
    score integer NOT NULL CHECK (score BETWEEN 0 AND 100),
    band text NOT NULL,
    reasons jsonb NOT NULL,
    devices jsonb NOT NULL,
    beneficiaries jsonb NOT NULL,
    opening_balance numeric(18,2) NOT NULL,
    remaining numeric(18,2) NOT NULL,
    PRIMARY KEY(case_id, account_id)
);

CREATE TABLE IF NOT EXISTS muletrace.transactions (
    case_id uuid REFERENCES muletrace.cases ON DELETE CASCADE,
    tx_id text NOT NULL,
    sequence_no integer NOT NULL,
    sender text NOT NULL,
    receiver text NOT NULL,
    occurred_at timestamptz NOT NULL,
    amount numeric(18,2) NOT NULL CHECK (amount > 0),
    attributed numeric(18,2) NOT NULL CHECK (attributed BETWEEN 0 AND amount),
    PRIMARY KEY(case_id, tx_id),
    UNIQUE(case_id, sequence_no),
    FOREIGN KEY(case_id, sender) REFERENCES muletrace.accounts(case_id, account_id)
);

CREATE TABLE IF NOT EXISTS muletrace.reports (
    case_id uuid REFERENCES muletrace.cases ON DELETE CASCADE,
    revision integer NOT NULL,
    seed text NOT NULL,
    policy text NOT NULL,
    body text NOT NULL,
    created_at timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY(case_id, revision)
);
