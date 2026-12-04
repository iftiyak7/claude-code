import pytest

from app import downloader, security
from app.security import BadURL, RateLimiter, validate_url


def test_validate_url_adds_scheme_and_rejects_bad_input(monkeypatch):
    monkeypatch.setattr(security, "_ensure_public_host", lambda host: None)
    assert validate_url("youtube.com/watch?v=x") == "https://youtube.com/watch?v=x"
    for bad in ["", "ftp://x.com/a", "https://user:pw@x.com/", "x" * 3000]:
        with pytest.raises(BadURL):
            validate_url(bad)


@pytest.mark.parametrize("host", ["127.0.0.1", "localhost", "10.0.0.5", "169.254.169.254", "[::1]"])
def test_private_hosts_are_blocked(host, monkeypatch):
    monkeypatch.setattr(security.settings, "allow_private_hosts", False)
    with pytest.raises(BadURL):
        validate_url(f"http://{host}/video")


def test_rate_limiter():
    rl = RateLimiter(2, 60)
    assert rl.allow("a") and rl.allow("a")
    assert not rl.allow("a")
    assert rl.allow("b")


def test_build_options_merges_sizes_and_sorts():
    formats = [
        {"format_id": "a", "vcodec": "none", "acodec": "mp4a", "abr": 128, "filesize": 1_000},
        {"format_id": "v1", "vcodec": "avc1", "acodec": "none", "height": 720, "tbr": 1000, "filesize": 10_000},
        {"format_id": "v2", "vcodec": "vp9", "acodec": "none", "height": 2160, "tbr": 9000, "filesize": 90_000, "fps": 60},
    ]
    opts = downloader.build_options({"formats": formats})
    assert [o["id"] for o in opts] == ["v2160", "v720", "audio_mp3", "audio_m4a"]
    assert opts[0]["label"] == "2160p60" and opts[0]["note"] == "4K"
    assert opts[0]["size"] == 91_000


def test_option_validation():
    for ok in ["best", "v1080", "audio_mp3", "audio_m4a"]:
        assert downloader.OPTION_RE.match(ok)
    for bad in ["v1", "mp3", "best; rm -rf", "bestvideo+bestaudio"]:
        assert not downloader.OPTION_RE.match(bad)


def test_friendly_errors():
    fe = downloader.friendly_error
    assert "not supported" in fe(Exception("ERROR: No suitable extractor found for URL x"))
    assert "login" in fe(Exception("Sign in to confirm you're not a bot. Use --cookies"))
    assert "removed" in fe(Exception("Video unavailable"))
    assert "quality" in fe(Exception("Requested format is not available"))
