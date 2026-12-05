/* Adding and editing listings and ads, photos and videos, payments, explore, saved, profile, offers. */
import { S } from './state.js';
import { adStrip } from './ads.js';
import { empty, gcard, saved, ticket, topbar } from './components.js';
import { googleBtn } from './page_account.js';
import { KINDS, OPTS, catName, getItem, isTown, items, showClassifieds, subLabel, subName } from './data.js';
import { cache } from './page_classifieds.js';
import { pages } from './pages.js';
import { norm, subWords } from './search.js';
import { toEnglishName } from './translit.js';
import { go, render } from './router.js';
import { APP_UA, LANG, LOGO, MULTI, NO_PAY, T, api, app, areaName, prepImage, esc, fmtDate, loc, ls, money, num, phoneNo, toLatin, toast, upload } from './util.js';

const planName = pl => LANG() === 'en' ? pl.en || pl.bn : pl.bn;
const planCards = sel => `<div class="plans">${(S.D.plans || []).map(pl => `<label class="plan ${sel === pl.id ? 'on' : ''}"><input type="radio" name="plan" value="${esc(pl.id)}" ${sel === pl.id ? 'checked' : ''}>
  <div class="ph"><b>${esc(planName(pl))}</b>${pl.featured ? `<span class="tag ad">${T('জনপ্রিয়')}</span>` : ''}</div>
  <div class="pp"><b>${money(pl.price)}</b><small>/ ${T('{n} দিন', { n: num(pl.days) })}</small></div>
  <ul>${(LANG() === 'en' && pl.perksEn ? pl.perksEn : pl.perks || []).map(x => `<li>${icon('check', 14)}${esc(x)}</li>`).join('')}</ul></label>`).join('')}</div>`;
// Anyone can add a place in any category for free (an admin checks it first). On the website a business can also pick a
// paid package for extra visibility; that form lists the categories that have packages.
function listingCats(mode) {
  return S.D.categories.map(c => {
    const subs = Object.keys(c.subs || {}).filter(s => mode !== 'paid' || (!!c.paid && !(c.freeSubs || []).includes(s)));
    return subs.length ? { c, subs } : null;
  }).filter(Boolean);
}
// Example names in the add form follow the chosen category (and type), e.g. a mosque for mosques, a shop for shops.
const NAME_EX = {
  emergency: ['কোতোয়ালি থানা', 'Kotwali Police Station'], hospital: ['যশোর ডায়াগনস্টিক সেন্টার', 'Jashore Diagnostic Centre'],
  'hospital|doctor': ['ডা. রহমানের চেম্বার', "Dr Rahman's Chamber"], 'hospital|pharmacy': ['নিউ মেডিসিন কর্নার', 'New Medicine Corner'],
  restaurant: ['যশোর কাচ্চি ঘর', 'Jashore Kacchi Ghor'], natural: ['খাঁটি মধু ঘর', 'Khati Modhu Ghor'], 'natural|gur': ['খাজুরা পাটালি ঘর', 'Khajura Patali Ghor'], shop: ['রহমান স্টোর', 'Rahman Store'], place: ['চাঁচড়া রাজবাড়ি', 'Chanchra Rajbari'],
  religious: ['বায়তুল আমান জামে মসজিদ', 'Baitul Aman Jame Masjid'], hotel: ['হোটেল সিটি প্লাজা', 'Hotel City Plaza'],
  service: ['বিসমিল্লাহ ইলেকট্রিক', 'Bismillah Electric'], 'service|plumber': ['আলম প্লাম্বিং সার্ভিস', 'Alam Plumbing Service'],
  'service|mobile': ['স্মার্ট মোবাইল সার্ভিসিং', 'Smart Mobile Servicing'], 'service|tailor': ['নিউ টেইলার্স', 'New Tailors'],
  education: ['যশোর মডেল স্কুল', 'Jashore Model School'], 'education|coaching': ['মেধা কোচিং সেন্টার', 'Medha Coaching Centre'] };
export function nameExample(value) {
  const [cat, sub] = (value || '').split('|'), c = S.CAT[cat];
  const ex = NAME_EX[cat + '|' + sub] || NAME_EX[cat];
  if (ex) return [T('যেমন: {x}', { x: ex[0] }), 'e.g. ' + ex[1]];
  const bn = c?.subs?.[sub] || c?.bn || '', en = c?.subsEn?.[sub] || c?.en || '';      // a category the admin added
  return [bn ? T('{x}-এর নাম লিখুন', { x: bn }) : T('নাম লিখুন'), en ? `Name of the ${en.toLowerCase()}` : 'Name'];
}
const WDAYS = ['রবি', 'সোম', 'মঙ্গল', 'বুধ', 'বৃহস্পতি', 'শুক্র', 'শনি'];
const CROLES = ['ম্যানেজার', 'রিসেপশন', 'অফিস', 'জরুরি বিভাগ', 'অ্যাম্বুলেন্স', 'হোয়াটসঅ্যাপ', 'ওসি (অফিসার ইনচার্জ)', 'ডিউটি অফিসার'];
export const contactRow = (c = {}) => `<div class="cedit"><input placeholder="${T('পদবি')}" list="croles" maxlength="60" value="${esc(c.role || '')}" data-cf="role">
  <input placeholder="${T('নাম (ঐচ্ছিক)')}" maxlength="60" value="${esc(c.name || '')}" data-cf="name">
  <input placeholder="01XXXXXXXXX" inputmode="tel" maxlength="20" value="${esc(c.phone || '')}" data-cf="phone">
  <button type="button" class="iconbtn" data-rmcrow aria-label="${T('সরান')}">${icon('x', 16)}</button></div>`;
export const readCrows = f => [...f.querySelectorAll('.cedit')].map(r => Object.fromEntries([...r.querySelectorAll('[data-cf]')].map(i => [i.dataset.cf, i.dataset.cf === 'phone' ? toLatin(i.value.trim()) : i.value.trim()])))
  .filter(c => c.phone);
const locField = () => `<div class="field"><span>${T('ম্যাপে লোকেশন (ঐচ্ছিক)')}</span>
    <div class="locpick"><input name="mapUrl" type="url" inputmode="url" placeholder="${T('Google Maps লিংক পেস্ট করুন')}" data-maplink>
      <button type="button" class="btn sm ghost" data-gpsfill>${icon('nav', 16)}${T('আমি এখানেই আছি')}</button></div>
    <input type="hidden" name="lat"><input type="hidden" name="lng">
    <em class="locstatus" data-locstatus>${T('লোকেশন দিলে মানুষ দূরত্ব দেখতে ও সহজে পথ খুঁজে পাবে।')}</em></div>`;
