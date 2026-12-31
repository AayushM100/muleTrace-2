import csv
import os
import re
from pathlib import Path

from fastapi import APIRouter, Depends, FastAPI, HTTPException, Request
from fastapi.staticfiles import StaticFiles
from starlette.concurrency import run_in_threadpool

import psycopg
from fastapi.responses import JSONResponse
from storage import router
from engine import analyze
from population import scan
from identity import investigator
from workspace import router as review, analysis

app = FastAPI(title="MuleTrace India · Synthetic investigations")


app.include_router(router)
app.include_router(review)


@app.middleware("http")
async def private_archive(request: Request, call_next):
    response = await call_next(request)
    if request.url.path.startswith(("/api/cases", "/api/review")):
        response.headers["Cache-Control"] = "private, no-store"
    return response


@app.exception_handler(psycopg.Error)
async def storage_failure(request, exc):
    return JSONResponse(status_code=503, content={"detail": "Case storage unavailable. Check the database connection and migration."})


@app.get("/api/health")
def health():
    revision = os.getenv("VERCEL_GIT_COMMIT_SHA", "")
    if re.fullmatch(r"[0-9a-f]{40}", revision):
        return {"status": "ok", "revision": revision[:12]}
    return {"status": "ok"}


tools = APIRouter()
tools.include_router(analysis)


@tools.get("/rings")
def population_rings():
    return scan()


@tools.post("/analyze")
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


# Only stateless synthetic tools have a public demo route.
app.include_router(tools, prefix="/api", dependencies=[Depends(investigator)])
app.include_router(tools, prefix="/api/demo")

dist = Path(__file__).parent / "dist"
if dist.is_dir():
    app.mount("/", StaticFiles(directory=dist, html=True), name="frontend")
