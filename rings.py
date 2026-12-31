"""Seed-independent, time-ordered motif detection over normalized events."""
from collections import defaultdict, deque
from datetime import timedelta

HOP = timedelta(minutes=10)
WINDOW = timedelta(minutes=30)


def discover(events, devices):
    # A relay must forward most of its latest credit in one comparable debit.
    # Consume that credit once. Index paths by both endpoints, never by label.
    latest, paths, channels = {}, defaultdict(deque), defaultdict(list)
    hits = []

    def record(kind, legs):
        ordered = sorted(legs)
        members = {events[i][k] for i in ordered for k in ("a", "b")}
        hits.append((ordered[0], ordered[-1], kind, members))

    for i, e in enumerate(events):
        a, b, now = e["a"], e["b"], e["dt"]
        credit = latest.pop(a, None)
        if b == "ATM":
            continue
        returning = paths.get((b, a))
        if returning:
            while returning and now - events[returning[0][0]]["dt"] > WINDOW:
                returning.popleft()
            for first, second in reversed(returning):
                prior = events[second]
                if now - prior["dt"] > HOP:
                    break
                if prior["dt"] < now and prior["amount"] * 3 <= e["amount"] * 4 <= prior["amount"] * 5:
                    record("Rapid circular flow", [first, second, i])
                    returning.clear()
                    break
        if credit is not None:
            incoming = events[credit]
            origin = incoming["a"]
            if (origin != b and incoming["dt"] < now <= incoming["dt"] + HOP
                    and incoming["amount"] * 3 <= e["amount"] * 4 <= incoming["amount"] * 5):
                paths[origin, b].append((credit, i))
                channels[origin, b].append((credit, i))
        latest[b] = i

    for (origin, collector), legs in channels.items():
        # Slide past isolated earlier traffic. Once a burst qualifies, keep
        # every relay in that episode without emitting overlapping subsets.
        legs.sort()
        left = 0
        while left + 2 < len(legs):
            deadline = events[legs[left][0]]["dt"] + WINDOW
            batch, peers = [], set()
            right = left
            while right < len(legs) and events[legs[right][1]]["dt"] <= deadline:
                first, second = legs[right]
                peers.add(events[first]["b"])
                batch.extend((first, second))
                right += 1
            if len(peers) < 3:
                left += 1
                continue
            # Include a subsequent two-hop return from the collector.
            for first, second in channels.get((collector, origin), ()):
                if (events[max(batch)]["dt"] < events[first]["dt"]
                        and events[second]["dt"] <= deadline):
                    batch.extend((first, second))
                    break
            record("Split and reconverge", batch)
            left = right

    findings = []
    for first, last, kind, members in sorted(hits, key=lambda h: h[:3]):
        start = events[first]
        before = start["dt"] - HOP
        for i in range(first - 1, -1, -1):
            if events[i]["dt"] < before:
                break
            if events[i]["b"] == start["a"] and events[i]["a"] not in members:
                first = i
                break
        end = events[last]["dt"] + HOP
        indices = [first]
        for i in range(first + 1, len(events)):
            e = events[i]
            if e["dt"] > end:
                break
            if e["a"] in members and (e["b"] in members or e["b"] == "ATM"):
                indices.append(i)
        shared = sorted(d for d, owners in devices.items() if len(owners & members) >= 2)
        seed = events[first]
        minutes = (events[indices[-1]]["dt"] - seed["dt"]).total_seconds() / 60
        cash = sum(events[i]["amount"] for i in indices if events[i]["b"] == "ATM")
        priority = 40 + min(25, len(members) * 2) + 15 * bool(shared) + 10 * bool(cash) + 10 * (minutes <= 20)
        findings.append(dict(kind=kind, members=sorted(members), shared=shared,
                             priority=priority, minutes=round(minutes, 2), cash=cash / 100,
                             seed=seed["id"], amount=seed["amount"] / 100,
                             start=seed["t"], end=events[indices[-1]]["t"],
                             transactions=[events[i]["id"] for i in indices]))
    return sorted(findings, key=lambda f: (-len(f["members"]), -f["amount"], f["seed"]))
