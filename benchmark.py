"""Emit additional synthetic runs for benchmark.mjs. No production data."""
import json
from engine import analyze
from ingest import read_graph
from population import generate
from rings import discover


def run(seed):
    graph = generate(seed)
    events, _, devices, _, labels = read_graph(json.dumps(graph), limit=50000)
    rings = discover(events, devices)
    truth = [sorted(group) for group in graph["truth"]]
    totals = dict(remaining=0, top=0, first=0, found=0, injected=len(truth))
    rows = {r["tx_id"]:r for r in graph["transfers"]}
    found = set()
    for ring in rings:
        if ring["members"] not in truth:
            continue
        key = truth.index(ring["members"])
        if key in found:
            continue
        found.add(key)
        transfers = [rows[t] for t in ring["transactions"]]
        for r in transfers:
            if "beneficiary_id" in r:
                r["to_account"] = r.pop("beneficiary_id")[1:]
        case = analyze(json.dumps(dict(transfers=transfers)))
        trace = case["proportional"]
        totals["remaining"] += trace["left"]
        totals["first"] += trace["balances"].get(trace["events"][0]["b"],0)
        totals["top"] += sum(trace["balances"][id] for id in trace["ranking"][:3])
        totals["found"] += 1
    return dict(totals=totals, labels=labels, devices={k: sorted(v) for k,v in devices.items()},
                rings=rings, rows=[[e["id"],e["a"],e["b"],e["amount"]/100,e["t"]] for e in events])


if __name__ == "__main__":
    for seed in range(801, 805):
        print(json.dumps(run(seed)), flush=True)
