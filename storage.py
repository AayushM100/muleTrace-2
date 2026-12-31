"""Case persistence. Each write and its report share a PostgreSQL transaction."""
import csv
import os
import socket
from collections import defaultdict
from decimal import Decimal
from pathlib import Path
from typing import Literal
from uuid import UUID, uuid4

import certifi
import psycopg
from dotenv import dotenv_values
from fastapi import APIRouter, HTTPException
from psycopg.rows import dict_row
from psycopg.types.json import Jsonb
from pydantic import BaseModel, Field, field_validator

from engine import analyze
from ingest import read_graph

ROOT = Path(__file__).parent
URL = os.getenv("DATABASE_URL") or dotenv_values(ROOT / ".env.local").get("DATABASE_URL")
router = APIRouter(prefix="/api/cases")


def connect():
    if not URL:
        raise HTTPException(503, "Case storage needs a PostgreSQL connection.")
    options = psycopg.conninfo.conninfo_to_dict(URL)
    if options.get("host") not in {"localhost", "127.0.0.1", "::1"}:
        options["sslmode"] = "verify-full"
        options.setdefault("sslrootcert", certifi.where())
        host = options.get("host", "")
        if host.endswith(".neon.tech") and "hostaddr" not in options:
            # Keep the DNS name for certificate verification and SNI. Prefer
            # IPv4 on dual-stack clients with an unreachable IPv6 gateway.
            try:
                options["hostaddr"] = socket.gethostbyname(host)
            except socket.gaierror:
                pass
    options.update(connect_timeout=10, prepare_threshold=None, row_factory=dict_row)
    return psycopg.connect(**options)


def migrate():
    with connect() as db:
        db.execute("SELECT pg_advisory_xact_lock(628345012)")
        db.execute((ROOT / "schema.sql").read_text(encoding="utf8"))


class Draft(BaseModel):
    name: str = Field(min_length=1, max_length=120)
    raw: str = Field(min_length=1, max_length=1_000_000)
    seed: str = Field(min_length=1, max_length=80)
    policy: Literal["disputed", "other"]
    notes: str = Field(max_length=20000)
    revision: int = Field(default=0, ge=0, le=2147483646)

    @field_validator("name", "raw", "seed", "notes")
    @classmethod
    def valid_text(cls, value):
        if "\x00" in value:
            raise ValueError("Invalid text")
        return value


def amount(v):
    whole, cents = f"{v:.2f}".split(".")
    parts = [whole[-3:]]
    prefix = whole[:-3]
    while prefix:
        parts.insert(0, prefix[-2:])
        prefix = prefix[:-2]
    return "₹" + ",".join(parts) + (("." + cents) if cents != "00" else "")


def render_report(case_id, draft, result):
    trace = result[draft.policy]
    top = sum(Decimal(str(trace["balances"][k])) for k in trace["ranking"][:3])
    lines = [
        draft.name.strip(), f"{case_id} · Revision {draft.revision + 1}",
        "Synthetic data · Human review required",
        f"Reported transfer {draft.seed} · {amount(trace['total'])}",
        f"{draft.policy.title()} funds first · Estimated remaining {amount(trace['left'])}",
        f"Withdrawn {amount(trace['cash'])} · Top three {amount(top)}",
        f"Disputed first {amount(result['disputed']['left'])} · Other first {amount(result['other']['left'])}",
        "Estimates depend on known funds and are unverified.",
        "", "Recovery ranking",
        *[f"{k} · {amount(trace['balances'][k])}" for k in trace["ranking"]],
        "", "Account review · full dataset",
        *[" | ".join([a["id"], a["band"], str(a["score"]), *a["reasons"]]) for a in result["scores"]],
        "", "Attributed transfers · IST",
        *[f"{e['id']} {e['t']} {e['a']} → {e['b']} {amount(e['v'])} of {amount(e['original'])}"
          for e in trace["events"]],
        "", "Analyst notes", draft.notes,
    ]
    return "\n".join(lines)


