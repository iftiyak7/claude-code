/**
 * Cross-check the app's prayer times against an independent implementation
 * (the PrayTimes.org formulas, a different algorithm from the adhan library
 * the app uses) for every district of Bangladesh on every day of a year.
 *
 * Settings checked are the Bangladesh defaults — Karachi (Fajr/Isha 18°, the
 * method used by Islamic Foundation Bangladesh) and Hanafi Asr — plus Shafi'i
 * Asr on a sample.
 *
 * App starts are rounded UP and ends DOWN to the minute, so:
 *   start − exact ∈ [0, 60 s) and end − exact ∈ (−60 s, 0]
 * We allow ±40 s on top for the difference between the two algorithms.
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import PLACES from '../../geo/bd-places.json';
import { addDays } from '../dates';
import { DEFAULT_SETTINGS } from '../defaults';
import { activeWindow, prayerTimesFor } from '../prayer';

const rad = (d: number) => (d * Math.PI) / 180;
const deg = (r: number) => (r * 180) / Math.PI;
const fix = (a: number, b: number) => {
  a = a - b * Math.floor(a / b);
  return a < 0 ? a + b : a;
};

/** PrayTimes.org (Hamid Zarrabi-Zadeh) sun position. */
function sunPosition(jd: number) {
  const D = jd - 2451545.0;
  const g = fix(357.529 + 0.98560028 * D, 360);
  const q = fix(280.459 + 0.98564736 * D, 360);
  const L = fix(q + 1.915 * Math.sin(rad(g)) + 0.02 * Math.sin(rad(2 * g)), 360);
  const e = 23.439 - 0.00000036 * D;
  const RA = deg(Math.atan2(Math.cos(rad(e)) * Math.sin(rad(L)), Math.cos(rad(L)))) / 15;
  const eqt = q / 15 - fix(RA, 24);
  const decl = deg(Math.asin(Math.sin(rad(e)) * Math.sin(rad(L))));
  return { decl, eqt };
}

function julian(y: number, m: number, d: number) {
  if (m <= 2) {
    y -= 1;
    m += 12;
  }
  const A = Math.floor(y / 100);
  const B = 2 - A + Math.floor(A / 4);
  return Math.floor(365.25 * (y + 4716)) + Math.floor(30.6001 * (m + 1)) + d + B - 1524.5;
}

/** Independent exact times (UTC ms) for one day. */
function reference(date: string, lat: number, lng: number, asrFactor: number) {
  const [y, m, d] = date.split('-').map(Number);
  const jd = julian(y, m, d) - lng / (15 * 24);
  const midDay = (t: number) => fix(12 - sunPosition(jd + t / 24).eqt, 24);
  const angleTime = (angle: number, t: number, ccw: boolean) => {
    const { decl } = sunPosition(jd + t / 24);
    const noon = midDay(t);
    const v = (1 / 15) * deg(Math.acos((-Math.sin(rad(angle)) - Math.sin(rad(decl)) * Math.sin(rad(lat))) / (Math.cos(rad(decl)) * Math.cos(rad(lat)))));
    return noon + (ccw ? -v : v);
  };
  const asrAt = (t: number) => {
    const { decl } = sunPosition(jd + t / 24);
    const angle = -deg(Math.atan(1 / (asrFactor + Math.tan(rad(Math.abs(lat - decl))))));
    return angleTime(angle, t, false);
  };
  // iterate: each time is recomputed at its own approximate moment
  let t = { fajr: 5, sunrise: 6, dhuhr: 12, asr: 13, sunset: 18, isha: 18 };
  for (let i = 0; i < 4; i++) {
    t = {
      fajr: angleTime(18, t.fajr, true),
      sunrise: angleTime(0.833, t.sunrise, true),
      dhuhr: midDay(t.dhuhr),
      asr: asrAt(t.asr),
      sunset: angleTime(0.833, t.sunset, false),
      isha: angleTime(18, t.isha, false),
    };
  }
  const base = Date.UTC(y, m - 1, d);
  const ms = (h: number) => base + (h - lng / 15) * 3_600_000;
  return { fajr: ms(t.fajr), sunrise: ms(t.sunrise), transit: ms(t.dhuhr), asr: ms(t.asr), sunset: ms(t.sunset), isha: ms(t.isha) };
}

const SLACK = 40_000;
const startOk = (app: Date, exact: number) => {
  const d = app.getTime() - exact;
  return d >= -SLACK && d < 60_000 + SLACK;
};
const endOk = (app: Date, exact: number) => {
  const d = app.getTime() - exact;
  return d <= SLACK && d > -60_000 - SLACK;
};

const districts = (PLACES as { t: string; en: string; lat: number; lng: number }[]).filter((p) => p.t === 'd');

