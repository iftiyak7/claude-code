/* Transport: buses, trains and flights from Jashore, with departure times, fares, weekly off days and the counter.
   The admin enters them (Admin → যাতায়াত); they arrive with the rest of the data, so the page also works offline. */
import { S } from './state.js';
import { topbar } from './components.js';
import { pages } from './pages.js';
import { norm } from './search.js';
import { LANG, T, esc, fmtDate, loc, money, num, telLink } from './util.js';

export const MODES = {
  bus: { ic: 'bus', c: '#e0a10b', bn: 'বাস' },
  train: { ic: 'train', c: '#4f6bed', bn: 'ট্রেন' },
  air: { ic: 'plane', c: '#0b8fd6', bn: 'বিমান' }
};
const DAYS = ['রবি', 'সোম', 'মঙ্গল', 'বুধ', 'বৃহঃ', 'শুক্র', 'শনি'];
const DAYS_FULL = ['রবিবার', 'সোমবার', 'মঙ্গলবার', 'বুধবার', 'বৃহস্পতিবার', 'শুক্রবার', 'শনিবার'];

export const routes = () => S.D.transport || [];
const mode = t => MODES[t.mode] || MODES.bus;
const dest = t => loc(t, 'to');
const mins = hm => { const [h, m] = hm.split(':').map(Number); return h * 60 + m; };

// "07:30" → "সকাল ৭:৩০" / "7:30 AM"
export function clock(hm) {
  const [h, m] = hm.split(':').map(Number), h12 = h % 12 || 12, mm = String(m).padStart(2, '0');
  if (LANG() === 'en') return `${h12}:${mm} ${h < 12 ? 'AM' : 'PM'}`;
  const part = h < 4 ? 'রাত' : h < 6 ? 'ভোর' : h < 12 ? 'সকাল' : h < 15 ? 'দুপুর' : h < 18 ? 'বিকেল' : h < 20 ? 'সন্ধ্যা' : 'রাত';
  return `${part} ${num(h12)}:${num(mm)}`;
}
const soonText = m => m < 60 ? T('{m} মি. পরে', { m: num(m) }) : T('{h} ঘ. {m} মি. পরে', { h: num(Math.floor(m / 60)), m: num(m % 60) });
const inTime = m => m < 60 ? T('{m} মিনিট পরে', { m: num(m) }) : m % 60 ? T('{h} ঘণ্টা {m} মিনিট পরে', { h: num(Math.floor(m / 60)), m: num(m % 60) }) : T('{h} ঘণ্টা পরে', { h: num(m / 60) });

// The next departure from now, skipping the weekly off days: { day: 0 today / 1 tomorrow / …, time, wait (minutes, today only) }
export function nextRun(t, now = new Date()) {
  const times = t.times || [];
  if (!times.length) return null;
  const off = t.offDays || [], nowMin = now.getHours() * 60 + now.getMinutes();
  for (let d = 0; d < 8; d++) {
    const wd = (now.getDay() + d) % 7;
    if (off.includes(wd)) continue;
    const time = d ? times[0] : times.find(x => mins(x) > nowMin);
    if (time) return { day: d, wd, time, wait: d ? null : mins(time) - nowMin };
  }
  return null;
}
const offToday = t => (t.offDays || []).includes(new Date().getDay());
function nextText(n) {
  if (!n) return '';
  if (!n.day) return `${T('আজ')} ${clock(n.time)}`;
  return `${n.day === 1 ? T('কাল') : T(DAYS_FULL[n.wd])} ${clock(n.time)}`;
}
const fareFrom = t => t.fares?.length ? Math.min(...t.fares.map(f => f.fare)) : null;
const searchKey = t => norm([t.operator, t.operatorEn, t.code, t.to, t.toEn, ...(t.via || []), mode(t).bn, t.mode, t.counter].filter(Boolean).join(' '));

function card(t) {
  const m = mode(t), n = nextRun(t), f = fareFrom(t), off = offToday(t);
  return `<a class="trcard" href="#/transport/${esc(t.id)}" style="--c:${m.c}" data-k="${esc(searchKey(t))}">
    <span class="trico">${icon(m.ic, 22)}</span>
    <div class="trmain">
      <div class="trtop"><b>${esc(loc(t, 'operator'))}</b>${t.code ? `<small>${esc(t.code)}</small>` : ''}</div>
      <small class="trvia">${T(m.bn)}${t.via?.length ? ' · ' + T('হয়ে') + ': ' + esc(t.via.join(', ')) : ''}${t.duration ? ' · ' + esc(t.duration) : ''}</small>
      <div class="trmeta">${off ? `<span class="tag bad">${T('আজ বন্ধ')}</span>` : ''}
        ${n ? `<span class="trnext ${n.day ? 'later' : ''}">${icon('clock', 13)}${esc(nextText(n))}${n.wait != null && n.wait <= 180 ? ` · ${soonText(n.wait)}` : ''}</span>` : ''}
        ${f != null ? `<span class="trfare">${t.fares.length > 1 ? T('{x} থেকে', { x: money(f) }) : money(f)}</span>` : ''}
        ${t.times?.length > 1 ? `<span class="trcount">${T('দিনে {n}টি', { n: num(t.times.length) })}</span>` : ''}</div>
    </div>${icon('chevR', 18)}</a>`;
}

