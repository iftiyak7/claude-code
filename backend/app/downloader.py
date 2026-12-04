"""Thin wrapper around yt-dlp: read a link's info and download one chosen quality."""
import re
import shutil
import tempfile
import threading
from pathlib import Path
from typing import Any, Callable

import yt_dlp
from yt_dlp.postprocessor.common import PostProcessor
from yt_dlp.utils import DownloadError

from .config import settings

PLATFORM_NAMES = {
    "youtube": "YouTube",
    "youtubetab": "YouTube",
    "facebook": "Facebook",
    "facebookreel": "Facebook",
    "instagram": "Instagram",
    "instagramstory": "Instagram",
    "tiktok": "TikTok",
    "twitter": "X / Twitter",
    "reddit": "Reddit",
    "vimeo": "Vimeo",
    "dailymotion": "Dailymotion",
    "pinterest": "Pinterest",
    "threads": "Threads",
    "likee": "Likee",
    "snapchatspotlight": "Snapchat",
    "twitch": "Twitch",
    "linkedin": "LinkedIn",
}

RESOLUTION_NOTES = {4320: "8K", 2160: "4K", 1440: "2K", 1080: "Full HD", 720: "HD"}

# Choices the browser may send back. Anything else is rejected.
OPTION_RE = re.compile(r"^(best|v\d{3,4}|audio_mp3|audio_m4a)$")


class FriendlyError(Exception):
    """An error whose message is safe and useful to show to the visitor."""


_cookie_lock = threading.Lock()
_cookie_state: dict[str, Any] = {"mtime": None, "path": None}


def _cookie_path() -> str | None:
    """yt-dlp rewrites its cookie file, so work on a private copy of the admin's file."""
    src = Path(settings.cookies_file) if settings.cookies_file else None
    if not src or not src.is_file():
        return None
    with _cookie_lock:
        mtime = src.stat().st_mtime
        if _cookie_state["mtime"] != mtime:
            dst = Path(tempfile.gettempdir()) / "ytdlp-cookies.txt"
            shutil.copyfile(src, dst)
            dst.chmod(0o600)
            _cookie_state.update(mtime=mtime, path=str(dst))
        return _cookie_state["path"]


def _base_opts() -> dict[str, Any]:
    opts: dict[str, Any] = {
        "quiet": True,
        "no_warnings": True,
        "noprogress": True,
        "noplaylist": True,
        "socket_timeout": 20,
        "retries": 5,
        "fragment_retries": 10,
        "extractor_retries": 3,
        "allowed_extractors": ["default"] if settings.allow_generic else ["default", "-generic"],
    }
    cookie = _cookie_path()
    if cookie:
        opts["cookiefile"] = cookie
    if settings.proxy:
        opts["proxy"] = settings.proxy
    return opts


def friendly_error(exc: Exception) -> str:
    msg = str(exc)
    low = msg.lower()
    if "unsupported url" in low or "no suitable extractor" in low:
        return "This website or link type is not supported."
    if "drm" in low:
        return "This video is DRM-protected and cannot be downloaded."
    if "requested format is not available" in low:
        return "That quality is not available for this video. Pick another one."
    if any(k in low for k in ("private", "login", "log in", "sign in", "cookies", "authentication")):
        return "This content needs a login (private, age-restricted or the site asked the server to sign in)."
    if "not available" in low or "unavailable" in low or "removed" in low or "404" in low:
        return "This video is unavailable or has been removed."
    if "429" in low or ("rate" in low and "limit" in low):
        return "The site is rate-limiting the server. Please try again in a few minutes."
    if "geo" in low or "country" in low:
        return "This video is not available in the server's country."
    if isinstance(exc, FriendlyError):
        return msg
    return "Could not process this link. Check it and try again."


def platform_name(info: dict) -> str:
    key = (info.get("extractor_key") or info.get("extractor") or "").lower()
    return PLATFORM_NAMES.get(key, info.get("extractor_key") or "Website")


def _first_entry(info: dict) -> tuple[dict, int]:
    """Playlists / carousels: use the first item, report how many there are."""
    if info.get("_type") in ("playlist", "multi_video") and info.get("entries"):
        entries = [e for e in info["entries"] if e]
        if entries:
            return entries[0], len(entries)
    return info, 1


def _size(f: dict) -> int | None:
    return f.get("filesize") or f.get("filesize_approx")


def build_options(info: dict) -> list[dict]:
    formats = info.get("formats") or []
    videos = [f for f in formats if f.get("vcodec") not in (None, "none") and f.get("height")]
    audios = [f for f in formats if f.get("vcodec") == "none" and f.get("acodec") not in (None, "none")]
    best_audio = max(audios, key=lambda f: f.get("abr") or f.get("tbr") or 0, default=None)

    options: list[dict] = []
    heights = sorted({f["height"] for f in videos}, reverse=True)
    for h in heights:
        at_h = [f for f in videos if f["height"] == h]
        best = max(at_h, key=lambda f: f.get("tbr") or 0)
        size = _size(best)
        if size and best.get("acodec") in (None, "none") and best_audio and _size(best_audio):
            size += _size(best_audio)
        fps = best.get("fps")
        options.append({
            "id": f"v{h}",
            "kind": "video",
            "label": f"{h}p" + (f"{round(fps)}" if fps and fps > 30 else ""),
            "note": RESOLUTION_NOTES.get(h, ""),
            "size": size,
        })
    if not options and formats:
        # The site gives no resolution info: offer its best single format.
        options.append({"id": "best", "kind": "video", "label": "Best quality", "note": "", "size": None})

    if audios or formats:
        options.append({"id": "audio_mp3", "kind": "audio", "label": "MP3", "note": "320 kbps", "size": None})
        options.append({"id": "audio_m4a", "kind": "audio", "label": "M4A", "note": "Original audio", "size": None})
    return options