export function setLoc(f, lat, lng, msg) {
  f.lat.value = lat ?? ''; f.lng.value = lng ?? '';
  const st = f.querySelector('[data-locstatus]');
  if (st) { st.classList.toggle('ok', lat != null && lat !== ''); st.innerHTML = lat != null && lat !== '' ? `${icon('check', 14)} ${T('লোকেশন যোগ হয়েছে')} (${num(Number(lat).toFixed(4))}, ${num(Number(lng).toFixed(4))})${msg ? ' · ' + msg : ''}` : esc(msg || ''); }
}
/* photos & videos: uploaded one by one as soon as they are picked */
export const MEDIA = { images: [], videos: [] }, MAXM = { images: 10, videos: 2 };
const mediaField = () => `<div class="field"><span>${T('ছবি (সর্বোচ্চ {n}টি)', { n: num(MAXM.images) })}</span><div class="photos" data-media="images"></div></div>
  <div class="field"><span>${T('ভিডিও (সর্বোচ্চ {n}টি, প্রতিটি {m} MB পর্যন্ত)', { n: num(MAXM.videos), m: num(60) })}</span><div class="photos" data-media="videos"></div></div>`;
export function drawMedia() {
  ['images', 'videos'].forEach(k => {
    const box = app.querySelector(`[data-media="${k}"]`); if (!box) return;
    // The add tile is created once and kept, so a file picker that is open while other uploads finish is never orphaned.
    let add = box.querySelector('label');
    if (!add) {
      box.insertAdjacentHTML('beforeend', `<label>${icon(k === 'images' ? 'camera' : 'video', 22)}<input type="file" accept="${k === 'images' ? 'image/*' : 'video/*'}" ${k === 'images' ? MULTI : ''} data-addmedia="${k}"></label>`);
      add = box.querySelector('label');
      add.querySelector('input').addEventListener('change', e => { const files = [...e.target.files]; e.target.value = ''; addMedia(k, files); });
    }
    box.querySelectorAll('.ph').forEach(x => x.remove());
    add.insertAdjacentHTML('beforebegin', MEDIA[k].map((m, i) => `<div class="ph">${k === 'images' ? `<img src="${esc(m.preview || m.url)}" alt="">`
        : `<video src="${esc(m.preview || m.url)}#t=0.5" muted playsinline preload="metadata"></video><span class="vtag">${icon('video', 14)}</span>`}
      ${m.url ? '' : `<span class="prog"><i style="width:${m.progress || 0}%"></i></span>`}
      <button type="button" data-rmmedia="${k}|${i}" aria-label="${T('মুছুন')}">${icon('x', 14)}</button></div>`).join(''));
    add.hidden = MEDIA[k].length >= MAXM[k];
  });
}
async function addMedia(kind, files) {
  const room = MAXM[kind] - MEDIA[kind].length;
  if (files.length > room) toast(T('সর্বোচ্চ {n}টি', { n: num(MAXM[kind]) }));
  const list = files.slice(0, room).filter(f => kind === 'images' || f.size <= 60 * 1048576 || (toast(T('ভিডিও সর্বোচ্চ ৬০ MB')), false))
    .map(f => ({ file: f, preview: URL.createObjectURL(f), progress: 0 }));
  MEDIA[kind].push(...list); drawMedia();
  for (const m of list) {
    try {
      const p = kind === 'images' ? await prepImage(m.file) : { blob: m.file, type: m.file.type || 'video/mp4' };
      const r = await upload(p.blob, p.type, pct => {
        m.progress = pct; const i = MEDIA[kind].indexOf(m);
        const bar = i >= 0 && app.querySelectorAll(`[data-media="${kind}"] .ph`)[i]?.querySelector('.prog i'); if (bar) bar.style.width = pct + '%';
      });
      m.url = r.url;
    } catch (er) { toast(er.message); const i = MEDIA[kind].indexOf(m); if (i >= 0) MEDIA[kind].splice(i, 1); }
    drawMedia();
  }
}
export const mediaBody = () => ({ images: MEDIA.images.filter(m => m.url).map(m => m.url), videos: MEDIA.videos.filter(m => m.url).map(m => m.url) });
export const termsTick = () => `<label class="check"><input type="checkbox" name="agree" required><span>${T('আমি Jashore360-এর {t} পড়েছি ও মেনে নিচ্ছি', { t: `<a href="#/terms" target="_blank" style="color:var(--brand);font-weight:600">${T('শর্তাবলি')}</a>` })}</span></label>`;
// Search keywords suggested for a type: its Bangla and English names, the category's, and the words people search it with
export function keywordsFor(value) {
  const [cat, sub] = (value || '').split('|'), c = S.CAT[cat];
  if (!c) return '';
  const words = [c.subs?.[sub], c.subsEn?.[sub], c.bn, c.en, ...subWords(sub)].filter(Boolean).map(w => String(w).trim().toLowerCase());
  return [...new Set(words)].slice(0, 10).join(', ');
}
export { toEnglishName };
// "Halal" only means something for places that serve food
// The way into "যাতায়াত" (buses, trains, flights), on Explore and on the home page
export const transportCta = (style = 'margin-top:12px') => { const n = (S.D.transport || []).length;
  return `<a class="bizcta trcta" href="#/transport" style="${style}"><span>${icon('bus', 22)}</span><div><b>${T('যাতায়াত: বাস · ট্রেন · বিমান')}</b><small>${n ? T('যশোর থেকে {n}টি রুটের সময়, ভাড়া ও কাউন্টার', { n: num(n) }) : T('যশোর থেকে কোথায় কোন বাস-ট্রেন যায়')}</small></div>${icon('chevR', 18)}</a>`; };
