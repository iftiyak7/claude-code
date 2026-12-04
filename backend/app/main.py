"""HTTP API + static frontend."""
import os
from contextlib import asynccontextmanager
from pathlib import Path

from fastapi import FastAPI, HTTPException, Request
from fastapi.responses import FileResponse, JSONResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, Field

from . import downloader
from .config import settings
from .jobs import manager
from .security import BadURL, RateLimiter, validate_url

FRONTEND_DIR = Path(os.getenv("FRONTEND_DIR", Path(__file__).resolve().parents[2] / "frontend"))

info_limiter = RateLimiter(settings.info_requests_per_minute, 60)
download_limiter = RateLimiter(settings.downloads_per_hour, 3600)


@asynccontextmanager
async def lifespan(_app: FastAPI):
    manager.start()
    yield
    manager.shutdown()


app = FastAPI(title="Social Media Downloader", lifespan=lifespan, docs_url=None, redoc_url=None)


class InfoRequest(BaseModel):
    url: str = Field(max_length=2048)


class DownloadRequest(BaseModel):
    url: str = Field(max_length=2048)
    option: str = Field(max_length=16)


def _ip(request: Request) -> str:
    return request.client.host if request.client else "unknown"


def _error(status: int, message: str) -> HTTPException:
    return HTTPException(status_code=status, detail=message)


@app.exception_handler(HTTPException)
async def http_error(_request: Request, exc: HTTPException):
    return JSONResponse({"error": exc.detail}, status_code=exc.status_code)


@app.get("/api/health")
def health():
    return {"ok": True}


@app.post("/api/info")
def info(body: InfoRequest, request: Request):
    if not info_limiter.allow(_ip(request)):
        raise _error(429, "Too many requests. Please wait a minute.")
    try:
        url = validate_url(body.url)
        return downloader.get_info(url)
    except (BadURL, downloader.FriendlyError) as e:
        raise _error(400, str(e))


@app.post("/api/download")
def start_download(body: DownloadRequest, request: Request):
    ip = _ip(request)
    if not downloader.OPTION_RE.match(body.option):
        raise _error(400, "Unknown quality option.")
    try:
        url = validate_url(body.url)
    except BadURL as e:
        raise _error(400, str(e))
    if manager.active_count_for(ip) >= settings.max_active_jobs_per_ip:
        raise _error(429, f"You already have {settings.max_active_jobs_per_ip} downloads running. Wait for one to finish.")
    if not download_limiter.allow(ip):
        raise _error(429, "Download limit reached. Please try again later.")
    job = manager.submit(url, body.option, ip)
    return job.public()


def _job_or_404(job_id: str):
    job = manager.get(job_id)
    if not job:
        raise _error(404, "This download has expired or does not exist.")
    return job


@app.get("/api/jobs/{job_id}")
def job_status(job_id: str):
    return _job_or_404(job_id).public()


@app.post("/api/jobs/{job_id}/cancel")
def job_cancel(job_id: str):
    job = _job_or_404(job_id)
    manager.cancel(job)
    return job.public()


@app.get("/api/jobs/{job_id}/file")
def job_file(job_id: str):
    job = _job_or_404(job_id)
    if job.state != "done" or not job.path or not job.path.is_file():
        raise _error(409, "The file is not ready.")
    return FileResponse(job.path, filename=job.filename, media_type="application/octet-stream")


if FRONTEND_DIR.is_dir():
    app.mount("/", StaticFiles(directory=FRONTEND_DIR, html=True), name="frontend")
