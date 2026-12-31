import json
import unittest
from uuid import uuid4

from engine import analyze
from workspace import combine, population
from fastapi import HTTPException


class Review(unittest.TestCase):
    def test_proportional(self):
        result = analyze(open_graph())
        p = result["proportional"]
        self.assertEqual((p["cash"], p["left"]), (5000, 5000))
        for mode in ("other", "disputed", "proportional"):
            self.assertEqual(result[mode]["cash"] + result[mode]["left"], 10000)

    def test_combine(self):
        r = combine(["sender,receiver,amount,time\na,b,100,10:00", "account_id,label\na,0\nb,1",
                     "device_id,account_id\nphone,a", "reported_tx_id\nPAY-1"])
        self.assertEqual(r["reports"], ["PAY-1"])
        self.assertEqual(analyze(r["raw"])["devices"], {"phone":["a"]})
        with self.assertRaises(HTTPException):
            combine(["sender,receiver,amount,time\na,b,-1,10:00"])
        with self.assertRaises(HTTPException):
            combine(["sender,receiver,amount,time\na,b,1,10:00","tx_id\nmissing"])

    def test_population(self):
        p = population()
        self.assertEqual((len(p["rows"]),len(p["labels"])), (30000,2400))
        self.assertLess(len(json.dumps(p)), 3000000)
        self.assertTrue(all(40 <= r["priority"] <= 100 for r in p["rings"]))


def open_graph():
    from generate import generate
    g = generate()
    g["transfers"] = g["transfers"][-2:]
    return json.dumps(g)
