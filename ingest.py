"""Synthetic graph interchange format and legacy CSV adapter."""
import csv
import io
import json
import re
from datetime import datetime, timedelta, timezone
from decimal import Decimal
from collections import defaultdict

IST = timezone(timedelta(hours=5, minutes=30))
ALIASES = {"transaction_id": "tx_id", "sender": "from_account", "receiver": "to_account"}
EXITS = {"ATM", "ATM_EXIT"}
MISSING = {"", "UNKNOWN", "N/A", "N/A_PAYSIM", "ATM", "NULL", "NONE"}


def key(value):
    if not isinstance(value, (str, int)) or isinstance(value, bool):
        raise ValueError("Expected an identifier.")
    value = str(value).strip()
    if not value or len(value) > 80 or not value.isprintable():
        raise ValueError("Invalid identifier.")
    return value


def paise(value):
    if not re.fullmatch(r"[0-9]{1,11}(?:\.[0-9]{1,2})?", str(value).strip()):
        raise ValueError("Use rupees with up to two decimal places.")
    amount = int(Decimal(str(value)) * 100)
    if amount > 10**12:
        raise ValueError("Amount exceeds ₹10 billion.")
    return amount


def timestamp(value):
    text = str(value).strip()
    if re.fullmatch(r"\d\d:\d\d(:\d\d)?", text):
        text = "2000-01-01T" + text
    elif not re.match(r"\d{4}-\d\d-\d\d[T ]\d\d:\d\d", text):
        raise ValueError("Use HH:mm or an ISO timestamp.")
    dt = datetime.fromisoformat(text)
    return dt.astimezone(IST) if dt.tzinfo else dt.replace(tzinfo=IST)


def read_graph(raw, *, limit=1000):
    text = raw.lstrip("\ufeff").strip()
    if text.startswith("{"):
        graph = json.loads(text, parse_float=Decimal)
    else:
        reader = csv.DictReader(io.StringIO(text), strict=True)
        names = [n.strip().lower().replace(" ", "_") for n in reader.fieldnames or []]
        reader.fieldnames = [ALIASES.get(n, n) for n in names]
        if len(set(reader.fieldnames)) != len(names):
            raise ValueError("Duplicate CSV column.")
        graph = {"transfers": list(reader)}
    for field in ("accounts", "devices", "beneficiaries", "transfers"):
        records = graph.get(field, [])
        if not isinstance(records, list) or not all(isinstance(r, dict) for r in records):
            raise ValueError(f"Expected a list of {field}.")
    rows = graph.get("transfers", [])
    if not 1 <= len(rows) <= limit:
        raise ValueError(f"Supply 1–{limit:,} synthetic transfers.")
    accounts, labels, beneficiaries = {}, {}, {}
    devices = defaultdict(set)
    for a in graph.get("accounts", []):
        name = key(a["account_id"])
        if name in accounts or name in EXITS:
            raise ValueError("Duplicate or reserved account.")
        accounts[name] = paise(a.get("opening_balance", 0))
        if "label" in a:
            if str(a["label"]) not in ("0", "1"):
                raise ValueError("Account labels must be 0 or 1.")
            labels[name] = int(a["label"])

    def account(value):
        name = key(value)
        if name in EXITS or (accounts and name not in accounts):
            raise ValueError("Invalid account reference.")
        return name

    def device(value, owner):
        if value is not None and str(value).strip().upper() not in MISSING:
            devices[key(value)].add(owner)

    for d in graph.get("devices", []):
        device(d["device_id"], account(d["account_id"]))
    for b in graph.get("beneficiaries", []):
        name = key(b["beneficiary_id"])
        if name in beneficiaries:
            raise ValueError("Duplicate beneficiary.")
        beneficiaries[name] = account(b["account_id"])

    events, ids, formats = [], set(), set()
    for index, row in enumerate(rows, 1):
        try:
            if None in row:
                raise ValueError("Extra columns.")
            tx = key(row["tx_id"])
            amount = paise(row["amount"])
            if tx in ids or amount == 0:
                raise ValueError("Duplicate transaction or zero amount.")
            ids.add(tx)
            a = account(row["from_account"])
            ref = row.get("beneficiary_id")
            dest = row.get("to_account")
            if ref:
                resolved = beneficiaries[key(ref)]
                if dest and key(dest) != resolved:
                    raise ValueError("Beneficiary mismatch.")
                dest = resolved
            b = "ATM" if key(dest) in EXITS else account(dest)
            if a == b:
                raise ValueError("Self transfer.")
            device(row.get("device_id"), a)
            dt = timestamp(row["timestamp"])
            formats.add(":" in str(row["timestamp"]).strip()[:3])
            events.append(dict(id=tx, a=a, b=b, amount=amount, dt=dt))
        except (ValueError, KeyError, OverflowError) as exc:
            raise ValueError(f"Transfer {index}: {exc}") from exc
    if len(formats) != 1:
        raise ValueError("Do not mix dated and time-only transfers.")
    events.sort(key=lambda e: e["dt"])
    pattern = "%H:%M" if formats == {True} else "%Y-%m-%d %H:%M"
    if any(e["dt"].second or e["dt"].microsecond for e in events):
        pattern += ":%S"
    for e in events:
        e["t"] = e["dt"].strftime(pattern)
    return events, accounts, devices, beneficiaries, labels