export const isFood = value => ['restaurant', 'natural'].includes(String(value || '').split('|')[0]);
export function fillForm(f, d) {
  const v = { ...d, features: (d.features || []).join(', '), tags: (d.tags || []).join(', '), open: /^\d/.test(d.hours || '') ? d.hours.split('-')[0] : '', close: /^\d/.test(d.hours || '') ? d.hours.split('-')[1] : '' };
  [...f.elements].forEach(el => { if (el.name && !['checkbox', 'radio', 'file'].includes(el.type) && v[el.name] != null) el.value = String(v[el.name]); });
  if (f.h24) f.h24.checked = d.hours === '24h';
  if (f.halal) f.halal.checked = !!d.halal;
  f.querySelectorAll('[name=off]').forEach(el => { el.checked = (d.off || []).includes(+el.value); });
  if (f.lat && d.lat != null) setLoc(f, d.lat, d.lng);
  if (f.nameEn?.value) f.nameEn.dataset.own = '1';             // an English name already there is the person's own
  if (f.tags?.value) f.tags.dataset.own = '1';
  const ap = f.querySelector('[data-areapick] span');
  if (ap && d.area) ap.textContent = areaName(d.area);
}
// Terms and privacy text as written by the admin: a blank line starts a new paragraph, "## " a heading, a short "Label:" is bold
const legalHtml = doc => ((LANG() === 'en' && doc?.en) || doc?.bn || '').split(/\n\s*\n/).map(x => x.trim()).filter(Boolean).map(x => x.startsWith('## ')
  ? `<h3>${esc(x.slice(3).trim())}</h3>` : `<p>${esc(x).replace(/\n/g, '<br>').replace(/^([^:।.<]{2,30}):\s/, '<b>$1:</b> ')}</p>`).join('');
export const termsHtml = () => legalHtml(S.D.terms);