def get_info(url: str) -> dict:
    try:
        with yt_dlp.YoutubeDL({**_base_opts(), "skip_download": True}) as ydl:
            raw = ydl.extract_info(url, download=False)
    except DownloadError as e:
        raise FriendlyError(friendly_error(e)) from e
    if not raw:
        raise FriendlyError("Nothing downloadable was found at this link.")
    info, count = _first_entry(raw)
    duration = info.get("duration")
    if duration and duration > settings.max_duration_minutes * 60:
        raise FriendlyError(f"Videos longer than {settings.max_duration_minutes} minutes are not allowed on this server.")
    if info.get("is_live"):
        raise FriendlyError("Live streams cannot be downloaded while they are live.")
    options = build_options(info)
    if not options:
        raise FriendlyError("No downloadable video was found at this link.")
    return {
        "title": info.get("title") or "Untitled",
        "thumbnail": info.get("thumbnail"),
        "duration": duration,
        "uploader": info.get("uploader") or info.get("channel"),
        "platform": platform_name(info),
        "items_in_post": count,
        "options": options,
    }


def _format_for(option: str) -> dict[str, Any]:
    if option == "audio_mp3":
        return {
            "format": "bestaudio/best",
            "postprocessors": [
                {"key": "FFmpegExtractAudio", "preferredcodec": "mp3", "preferredquality": "320"},
                {"key": "FFmpegMetadata"},
            ],
        }
    if option == "audio_m4a":
        return {
            "format": "bestaudio[ext=m4a]/bestaudio/best",
            "postprocessors": [
                {"key": "FFmpegExtractAudio", "preferredcodec": "m4a"},
                {"key": "FFmpegMetadata"},
            ],
        }
    if option == "best":
        selector = "bestvideo*+bestaudio/best"
    else:
        h = int(option[1:])
        selector = f"bestvideo[height<={h}]+bestaudio/best[height<={h}]/best"
    return {
        "format": selector,
        # Highest resolution first; at equal resolution prefer H.264/AAC, which play everywhere.
        "format_sort": ["res", "fps", "vcodec:h264", "acodec:m4a"],
        "merge_output_format": "mp4",
    }


class Cancelled(Exception):
    pass


class _BeforeDownload(PostProcessor):
    """Runs once the formats are chosen, before any bytes are downloaded."""

    def __init__(self, on_ready: Callable[[dict], None]):
        super().__init__()
        self._on_ready = on_ready

    def run(self, info):
        duration = info.get("duration")
        if duration and duration > settings.max_duration_minutes * 60:
            raise FriendlyError(f"Videos longer than {settings.max_duration_minutes} minutes are not allowed on this server.")
        self._on_ready(info)
        return [], info


def download(
    url: str,
    option: str,
    out_dir: Path,
    on_progress: Callable[[dict], None],
    on_stage: Callable[[str], None],
    on_ready: Callable[[dict], None],
    is_cancelled: Callable[[], bool],
) -> Path:
    if not OPTION_RE.match(option):
        raise FriendlyError("Unknown quality option.")
    out_dir.mkdir(parents=True, exist_ok=True)

    def progress_hook(d: dict) -> None:
        if is_cancelled():
            raise Cancelled()
        on_progress(d)

    def pp_hook(d: dict) -> None:
        if is_cancelled():
            raise Cancelled()
        if d.get("status") == "started":
            on_stage("processing")

    opts = {
        **_base_opts(),
        **_format_for(option),
        "outtmpl": str(out_dir / "%(title).100B [%(id)s].%(ext)s"),
        "windowsfilenames": True,
        "playlist_items": "1",
        "progress_hooks": [progress_hook],
        "postprocessor_hooks": [pp_hook],
        "max_filesize": settings.max_filesize_mb * 1024 * 1024,
        "concurrent_fragment_downloads": settings.concurrent_fragments,
        "http_chunk_size": 10 * 1024 * 1024,
    }
    if settings.use_aria2c and shutil.which("aria2c"):
        opts["external_downloader"] = {"http": "aria2c", "https": "aria2c"}
        opts["external_downloader_args"] = {"aria2c": ["-x16", "-s16", "-k1M", "--summary-interval=0"]}

    try:
        with yt_dlp.YoutubeDL(opts) as ydl:
            ydl.add_post_processor(_BeforeDownload(on_ready), when="before_dl")
            ydl.download([url])
    except DownloadError as e:
        cause = e.exc_info[1] if e.exc_info else None
        if isinstance(cause, Cancelled):
            raise Cancelled() from e
        if isinstance(cause, FriendlyError):
            raise cause from e
        raise FriendlyError(friendly_error(e)) from e

    files = [p for p in out_dir.iterdir() if p.is_file() and not p.name.endswith((".part", ".ytdl", ".temp"))]
    if not files:
        raise FriendlyError(f"The file is larger than this server's {settings.max_filesize_mb} MB limit, or could not be saved.")
    return max(files, key=lambda p: p.stat().st_size)
