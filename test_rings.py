import gzip
import json
import unittest

from engine import analyze
from ingest import read_graph
from population import FILE, generate, scan
from rings import discover
from test_engine import analyze_csv


class Discovery(unittest.TestCase):
    def test_population(self):
        graph = json.loads(gzip.decompress(FILE.read_bytes()))
        self.assertEqual(graph, generate())
        truth = graph.pop("truth")
        self.assertEqual(len(truth), 24)
        result = scan()
        self.assertEqual((result["transfers"], result["accounts"]), (30000, 2400))
        self.assertLess(len(json.dumps(result)), 250000)
        discovered = result["rings"]
        self.assertCountEqual([r["members"] for r in discovered], list(map(sorted, truth)))
        for row in graph["accounts"]:
            del row["label"]
        events, _, devices, _, _ = read_graph(json.dumps(graph), limit=50000)
        self.assertEqual(discover(events, devices),
                         [{k: v for k, v in r.items() if k != "graph"} for r in discovered])

    def test_extracts_replay_and_conserve(self):
        for ring in scan()["rings"]:
            case = analyze(json.dumps(ring["graph"]), ring["seed"])
            self.assertEqual(case["rings"][0]["members"], ring["members"])
            self.assertEqual([e["id"] for e in case["transfers"]], ring["transactions"])
            for policy in ("other", "disputed"):
                trace = case[policy]
                self.assertEqual(trace["cash"] + trace["left"], ring["amount"])
            for score in case["scores"]:
                if score["id"] in ring["members"]:
                    self.assertTrue(any("Coordinated" in r for r in score["reasons"]))

    def test_timing_and_value(self):
        for time, amount, count in [("10:10", 75, 1), ("10:11", 75, 0),
                                    ("10:10", 74, 0), ("10:00", 100, 0)]:
            result = analyze_csv("a,Z,Y,100,10:00", f"b,Y,X,{amount},{time}",
                                 "c,X,Z,80,10:20", seed="c")
            self.assertEqual(len(result["rings"]), count)

    def test_distinct_relays_and_seed_independence(self):
        rows = ["a,Z,J,100,09:00", "b,J,X,100,09:05",
                "c,Z,A,100,10:01", "d,Z,B,100,10:02", "e,Z,C,100,10:03",
                "f,A,X,98,10:07", "g,B,X,99,10:08", "h,C,X,90,10:09"]
        self.assertFalse(analyze_csv(*rows[:-1])["rings"])
        rings = analyze_csv(*rows)["rings"]
        self.assertEqual(rings[0]["members"], ["A", "B", "C", "X", "Z"])
        self.assertEqual(rings, analyze_csv(*rows, seed="h")["rings"])

    def test_demo_includes_return_relay(self):
        from test_engine import RAW
        ring, = analyze(RAW)["rings"]
        self.assertIn("RELAY", ring["members"])
        self.assertEqual(ring["seed"], "R01")
