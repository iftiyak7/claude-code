(() => {
  "use strict";

  const T = {
    bn: {
      title: "যেকোনো ভিডিও, পূর্ণ রেজোলিউশনে",
      subtitle: "লিংক পেস্ট করুন। আমরা সেরা কোয়ালিটি খুঁজে দেব, 4K পর্যন্ত।",
      placeholder: "এখানে ভিডিওর লিংক পেস্ট করুন…",
      paste: "পেস্ট", go: "ভিডিও খুঁজুন", more: "+ ১০০০+ সাইট",
      multi: "এই পোস্টে একাধিক আইটেম আছে, প্রথমটি দেখানো হচ্ছে।",
      video: "ভিডিও", audio: "শুধু অডিও", downloads: "ডাউনলোড",
      f1t: "আসল কোয়ালিটি", f1d: "4K/8K পর্যন্ত। ভিডিও ও অডিও আলাদা stream হলে আমরা জোড়া লাগিয়ে একটি MP4 দিই।",
      f2t: "সুপার ফাস্ট", f2d: "একসাথে অনেকগুলো অংশ ডাউনলোড হয়, তাই বড় ভিডিও দ্রুত আসে।",
      f3t: "ঝামেলাহীন", f3d: "কোনো অ্যাকাউন্ট লাগে না। ফাইল কিছুক্ষণ পর সার্ভার থেকে নিজে থেকেই মুছে যায়।",
      legal: "শুধু নিজের ব্যক্তিগত ব্যবহারের জন্য, বা যে কনটেন্ট ডাউনলোডের অনুমতি আপনার আছে। অন্যের কনটেন্ট অনুমতি ছাড়া পুনরায় প্রকাশ করবেন না।",
      queued: "লাইনে আছে…", processing: "ভিডিও ও অডিও জোড়া লাগানো হচ্ছে…",
      done: "তৈরি! ফাইল সেভ হচ্ছে", cancelled: "বাতিল করা হয়েছে", save: "সেভ করুন",
      part: "অংশ", left: "বাকি", expires: "মিনিট পর মুছে যাবে",
      clipboard: "ক্লিপবোর্ড পড়া যায়নি। Ctrl+V দিয়ে পেস্ট করুন।",
      network: "সার্ভারে পৌঁছানো যায়নি। ইন্টারনেট চেক করুন।",
      expired: "মেয়াদ শেষ",
    },
    en: {
      title: "Any video, in full resolution",
      subtitle: "Paste a link. We find the best quality, up to 4K.",
      placeholder: "Paste a video link here…",
      paste: "Paste", go: "Get video", more: "+ 1000+ sites",
      multi: "This post has several items; showing the first one.",
      video: "Video", audio: "Audio only", downloads: "Downloads",
      f1t: "Original quality", f1d: "Up to 4K/8K. Separate video and audio streams are merged into one MP4.",
      f2t: "Super fast", f2d: "Many parts download in parallel, so big videos arrive quickly.",
      f3t: "No hassle", f3d: "No account needed. Files are deleted from the server automatically.",
      legal: "For personal use, or for content you have the right to download. Don't re-publish other people's content without permission.",
      queued: "Waiting in line…", processing: "Merging video and audio…",
      done: "Ready! Saving file", cancelled: "Cancelled", save: "Save",
      part: "Part", left: "left", expires: "min until deleted",
      clipboard: "Couldn't read the clipboard. Press Ctrl+V to paste.",
      network: "Couldn't reach the server. Check your internet connection.",
      expired: "Expired",
    },
  };

  const $ = (id) => document.getElementById(id);
  let lang = localStorage.getItem("lang") === "en" ? "en" : "bn";
  let current = null; // { url, info }
  const jobs = new Map(); // id -> { el, title, label, saved }

  const t = (k) => T[lang][k] ?? k;

  function applyLang() {
    document.documentElement.lang = lang;
    document.querySelectorAll("[data-i18n]").forEach((el) => { el.textContent = t(el.dataset.i18n); });
    document.querySelectorAll("[data-i18n-placeholder]").forEach((el) => { el.placeholder = t(el.dataset.i18nPlaceholder); });
    $("langBtn").textContent = lang === "bn" ? "EN" : "বাং";
    jobs.forEach((j, id) => j.last && renderJob(id, j.last));
  }

  $("langBtn").addEventListener("click", () => {
    lang = lang === "bn" ? "en" : "bn";
    localStorage.setItem("lang", lang);
    applyLang();
  });

  // ---------- helpers ----------
  function fmtBytes(n) {
    if (!n && n !== 0) return "";
    const u = ["B", "KB", "MB", "GB"];
    let i = 0;
    while (n >= 1024 && i < u.length - 1) { n /= 1024; i++; }
    return `${n.toFixed(n >= 100 || i === 0 ? 0 : 1)} ${u[i]}`;
  }
  function fmtTime(s) {
    if (s == null) return "";
    s = Math.round(s);
    const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), sec = s % 60;
    return (h ? `${h}:${String(m).padStart(2, "0")}` : `${m}`) + `:${String(sec).padStart(2, "0")}`;
  }
  function showError(msg) {
    const a = $("alert");
    a.textContent = msg;
    a.hidden = !msg;
  }
  async function api(path, body) {
    let res;
    try {
      res = await fetch(path, body ? {
        method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body),
      } : undefined);
    } catch {
      throw Object.assign(new Error(t("network")), { status: 0 });
    }
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw Object.assign(new Error(data.error || `Error ${res.status}`), { status: res.status });
    return data;
  }
  const looksLikeUrl = (s) => /^(https?:\/\/)?[\w-]+(\.[\w-]+)+\S*$/i.test(s.trim());

  // ---------- fetch info ----------
  const form = $("form"), input = $("url"), goBtn = $("goBtn");

  async function lookup() {
    const url = input.value.trim();
    if (!url) return;
    showError("");
    goBtn.disabled = true;
    goBtn.classList.add("loading");
    try {
      const info = await api("/api/info", { url });
      current = { url, info };
      renderInfo(info);
    } catch (e) {
      $("result").hidden = true;
      showError(e.message);
    } finally {
      goBtn.disabled = false;
      goBtn.classList.remove("loading");
    }
  }

  form.addEventListener("submit", (e) => { e.preventDefault(); lookup(); });
  input.addEventListener("paste", () => setTimeout(() => looksLikeUrl(input.value) && lookup(), 0));
  $("pasteBtn").addEventListener("click", async () => {
    try {
      const text = await navigator.clipboard.readText();
      if (text) { input.value = text.trim(); lookup(); }
    } catch {
      input.focus();
      showError(t("clipboard"));
    }
  });

  const DL_ICON = '<svg viewBox="0 0 24 24"><path d="M12 4v11m0 0-4.5-4.5M12 15l4.5-4.5M5 20h14"/></svg>';

  function optionButton(opt) {
    const b = document.createElement("button");
    b.type = "button";
    b.className = "option";
    const left = document.createElement("span");
    const strong = document.createElement("strong");
    strong.textContent = opt.label;
    if (opt.note && opt.kind === "video") {
      const tag = document.createElement("span");
      tag.className = "tag";
      tag.textContent = opt.note;
      strong.appendChild(tag);
    }
    const small = document.createElement("small");
    small.textContent = opt.kind === "audio" ? opt.note : (opt.size ? `~${fmtBytes(opt.size)}` : "MP4");
    left.append(strong, small);
    b.append(left);
    b.insertAdjacentHTML("beforeend", DL_ICON);
    b.addEventListener("click", () => startDownload(opt));
    return b;
  }

  function renderInfo(info) {
    $("thumb").src = info.thumbnail || "";
    $("thumb").parentElement.hidden = !info.thumbnail;
    $("thumb").onerror = () => { $("thumb").parentElement.hidden = true; };
    $("duration").textContent = info.duration ? fmtTime(info.duration) : "";
    $("platform").textContent = info.platform;
    $("title").textContent = info.title;
    $("uploader").textContent = info.uploader || "";
    $("multi").hidden = !(info.items_in_post > 1);
    const v = $("videoOptions"), a = $("audioOptions");
    v.replaceChildren(...info.options.filter((o) => o.kind === "video").map(optionButton));
    a.replaceChildren(...info.options.filter((o) => o.kind === "audio").map(optionButton));
    v.previousElementSibling.hidden = !v.children.length;
    $("result").hidden = false;
    $("result").scrollIntoView({ behavior: "smooth", block: "nearest" });
  }

  // ---------- downloads ----------
  function persist() {
    const list = [...jobs.entries()].map(([id, j]) => ({ id, title: j.title, label: j.label }));
    localStorage.setItem("jobs", JSON.stringify(list.slice(-20)));
  }

  function addJobCard(id, title, label) {
    const el = $("jobTpl").content.firstElementChild.cloneNode(true);
    el.querySelector(".job-title").textContent = `${title} · ${label}`;
    el.querySelector(".btn-cancel").addEventListener("click", async () => {
      const j = jobs.get(id);
      if (j && j.last && ["queued", "downloading", "processing"].includes(j.last.state)) {
        try { await api(`/api/jobs/${id}/cancel`, {}); } catch { /* ignore */ }
      } else {
        el.remove();
        jobs.delete(id);
        persist();
        $("downloads").hidden = jobs.size === 0;
      }
    });
    $("jobs").prepend(el);
    $("downloads").hidden = false;
    jobs.set(id, { el, title, label, saved: false, last: null });
    persist();
  }

  async function startDownload(opt) {
    if (!current) return;
    showError("");
    try {
      const job = await api("/api/download", { url: current.url, option: opt.id });
      addJobCard(job.id, current.info.title, opt.label);
      renderJob(job.id, job);
      poll(job.id);
      $("downloads").scrollIntoView({ behavior: "smooth", block: "nearest" });
    } catch (e) {
      showError(e.message);
    }
  }

  function renderJob(id, s) {
    const j = jobs.get(id);
    if (!j) return;
    j.last = s;
    const { el } = j;
    el.className = `job ${s.state}`;
    const status = el.querySelector(".job-status");
    const bar = el.querySelector(".bar span");
    const save = el.querySelector(".btn-save");
    const href = `/api/jobs/${id}/file`;

    if (s.state === "downloading") {
      const parts = s.parts > 1 ? `${t("part")} ${s.part}/${s.parts} · ` : "";
      const bits = [`${s.percent.toFixed(0)}%`];
      if (s.total) bits.push(`${fmtBytes(s.downloaded)} / ${fmtBytes(s.total)}`);
      if (s.speed) bits.push(`${fmtBytes(s.speed)}/s`);
      if (s.eta != null) bits.push(`${fmtTime(s.eta)} ${t("left")}`);
      status.textContent = parts + bits.join(" · ");
      bar.style.width = `${s.percent}%`;
    } else if (s.state === "queued" || s.state === "processing") {
      status.textContent = t(s.state);
    } else if (s.state === "done") {
      const mins = s.expires_in != null ? ` · ${Math.ceil(s.expires_in / 60)} ${t("expires")}` : "";
      status.textContent = `${t("done")} · ${fmtBytes(s.filesize)}${mins}`;
      bar.style.width = "100%";
      save.hidden = false;
      save.href = href;
      save.setAttribute("download", s.filename || "");
      save.innerHTML = `${DL_ICON}<span></span>`;
      save.querySelector("span").textContent = t("save");
      if (!j.saved) {
        j.saved = true;
        triggerSave(href);
      }
    } else if (s.state === "error") {
      status.textContent = s.error;
    } else if (s.state === "cancelled") {
      status.textContent = t("cancelled");
    }
  }

  function triggerSave(href) {
    const a = document.createElement("a");
    a.href = href;
    a.download = "";
    document.body.appendChild(a);
    a.click();
    a.remove();
  }

  async function poll(id) {
    let delay = 600;
    while (jobs.has(id)) {
      try {
        const s = await api(`/api/jobs/${id}`);
        renderJob(id, s);
        if (!["queued", "downloading", "processing"].includes(s.state)) return;
        delay = 700;
      } catch (e) {
        const j = jobs.get(id);
        if (e.status === 404 && j) {
          j.el.className = "job error";
          j.el.querySelector(".job-status").textContent = t("expired");
          j.el.querySelector(".btn-save").hidden = true;
          if (j.last) j.last.state = "expired";
          return;
        }
        delay = Math.min(delay * 2, 5000);
      }
      await new Promise((r) => setTimeout(r, delay));
    }
  }

  // Restore downloads after a page reload.
  try {
    for (const { id, title, label } of JSON.parse(localStorage.getItem("jobs") || "[]")) {
      addJobCard(id, title, label);
      jobs.get(id).saved = true; // don't auto-save again
      poll(id);
    }
  } catch { localStorage.removeItem("jobs"); }

  applyLang();
})();