def persist(db, case_id, draft, result, graph):
    trace = result[draft.policy]
    params = (draft.name.strip(), draft.seed, draft.policy, draft.notes, trace["left"], case_id)
    if draft.revision:
        row = db.execute("""
            UPDATE muletrace.cases SET name=%s,seed=%s,policy=%s,notes=%s,remaining=%s,
            updated_at=now(),revision=revision+1
            WHERE id=%s AND revision=%s AND source_text=%s RETURNING id,name,revision
        """, (*params, draft.revision, draft.raw)).fetchone()
        if not row:
            raise HTTPException(409, "Case changed. Reopen it or save a new copy.")
        db.execute("DELETE FROM muletrace.transactions WHERE case_id=%s", (case_id,))
        db.execute("DELETE FROM muletrace.accounts WHERE case_id=%s", (case_id,))
    else:
        row = db.execute("""
            INSERT INTO muletrace.cases(name,seed,policy,notes,remaining,id,source_text,revision)
            VALUES (%s,%s,%s,%s,%s,%s,%s,1) RETURNING id,name,revision
        """, (*params, draft.raw)).fetchone()

    events, openings, devices, refs, _ = graph
    by_device, by_ref = defaultdict(list), defaultdict(list)
    for device, owners in devices.items():
        for owner in owners:
            by_device[owner].append(device)
    for ref, owner in refs.items():
        by_ref[owner].append(ref)
    disputed = {e["id"]: e["v"] for e in trace["events"]}
    with db.cursor() as cur:
        cur.executemany("""
            INSERT INTO muletrace.accounts(case_id,account_id,cluster,score,band,reasons,
            devices,beneficiaries,opening_balance,remaining) VALUES (%s,%s,%s,%s,%s,%s,%s,%s,%s,%s)
        """, [(case_id, a["id"], a["cluster"], a["score"], a["band"], Jsonb(a["reasons"]),
               Jsonb(by_device[a["id"]]), Jsonb(by_ref[a["id"]]), Decimal(openings.get(a["id"], 0))/100,
               trace["balances"].get(a["id"], 0)) for a in result["scores"]])
        cur.executemany("""
            INSERT INTO muletrace.transactions(case_id,tx_id,sequence_no,sender,receiver,occurred_at,
            amount,attributed) VALUES (%s,%s,%s,%s,%s,%s,%s,%s)
        """, [(case_id, e["id"], i, e["a"], e["b"], e["dt"], Decimal(e["amount"])/100,
               disputed.get(e["id"], 0)) for i, e in enumerate(events)])
    db.execute("""
        INSERT INTO muletrace.reports(case_id,revision,seed,policy,body) VALUES (%s,%s,%s,%s,%s)
    """, (case_id, row["revision"], draft.seed, draft.policy, render_report(case_id, draft, result)))
    return row


@router.post("", status_code=201)
def create_case(draft: Draft):
    return save_case(draft, None)


@router.put("/{case_id}")
def update_case(case_id: UUID, draft: Draft):
    return save_case(draft, case_id)


def save_case(draft: Draft, case_id: UUID | None):
    if bool(case_id) != bool(draft.revision) or not draft.name.strip():
        raise HTTPException(422, "Check case name and revision.")
    if len(draft.raw.encode()) > 1_000_000:
        raise HTTPException(413, "Limit files to 1 MB.")
    try:
        graph = read_graph(draft.raw)
        result = analyze(draft.raw, draft.seed)
    except (ValueError, KeyError, TypeError, RecursionError, csv.Error) as exc:
        raise HTTPException(422, "Invalid case data or reported transfer.") from exc
    with connect() as db:
        return persist(db, case_id or uuid4(), draft, result, graph)


@router.get("")
def list_cases():
    with connect() as db:
        return db.execute("""
            SELECT id,name,seed,policy,remaining,revision,updated_at,
            (SELECT count(*) FROM muletrace.accounts WHERE case_id=c.id) AS accounts,
            (SELECT count(*) FROM muletrace.transactions WHERE case_id=c.id) AS transfers
            FROM muletrace.cases c ORDER BY updated_at DESC
        """).fetchall()


@router.get("/{case_id}")
def get_case(case_id: UUID):
    with connect() as db:
        row = db.execute("""
            SELECT id,name,seed,policy,notes,revision,source_text AS raw
            FROM muletrace.cases WHERE id=%s
        """, (case_id,)).fetchone()
    if not row:
        raise HTTPException(404, "Case not found.")
    return row


@router.get("/{case_id}/reports/{revision}")
def get_report(case_id: UUID, revision: int):
    with connect() as db:
        row = db.execute("""
            SELECT body,created_at FROM muletrace.reports WHERE case_id=%s AND revision=%s
        """, (case_id, revision)).fetchone()
    if not row:
        raise HTTPException(404, "Report not found.")
    return row


if __name__ == "__main__":
    try:
        migrate()
    except (psycopg.Error, HTTPException):
        raise SystemExit("Migration failed. Check DATABASE_URL and database access.") from None
    print("MuleTrace schema ready.")
