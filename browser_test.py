"""Run the built frontend and the real API together on an ephemeral loopback port."""
import time
import socket
import subprocess
import threading

import uvicorn

with socket.socket() as sock:
    sock.bind(("127.0.0.1", 0))
    server = uvicorn.Server(uvicorn.Config("api:app", log_level="warning"))
    worker = threading.Thread(target=server.run, kwargs={"sockets": [sock]})
    worker.start()
    try:
        while worker.is_alive() and not server.started:
            time.sleep(0.05)
        subprocess.run(["node", "smoke.mjs", f"http://127.0.0.1:{sock.getsockname()[1]}"], check=True)
    finally:
        server.should_exit = True
        worker.join()
