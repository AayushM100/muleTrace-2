"""Run the built frontend and the real API together on an ephemeral loopback port."""
import os
from uuid import uuid4
import time
import socket
import subprocess
import threading

import uvicorn

test_url = os.getenv("TEST_DATABASE_URL")
if test_url and all(os.getenv(k + n) for k in ("TEST_EMAIL", "TEST_PASSWORD") for n in ("1", "2")):
    os.environ["DATABASE_URL"] = test_url
    os.environ["MULETRACE_TEST_NAME"] = "Browser test " + uuid4().hex[:16]
    import storage
    storage.migrate()
else:
    test_url = None
    print("Skipping authenticated browser tests. Configure both test logins and TEST_DATABASE_URL.")

with socket.socket() as sock:
    sock.bind(("127.0.0.1", 0))
    server = uvicorn.Server(uvicorn.Config("backend:app", log_level="warning"))
    worker = threading.Thread(target=server.run, kwargs={"sockets": [sock]})
    worker.start()
    try:
        while worker.is_alive() and not server.started:
            time.sleep(0.05)
        subprocess.run(["node", "smoke.mjs", f"http://127.0.0.1:{sock.getsockname()[1]}"], check=True)
    finally:
        server.should_exit = True
        worker.join()
        if test_url:
            with storage.connect() as db:
                db.execute("DELETE FROM muletrace.review_boards WHERE body->>'name'=%s", (os.environ["MULETRACE_TEST_NAME"],))
                db.execute("DELETE FROM muletrace.cases WHERE name=%s", (os.environ["MULETRACE_TEST_NAME"],))
