"""Reproducible FZ-2 population. All identifiers and transfers are fictional."""
import gzip
import json
import random
from datetime import datetime, timedelta
from functools import lru_cache
from pathlib import Path

from ingest import read_graph
from rings import discover

FILE = Path(__file__).parent / "public" / "fz2-30000.json.gz"


def generate(seed=702):
    rng = random.Random(seed)
    ids = [f"A{i:04}" for i in range(2400)]
    rng.shuffle(ids)
    customers, shops, employers = ids[:1950], ids[1950:2040], ids[2040:2060]
    pool = ids[2060:]
    phones = {a: f"D{i:04}" for i, a in enumerate(sorted(ids))}
    rings, rows = [], []
    start = datetime(2026, 1, 1, 7)

    def send(minute, a, b, amount):
        rows.append((minute, a, b, amount))

    # Shared household devices and legitimate group collections.
    for i in range(40):
        phones[customers[i]] = phones[customers[i + 40]]
        for j in range(8):
            send(600 + i * 60 + j, customers[100 + j], customers[i], 500)
        send(610 + i * 60, customers[i], shops[0], 4000)

    for i in range(24):
        count = rng.randint(8, 12) if i % 3 else 1
        hub, collector, *relays = [pool.pop() for _ in range(count + 2)]
        members = [hub, *relays, collector]
        rings.append(members)
        if i % 2:
            for a in relays:
                phones[a] = phones[hub]
        t = 1440 * (i + 1) + rng.randrange(600)
        amounts = [rng.randrange(5000, 20001) for _ in relays]
        send(t, customers[200 + i], hub, sum(amounts))
        for j, (a, value) in enumerate(zip(relays, amounts)):
            send(t + 1 + j // 2, hub, a, value)
            send(t + 8 + j // 2, a, collector, value * 95 // 100)
        total = sum(v * 95 // 100 for v in amounts)
        if count == 1 or i % 2:
            send(t + 14, collector, hub, total * 9 // 10)
            send(t + 16, hub, "ATM", total // 2)
        else:
            send(t + 15, collector, "ATM", total // 2)
        # Ordinary spend links otherwise separate groups to the same merchant.
        send(t + 120, hub, shops[0], 250)

    customers += pool
    for i, a in enumerate(customers):
        send(i % 240, employers[i % len(employers)], a, rng.randrange(15000, 90000))
    while len(rows) < 30000:
        a = rng.choice(customers)
        b = rng.choice(shops) if rng.random() < .85 else rng.choice(customers)
        if a != b:
            send(rng.randrange(300, 28 * 1440), a, b, rng.randrange(50, 2501))

    transfers = []
    balances = dict.fromkeys(ids, 0)
    openings = balances.copy()
    for n, (minute, a, b, amount) in enumerate(sorted(rows, key=lambda r: r[0])):
        balances[a] -= amount
        openings[a] = max(openings[a], -balances[a])
        row = dict(tx_id=f"T{n:05}", timestamp=(start + timedelta(minutes=minute)).isoformat(),
                   from_account=a, amount=amount)
        if b == "ATM":
            row["to_account"] = b
        else:
            balances[b] += amount
            row["beneficiary_id"] = "B" + b
        transfers.append(row)
    positives = {a for ring in rings for a in ring}
    return dict(accounts=[dict(account_id=a, opening_balance=openings[a], label=int(a in positives))
                          for a in sorted(ids)],
                devices=[dict(account_id=a, device_id=phones[a]) for a in sorted(ids)],
                beneficiaries=[dict(account_id=a, beneficiary_id="B" + a) for a in sorted(ids)],
                transfers=transfers, truth=rings)


if __name__ == "__main__":
    FILE.parent.mkdir(exist_ok=True)
    FILE.write_bytes(gzip.compress(json.dumps(generate(), separators=(",", ":")).encode(), mtime=0))


@lru_cache(maxsize=1)
def scan():
    raw = gzip.decompress(FILE.read_bytes()).decode()
    events, accounts, devices, _, _ = read_graph(raw, limit=50000)
    rings = discover(events, devices)
    graph = json.loads(raw)
    rows = {r["tx_id"]: r for r in graph["transfers"]}
    for ring in rings:
        transfers = [rows[t] for t in ring["transactions"]]
        ids = set(ring["members"]) | {transfers[0]["from_account"]}
        ring["graph"] = {key: [r for r in graph[key] if r["account_id"] in ids]
                         for key in ("accounts", "devices", "beneficiaries")}
        ring["graph"]["transfers"] = transfers
    return dict(accounts=len(accounts), transfers=len(events), rings=rings)
