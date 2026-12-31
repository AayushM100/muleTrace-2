"""Opt in with a dedicated TEST_DATABASE_URL. Remove only cases created here."""
import asyncio
import os
import unittest
from pathlib import Path
from unittest.mock import patch
from uuid import uuid4

import httpx
import psycopg

import storage
from backend import app
from test_identity import AuthTest, authorization

RAW = Path("synthetic.json").read_text(encoding="utf8")
DRAFT = dict(name="Review · ₹", raw=RAW, seed="TX001", policy="disputed", notes="पहला")


class Offline(AuthTest):
    async def test_storage_offline(self):
        async with httpx.AsyncClient(transport=httpx.ASGITransport(app=app), base_url="http://test", headers=authorization(self.owner)) as c:
            with patch.object(storage, "URL", None):
                self.assertEqual((await c.get("/api/cases")).status_code, 503)
                self.assertEqual((await c.post("/api/demo/analyze", content=RAW)).status_code, 200)
            with patch.object(storage, "connect", side_effect=psycopg.Error("private connection info")):
                response = await c.get("/api/cases")
                self.assertEqual(response.status_code, 503)
                self.assertNotIn("private", response.text)


@unittest.skipUnless(os.getenv("TEST_DATABASE_URL"), "Set TEST_DATABASE_URL for real PostgreSQL tests")
class Persistence(AuthTest):
    @classmethod
    def setUpClass(cls):
        cls.patch = patch.object(storage, "URL", os.environ["TEST_DATABASE_URL"])
        cls.patch.start()
        cls.addClassCleanup(cls.patch.stop)
        storage.migrate()
        storage.migrate()

    async def asyncSetUp(self):
        self.client = httpx.AsyncClient(transport=httpx.ASGITransport(app=app), base_url="http://test", headers=authorization(self.owner))
        self.addAsyncCleanup(self.client.aclose)
        response = await self.client.post("/api/cases", json=DRAFT)
        self.assertEqual(response.status_code, 201, response.text)
        self.id = response.json()["id"]
        self.path = "/api/cases/" + self.id
        self.addCleanup(self.cleanup_case)

    def cleanup_case(self):
        with storage.connect() as db:
            db.execute("DELETE FROM muletrace.cases WHERE id=%s", (self.id,))

    async def test_review_roles(self):
        c = self.client
        root = "/api/review/teams"
        board = (await c.post(root, json=dict(action="create", name="test"))).json()
        team = board["id"]
        path = root + "/" + team
        other = uuid4()
        headers = authorization(other)
        try:
            self.assertEqual((await c.get(path, headers=headers)).status_code, 404)
            async def change(action, target="", value="", auth=None, code=200):
                r = await c.post(path, headers=auth, json=dict(action=action, name="Test",
                         revision=board["revision"], target=target, value=value))
                self.assertEqual(r.status_code, code, r.text[:140])
                if code == 200:
                    board.update(r.json())
            with storage.scoped(other) as db:
                self.assertIsNone(db.execute("SELECT * FROM muletrace.review_boards WHERE id=%s", (team,)).fetchone())
            await change("member", str(other), "Viewer")
            self.assertEqual((await c.get(path, headers=headers)).json()["log"], [])
            await change("mark", "X", "Needs action", headers, 403)
            await change("member", str(other), "Analyst")
            await change("dataset", "", RAW, headers)
            await change("case", "", "Evidence", headers)
            case = board["cases"][0]["id"]
            await change("note", case, "Note", headers)
            await change("status", case, "Closed", headers, 403)
            await change("rules", "", "[1,2,3,4,5,6,7,8,9,10]", headers, 403)
            await change("member", str(other), "Supervisor", headers, 403)
            await change("status", case, "Escalated")
            await change("rules", "", "[1,2,3,4,5,6,7,8,9,10]")
            self.assertEqual((await c.post(path, json=dict(action="mark"))).status_code, 409)
            await change("remove", str(other))
            self.assertEqual((await c.get(path, headers=headers)).status_code, 404)
            self.assertEqual(len(board["log"]), 9)
        finally:
            with storage.connect() as db:
                db.execute("DELETE FROM muletrace.review_boards WHERE id=%s", (team,))

    async def test_rows_and_restore(self):
        rows = (await self.client.get("/api/cases")).json()
        item = next(r for r in rows if r["id"] == self.id)
        self.assertEqual((item["accounts"], item["transfers"], item["remaining"]), (42, 73, 80000))
        case = (await self.client.get(self.path)).json()
        for k, v in DRAFT.items():
            self.assertEqual(case[k], v)
        with storage.connect() as db:
            account = db.execute("SELECT * FROM muletrace.accounts WHERE case_id=%s AND account_id='X'",
                                 (self.id,)).fetchone()
            self.assertEqual(account["remaining"], 33000)
            self.assertEqual(account["devices"], ["RING-2"])
            self.assertEqual(account["beneficiaries"], ["BEN-X"])
            row = db.execute("SELECT count(*) AS n FROM muletrace.transactions WHERE case_id=%s AND attributed>0",
                             (self.id,)).fetchone()
            self.assertEqual(row["n"], 9)

    async def test_report_history_and_conflicts(self):
        payload = dict(DRAFT, revision=1, seed="MIX", policy="other", notes="updated")
        replies = await asyncio.gather(*(self.client.put(self.path, json=payload) for _ in range(2)))
        self.assertEqual(sorted(r.status_code for r in replies), [200, 409])
        old = (await self.client.get(self.path+"/reports/1")).json()["body"]
        new = (await self.client.get(self.path+"/reports/2")).json()["body"]
        self.assertIn("₹69,000", old)
        self.assertIn("पहला", old)
        self.assertIn("₹8,000", new)
        self.assertIn("updated", new)
        self.assertNotIn("updated", old)
        self.assertEqual((await self.client.get(self.path+"/reports/3")).status_code, 404)

    async def test_invalid_inputs(self):
        for change in [dict(name="  "), dict(seed="missing"), dict(raw="broken"), dict(policy="invalid")]:
            response = await self.client.post("/api/cases", json={**DRAFT, **change})
            self.assertEqual(response.status_code, 422)
        self.assertEqual((await self.client.get("/api/cases/"+str(uuid4()))).status_code, 404)
        changed = dict(DRAFT, raw=Path("demo.csv").read_text(), revision=1)
        self.assertEqual((await self.client.put(self.path, json=changed)).status_code, 409)

    async def test_partial_update_rolls_back(self):
        with patch.object(storage, "render_report", side_effect=psycopg.Error("simulated failure")):
            response = await self.client.put(self.path, json=dict(DRAFT, revision=1, seed="MIX"))
            self.assertEqual(response.status_code, 503)
        case = (await self.client.get(self.path)).json()
        self.assertEqual((case["revision"], case["seed"]), (1, "TX001"))
        await self.test_rows_and_restore()

    async def test_two_investigators(self):
        other = uuid4()
        headers = authorization(other)
        self.assertEqual((await self.client.get("/api/cases", headers=headers)).json(), [])
        for path in (self.path, self.path + "/reports/1"):
            self.assertEqual((await self.client.get(path, headers=headers)).status_code, 404)
        r = await self.client.put(self.path, headers=headers, json=dict(DRAFT, revision=1))
        self.assertEqual(r.status_code, 404)
        r = await self.client.post("/api/cases", headers=headers, json=dict(DRAFT, owner_id=str(self.owner)))
        self.assertEqual(r.status_code, 422)
        self.assertEqual((await self.client.get(self.path)).json()["revision"], 1)
        with storage.scoped(other) as db:
            for table in ["cases", "reports", "accounts", "transactions"]:
                self.assertEqual(db.execute(f"SELECT count(*) AS n FROM muletrace.{table}").fetchone()["n"], 0)
        with storage.scoped(self.owner) as db:
            self.assertEqual(db.execute("SELECT count(*) AS n FROM muletrace.reports").fetchone()["n"], 1)

    async def test_legacy_case_remains_private(self):
        with storage.connect() as db:
            db.execute("UPDATE muletrace.cases SET owner_id=NULL WHERE id=%s", (self.id,))
        self.assertEqual((await self.client.get(self.path)).status_code, 404)
        self.assertEqual((await self.client.get(self.path+"/reports/1")).status_code, 404)