// Runs once at start-up, in the original order (main.js calls it after every module has loaded).
export function init() {
  /* ---------------- add / post ---------------- */
  pages.add = () => {
    // One grid of cards for everything that can be added: the categories, then ads (and, on the website, promotion).
    // One searchable list of everything that can be added (a settings-style list, unlike Explore's grid of category cards):
    // a solid round icon, the name and what it covers in full, and whether it is free.
    const row = (href, c, ic, title, sub, paid, keys = '') => `<a href="${href}" style="--c:${esc(c)}" data-k="${esc(norm(title + ' ' + sub + ' ' + keys))}">
        <span class="ai">${icon(ic, 21)}</span><span class="at"><b>${esc(title)}</b><small>${esc(sub)}</small></span>
        <i class="tag ${paid ? 'ad' : 'ok'}">${T(paid ? 'পেইড' : 'ফ্রি')}</i>${icon('chevR', 18)}</a>`;
    const ads = [['job', 'briefcase', '#f2711c', 'চাকরির বিজ্ঞাপন', 'আপনার প্রতিষ্ঠানে লোক নিন'],
      ['rent', 'home', '#4f6bed', 'বাসা / ফ্ল্যাট ভাড়া', 'টু-লেট বিজ্ঞাপন দিন'],
      ['mess', 'bed', '#0f9fa8', 'মেস / সিট ভাড়া', 'খালি সিটের খবর দিন'],
      ['tuition', 'cap', '#7c5cff', 'টিউশন', 'গৃহশিক্ষক খুঁজুন বা টিউশনি দিন']].filter(() => S.D.site?.classifieds !== 'hide');
    return `${topbar(T('কী যোগ করতে চান?'))}
      ${S.ME ? '' : `<div class="note">${icon('user', 18)}<span>${T('যোগ করতে অ্যাকাউন্ট লাগবে।')} <a href="#/login?next=/add" style="font-weight:700;color:var(--brand)">${T('লগইন / অ্যাকাউন্ট খুলুন')}</a></span></div>`}
      <p class="addlead">${T('সবকিছু যোগ করা ফ্রি। অ্যাডমিন যাচাই করে প্রকাশ করেন।')}</p>
      <label class="search addq">${icon('search', 18)}<input type="search" data-addq placeholder="${T('খুঁজুন: দোকান, মসজিদ, বাসা ভাড়া…')}" aria-label="${T('কী যোগ করবেন খুঁজুন')}" autocomplete="off" enterkeyhint="search"></label>
      <nav class="addlist" aria-label="${T('কী যোগ করতে চান?')}">${S.D.categories.map(c => row(`#/post/listing?mode=free&cat=${esc(c.id)}`, c.color, c.icon, catName(c),
        Object.keys(c.subs || {}).slice(0, 4).map(k => subName(c, k)).join(', '), false,
        Object.keys(c.subs || {}).map(k => subName(c, k) + ' ' + (c.subs[k] || '') + ' ' + (c.subsEn?.[k] || '')).join(' ') + ' ' + c.bn + ' ' + c.en)).join('')}
        ${ads.map(([to, ic, c, t, d]) => row('#/post/' + to, c, ic, T(t), T(d))).join('')}
        ${NO_PAY ? '' : row('#/post/listing?mode=paid', '#f59e0b', 'sparkle', T('ব্যবসার প্রচার'), T('হোমপেজে "জনপ্রিয়" অংশে দেখান'), true)}</nav>
      <p class="addnone muted" hidden>${T('মিলছে না? নিকটতম ক্যাটাগরি বেছে নিন — অ্যাডমিন ঠিক জায়গায় সরিয়ে দেবেন।')}</p>`;
  };
  pages.edit = ([type, id]) => {
    if (!S.ME) { go('#/login?next=' + encodeURIComponent('/edit/' + type + '/' + id)); return ''; }
    const key = type + ':' + id;
    if (cache.edit?.key !== key) {
      (type === 'listing' ? api('/my/listings/' + id) : api('/my').then(r => { cache.my = r; const a = r.classifieds.find(x => x.id === id); if (!a) throw new Error(T('পাওয়া যায়নি')); return a; }))
        .then(doc => { cache.edit = { key, doc }; render(); }).catch(e => { toast(e.message); go('#/account'); });
      return `${topbar(T('সম্পাদনা'))}<div class="boot"><div class="spinner"></div></div>`;
    }
    const doc = cache.edit.doc;
    if (pages.edit.filled !== key) { MEDIA.images = (doc.images || []).map(url => ({ url })); MEDIA.videos = (doc.videos || []).map(url => ({ url })); pages.edit.filled = key; }
    return pages.post([type === 'listing' ? 'listing' : doc.kind], new URLSearchParams(), doc);
  };
  pages.post = ([what], p, edit) => {
    if (!S.ME) { go('#/login?next=' + encodeURIComponent('/post/' + what + (p.toString() ? '?' + p : ''))); return ''; }
    if (pages.post.done) { const d = pages.post.done; pages.post.done = null;
      return `${topbar(T('জমা হয়েছে'))}${empty(T('জমা হয়েছে!'), T(d), `<a class="btn sm" href="#/account${what === 'listing' ? '' : '?tab=ads'}">${T('আমার অ্যাকাউন্ট')}</a>`, 'check')}`; }
    // the area is chosen in a sheet with a search box and the town grouped by side (see areaPickSheet), not a long drop-down
    const myArea = ls.get('area', '');
    const areaSel = `<input type="hidden" name="area" value="${esc(myArea)}"><button type="button" class="areapick" data-areapick>
      <span>${esc(myArea ? areaName(myArea) : T('এলাকা বাছুন'))}</span>${icon('chevD', 18)}</button>`;
    const editNote = edit ? `<div class="note warn">${icon('edit', 18)}<span>${T(edit.review === 'approved' || edit.review === 'rejected' ? 'পরিবর্তন জমা দিলে অ্যাডমিন আবার যাচাই করবেন, ততক্ষণ এটি অ্যাপে দেখাবে না।' : 'পরিবর্তন জমা দিন — অ্যাডমিন যাচাই করে প্রকাশ করবেন।')}</span></div>` : '';
    const editAttr = edit ? ` data-edit="${esc(edit.id)}"` : '';
    if (what === 'listing') {
      const mode = !edit && p.get('mode') === 'paid' && !NO_PAY ? 'paid' : 'free', groups = listingCats(mode);
      const pick = p.get('cat') && S.CAT[p.get('cat')] ? `${p.get('cat')}|${p.get('sub') || ''}` : '';      // opened from a category page
      const first = groups.find(g => !pick || g.c.id === pick.split('|')[0]) || groups[0];
      const exVal = edit ? `${edit.cat}|${edit.sub}` : pick && pick.split('|')[1] ? pick : first ? `${first.c.id}|${first.subs[0]}` : '';
      const ex = nameExample(exVal);
      return `${topbar(T(edit ? 'তথ্য সম্পাদনা' : mode === 'paid' ? 'ব্যবসার প্রচার' : 'তথ্য যোগ করুন'))}
      ${editNote || `<div class="note">${icon(mode === 'paid' ? 'store' : 'landmark', 18)}<span>${T(mode === 'paid' ? 'তথ্য দিন, প্যাকেজ বাছুন, তারপর বিকাশ/নগদে পেমেন্ট করুন। যাচাইয়ের পর প্রকাশিত হবে।' : 'যেকোনো দোকান, সেবা বা প্রতিষ্ঠানের তথ্য ফ্রিতে যোগ করুন। অ্যাডমিন যাচাই করে প্রকাশ করবেন।')}</span></div>`}
      <form class="form" data-addlisting="${mode}"${editAttr}>
        <h3 class="fsec">${T('মৌলিক তথ্য')}</h3>
        <label class="field"><span>${T('নাম (বাংলা)')} *</span><input name="name" required maxlength="120" placeholder="${esc(ex[0])}"></label>
        <label class="field"><span>${T('নাম (English)')}</span><input name="nameEn" maxlength="120" placeholder="${esc(ex[1])}" autocapitalize="words"><em>${T('বাংলা নাম থেকে নিজে বসে — বানান ঠিক না হলে বদলে দিন')}</em></label>
        ${edit ? `<label class="field"><span>${T('ধরন')}</span><input value="${esc(subLabel(edit))}" disabled></label>`
          : `<label class="field"><span>${T('ধরন')} *</span><select name="catsub" required>${groups.map(g => `<optgroup label="${esc(catName(g.c))}">${g.subs.map((s, i) => `<option value="${g.c.id}|${s}" ${pick === `${g.c.id}|${s}` || (pick === `${g.c.id}|` && !i) ? 'selected' : ''}>${esc(subName(g.c, s))}</option>`).join('')}</optgroup>`).join('')}</select></label>`}
        <div class="two"><label class="field"><span>${T('এলাকা')} *</span>${areaSel}</label>
          <label class="field"><span>${T('ফোন')}</span><input name="phone" inputmode="tel" placeholder="01XXXXXXXXX" value="${mode === 'paid' ? esc(S.ME.phone) : ''}"></label></div>
        <label class="field"><span>${T('বিবরণ')}</span><textarea name="about" maxlength="3000" placeholder="${T('সেবা, বিশেষত্ব, সুবিধা…')}"></textarea></label>
        <label class="field"><span>${T('বিবরণ (English)')}</span><textarea name="aboutEn" maxlength="3000" placeholder="${T('ঐচ্ছিক')}"></textarea></label>
        <label class="field"><span>${T('ছোট নোট')}</span><input name="note" maxlength="400" placeholder="${T('যেমন: শুক্রবার জুমার পর খোলে')}"><em>${T('তালিকায় নামের নিচে দেখায়')}</em></label>
        <div class="two"><label class="field"><span>${T('সুবিধা')}</span><input name="features" maxlength="400" placeholder="${T('পার্কিং, হোম ডেলিভারি')}"><em>${T('কমা দিয়ে আলাদা করুন')}</em></label>
          <label class="field"><span>${T('সার্চ কীওয়ার্ড')}</span><input name="tags" maxlength="400" value="${esc(edit ? '' : keywordsFor(exVal))}" placeholder="kacchi, তেহারি, biryani"><em>${T('ধরন অনুযায়ী নিজে বসে — দরকার হলে বদলান')}</em></label></div>
        <label class="switch" data-halalrow${isFood(edit ? edit.cat : exVal) ? '' : ' hidden'}><span>${icon('halal', 16)} ${T('হালাল খাবার')}<small>${T('রেস্টুরেন্ট বা খাবারের দোকান হলে')}</small></span><input type="checkbox" name="halal"></label>

        <h3 class="fsec">${T('যোগাযোগ ও অবস্থান')}</h3>
        <label class="field"><span>${T('বিকল্প ফোন')}</span><input name="phone2" inputmode="tel" placeholder="01XXXXXXXXX"></label>
        <div class="field"><span>${T('আরও নম্বর (পদবিসহ)')}</span><div class="crows" data-crows>${(edit?.contacts || []).map(c => contactRow(c)).join('')}</div>
          <datalist id="croles">${CROLES.map(r => `<option value="${esc(T(r))}">`).join('')}</datalist>
          <button type="button" class="btn sm ghost" data-addcrow style="align-self:flex-start">${icon('plus', 16)}${T('নম্বর যোগ করুন')}</button>
          <em>${T('যেমন ম্যানেজার, রিসেপশন, জরুরি বিভাগ, হোয়াটসঅ্যাপ')}</em></div>
        <div class="two"><label class="field"><span>${T('ওয়েবসাইট')}</span><input name="web" type="url" placeholder="https://"></label>
          <label class="field"><span>${T('ফেসবুক পেজ')}</span><input name="facebook" type="url" placeholder="https://facebook.com/…"></label></div>
        <label class="field"><span>${T('ঠিকানা')}</span><input name="address" maxlength="200" placeholder="${T('রাস্তা, ল্যান্ডমার্ক')}"></label>
        ${locField()}

        <h3 class="fsec">${T('সময় ও দাম')}</h3>
        <label class="switch"><span>${T('২৪ ঘণ্টা খোলা')}</span><input type="checkbox" name="h24"></label>
        <div class="two"><label class="field"><span>${T('খোলে')}</span><input name="open" type="time"></label><label class="field"><span>${T('বন্ধ হয়')}</span><input name="close" type="time"></label></div>
        <div class="field"><span>${T('সাপ্তাহিক বন্ধ')}</span><div class="days">${WDAYS.map((d, i) => `<label><input type="checkbox" name="off" value="${i}"><span>${T(d)}</span></label>`).join('')}</div></div>
        <label class="field"><span>${T('আনুমানিক খরচ (৳)')}</span><input name="price" inputmode="numeric"><em>${T('রেস্টুরেন্টে জনপ্রতি, হোটেলে প্রতি রাত, সার্ভিসে শুরুর দাম')}</em></label>

        <h3 class="fsec">${T('ছবি ও ভিডিও')}</h3>
        ${mediaField()}
        ${mode === 'paid' && !edit ? `<div class="field"><span>${T('প্যাকেজ বাছুন')} *</span>${planCards(S.D.plans?.[0]?.id)}</div>` : ''}
        <label class="check"><input type="checkbox" required><span>${T('আমি নিশ্চিত করছি তথ্যগুলো সঠিক এবং প্রকাশের অনুমতি আছে।')}</span></label>
        ${termsTick()}
        <button class="btn block" type="submit">${T(edit ? 'পরিবর্তন জমা দিন' : mode === 'paid' ? 'পরবর্তী: পেমেন্ট' : 'জমা দিন')}</button></form>`;
    }
    const k = KINDS[what]; if (!k) return pages.notfound();
    const sel = (name, key) => `<select name="${name}"><option value="">—</option>${OPTS[key].map(([v, l]) => `<option value="${v}">${T(l)}</option>`).join('')}</select>`;
    const extra = what === 'job' ? `
        <div class="two"><label class="field"><span>${T('প্রতিষ্ঠানের নাম')}</span><input name="company" maxlength="120"></label><label class="field"><span>${T('চাকরির ধরন')}</span>${sel('jobType', 'jobType')}</label></div>
        <div class="two"><label class="field"><span>${T('বেতন (৳/মাস)')}</span><input name="price" inputmode="numeric"></label><label class="field"><span>${T('পদ সংখ্যা')}</span><input name="vacancies" inputmode="numeric"></label></div>
        <label class="field"><span>${T('যোগ্যতা')}</span><input name="qualification" maxlength="400"></label>
        <div class="two"><label class="field"><span>${T('অভিজ্ঞতা')}</span><input name="experience" maxlength="60"></label><label class="field"><span>${T('আবেদনের শেষ তারিখ')}</span><input name="deadline" type="date"></label></div>
        <label class="field"><span>${T('আবেদনের নিয়ম')}</span><textarea name="howToApply" maxlength="500" placeholder="${T('সিভি পাঠানোর ঠিকানা, ইমেইল বা সরাসরি যোগাযোগ')}"></textarea></label>`
      : what === 'tuition' ? `
        <div class="two"><label class="field"><span>${T('আপনি কী চান')} *</span><select name="tuitionType" required>${OPTS.tuitionType.map(([v, l]) => `<option value="${v}">${T(l)}</option>`).join('')}</select></label>
          <label class="field"><span>${T('সম্মানী (৳/মাস)')}</span><input name="price" inputmode="numeric"></label></div>
        <label class="field"><span>${T('বিষয়')}</span><input name="subject" maxlength="200" placeholder="${T('যেমন: গণিত, ইংরেজি, সব বিষয়')}"></label>
        <div class="two"><label class="field"><span>${T('শ্রেণি')}</span><input name="classLevel" maxlength="60" placeholder="${T('যেমন: ৮ম শ্রেণি, এসএসসি')}"></label><label class="field"><span>${T('মাধ্যম')}</span>${sel('medium', 'medium')}</label></div>
        <div class="two"><label class="field"><span>${T('সপ্তাহে কত দিন')}</span><input name="daysPerWeek" inputmode="numeric"></label><label class="field"><span>${T('শিক্ষার্থী সংখ্যা')}</span><input name="students" inputmode="numeric"></label></div>
        <div class="two"><label class="field"><span>${T('শিক্ষক')}</span>${sel('tutorGender', 'tutorGender')}</label><label class="field"><span>${T('যোগ্যতা')}</span><input name="qualification" maxlength="400" placeholder="${T('যেমন: বিশ্ববিদ্যালয়ের ছাত্র/ছাত্রী')}"></label></div>`
      : what === 'rent' ? `
        <div class="two"><label class="field"><span>${T('ধরন')}</span>${sel('propertyType', 'propertyType')}</label><label class="field"><span>${T('ভাড়া (৳/মাস)')} *</span><input name="price" inputmode="numeric" required></label></div>
        <div class="two"><label class="field"><span>${T('রুম')}</span><input name="rooms" inputmode="numeric"></label><label class="field"><span>${T('বাথরুম')}</span><input name="baths" inputmode="numeric"></label></div>
        <div class="two"><label class="field"><span>${T('আয়তন (বর্গফুট)')}</span><input name="size" inputmode="numeric"></label><label class="field"><span>${T('তলা')}</span><input name="floor" maxlength="20"></label></div>
        <label class="field"><span>${T('কবে থেকে')}</span><input name="availableFrom" type="date"></label>
        <label class="field"><span>${T('সুবিধা')}</span><input name="facilities" maxlength="400" placeholder="${T('গ্যাস, লিফট, পার্কিং, জেনারেটর…')}"></label>`
      : `
        <div class="two"><label class="field"><span>${T('সিটের ধরন')}</span>${sel('seatType', 'seatType')}</label><label class="field"><span>${T('কাদের জন্য')}</span>${sel('gender', 'gender')}</label></div>
        <div class="two"><label class="field"><span>${T('ভাড়া (৳/মাস)')} *</span><input name="price" inputmode="numeric" required></label><label class="field"><span>${T('খালি সিট')}</span><input name="seats" inputmode="numeric"></label></div>
        <label class="field"><span>${T('কবে থেকে')}</span><input name="availableFrom" type="date"></label>
        <label class="field"><span>${T('সুবিধা')}</span><input name="facilities" maxlength="400" placeholder="${T('খাবার, ওয়াই-ফাই, বিদ্যুৎ বিল সহ…')}"></label>`;
    return `${topbar(T(k.bn) + ' — ' + T(edit ? 'সম্পাদনা' : 'বিজ্ঞাপন'))}
      ${editNote || `<div class="note">${icon('megaphone', 18)}<span>${T('বিজ্ঞাপন সম্পূর্ণ ফ্রি। অ্যাডমিন যাচাইয়ের পর {n} দিন দেখাবে।', { n: num(30) })}</span></div>`}
      <form class="form" data-addclassified="${what}"${editAttr}>
        <label class="field"><span>${T('শিরোনাম')} *</span><input name="title" required maxlength="120" placeholder="${T(what === 'job' ? 'যেমন: সেলসম্যান নিয়োগ' : what === 'rent' ? 'যেমন: ২ রুমের ফ্যামিলি বাসা ভাড়া' : what === 'tuition' ? 'যেমন: ৮ম শ্রেণির গণিতের জন্য শিক্ষক চাই' : 'যেমন: ছাত্রদের মেসে সিট খালি')}"></label>
        ${extra}
        <label class="field"><span>${T('বিস্তারিত')}</span><textarea name="description" maxlength="3000"></textarea></label>
        <div class="two"><label class="field"><span>${T('এলাকা')}</span>${areaSel}</label><label class="field"><span>${T('ঠিকানা')}</span><input name="address" maxlength="200"></label></div>
        ${what === 'job' ? '' : locField()}
        <div class="two"><label class="field"><span>${T('যোগাযোগের নাম')}</span><input name="contactName" maxlength="60" value="${esc(S.ME.name)}"></label>
          <label class="field"><span>${T('মোবাইল')} *</span><input name="phone" required inputmode="tel" value="${esc(S.ME.phone)}"></label></div>
        <label class="field"><span>WhatsApp</span><input name="whatsapp" inputmode="tel" placeholder="${T('ঐচ্ছিক')}"></label>
        ${mediaField()}
        <label class="check"><input type="checkbox" required><span>${T('আমি নিশ্চিত করছি বিজ্ঞাপনের তথ্য সঠিক।')}</span></label>
        ${termsTick()}
        <button class="btn block" type="submit">${T(edit ? 'পরিবর্তন জমা দিন' : 'বিজ্ঞাপন জমা দিন')}</button></form>`;
  };
  pages.pay = ([lid]) => {
    if (!S.ME) { go('#/login?next=/pay/' + lid); return ''; }
    const my = cache.my;
    if (!my) { api('/my').then(r => { cache.my = r; render(); }).catch(e => toast(e.message)); return `${topbar(T('পেমেন্ট'))}<div class="boot"><div class="spinner"></div></div>`; }
    const l = my.listings.find(x => x.id === lid);
    if (!l) return `${topbar(T('পেমেন্ট'))}${empty(T('পাওয়া যায়নি'), '')}`;
    if (NO_PAY) return `${topbar(T('পেমেন্ট'))}${empty(T('অ্যাপ থেকে প্যাকেজ কেনা যায় না'), T('আপনার তালিকার অবস্থা "আমার অ্যাকাউন্ট"-এ দেখতে পাবেন।'), `<a class="btn sm" href="#/account">${T('আমার অ্যাকাউন্ট')}</a>`, 'store')}`;
    if (l.state === 'payment_review') return `${topbar(T('পেমেন্ট'))}${empty(T('পেমেন্ট যাচাই চলছে'), T('আপনার পেমেন্ট পেয়েছি। যাচাই শেষে প্রকাশিত হবে।'), `<a class="btn sm" href="#/account">${T('আমার অ্যাকাউন্ট')}</a>`, 'clock')}`;
    const pay = S.D.payment || {}, sel = pages.pay.plan || l.plan || S.D.plans?.[0]?.id, plan = (S.D.plans || []).find(x => x.id === sel);
    const methods = [['bkash', 'বিকাশ'], ['nagad', 'নগদ'], ['rocket', 'রকেট']].filter(m => pay[m[0]]);
    const method = pages.pay.method && pay[pages.pay.method] ? pages.pay.method : methods[0]?.[0];
    return `${topbar(T('পেমেন্ট'))}
      <div class="paysum"><small>${T('তালিকা')}</small><b>${esc(l.name)}</b></div>
      <h4>${T('প্যাকেজ')}</h4><form data-planpick>${planCards(sel)}</form>
      ${methods.length ? `<h4>${T('পেমেন্ট মাধ্যম')}</h4><div class="seg">${methods.map(([k, v]) => `<button class="${k === method ? 'on' : ''}" data-paymethod="${k}" style="flex:1">${T(v)}</button>`).join('')}</div>
      <div class="payhow"><div class="amt">${plan ? money(plan.price) : ''}</div>
        <ol><li>${T('{m} অ্যাপ থেকে "Send Money" করুন', { m: T(methods.find(m => m[0] === method)[1]) })}</li>
        <li>${T('নম্বর:')} <b class="copy" data-copy="${esc(pay[method])}">${esc(num(pay[method]))} ${icon('layers', 14)}</b> <span class="muted">(${esc(pay.type || 'Personal')})</span></li>
        <li>${T('পরিমাণ:')} <b>${plan ? money(plan.price) : ''}</b></li><li>${T('টাকা পাঠানোর পর নিচে Transaction ID দিন')}</li></ol>
        ${loc(pay, 'note') ? `<p class="muted" style="font-size:13px;margin:8px 0 0">${esc(loc(pay, 'note'))}</p>` : ''}</div>
      <form class="form" data-pay="${esc(lid)}" style="margin-top:14px">
        <label class="field"><span>Transaction ID (TrxID) *</span><input name="trx" required maxlength="30" autocapitalize="characters" placeholder="8N7A6B5C4D"></label>
        <label class="field"><span>${T('যে নম্বর থেকে পাঠিয়েছেন')} *</span><input name="sender" required inputmode="tel" value="${esc(S.ME.phone)}"></label>
        <button class="btn block" type="submit">${T('পেমেন্ট জমা দিন')}</button></form>`
      : `<div class="note warn">${icon('info', 16)}<span>${T('অনলাইন পেমেন্ট নম্বর এখনো যোগ করা হয়নি। অ্যাডমিনের সাথে যোগাযোগ করুন।')}</span></div>`}`;
  };
  pages.explore = () => {
    const counts = {}; items().forEach(i => counts[i.cat] = (counts[i.cat] || 0) + 1);
    return `${topbar(T('এক্সপ্লোর'))}
      <div class="grid2">${S.D.categories.map(c => `<a class="gcard" href="${c.id === 'emergency' ? '#/emergency' : '#/c/' + c.id}" style="padding:18px;gap:14px">
        <span class="catt" style="width:auto;align-items:flex-start"><span style="--c:${esc(c.color)};width:54px;height:54px;border-radius:17px">${icon(c.icon, 24)}</span></span>
        <div><b style="display:block;font-size:15px">${esc(catName(c))}</b><small class="muted">${T('{n}টি তথ্য', { n: num(counts[c.id] || 0) })}</small></div></a>`).join('')}</div>
      ${showClassifieds() ? `<section class="sec"><div class="sechead"><h2>${T('ভাড়া ও চাকরি')}</h2></div><div class="ktiles">${Object.entries(KINDS).map(([k, v]) =>
        `<a href="#/ads/${k}" style="--c:${v.color}"><span>${icon(v.icon, 22)}</span><b>${T(v.bn)}</b><small>${T('{n}টি বিজ্ঞাপন', { n: num(S.D.classifiedCounts?.[k] || 0) })}</small></a>`).join('')}</div></section>` : ''}
      <a class="bizcta" href="#/offers" style="margin-top:18px"><span>${icon('tag', 22)}</span><div><b>${T('অফার ও কুপন')}</b><small>${T('{n}টি প্রতিষ্ঠানে অফার চলছে', { n: num(Object.keys(S.D.offers || {}).length) })}</small></div>${icon('chevR', 18)}</a>
      ${transportCta()}
      <section class="sec"><div class="sechead"><h2>${T('শীঘ্রই আসছে')}</h2></div><div class="pills wrap">${[['droplet', 'রক্তদাতা নেটওয়ার্ক'], ['calendar', 'ইভেন্ট']]
        .map(([i, t]) => `<span class="pill sm">${icon(i, 15)}${T(t)}</span>`).join('')}</div></section>`;
  };
  pages.saved = () => {
    const list = saved().map(getItem).filter(Boolean);
    return `${topbar(T('সেভ করা'))}${list.length ? `<div class="grid2">${list.map(gcard).join('')}</div>`
      : empty(T('এখনো কিছু সেভ করেননি'), T('পছন্দের জায়গার হার্ট চিহ্নে চাপুন, এখানে জমা থাকবে।'), `<a class="btn sm" href="#/explore">${T('এক্সপ্লোর করুন')}</a>`, 'heart')}`;
  };
  pages.profile = () => {
    const t = ls.get('theme', 'auto'), site = S.D.site || {};
    const android = /Android/i.test(navigator.userAgent) && !APP_UA && S.D.app?.file;
    return `${topbar(T('প্রোফাইল'))}
    ${S.ME ? `<a class="profilehead" href="#/account"><span class="avatar">${esc(S.ME.name[0])}</span><div style="flex:1"><b>${esc(S.ME.name)}</b><span class="muted" style="font-size:13px">${T('আমার ব্যবসা, বিজ্ঞাপন ও সেটিংস')}</span></div>${icon('chevR', 18)}</a>
      <div class="panel" style="margin-top:12px">
        <a class="li" href="#/account?tab=biz"><span class="ib">${icon('store', 18)}</span><div>${T('আমার প্রতিষ্ঠান')}<small>${T('যোগ করুন বা তথ্য সম্পাদনা করুন')}</small></div>${icon('chevR', 18)}</a>
        <a class="li" href="#/account?tab=coupons"><span class="ib">${icon('tag', 18)}</span><div>${T('অফার ও কুপন দিন')}<small>${T('প্রতিষ্ঠান বেছে কুপন দিন')}</small></div>${icon('chevR', 18)}</a></div>`
      : `<div class="authpromo"><span class="brandmark">${LOGO}</span><div><b>${T('অ্যাকাউন্ট খুলুন')}</b><small>${T('রিভিউ দিন, ব্যবসা যুক্ত করুন, ফ্রি বিজ্ঞাপন দিন')}</small></div>
        <a class="btn sm" href="#/login?next=/account">${T('লগইন')}</a></div>${googleBtn() ? `<div style="margin:10px 0 0">${googleBtn()}</div>` : ''}`}
    <div class="stat3"><div><b>${num(saved().length)}</b><small>${T('সেভ করা')}</small></div><div><b>${num(ls.get('recent', []).length)}</b><small>${T('দেখেছেন')}</small></div><div><b>${num(S.D.listings.length)}</b><small>${T('মোট তথ্য')}</small></div></div>
    <div class="panel">
      <div class="li"><span class="ib">${icon('globe', 18)}</span><div>${T('ভাষা')}</div><div class="seg" style="flex:none">${[['bn', 'বাংলা'], ['en', 'English']].map(([k, v]) => `<button class="${LANG() === k ? 'on' : ''}" data-setlang="${k}">${v}</button>`).join('')}</div></div>
      <div class="li"><span class="ib">${icon('moon', 18)}</span><div>${T('থিম')}</div><div class="seg" style="flex:none">${[['auto', 'অটো'], ['light', 'লাইট'], ['dark', 'ডার্ক']].map(([k, v]) => `<button class="${t === k ? 'on' : ''}" data-theme-set="${k}">${T(v)}</button>`).join('')}</div></div>
      <button class="li" data-areasheet><span class="ib">${icon('pin', 18)}</span><div>${T('আমার এলাকা')}<small>${esc(areaName(ls.get('area', '')) || T('পুরো যশোর'))}</small></div>${icon('chevR', 18)}</button>
      <div class="li"><span class="ib">${icon('nav', 18)}</span><div>${T('লোকেশন')}<small>${T(S.here ? 'চালু — দূরত্ব দেখানো হচ্ছে' : 'বন্ধ')}</small></div>${S.here ? `<button class="btn sm ghost" data-forgetloc>${T('বন্ধ করুন')}</button>` : `<button class="btn sm" data-locate>${T('চালু করুন')}</button>`}</div>
    </div>
    <div class="panel">
      ${android ? `<a class="li" href="/download/jashore360.apk"><span class="ib">${icon('download', 18)}</span><div>${T('অ্যান্ড্রয়েড অ্যাপ ডাউনলোড')}<small>v${esc(S.D.app.versionName)}</small></div>${icon('chevR', 18)}</a>` : ''}
      <a class="li" href="#/add"><span class="ib">${icon('store', 18)}</span><div>${T(NO_PAY ? 'তথ্য বা বিজ্ঞাপন যোগ করুন' : 'ব্যবসা যুক্ত করুন')}<small>${T(NO_PAY ? 'ফ্রি তথ্য, বাসা ভাড়া, মেস, চাকরি ও টিউশন' : 'অ্যাকাউন্ট খুলে প্যাকেজ বেছে নিন')}</small></div>${icon('chevR', 18)}</a>
      ${site.contactPhone ? `<a class="li" href="tel:${esc(site.contactPhone)}"><span class="ib">${icon('phone', 18)}</span><div>${T('যোগাযোগ')}<small class="tel">${esc(phoneNo(site.contactPhone))}</small></div>${icon('chevR', 18)}</a>` : ''}
      ${site.facebook ? `<a class="li" href="${esc(site.facebook)}" target="_blank" rel="noopener"><span class="ib">${icon('facebook', 18)}</span><div>${T('ফেসবুক পেজ')}</div>${icon('external', 16)}</a>` : ''}
      <button class="li" data-notices><span class="ib">${icon('bell', 18)}</span><div>${T('ঘোষণা ও আপডেট')}</div>${icon('chevR', 18)}</button>
      ${S.ME ? `<a class="li" href="#/account?tab=coupons"><span class="ib">${icon('tag', 18)}</span><div>${T('আমার কুপন')}${S.ME.coupons ? `<small>${T('{n}টি ব্যবহার করা বাকি', { n: num(S.ME.coupons) })}</small>` : ''}</div>${icon('chevR', 18)}</a>` : ''}
      <a class="li" href="#/offers"><span class="ib">${icon('tag', 18)}</span><div>${T('অফার ও কুপন')}</div>${icon('chevR', 18)}</a>
      <button class="li" data-hardrefresh><span class="ib">${icon('refresh', 18)}</span><div>${T('রিফ্রেশ করুন')}<small>${T('নতুন তথ্য আনুন — যেকোনো পেজের উপরে টেনে নামালেও হয়')}</small></div>${icon('chevR', 18)}</button>
      <a class="li" href="#/terms"><span class="ib">${icon('doc', 18)}</span><div>${T('শর্তাবলি')}</div>${icon('chevR', 18)}</a>
      <a class="li" href="#/privacy"><span class="ib">${icon('shield', 18)}</span><div>${T('গোপনীয়তা নীতি')}</div>${icon('chevR', 18)}</a>
      <a class="li" href="/"><span class="ib">${icon('info', 18)}</span><div>${T('Jashore360 সম্পর্কে')}<small>${esc(loc(site, 'about'))}</small></div>${icon('chevR', 18)}</a>
    </div>
    <p class="foot">${esc(loc(site, 'disclaimer'))}<br>${T('পেইড বিজ্ঞাপন সবসময় "Sponsored" চিহ্নিত থাকে এবং রেটিংকে প্রভাবিত করে না।')}</p>`;
  };
  pages.terms = () => `${topbar(T('শর্তাবলি'))}
    <div class="prose terms">${termsHtml() || `<p>${T('শর্তাবলি এখনো যোগ করা হয়নি।')}</p>`}</div>
    ${S.D.terms?.updated ? `<p class="muted" style="font-size:13px">${T('সর্বশেষ আপডেট')}: ${esc(fmtDate(S.D.terms.updated))}</p>` : ''}`;
  pages.privacy = () => `${topbar(T('গোপনীয়তা নীতি'))}
    <div class="prose terms">${legalHtml(S.D.privacy) || `<p>${T('এখনো যোগ করা হয়নি।')}</p>`}</div>
    ${S.D.privacy?.updated ? `<p class="muted" style="font-size:13px">${T('সর্বশেষ আপডেট')}: ${esc(fmtDate(S.D.privacy.updated))}</p>` : ''}`;
  pages.offers = () => {
    if (!cache.offers) api('/coupons').then(r => { cache.offers = r; if (location.hash.startsWith('#/offers')) render(); }).catch(e => toast(e.message));
    const list = cache.offers;
    return `${topbar(T('অফার ও কুপন'))}
      <div class="note">${icon('tag', 18)}<span>${T('কুপন নিন, দোকানে কোডটি দেখান — ছাড় পাবেন। নেওয়া কুপন "আমার অ্যাকাউন্ট → কুপন"-এ থাকে।')}</span></div>
      ${adStrip('offers', '', 'margin:0 0 16px')}
      ${!list ? '<div class="boot" style="min-height:160px"><div class="spinner"></div></div>'
        : list.length ? `<div class="tklist">${list.map(c => ticket(c, { listingLink: true })).join('')}</div>`
        : empty(T('এখন কোনো অফার নেই'), T('নতুন অফার এলে এখানে দেখাবে।'), '', 'tag')}`;
  };
  pages.notfound = () => `${topbar('')}${empty(T('পাওয়া যায়নি'), '', `<a class="btn sm" href="#/">${T('হোমে ফিরুন')}</a>`)}`;
}
