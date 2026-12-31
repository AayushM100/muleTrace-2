"""Ephemeral issuer for tests. No alternate identity path in the application."""
import time
import unittest
from unittest.mock import patch
from uuid import uuid4

import httpx
import jwt
from cryptography.hazmat.primitives.asymmetric.ed25519 import Ed25519PrivateKey

from backend import app

ISSUER = "https://auth.example.invalid"
PRIVATE = Ed25519PrivateKey.generate()


def authorization(owner, **overrides):
    now = int(time.time())
    claims = dict(sub=str(owner), iat=now, exp=now+300, iss=ISSUER, aud=ISSUER)
    token = jwt.encode({**claims, **overrides}, PRIVATE, algorithm="EdDSA", headers={"kid": "test"})
    return {"Authorization": "Bearer " + token}


class AuthTest(unittest.IsolatedAsyncioTestCase):
    def setUp(self):
        self.owner = uuid4()
        self.enterContext(patch("identity.ORIGIN", ISSUER))
        self.keys = self.enterContext(patch("identity.keys"))
        self.keys.get_signing_key.return_value.key = PRIVATE.public_key()


class SessionTests(AuthTest):
    async def test_anonymous_archive_is_closed(self):
        async with httpx.AsyncClient(transport=httpx.ASGITransport(app=app), base_url="http://test") as c:
            for path in ("", "/"+str(uuid4()), "/"+str(uuid4())+"/reports/1"):
                r = await c.get("/api/cases"+path)
                self.assertEqual(r.status_code, 401)
                self.assertIn("no-store", r.headers["cache-control"])
            self.assertEqual((await c.post("/api/cases", json={})).status_code, 401)
            self.assertEqual((await c.put("/api/cases/"+str(uuid4()), json={})).status_code, 401)

    async def test_investigation_gate(self):
        async with httpx.AsyncClient(transport=httpx.ASGITransport(app=app),base_url="http://test") as c:
            for method,path in (("GET","/rings"), ("GET","/review/population"), ("POST","/analyze"), ("POST","/review/combine")):
                self.assertEqual((await c.request(method,"/api"+path)).status_code,401)
            for path in ("/api/demo/cases","/api/demo/review/teams"):
                self.assertEqual((await c.get(path)).status_code,404)
            raw = "sender,receiver,amount,timeStamp,transaction_id\nA,B,100,10:00,t1"
            for path,headers in (("/api/demo/analyze",{}),("/api/analyze",authorization(self.owner))):
                self.assertEqual((await c.post(path,content=raw,headers=headers)).status_code,200)

    async def test_invalid_identity(self):
        async with httpx.AsyncClient(transport=httpx.ASGITransport(app=app), base_url="http://test") as c:
            for claims in [dict(exp=1), dict(aud="another app"), dict(iss="https://other.invalid"),
                           dict(sub=""), dict(iat=int(time.time())+3600)]:
                r = await c.get("/api/cases", headers=authorization(self.owner, **claims))
                self.assertEqual(r.status_code, 401)
            self.keys.get_signing_key.return_value.key = Ed25519PrivateKey.generate().public_key()
            r = await c.get("/api/cases", headers=authorization(self.owner))
            self.assertEqual(r.status_code, 401)
