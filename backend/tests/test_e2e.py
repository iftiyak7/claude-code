"""Runs the real app against a local web server: generic page, DASH (merge) and MP3."""
import functools
import http.server
import shutil
import subprocess
import threading
import time
from pathlib import Path

import pytest

pytestmark = pytest.mark.skipif(not shutil.which("ffmpeg"), reason="ffmpeg is required")


@pytest.fixture(scope="module")
def media(tmp_path_factory):
    """A plain page with a 1080p MP4, and a DASH manifest with separate 1080p/720p video and audio."""
    d = tmp_path_factory.mktemp("media")
    (d / "dash").mkdir()
    run = functools.partial(subprocess.run, check=True, capture_output=True)
    run(["ffmpeg", "-y", "-f", "lavfi", "-i", "testsrc2=size=1920x1080:rate=30", "-f", "lavfi",
         "-i", "sine=frequency=440", "-t", "4", "-c:v", "libx264", "-preset", "ultrafast",
         "-c:a", "aac", "-shortest", str(d / "test.mp4")])
    run(["ffmpeg", "-y", "-f", "lavfi", "-i", "testsrc2=size=1280x720:rate=30", "-f", "lavfi",
         "-i", "testsrc2=size=1920x1080:rate=30", "-f", "lavfi", "-i", "sine=frequency=440", "-t", "4",
         "-map", "0:v", "-map", "1:v", "-map", "2:a", "-c:v", "libx264", "-preset", "ultrafast",
         "-c:a", "aac", "-f", "dash", "-adaptation_sets", "id=0,streams=v id=1,streams=a",
         str(d / "dash" / "manifest.mpd")])
    (d / "page.html").write_text('<html><head><title>Test Clip</title></head>'
                                 '<body><video src="test.mp4"></video></body></html>')
    return d


@pytest.fixture(scope="module")
def monkeypatch_module():
    with pytest.MonkeyPatch.context() as mp:
        yield mp


@pytest.fixture(scope="module")
def client(tmp_path_factory, monkeypatch_module, media):
    from app.config import settings
    monkeypatch_module.setattr(settings, "allow_generic", True)
    monkeypatch_module.setattr(settings, "allow_private_hosts", True)
    monkeypatch_module.setattr(settings, "download_dir", tmp_path_factory.mktemp("dl"))
    handler = functools.partial(http.server.SimpleHTTPRequestHandler, directory=str(media))
    httpd = http.server.ThreadingHTTPServer(("127.0.0.1", 0), handler)
    threading.Thread(target=httpd.serve_forever, daemon=True).start()
    from fastapi.testclient import TestClient
    from app.main import app
    with TestClient(app) as c:
        c.base = f"http://127.0.0.1:{httpd.server_port}"
        yield c
    httpd.shutdown()


def wait(client, job_id, timeout=120):
    end = time.time() + timeout
    seen = set()
    while time.time() < end:
        s = client.get(f"/api/jobs/{job_id}").json()
        seen.add(s["state"])
        if s["state"] in ("done", "error", "cancelled"):
            return s, seen
        time.sleep(0.2)
    raise AssertionError("timeout")


def test_frontend_served(client):
    r = client.get("/")
    assert r.status_code == 200 and "GrabIt" in r.text


def test_dash_merge_highest_resolution(client):
    url = f"{client.base}/dash/manifest.mpd"
    info = client.post("/api/info", json={"url": url}).json()
    ids = [o["id"] for o in info["options"]]
    assert ids[:2] == ["v1080", "v720"], info
    job = client.post("/api/download", json={"url": url, "option": "v1080"}).json()
    s, _ = wait(client, job["id"])
    assert s["state"] == "done", s
    assert s["parts"] == 2 and s["filename"].endswith(".mp4")
    r = client.get(f"/api/jobs/{job['id']}/file")
    assert r.status_code == 200 and len(r.content) == s["filesize"]
    assert "attachment" in r.headers["content-disposition"]


def test_lower_quality_choice(client):
    url = f"{client.base}/dash/manifest.mpd"
    job = client.post("/api/download", json={"url": url, "option": "v720"}).json()
    s, _ = wait(client, job["id"])
    assert s["state"] == "done", s
    from app.config import settings
    path = next((Path(settings.download_dir) / job["id"]).iterdir())
    out = subprocess.run(["ffprobe", "-v", "error", "-select_streams", "v:0", "-show_entries",
                          "stream=height", "-of", "csv=p=0", str(path)], capture_output=True, text=True)
    assert out.stdout.strip() == "720"


def test_mp3(client):
    url = f"{client.base}/page.html"
    info = client.post("/api/info", json={"url": url}).json()
    assert info["title"]
    job = client.post("/api/download", json={"url": url, "option": "audio_mp3"}).json()
    s, seen = wait(client, job["id"])
    assert s["state"] == "done", s
    assert s["filename"].endswith(".mp3")


def test_errors_are_friendly(client):
    r = client.post("/api/info", json={"url": f"{client.base}/missing.html"})
    assert r.status_code == 400 and r.json()["error"]
    r = client.post("/api/download", json={"url": f"{client.base}/page.html", "option": "evil"})
    assert r.status_code == 400
    assert client.get("/api/jobs/nope").status_code == 404