test('prayer times match an independent algorithm for all 64 districts, every day of 2027 (Karachi + Hanafi)', () => {
  assert.equal(districts.length, 64);
  let checked = 0;
  let worst = 0;
  for (const p of districts) {
    const s = { ...DEFAULT_SETTINGS, location: { lat: p.lat, lng: p.lng } };
    for (let i = 0; i < 365; i++) {
      const date = addDays('2027-01-01', i);
      const app = prayerTimesFor(date, s);
      const ref = reference(date, p.lat, p.lng, 2);
      const refNext = reference(addDays(date, 1), p.lat, p.lng, 2);
      const where = `${p.en} ${date}`;
      // Karachi method adds 1 minute to Dhuhr after zawal
      const checks: [string, boolean, number][] = [
        ['fajr start', startOk(app.fajr, ref.fajr), app.fajr.getTime() - ref.fajr],
        ['fajr end (sunrise)', endOk(app.ends.fajr, ref.sunrise - 60_000), app.ends.fajr.getTime() - ref.sunrise],
        ['dhuhr start', startOk(app.dhuhr, ref.transit + 60_000), app.dhuhr.getTime() - ref.transit - 60_000],
        ['dhuhr end', endOk(app.ends.dhuhr, ref.asr), app.ends.dhuhr.getTime() - ref.asr],
        ['asr start', startOk(app.asr, ref.asr), app.asr.getTime() - ref.asr],
        ['asr end (sunset)', endOk(app.ends.asr, ref.sunset), app.ends.asr.getTime() - ref.sunset],
        ['maghrib start', startOk(app.maghrib, ref.sunset), app.maghrib.getTime() - ref.sunset],
        ['maghrib end', endOk(app.ends.maghrib, ref.isha), app.ends.maghrib.getTime() - ref.isha],
        ['isha start', startOk(app.isha, ref.isha), app.isha.getTime() - ref.isha],
        ['isha end (next fajr)', endOk(app.ends.isha, refNext.fajr), app.ends.isha.getTime() - refNext.fajr],
      ];
      for (const [name, ok, diff] of checks) {
        assert.ok(ok, `${where} ${name} off by ${Math.round(diff / 1000)} s`);
        worst = Math.max(worst, Math.abs(diff));
        checked++;
      }
      // Fajr's last minute is the minute before the shown sunrise
      assert.equal(app.ends.fajr.getTime() + 60_000, app.sunrise.getTime(), `${where} fajr end vs sunrise`);
      // windows follow each other without gaps or overlaps
      assert.ok(app.fajr < app.ends.fajr && app.ends.fajr < app.dhuhr && app.dhuhr < app.ends.dhuhr, where);
      assert.ok(app.ends.dhuhr < app.asr && app.asr < app.ends.asr && app.ends.asr < app.maghrib, where);
      assert.ok(app.maghrib < app.ends.maghrib && app.ends.maghrib < app.isha && app.isha < app.ends.isha, where);
      assert.ok(app.isha < app.midnight && app.midnight < app.ends.isha, where);
    }
  }
  console.log(`  ${checked} time checks, worst difference ${Math.round(worst / 1000)} s`);
});

test("Shafi'i Asr also matches (sample of districts and dates)", () => {
  for (const p of districts.filter((_, i) => i % 8 === 0)) {
    const s = { ...DEFAULT_SETTINGS, madhab: 'shafi' as const, location: { lat: p.lat, lng: p.lng } };
    for (let i = 0; i < 365; i += 7) {
      const date = addDays('2027-01-01', i);
      const app = prayerTimesFor(date, s);
      const ref = reference(date, p.lat, p.lng, 1);
      assert.ok(startOk(app.asr, ref.asr), `${p.en} ${date} shafi asr`);
      assert.ok(endOk(app.ends.dhuhr, ref.asr), `${p.en} ${date} dhuhr end`);
    }
  }
});

test('minute adjustments move both the start and the matching end', () => {
  const base = prayerTimesFor('2027-03-10', DEFAULT_SETTINGS);
  const adj = prayerTimesFor('2027-03-10', { ...DEFAULT_SETTINGS, prayerAdjust: { asr: 2, maghrib: 3 } });
  const min = (a: Date, b: Date) => Math.round((a.getTime() - b.getTime()) / 60_000);
  assert.ok(Math.abs(min(adj.asr, base.asr) - 2) <= 1);
  assert.ok(Math.abs(min(adj.ends.dhuhr, base.ends.dhuhr) - 2) <= 1, 'Dhuhr ends when the adjusted Asr begins');
  assert.ok(Math.abs(min(adj.maghrib, base.maghrib) - 3) <= 1);
  assert.equal(adj.sunset.getTime(), base.sunset.getTime(), 'sunset itself never moves');
});

test('active window: Isha continues after midnight until Fajr, gap after sunrise', () => {
  const today = prayerTimesFor('2027-05-01', DEFAULT_SETTINGS);
  const yesterday = prayerTimesFor('2027-04-30', DEFAULT_SETTINGS);
  const before = new Date(today.fajr.getTime() - 10 * 60_000);
  assert.equal(activeWindow(today, yesterday, before)?.name, 'isha');
  assert.equal(activeWindow(today, yesterday, new Date(today.fajr.getTime() + 60_000))?.name, 'fajr');
  assert.equal(activeWindow(today, yesterday, new Date(today.ends.fajr.getTime() + 5 * 60_000)), null);
  assert.equal(activeWindow(today, yesterday, new Date(today.asr.getTime() + 60_000))?.name, 'asr');
});
