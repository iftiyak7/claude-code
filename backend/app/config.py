"""All settings come from environment variables so the VPS can be tuned without code changes."""
import os
from dataclasses import dataclass, field
from pathlib import Path


def _bool(name: str, default: bool) -> bool:
    val = os.getenv(name)
    if val is None:
        return default
    return val.strip().lower() in {"1", "true", "yes", "on"}


def _int(name: str, default: int) -> int:
    try:
        return int(os.getenv(name, default))
    except ValueError:
        return default


@dataclass
class Settings:
    download_dir: Path = field(default_factory=lambda: Path(os.getenv("DOWNLOAD_DIR", "/data/downloads")))
    # How long a finished file stays on the server before auto-delete.
    file_ttl_minutes: int = field(default_factory=lambda: _int("FILE_TTL_MINUTES", 30))
    # Downloads running at the same time on the whole server.
    max_concurrent_jobs: int = field(default_factory=lambda: _int("MAX_CONCURRENT_JOBS", 4))
    # Per-visitor limits.
    max_active_jobs_per_ip: int = field(default_factory=lambda: _int("MAX_ACTIVE_JOBS_PER_IP", 3))
    info_requests_per_minute: int = field(default_factory=lambda: _int("INFO_REQUESTS_PER_MINUTE", 30))
    downloads_per_hour: int = field(default_factory=lambda: _int("DOWNLOADS_PER_HOUR", 30))
    # Safety limits for the server's disk.
    max_filesize_mb: int = field(default_factory=lambda: _int("MAX_FILESIZE_MB", 4096))
    max_duration_minutes: int = field(default_factory=lambda: _int("MAX_DURATION_MINUTES", 240))
    # Speed: parallel fragment downloads (DASH/HLS) inside yt-dlp.
    concurrent_fragments: int = field(default_factory=lambda: _int("CONCURRENT_FRAGMENTS", 8))
    # aria2c is faster for single big files but reports no live progress.
    use_aria2c: bool = field(default_factory=lambda: _bool("USE_ARIA2C", False))
    # Netscape cookies.txt, needed for private posts and for Instagram/Facebook
    # when they ask datacenter IPs to log in.
    cookies_file: str = field(default_factory=lambda: os.getenv("COOKIES_FILE", ""))
    # Off by default: the generic extractor fetches arbitrary pages (SSRF risk).
    allow_generic: bool = field(default_factory=lambda: _bool("ALLOW_GENERIC", False))
    # Only for local testing: allow URLs pointing at private/loopback addresses.
    allow_private_hosts: bool = field(default_factory=lambda: _bool("ALLOW_PRIVATE_HOSTS", False))
    proxy: str = field(default_factory=lambda: os.getenv("YTDLP_PROXY", ""))


settings = Settings()
