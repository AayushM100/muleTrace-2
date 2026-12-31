import json
import unittest
from unittest.mock import patch
from pathlib import Path

import httpx

from backend import app
from engine import analyze
from generate import generate

RAW = Path("synthetic.json").read_text(encoding="utf8")
HEADER = "Transaction ID,Sender,Receiver,Amount,Timestamp\n"


def analyze_csv(*rows, seed=None):
    return analyze(HEADER + "\n".join(rows), seed)


def lookup(result, node):
    return next(a for a in result["scores"] if a["id"] == node)


class Investigation(unittest.TestCase):
    def setUp(self):
        self.result = analyze(RAW)

    def test_fixture_is_reproducible(self):
        self.assertEqual(json.loads(RAW), generate())
        self.assertEqual(len(self.result["scores"]), 42)
        self.assertEqual(len(self.result["transfers"]), 73)

    def test_demo_and_csv_agree(self):
        r = self.result["disputed"]
        self.assertEqual(r, analyze(Path("demo.csv").read_text())["disputed"])
        self.assertEqual(r["ranking"], list("XDEABC"))
        self.assertEqual(r["left"], 80000)
        self.assertEqual(sum(r["balances"][a] for a in r["ranking"][:3]), 69000)
        self.assertEqual(r["cash"], 20000)
        self.assertEqual(r["events"][-1]["t"], "10:26")
        self.assertEqual(lookup(self.result, "X")["band"], "Low")
        self.assertEqual(lookup(self.result, "A")["band"], "High")

    def test_conservation_all_complaints_and_policies(self):
        for event in self.result["transfers"]:
            result = analyze(RAW, event["id"])
            for key in ("disputed", "other"):
                r = result[key]
                self.assertEqual(r["events"][0]["id"], event["id"])
                self.assertEqual(sum(r["balances"].values()) + r["cash"], event["amount"])
                self.assertTrue(all(0 < e["v"] <= e["original"] for e in r["events"]))

    def test_mixed_funds(self):
        r = analyze(RAW, "MIX")
        self.assertEqual(r["disputed"]["left"], 2000)
        self.assertEqual(r["other"]["left"], 8000)
        self.assertEqual(r["other"]["events"][-1]["v"], 2000)

    def test_return_and_fan(self):
        r = analyze(RAW, "R01")
        self.assertEqual(r["disputed"]["balances"]["HUB"], 42000)
        self.assertEqual(r["disputed"]["left"], 50000)
        for node, pattern in (("HUB", "Fan-out"), ("POOL", "Fan-in")):
            self.assertIn(pattern, str(lookup(r, node)["reasons"]))
        for i in range(8):
            self.assertIn("Time-ordered", str(lookup(r, f"F{i}")["reasons"]))

    def test_control_cases_and_counts(self):
        for node in ("TRIP", "STAFF", "SHOP"):
            self.assertEqual(lookup(self.result, node)["band"], "Low")
        metrics = self.result["evaluation"]
        self.assertEqual([metrics[k] for k in ("tp", "fp", "tn", "fn")], [14, 0, 25, 3])

    def test_no_label_leakage(self):
        graph = generate()
        for a in graph["accounts"]:
            a["label"] ^= 1
        for e in graph["transfers"]:
            e.pop("scenario")
        modified = analyze(json.dumps(graph))
        self.assertNotEqual(modified.pop("evaluation"), self.result.pop("evaluation"))
        self.assertEqual(modified, self.result)

    def test_strict_threshold_and_time_boundary(self):
        for amount, time, expected in ((80, "10:10", 20), (81, "10:10", 55), (81, "10:11", 20)):
            r = analyze_csv("1,V,A,100,10:00", f"2,A,B,{amount},{time}")
            self.assertEqual(lookup(r, "A")["score"], expected)

    def test_temporal_constraint(self):
        r = analyze_csv("1,A,B,100,10:03", "2,B,C,100,10:02",
                        "3,C,A,100,10:01", seed="1")
        self.assertEqual(len(r["disputed"]["events"]), 1)
        self.assertNotIn("Time-ordered", str(r["scores"]))

    def test_same_time_input_order_and_decimal(self):
        r = analyze_csv("1,A,B,0.30,10:00", "2,B,C,0.10,10:00",
                        "3,B,ATM,1,10:00")["disputed"]
        self.assertEqual(r["cash"], .2)
        self.assertEqual(r["balances"], {"C": .1})

    def test_device_links_and_beneficiaries(self):
        r = analyze(json.dumps({"transfers": [
            dict(tx_id="1", from_account="A", beneficiary_id="pay", amount=30, timestamp="10:00"),
            dict(tx_id="2", from_account="C", to_account="D", amount=50, timestamp="10:01")],
            "beneficiaries": [dict(beneficiary_id="pay", account_id="B")],
            "devices": [dict(device_id="d", account_id=a) for a in "AC"]}))
        self.assertEqual(lookup(r, "A")["score"], 25)
        self.assertEqual(lookup(r, "B")["cluster"], lookup(r, "D")["cluster"])
        self.assertEqual(r["disputed"]["balances"], {"B": 30})

    def test_canonical_columns_timezone_and_missing_device(self):
        r = analyze("tx_id,timestamp,from_account,to_account,amount,device_id,channel,is_mule_ground_truth,scenario\n"
                    "1,2026-12-30T10:30:00+05:30,A,ATM_EXIT,100,UNKNOWN,ATM,1,ring\n"
                    "2,2026-12-30T04:59:00Z,V,A,100,UNKNOWN,UPI,0,other")
        self.assertEqual(r["seed"], "2")
        self.assertEqual(r["disputed"]["cash"], 100)
        self.assertFalse(r["devices"])
        self.assertIsNone(r["evaluation"])


class API(unittest.IsolatedAsyncioTestCase):
    async def test_deployed_revision(self):
        async with httpx.AsyncClient(transport=httpx.ASGITransport(app=app), base_url="http://local") as c:
            for value in ("", "unexpected", "abcdef0123456789" * 2 + "12345678"):
                with patch.dict("os.environ", VERCEL_GIT_COMMIT_SHA=value):
                    result = (await c.get("/api/health")).json()
                expected = {"status": "ok"}
                if len(value) == 40:
                    expected["revision"] = value[:12]
                self.assertEqual(result, expected)

    async def test_api(self):
        async with httpx.AsyncClient(transport=httpx.ASGITransport(app=app), base_url="http://local") as c:
            self.assertEqual((await c.get("/api/health")).status_code, 200)
            response = await c.post("/api/demo/analyze?transaction=R01", content=RAW)
            self.assertEqual(response.json()["disputed"]["left"], 50000)
            response = await c.post("/api/demo/analyze?transaction=absent", content=RAW)
            self.assertEqual(response.status_code, 422)
            for raw in ("", "{", '{"transfers":[{}]}', b"\xff", HEADER+"1,A,B,0,10:00",
                        HEADER+"1,A,B,1,25:00", HEADER+"1,A,B,1,10:00\n1,B,A,1,10:01",
                        HEADER+"1,A,B,0.001,10:01", HEADER+"1,,B,1,10:00",
                        RAW.replace("BEN-A", "BAD", 1)):
                self.assertEqual((await c.post("/api/demo/analyze", content=raw)).status_code, 422)
            self.assertEqual((await c.post("/api/demo/analyze", content="x"*1000001)).status_code, 413)