function list(p) {
  const all = routes(), m = p.get('m') || '', to = p.get('to') || '';
  const byMode = m ? all.filter(t => (t.mode || 'bus') === m) : all;
  const shown = to ? byMode.filter(t => t.to === to) : byMode;
  const counts = {}; all.forEach(t => counts[t.mode || 'bus'] = (counts[t.mode || 'bus'] || 0) + 1);
  const dests = {}; byMode.forEach(t => dests[t.to] = (dests[t.to] || 0) + 1);
  const top = Object.entries(dests).sort((a, b) => b[1] - a[1]);
  const link = (q) => { const n = new URLSearchParams({ m, to, ...q }); [...n.keys()].forEach(k => !n.get(k) && n.delete(k)); return '#/transport' + (n.toString() ? '?' + n : ''); };
  // grouped by destination, busiest first; inside, the soonest departure first
  const groups = {}; shown.forEach(t => (groups[t.to] = groups[t.to] || []).push(t));
  const soon = t => { const n = nextRun(t); return n ? n.day * 1440 + (n.wait ?? mins(n.time)) : 1e9; };
  const ordered = Object.entries(groups).sort((a, b) => b[1].length - a[1].length);
  const latest = all.map(t => t.verifiedAt).filter(Boolean).sort().pop();
  return `${topbar(T('যাতায়াত'))}
    <section class="trhero">
      <div class="trmodes">${Object.values(MODES).map(x => `<span style="--c:${x.c}">${icon(x.ic, 20)}</span>`).join('')}</div>
      <h2>${T('যশোর থেকে কোথায় যাবেন?')}</h2>
      <p>${T('বাস, ট্রেন ও বিমানের সময়, ভাড়া, বন্ধের দিন আর কাউন্টার — এক জায়গায়')}</p>
      ${all.length ? `<label class="trsearch">${icon('search', 19)}<input data-trq placeholder="${T('গন্তব্য বা কোম্পানি: ঢাকা, চট্টগ্রাম…')}" autocomplete="off"></label>` : ''}
    </section>
    ${all.length ? `<div class="pills" style="margin-top:16px">${[['', 'সব', all.length], ...Object.entries(MODES).filter(([k]) => counts[k]).map(([k, x]) => [k, x.bn, counts[k]])]
      .map(([k, b, c]) => `<a class="pill ${m === k ? 'on' : ''}" href="${link({ m: k, to: '' })}">${k ? icon(MODES[k].ic, 15) : ''}${T(b)} <small>${num(c)}</small></a>`).join('')}</div>
    ${top.length > 1 ? `<div class="sechead" style="margin-top:20px"><h2>${T('গন্তব্য')}</h2></div>
      <div class="pills trdests">${top.map(([d, c]) => `<a class="pill sm ${to === d ? 'on' : ''}" href="${link({ to: to === d ? '' : d })}">${esc(byMode.find(t => t.to === d) ? dest(byMode.find(t => t.to === d)) : d)} <small>${num(c)}</small></a>`).join('')}</div>` : ''}
    <div data-trlist>${ordered.map(([d, rows]) => `<section class="sec trgroup"><div class="sechead"><h2>${T('যশোর')} → ${esc(dest(rows[0]))}</h2><small class="muted">${T('{n}টি', { n: num(rows.length) })}</small></div>
      <div class="trcards">${rows.sort((a, b) => soon(a) - soon(b)).map(card).join('')}</div></section>`).join('')}</div>
    <div class="empty trnone" hidden><b>${T('কিছু পাওয়া যায়নি')}</b><p class="muted">${T('অন্য বানানে বা কোম্পানির নামে খুঁজে দেখুন')}</p></div>
    <div class="note warn" style="margin-top:22px">${icon('info', 16)}<span>${T('সময় ও ভাড়া বদলাতে পারে — যাত্রার আগে কাউন্টারে ফোন করে নিশ্চিত হোন।')}${latest ? ' ' + T('সর্বশেষ যাচাই: {d}', { d: esc(fmtDate(latest)) }) : ''}</span></div>`
    : `<div class="empty" style="margin-top:28px"><div class="eic">${icon('bus', 28)}</div><b>${T('যাতায়াতের তথ্য শিগগিরই আসছে')}</b>
      <p class="muted">${T('যাচাই করা সময়, ভাড়া ও কাউন্টারের তথ্য যোগ হচ্ছে। কিছুদিন পর আবার দেখুন।')}</p></div>`}`;
}

