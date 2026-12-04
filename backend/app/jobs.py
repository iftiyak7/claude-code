"""In-memory job queue: runs downloads in worker threads and deletes old files."""
import shutil
import threading
import time
import uuid
from concurrent.futures import ThreadPoolExecutor
from dataclasses import dataclass, field
from pathlib import Path

from . import downloader
from .config import settings


@dataclass
class Job:
    id: str
    url: str
    option: str
    client_ip: str
    state: str = "queued"  # queued | downloading | processing | done | error | cancelled
    percent: float = 0.0
    speed: float | None = None
    eta: int | None = None
    downloaded: int = 0
    total: int | None = None
    part: int = 1
    parts: int = 1
    filename: str | None = None
    filesize: int | None = None
    error: str | None = None
    created: float = field(default_factory=time.time)
    finished: float | None = None
    path: Path | None = None
    cancel_requested: bool = False
    _current_file: str | None = None

    @property
    def active(self) -> bool:
        return self.state in ("queued", "downloading", "processing")

    def public(self) -> dict:
        return {
            "id": self.id,
            "state": self.state,
            "percent": round(self.percent, 1),
            "speed": self.speed,
            "eta": self.eta,
            "downloaded": self.downloaded,
            "total": self.total,
            "part": self.part,
            "parts": self.parts,
            "filename": self.filename,
            "filesize": self.filesize,
            "error": self.error,
            "expires_in": self._expires_in(),
        }

    def _expires_in(self) -> int | None:
        if self.finished is None:
            return None
        return max(0, int(self.finished + settings.file_ttl_minutes * 60 - time.time()))


class JobManager:
    def __init__(self) -> None:
        self.jobs: dict[str, Job] = {}
        self._lock = threading.Lock()
        self._pool = ThreadPoolExecutor(max_workers=settings.max_concurrent_jobs, thread_name_prefix="dl")
        self._stop = threading.Event()
        self._janitor = threading.Thread(target=self._cleanup_loop, daemon=True, name="janitor")

    def start(self) -> None:
        settings.download_dir.mkdir(parents=True, exist_ok=True)
        # Files from a previous run have no job any more: remove them.
        for child in settings.download_dir.iterdir():
            shutil.rmtree(child, ignore_errors=True) if child.is_dir() else child.unlink(missing_ok=True)
        self._janitor.start()

    def shutdown(self) -> None:
        self._stop.set()
        with self._lock:
            for job in self.jobs.values():
                job.cancel_requested = True
        self._pool.shutdown(wait=False, cancel_futures=True)

    def active_count_for(self, ip: str) -> int:
        with self._lock:
            return sum(1 for j in self.jobs.values() if j.client_ip == ip and j.active)

    def get(self, job_id: str) -> Job | None:
        with self._lock:
            return self.jobs.get(job_id)

    def submit(self, url: str, option: str, client_ip: str) -> Job:
        job = Job(id=uuid.uuid4().hex, url=url, option=option, client_ip=client_ip)
        with self._lock:
            self.jobs[job.id] = job
        self._pool.submit(self._run, job)
        return job

    def cancel(self, job: Job) -> None:
        job.cancel_requested = True
        if job.state == "queued":
            job.state = "cancelled"
            job.finished = time.time()

    def _job_dir(self, job: Job) -> Path:
        return settings.download_dir / job.id

    def _run(self, job: Job) -> None:
        if job.cancel_requested:
            return
        job.state = "downloading"

        def on_ready(info: dict) -> None:
            job.parts = len(info.get("requested_formats") or []) or 1

        def on_progress(d: dict) -> None:
            fname = d.get("filename")
            if fname and job._current_file and fname != job._current_file and d.get("status") == "downloading":
                job.part = min(job.part + 1, job.parts)
            if fname:
                job._current_file = fname
            if d.get("status") == "downloading":
                job.state = "downloading"
                done = d.get("downloaded_bytes") or 0
                total = d.get("total_bytes") or d.get("total_bytes_estimate")
                job.downloaded, job.total = done, total
                job.speed, job.eta = d.get("speed"), d.get("eta")
                frac = (done / total) if total else 0.0
                job.percent = min(99.0, ((job.part - 1) + min(frac, 1.0)) / job.parts * 100)
            elif d.get("status") == "finished":
                job.percent = min(99.0, job.part / job.parts * 100)

        def on_stage(stage: str) -> None:
            job.state = stage
            job.speed = job.eta = None

        try:
            path = downloader.download(
                job.url, job.option, self._job_dir(job),
                on_progress=on_progress, on_stage=on_stage, on_ready=on_ready,
                is_cancelled=lambda: job.cancel_requested,
            )
            job.path = path
            job.filename = path.name
            job.filesize = path.stat().st_size
            job.percent = 100.0
            job.state = "done"
        except downloader.Cancelled:
            job.state = "cancelled"
            shutil.rmtree(self._job_dir(job), ignore_errors=True)
        except Exception as e:  # noqa: BLE001 - every failure must reach the visitor
            job.state = "error"
            job.error = downloader.friendly_error(e)
            shutil.rmtree(self._job_dir(job), ignore_errors=True)
        finally:
            job.speed = job.eta = None
            job.finished = time.time()

    def _cleanup_loop(self) -> None:
        while not self._stop.wait(30):
            self.cleanup()

    def cleanup(self) -> None:
        now = time.time()
        ttl = settings.file_ttl_minutes * 60
        with self._lock:
            expired = [j for j in self.jobs.values() if j.finished and now - j.finished > ttl]
            for j in expired:
                del self.jobs[j.id]
        for j in expired:
            shutil.rmtree(self._job_dir(j), ignore_errors=True)


manager = JobManager()
