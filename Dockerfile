FROM python:3.12-slim

# ffmpeg: merges best video + best audio (needed for 1080p+ on YouTube)
# aria2: optional multi-connection downloader (USE_ARIA2C=true)
RUN apt-get update \
 && apt-get install -y --no-install-recommends ffmpeg aria2 ca-certificates \
 && rm -rf /var/lib/apt/lists/*

# Deno: yt-dlp needs a JavaScript runtime to unlock all YouTube formats.
COPY --from=denoland/deno:bin /deno /usr/local/bin/deno

WORKDIR /app
COPY backend/requirements.txt backend/requirements.txt
RUN pip install --no-cache-dir -U -r backend/requirements.txt

COPY backend/app backend/app
COPY frontend frontend

RUN useradd --create-home --uid 1000 app && mkdir -p /data/downloads && chown -R app:app /data
USER app

ENV PYTHONUNBUFFERED=1 \
    DOWNLOAD_DIR=/data/downloads \
    FRONTEND_DIR=/app/frontend \
    FORWARDED_ALLOW_IPS=127.0.0.1

WORKDIR /app/backend
EXPOSE 8000
HEALTHCHECK --interval=30s --timeout=5s CMD python -c "import urllib.request; urllib.request.urlopen('http://127.0.0.1:8000/api/health')"

# One worker only: the job list lives in memory. Concurrency comes from MAX_CONCURRENT_JOBS threads.
CMD ["sh", "-c", "exec uvicorn app.main:app --host 0.0.0.0 --port 8000 --proxy-headers --forwarded-allow-ips=\"$FORWARDED_ALLOW_IPS\""]
