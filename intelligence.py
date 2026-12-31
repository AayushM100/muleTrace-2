"""Review heuristics over the whole observation window, independent of labels."""
from collections import defaultdict, deque
from datetime import timedelta

import networkx as nx


def temporal_cycles(graph, events):
    """Find time-ordered returns inside strongly connected transfer components."""
    cycles = {}
    components = {}
    for group in nx.strongly_connected_components(graph):
        if len(group) > 1:
            components.update(dict.fromkeys(group, group))
    for origin, group in components.items():
        # Earliest arrivals and latest departures retain alternate branches
        # even when multiple paths converge on one collector.
        previous, onward = {}, {}
        for i, e in enumerate(events):
            a, b = e["a"], e["b"]
            if b in group and b != origin and (a == origin or a in previous):
                previous.setdefault(b, (i, a))
        for i in reversed(range(len(events))):
            a, b = events[i]["a"], events[i]["b"]
            if a in group and a != origin and (b == origin or b in onward):
                onward.setdefault(a, (i, b))
        for node, (arrival, _) in previous.items():
            if node in cycles or node not in onward or arrival >= onward[node][0]:
                continue
            path = [node]
            while path[-1] != origin:
                path.append(previous[path[-1]][1])
            path.reverse()
            while path[-1] != origin:
                path.append(onward[path[-1]][1])
            witness = " → ".join(path)
            for member in path:
                cycles.setdefault(member, witness)
    return cycles


def detect(events, openings, devices, beneficiaries, seed, rings=()):
    graph = nx.MultiDiGraph()
    graph.add_nodes_from(openings)
    receipts = defaultdict(deque)
    received, fast = defaultdict(int), defaultdict(int)
    for e in events:
        a, b, amount = e["a"], e["b"], e["amount"]
        graph.add_node(a)
        if b != "ATM":
            graph.add_edge(a, b, key=e["id"], **e)
            receipts[b].append([e["dt"], amount])
            received[b] += amount
        # Match each rupee once against earlier credits in FIFO order.
        while amount and receipts[a]:
            lot = receipts[a][0]
            used = min(amount, lot[1])
            if e["dt"] - lot[0] <= timedelta(minutes=10):
                fast[a] += used
            amount -= used
            lot[1] -= used
            if not lot[1]:
                receipts[a].popleft()

    cycles = temporal_cycles(graph, events)
    links = graph.to_undirected()
    shared = defaultdict(list)
    for device, owners in devices.items():
        for owner in owners:
            links.add_edge(owner, ("device", device))
            if len(owners) >= 2:
                shared[owner].append(device)
    for ref, owner in beneficiaries.items():
        links.add_edge(owner, ("beneficiary", ref))
    clusters = {node: i for i, group in enumerate(nx.connected_components(links), 1)
                for node in group if isinstance(node, str)}
    coordinated = {a for ring in rings for a in ring["members"]}
    scores = {}
    for node, cluster in clusters.items():
        evidence = []

        def add(points, reason):
            evidence.append((points, f"+{points} · {reason}"))

        if node == seed["b"]:
            add(20, "Direct recipient of the reported transfer")
        if fast[node] * 5 > received[node] * 4:
            add(35, f"{fast[node] / received[node]:.1%} of receipts forwarded within 10 minutes")
        if node in graph:
            for side, peers in (("in", graph.pred[node]), ("out", graph.succ[node])):
                if len(peers) >= 8:
                    add(20, f"Fan-{side} · {len(peers)} distinct counterparties")
        if node in coordinated:
            add(30, "Coordinated flow · rapid return or converging relays")
        if node in cycles:
            add(35, "Time-ordered return · " + cycles[node])
        if shared[node]:
            add(25, "Shared device · " + ", ".join(sorted(shared[node])))
        score = min(100, sum(n for n, _ in evidence))
        band = "High" if score >= 80 else "Elevated" if score >= 60 else "Review" if score >= 30 else "Low"
        scores[node] = dict(id=node, cluster=cluster, score=score, band=band,
                            reasons=[reason for _, reason in evidence])
    return sorted(scores.values(), key=lambda a: (-a["score"], a["id"]))


def evaluate(scores, labels):
    if not labels:
        return None
    counts = dict(tp=0, fp=0, tn=0, fn=0)
    for a in scores:
        if a["id"] in labels:
            predicted = a["score"] >= 30
            correct = predicted == labels[a["id"]]
            counts[("t" if correct else "f") + ("p" if predicted else "n")] += 1
    tp = counts["tp"]
    for name, errors in (("precision", counts["fp"]), ("recall", counts["fn"])):
        counts[name] = tp / (tp + errors) if tp + errors else None
    return counts
