import csv
from pathlib import Path

from fastapi import FastAPI, HTTPException, Request
from fastapi.staticfiles import StaticFiles
from starlette.concurrency import run_in_threadpool

from engine import analyze

app = FastAPI(title="MuleTrace India · Synthetic investigations")


@app.get("/api/health")
def health():
    return {"status": "ok"}


@app.post("/api/analyze")
async def investigate(request: Request, transaction: str | None = None):
    data = bytearray()
    async for chunk in request.stream():
        if len(data) + len(chunk) > 1_000_000:
            raise HTTPException(413, "Limit files to 1 MB.")
        data.extend(chunk)
    try:
        return await run_in_threadpool(analyze, data.decode("utf-8-sig"), transaction)
    except (UnicodeError, KeyError, TypeError, csv.Error, RecursionError) as exc:
        raise HTTPException(422, "Check graph fields and UTF-8 encoding.") from exc
    except ValueError as exc:
        raise HTTPException(422, str(exc)) from exc


dist = Path(__file__).parent / "dist"
if dist.is_dir():
    app.mount("/", StaticFiles(directory=dist, html=True), name="frontend")
