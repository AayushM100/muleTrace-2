"""Opt-in shared review boards, separate from investigator-owned archives."""
import csv
import gzip
import io
import json
from datetime import datetime, timezone
from functools import lru_cache
from typing import Literal
from uuid import UUID, uuid4

from fastapi import APIRouter, Depends, HTTPException
from psycopg.types.json import Jsonb
from pydantic import BaseModel, Field

from identity import investigator
from ingest import read_graph, ALIASES
from population import FILE, scan
from storage import scoped

router = APIRouter(prefix="/api/review")
analysis = APIRouter(prefix="/review")


@analysis.get("/population")
@lru_cache(maxsize=1)
def population():
    events, _, devices, _, labels = read_graph(gzip.decompress(FILE.read_bytes()).decode(), limit=50000)
    return dict(rows=[[e["id"], e["a"], e["b"], e["amount"] / 100, e["t"]] for e in events],
                devices={d: sorted(v) for d, v in devices.items()}, labels=labels,
                rings=scan()["rings"])


@analysis.post("/combine")
def combine(files: list[str]):
    if not 1 <= len(files) <= 8 or sum(len(f.encode()) for f in files) > 1000000:
        raise HTTPException(413, "Choose up to eight files totalling 1 MB.")
    graph = dict(transfers=[], accounts=[], devices=[], beneficiaries=[], reports=[])
    aliases = {**ALIASES, "from": "from_account", "to": "to_account", "time": "timestamp",
               "source": "from_account", "destination": "to_account", "transaction_id": "tx_id",
               "is_mule": "label", "reported_tx_id": "tx_id", "payment_id": "tx_id"}
    try:
        for f in files:
            text = f.lstrip("\ufeff").strip()
            if text.startswith("{"):
                obj = json.loads(text)
                for field in graph:
                    graph[field].extend(obj.get(field, []))
                continue
            rows = json.loads(text) if text.startswith("[") else list(csv.DictReader(io.StringIO(text), strict=True))
            for r in rows:
                normalized = {}
                for key, value in r.items():
                    k = key.strip().lower().replace(" ", "_")
                    k = aliases.get(k, k)
                    if k in normalized:
                        raise ValueError("Duplicate column")
                    normalized[k] = value
                if "from_account" in normalized or "amount" in normalized:
                    field = "transfers"
                    normalized.setdefault("tx_id", f"PAY-{len(graph[field])+1}")
                elif "tx_id" in normalized:
                    field = "reports"
                elif "beneficiary_id" in normalized:
                    field = "beneficiaries"
                elif "device_id" in normalized:
                    field = "devices"
                else:
                    field = "accounts"
                graph[field].append(normalized)
        raw = json.dumps(graph, separators=(",", ":"), ensure_ascii=False, allow_nan=False)
        if len(raw.encode()) > 1000000:
            raise HTTPException(413, "Combined graph exceeds 1 MB.")
        events = read_graph(raw)[0]
        ids = {e["id"] for e in events}
        if any(str(r["tx_id"]) not in ids for r in graph["reports"]):
            raise ValueError("Unknown reported payment")
        return dict(raw=raw, reports=[str(r["tx_id"]) for r in graph["reports"]])
    except (ValueError, AttributeError, KeyError, TypeError, OverflowError, csv.Error, RecursionError):
        raise HTTPException(422, "Check headers, account references, amounts, times and reported IDs.") from None


class Change(BaseModel):
    action: Literal["create", "member", "remove", "rules", "mark", "case", "note", "status", "dataset"]
    target: str = Field(default="", max_length=180)
    value: str = Field(default="", max_length=1000000)
    name: str = Field(default="", max_length=80)
    revision: int = 0


def require(ok, status=422):
    if not ok:
        raise HTTPException(status, "Check the action, role or input.")


