# GrabIt — Social Media Video Downloader

YouTube, Facebook, Instagram, TikTok, X/Twitter সহ ১০০০+ সাইট থেকে full resolution-এ (4K/8K পর্যন্ত) ভিডিও বা MP3 ডাউনলোডের ওয়েবসাইট। Bangla/English UI, মোবাইল-ফ্রেন্ডলি, dark mode।

## Architecture

```
Browser (frontend/: HTML + CSS + JS)
   │  POST /api/info      → লিংকের title, thumbnail, সব quality
   │  POST /api/download  → job শুরু
   │  GET  /api/jobs/{id} → live progress (polling)
   │  GET  /api/jobs/{id}/file → ফাইল
   ▼
Caddy (HTTPS, auto certificate)
   ▼
FastAPI (backend/app/)
   ├─ security.py   লিংক যাচাই (server-এর internal network-এ request আটকায়) + rate limit
   ├─ jobs.py       job queue (একসাথে MAX_CONCURRENT_JOBS টা), পুরনো ফাইল অটো-ডিলিট
   └─ downloader.py yt-dlp + ffmpeg (best video + best audio → MP4), Deno (YouTube-এর জন্য)
```

- **Full resolution**: YouTube 1080p-এর উপরে ভিডিও আর অডিও আলাদা দেয়। ffmpeg দুটো জোড়া লাগিয়ে একটি MP4 বানায়। একই resolution-এ H.264/AAC আগে বেছে নেওয়া হয়, যাতে সব ডিভাইসে চলে।
- **Speed**: একসাথে ৮টা fragment ডাউনলোড হয় (`CONCURRENT_FRAGMENTS`)।
- **নিরাপত্তা**: যেকোনো পেজ খোলার "generic" extractor বন্ধ, private IP ব্লক, প্রতি IP-তে limit, ফাইল ৩০ মিনিট পর মুছে যায়।

## VPS-এ চালানো (Ubuntu/Debian)

১. Docker install করুন (একবারই):

```bash
curl -fsSL https://get.docker.com | sh
```

২. Code নামান এবং settings ফাইল বানান:

```bash
git clone https://github.com/iftiyak7/claude-code.git grabit
```

```bash
cd grabit && cp .env.example .env
```

৩. `.env` খুলে `DOMAIN` ঠিক করুন:
   - Domain থাকলে: আগে domain-এর DNS **A record** VPS-এর IP-তে দিন, তারপর `DOMAIN=yourdomain.com` লিখুন। HTTPS নিজে থেকেই চালু হবে।
   - Domain না থাকলে: `DOMAIN=:80` রেখে দিন, তারপর `http://VPS-IP` দিয়ে খুলুন।

৪. চালু করুন:

```bash
docker compose up -d --build
```

৫. Firewall-এ port 80 ও 443 খোলা রাখুন (`ufw allow 80,443/tcp`)।

### VPS-এ আগে থেকে CloudPanel / Nginx থাকলে

Port 80/443 অন্য web server ব্যবহার করলে Caddy চালাবেন না। শুধু app চালান, যেটা কেবল server-এর ভেতর থেকে `127.0.0.1:3810`-এ পাওয়া যাবে (অন্য port লাগলে `.env`-এ `APP_PORT=...` দিন):

```bash
docker compose -f docker-compose.cloudpanel.yml up -d --build
```

তারপর CloudPanel-এ: **Sites → Add Site → Create a Reverse Proxy**। Domain দিন, Reverse Proxy URL দিন `http://127.0.0.1:3810`। Site তৈরি হলে **SSL/TLS → Actions → New Let's Encrypt Certificate** থেকে HTTPS চালু করুন। এই setup-এ `deploy/update.sh` চালানোর আগে `COMPOSE_FILE=docker-compose.cloudpanel.yml` সেট করে নিন।

### yt-dlp আপডেট রাখা (জরুরি)

Facebook/Instagram/YouTube প্রায়ই তাদের সাইট বদলায়, তখন yt-dlp-এর নতুন version লাগে। প্রতি সপ্তাহে নিজে থেকে update চালাতে cron-এ যোগ করুন (`crontab -e`):

```
0 4 * * 1 /root/grabit/deploy/update.sh >> /var/log/grabit-update.log 2>&1
```

### Instagram/Facebook "login required" বললে

Datacenter IP থেকে আসা request-এ Instagram, Facebook বা YouTube অনেক সময় login চায়। তখন একটা **আলাদা (dummy) account** দিয়ে browser-এ login করুন, "Get cookies.txt LOCALLY" ধরনের extension দিয়ে `cookies.txt` export করুন, তারপর ফাইলটা `cookies/cookies.txt`-এ রাখুন। এরপর `docker compose restart app` চালান। নিজের আসল account ব্যবহার করবেন না, ব্লক হতে পারে।

## Settings (`.env`)

| Variable | Default | কাজ |
|---|---|---|
| `FILE_TTL_MINUTES` | 30 | কত মিনিট পর ফাইল মুছবে |
| `MAX_CONCURRENT_JOBS` | 4 | পুরো server-এ একসাথে কয়টা ডাউনলোড |
| `MAX_ACTIVE_JOBS_PER_IP` | 3 | একজন ভিজিটর একসাথে কয়টা |
| `DOWNLOADS_PER_HOUR` | 30 | প্রতি IP প্রতি ঘণ্টায় |
| `MAX_FILESIZE_MB` | 4096 | সর্বোচ্চ ফাইল সাইজ |
| `MAX_DURATION_MINUTES` | 240 | সর্বোচ্চ ভিডিওর দৈর্ঘ্য |
| `CONCURRENT_FRAGMENTS` | 8 | প্রতি ডাউনলোডে parallel অংশ |
| `USE_ARIA2C` | false | aria2c (দ্রুত, কিন্তু live progress দেখায় না) |
| `YTDLP_PROXY` | – | yt-dlp-এর জন্য outgoing proxy |

## Local-এ develop করা

```bash
cd backend && pip install -r requirements.txt pytest httpx
```

```bash
DOWNLOAD_DIR=/tmp/grabit uvicorn app.main:app --reload
```

Test (ffmpeg থাকলে end-to-end test-ও চলে):

```bash
cd backend && python -m pytest -q
```

## সীমাবদ্ধতা

- DRM-যুক্ত ভিডিও (Netflix, YouTube-এর কেনা movie) ডাউনলোড হয় না।
- Instagram-এর শুধু-ছবির post সমর্থিত নয়। ভিডিও, Reels আর carousel-এর প্রথম ভিডিও কাজ করে।
- Job list memory-তে থাকে, তাই app restart হলে চলমান ডাউনলোড বাতিল হয়ে যায়।
- শুধু ব্যক্তিগত ব্যবহারের জন্য, বা যে কনটেন্ট ডাউনলোডের অনুমতি আছে তার জন্য। অন্যের কনটেন্ট অনুমতি ছাড়া আবার প্রকাশ করলে copyright সমস্যা হতে পারে।
