"""URL validation (blocks requests to the server's own network) and simple per-IP rate limiting."""
import ipaddress
import socket
import threading
import time
from collections import defaultdict, deque
from urllib.parse import urlparse

from .config import settings

MAX_URL_LENGTH = 2048


class BadURL(ValueError):
    pass


def validate_url(url: str) -> str:
    url = (url or "").strip()
    if not url:
        raise BadURL("Please paste a link.")
    if len(url) > MAX_URL_LENGTH:
        raise BadURL("That link is too long.")
    if "://" not in url:
        url = "https://" + url
    parsed = urlparse(url)
    if parsed.scheme not in ("http", "https") or not parsed.hostname:
        raise BadURL("Only http/https links are supported.")
    if parsed.username or parsed.password:
        raise BadURL("Links with embedded credentials are not allowed.")
    if not settings.allow_private_hosts:
        _ensure_public_host(parsed.hostname)
    return url


def _ensure_public_host(host: str) -> None:
    try:
        infos = socket.getaddrinfo(host, None)
    except socket.gaierror:
        raise BadURL("Could not find that website. Check the link.")
    for info in infos:
        ip = ipaddress.ip_address(info[4][0])
        if not ip.is_global:
            raise BadURL("That address is not allowed.")


class RateLimiter:
    """Sliding-window counter per key. In-memory: fine for a single VPS process."""

    def __init__(self, limit: int, window_seconds: float):
        self.limit = limit
        self.window = window_seconds
        self._hits: dict[str, deque] = defaultdict(deque)
        self._lock = threading.Lock()

    def allow(self, key: str) -> bool:
        now = time.monotonic()
        with self._lock:
            hits = self._hits[key]
            while hits and now - hits[0] > self.window:
                hits.popleft()
            if len(hits) >= self.limit:
                return False
            hits.append(now)
            if len(self._hits) > 10000:  # keep memory bounded
                for k in [k for k, v in self._hits.items() if not v]:
                    del self._hits[k]
            return True