def change(board, cmd, actor):
    role = board["members"].get(actor, {}).get("role")
    action, key, val = cmd.action, cmd.target, cmd.value
    require(role in ("Supervisor", "Analyst"), 403)
    if action in ("member", "remove", "rules", "status"):
        require(role == "Supervisor", 403)
    require(board["revision"] == cmd.revision, 409)
    if action in ("member", "remove"):
        try:
            key = str(UUID(key))
        except ValueError:
            raise HTTPException(422, "Use the investigator ID from Team.") from None
        require(key != actor and board["members"].get(key, {}).get("role") != "Supervisor")
        if action == "remove":
            require(key in board["members"])
            del board["members"][key]
        else:
            require(val in ("Analyst", "Viewer") and cmd.name.strip())
            board["members"][key] = dict(role=val, name=cmd.name)
    elif action == "rules":
        try:
            rules = json.loads(val)
            require(isinstance(rules, list) and len(rules) == 10)
            for n, low, high in zip(rules, [1]*4+[0]*6, [100,1440,100,100]+[100]*6):
                require(type(n) is int and low <= n <= high)
        except (ValueError, RecursionError):
            raise HTTPException(422, "Invalid rules.") from None
        board["rules"] = rules
    elif action == "dataset":
        try:
            require(len(val.encode()) <= 1000000)
            read_graph(val)
        except (ValueError, TypeError, AttributeError, KeyError, csv.Error, OverflowError, RecursionError):
            raise HTTPException(422, "Invalid dataset.") from None
        board["raw"] = val
        board["marks"] = {k:v for k,v in board["marks"].items() if not k.startswith("team:")}
    elif action == "mark":
        require(key and val in ("Needs action", "Looks ordinary", "Unreviewed"))
        board["marks"][key] = val
    elif action == "case":
        require(cmd.name.strip() and val and len(val) <= 30000)
        board["cases"].insert(0, dict(id=str(uuid4()), name=cmd.name, evidence=val,
                                      status="Open", notes=[], author=actor))
    elif action in ("note", "status"):
        item = next((c for c in board["cases"] if c["id"] == key), None)
        require(item, 404)
        if action == "note":
            require(val.strip() and len(val) <= 4000)
            item["notes"].append(dict(author=actor, text=val))
        else:
            require(val in ("Open", "Escalated", "Closed"))
            item["status"] = val
    else:
        require(action == "create" and not board["revision"])
    board["revision"] += 1
    board["log"] = [dict(time=datetime.now(timezone.utc).isoformat(), actor=actor,
                         action=action, target=key or cmd.name,
                         detail=val if action in ("member","status","mark","rules") else "")] + board["log"][:199]
    require(len(json.dumps(board, ensure_ascii=False).encode()) <= 2800000, 413)


def visible(board, actor):
    return board if board["members"][actor]["role"] == "Supervisor" else {**board, "log": []}


@router.get("/teams")
def teams(owner: UUID = Depends(investigator)):
    with scoped(owner) as db:
        return db.execute("""SELECT id, body->>'name' AS name FROM muletrace.review_boards
            WHERE body->'members' ? %s ORDER BY id""", (str(owner),)).fetchall()


@router.get("/teams/{team}")
def get_board(team: UUID, owner: UUID = Depends(investigator)):
    with scoped(owner) as db:
        row = db.execute("""SELECT body FROM muletrace.review_boards WHERE id=%s
                         AND body->'members' ? %s""", (team, str(owner))).fetchone()
        require(row, 404)
        return visible(row["body"], str(owner))


@router.post("/teams")
@router.post("/teams/{team}")
def update(cmd: Change, team: UUID | None = None, owner: UUID = Depends(investigator)):
    actor = str(owner)
    require(not any("\x00" in s for s in (cmd.target, cmd.value, cmd.name)))
    with scoped(owner) as db:
        if team is None:
            require(cmd.action == "create" and cmd.name.strip())
            team = uuid4()
            board = dict(id=str(team), name=cmd.name, revision=0, marks={}, cases=[], log=[],
                         members={actor: dict(name=cmd.target or "Owner", role="Supervisor")})
            change(board, cmd, actor)
            db.execute("INSERT INTO muletrace.review_boards VALUES (%s,%s)", (team, Jsonb(board)))
        else:
            row = db.execute("""SELECT body FROM muletrace.review_boards WHERE id=%s
                             AND body->'members' ? %s FOR UPDATE""", (team, actor)).fetchone()
            require(row, 404)
            board = row["body"]
            change(board, cmd, actor)
            db.execute("UPDATE muletrace.review_boards SET body=%s WHERE id=%s", (Jsonb(board), team))
        return visible(board, actor)