function detail(t) {
  const m = mode(t), n = nextRun(t), off = offToday(t), now = new Date(), nowMin = now.getHours() * 60 + now.getMinutes();
  const map = t.mapUrl || (t.counter ? 'https://www.google.com/maps/search/?api=1&query=' + encodeURIComponent([t.counter, t.address, 'Jashore'].filter(Boolean).join(' ')) : '');
  return `${topbar(loc(t, 'operator'))}
    <section class="trdhead" style="--c:${m.c}">
      <div class="trdchip">${icon(m.ic, 15)}${T(m.bn)}${t.code ? ' · ' + esc(t.code) : ''}</div>
      <h2>${T('যশোর')} ${icon('arrowR', 22)} ${esc(dest(t))}</h2>
      ${t.via?.length ? `<p>${T('হয়ে')}: ${esc(t.via.join(' · '))}</p>` : ''}
      ${t.duration ? `<p>${icon('clock', 14)} ${esc(t.duration)}</p>` : ''}
    </section>
    <div class="trnow ${off ? 'off' : ''}">${off ? `${icon('alert', 20)}<div><b>${T('আজ বন্ধ')}</b><small>${n ? T('পরের যাত্রা: {x}', { x: esc(nextText(n)) }) : ''}</small></div>`
      : n ? `${icon('clock', 20)}<div><small>${T('পরের ছাড়বে')}</small><b>${esc(nextText(n))}</b>${n.wait != null ? `<small>${inTime(n.wait)}</small>` : ''}</div>`
      : `${icon('phone', 20)}<div><b>${T('সময় জানতে কাউন্টারে ফোন করুন')}</b></div>`}</div>
    ${t.times?.length ? `<section class="sec"><div class="sechead"><h2>${T('যশোর থেকে ছাড়ার সময়')}</h2><small class="muted">${T('দিনে {n}টি', { n: num(t.times.length) })}</small></div>
      <div class="trtimes">${t.times.map(x => `<span class="${!off && mins(x) <= nowMin ? 'past' : ''} ${n && !n.day && x === n.time ? 'next' : ''}">${esc(clock(x))}</span>`).join('')}</div></section>` : ''}
    <section class="sec"><div class="sechead"><h2>${T('কোন দিন চলে')}</h2></div>
      <div class="trweek">${DAYS.map((d, i) => `<span class="${(t.offDays || []).includes(i) ? 'off' : 'on'} ${i === now.getDay() ? 'today' : ''}"><b>${T(d)}</b>${icon((t.offDays || []).includes(i) ? 'x' : 'check', 14)}</span>`).join('')}</div>
      <small class="muted" style="display:block;margin-top:8px">${t.offDays?.length ? T('সাপ্তাহিক বন্ধ: {d}', { d: t.offDays.map(i => T(DAYS_FULL[i])).join(', ') }) : T('প্রতিদিন চলে')}</small></section>
    ${t.fares?.length ? `<section class="sec"><div class="sechead"><h2>${T('ভাড়া')}</h2></div>
      <div class="panel trfares">${t.fares.map(f => `<div class="li"><div>${esc(f.c)}</div><b>${money(f.fare)}</b></div>`).join('')}</div></section>` : ''}
    ${t.counter || t.phones?.length ? `<section class="sec"><div class="sechead"><h2>${T(t.mode === 'train' ? 'স্টেশন' : t.mode === 'air' ? 'বিমানবন্দর ও অফিস' : 'যশোরের কাউন্টার')}</h2></div>
      <div class="panel">${t.counter ? `<div class="li"><span class="ib">${icon('pin', 18)}</span><div>${esc(loc(t, 'counter'))}${t.address ? `<small>${esc(t.address)}</small>` : ''}</div>
        ${map ? `<a class="btn sm ghost" href="${esc(map)}" target="_blank" rel="noopener">${icon('map', 15)}${T('ম্যাপ')}</a>` : ''}</div>` : ''}
        ${(t.phones || []).map(ph => `<div class="li"><span class="ib">${icon('phone', 18)}</span><div>${telLink(ph)}</div><a class="btn sm" href="tel:${esc(ph)}">${icon('phone', 15)}${T('কল')}</a></div>`).join('')}</div></section>` : ''}
    ${t.booking ? `<a class="btn block" href="${esc(t.booking)}" target="_blank" rel="noopener" style="margin-top:18px">${icon('external', 18)}${T('অনলাইনে টিকিট কাটুন')}</a>` : ''}
    ${loc(t, 'note') ? `<div class="note" style="margin-top:18px">${icon('info', 16)}<span>${esc(loc(t, 'note'))}</span></div>` : ''}
    <div class="note warn" style="margin-top:18px">${icon('shield', 16)}<span>${T('সময় ও ভাড়া বদলাতে পারে — যাত্রার আগে কাউন্টারে ফোন করে নিশ্চিত হোন।')}
      ${t.verifiedAt ? '<br>' + T('সর্বশেষ যাচাই: {d}', { d: esc(fmtDate(t.verifiedAt)) }) : ''}</span></div>
    <button class="btn block ghost" style="margin-top:12px" data-reporttr="${esc(t.id)}">${icon('flag', 17)}${T('ভুল তথ্য? আমাদের জানান')}</button>`;
}

// Runs once at start-up, in the original order (main.js calls it after every module has loaded).
export function init() {
  pages.transport = ([id], p) => {
    if (!id) return list(p);
    const t = routes().find(x => x.id === id);
    return t ? detail(t) : pages.notfound();
  };
}
