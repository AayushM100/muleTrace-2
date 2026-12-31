from collections import defaultdict

from rings import discover
from ingest import read_graph
from intelligence import detect, evaluate


def trace(events, seed, openings, clean_first):
    clean = defaultdict(int, openings)
    disputed = defaultdict(int)
    trail = []
    for e in events:
        a, b, amount = e["a"], e["b"], e["amount"]
        if e is seed:
            moved = amount
            clean[a] = max(0, clean[a] - amount)
        else:
            available = max(0, amount - clean[a]) if clean_first is True else amount
            moved = min(disputed[a], available)
            if clean_first == "proportional" and disputed[a]:
                balance = max(amount, disputed[a] + clean[a])
                moved = (amount * disputed[a] + balance // 2) // balance
            disputed[a] -= moved
            clean[a] = max(0, clean[a] - (amount - moved))
        clean[b] += amount - moved
        disputed[b] += moved
        if moved:
            trail.append(dict(id=e["id"], a=a, b=b, t=e["t"], v=moved / 100,
                              original=amount / 100))
    cash = disputed.pop("ATM", 0)
    assert sum(disputed.values()) + cash == seed["amount"]
    ranking = sorted((k for k in disputed if disputed[k]), key=lambda k: (-disputed[k], k))
    return dict(events=trail, total=seed["amount"] / 100, cash=cash / 100,
                left=sum(disputed.values()) / 100, ranking=ranking,
                balances={k: disputed[k] / 100 for k in ranking})


def analyze(raw, transaction=None):
    events, openings, devices, beneficiaries, labels = read_graph(raw)
    seed = next((e for e in events if e["id"] == transaction), None) if transaction else events[0]
    if seed is None:
        raise ValueError("Reported transaction not found.")
    rings = discover(events, devices)
    scores = detect(events, openings, devices, beneficiaries, seed, rings)
    return dict(seed=seed["id"], scores=scores, rings=rings, evaluation=evaluate(scores, labels),
                devices={k: sorted(v) for k, v in devices.items()}, beneficiaries=beneficiaries,
                transfers=[dict(id=e["id"], a=e["a"], b=e["b"], t=e["t"],
                                amount=e["amount"] / 100) for e in events],
                disputed=trace(events, seed, openings, False),
                proportional=trace(events, seed, openings, "proportional"),
                other=trace(events, seed, openings, True))
