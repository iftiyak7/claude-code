import { CalculationMethod, Coordinates, Madhab, PrayerTimes, Qibla, Rounding, SunnahTimes } from 'adhan';
import { addDays, parseISODate } from './dates';
import type { ISODate, PrayerName, Settings } from './types';

/** Dhaka — used until the user grants location or picks a city. */
export const DEFAULT_LOCATION = { lat: 23.8103, lng: 90.4125, label: 'Dhaka' };

export const PRAYERS: PrayerName[] = ['fajr', 'dhuhr', 'asr', 'maghrib', 'isha'];

export type SunPoint = 'fajr' | 'sunrise' | 'dhuhr' | 'asr' | 'maghrib' | 'isha';
/** User's per-prayer correction in minutes (to match a local mosque / calendar). */
export type PrayerAdjust = Partial<Record<SunPoint, number>>;
type PrayerSettings = Pick<Settings, 'location' | 'calcMethod' | 'madhab'> & { prayerAdjust?: PrayerAdjust };

export interface DayPrayerTimes {
  /** Start of each prayer, rounded UP to the minute (never shows a time too early). */
  fajr: Date;
  dhuhr: Date;
  asr: Date;
  maghrib: Date;
  isha: Date;
  /** Last moment of each prayer, rounded DOWN to the minute (never shows a time too late). */
  ends: Record<PrayerName, Date>;
  /** Sunrise (end of Fajr), rounded down. */
  sunrise: Date;
  /** Astronomical sunset (start of Maghrib), rounded up. */
  sunset: Date;
  /** Solar noon (zawal), rounded down. */
  noon: Date;
  /** Islamic midnight — Isha is best prayed before it. */
  midnight: Date;
  /** Start of the last third of the night (tahajjud). */
  lastThird: Date;
  /** Times in which voluntary prayer is not allowed. */
  forbidden: { sunrise: [Date, Date]; zawal: [Date, Date]; sunset: [Date, Date] };
}

const MIN = 60_000;
const ceilMin = (d: Date) => new Date(Math.ceil(d.getTime() / MIN) * MIN);
const floorMin = (d: Date) => new Date(Math.floor(d.getTime() / MIN) * MIN);
/** Last whole minute before a boundary (a time ending at exactly 19:00:00 shows 18:59). */
const endMin = (d: Date) => floorMin(new Date(d.getTime() - 1));

/** Exact (to the second) times for one day with the user's method, madhab and adjustments. */
function exactTimes(date: ISODate, s: PrayerSettings) {
  const loc = s.location ?? DEFAULT_LOCATION;
  const coords = new Coordinates(loc.lat, loc.lng);
  const params = (CalculationMethod[s.calcMethod] ?? CalculationMethod.Karachi)();
  params.madhab = s.madhab === 'hanafi' ? Madhab.Hanafi : Madhab.Shafi;
  params.rounding = Rounding.None;
  const adj = s.prayerAdjust ?? {};
  for (const k of ['fajr', 'sunrise', 'dhuhr', 'asr', 'maghrib', 'isha'] as SunPoint[]) {
    const v = Number(adj[k] ?? 0);
    if (Number.isFinite(v)) params.adjustments[k] = Math.max(-30, Math.min(30, Math.round(v)));
  }
  const d = parseISODate(date);
  d.setHours(12); // noon avoids DST edge cases in the library
  const pt = new PrayerTimes(coords, d, params);
  // A method-free calculation gives the pure astronomical sunrise, transit and sunset.
  const astro = CalculationMethod.Other();
  astro.rounding = Rounding.None;
  const sun = new PrayerTimes(coords, d, astro);
  return { pt, params, transit: sun.dhuhr, sunset: sun.sunset };
}

const cache = new Map<string, DayPrayerTimes>();

/** Fully offline astronomical calculation — no network needed. */
export function prayerTimesFor(date: ISODate, s: PrayerSettings): DayPrayerTimes {
  const loc = s.location ?? DEFAULT_LOCATION;
  const key = `${date}|${loc.lat.toFixed(4)}|${loc.lng.toFixed(4)}|${s.calcMethod}|${s.madhab}|${JSON.stringify(s.prayerAdjust ?? {})}`;
  const hit = cache.get(key);
  if (hit) return hit;

  const { pt, transit } = exactTimes(date, s);
  const next = exactTimes(addDays(date, 1), s).pt;
  const sunnah = new SunnahTimes(pt);
  const sunset = pt.sunset; // astronomical sunset (method offsets apply to maghrib only)

  const out: DayPrayerTimes = {
    fajr: ceilMin(pt.fajr),
    dhuhr: ceilMin(pt.dhuhr),
    asr: ceilMin(pt.asr),
    maghrib: ceilMin(pt.maghrib),
    isha: ceilMin(pt.isha),
    ends: {
      // Fajr ends the minute before sunrise is shown (sunrise 6:30 → Fajr ends 6:29)
      fajr: new Date(endMin(pt.sunrise).getTime() - MIN),
      dhuhr: endMin(pt.asr),
      asr: endMin(sunset),
      maghrib: endMin(pt.isha),
      isha: endMin(next.fajr),
    },
    sunrise: endMin(pt.sunrise),
    sunset: ceilMin(sunset),
    noon: floorMin(transit),
    midnight: floorMin(sunnah.middleOfTheNight),
    lastThird: ceilMin(sunnah.lastThirdOfTheNight),
    forbidden: {
      // ~15 min after sunrise, ~5 min before zawal until Dhuhr, ~15 min before sunset (cautious)
      sunrise: [floorMin(pt.sunrise), ceilMin(new Date(pt.sunrise.getTime() + 15 * MIN))],
      zawal: [floorMin(new Date(transit.getTime() - 5 * MIN)), ceilMin(pt.dhuhr)],
      sunset: [floorMin(new Date(sunset.getTime() - 15 * MIN)), ceilMin(sunset)],
    },
  };
  if (cache.size > 96) cache.clear();
  cache.set(key, out);
  return out;
}

export type WindowName = PrayerName | 'sunrise';
/**
 * What time window `now` is in, using today's and yesterday's times (after
 * midnight, until Fajr, we are still in yesterday's Isha).
 */
export function activeWindow(today: DayPrayerTimes, yesterday: DayPrayerTimes, now = new Date()): { name: PrayerName; start: Date; end: Date } | null {
  if (now < today.fajr) return now <= yesterday.ends.isha ? { name: 'isha', start: yesterday.isha, end: yesterday.ends.isha } : null;
  for (const p of PRAYERS) {
    if (now >= today[p] && now <= new Date(today.ends[p].getTime() + MIN - 1)) return { name: p, start: today[p], end: today.ends[p] };
  }
  return null;
}

/** Next upcoming fard prayer after `now` (rolls over to tomorrow's Fajr). */
export function nextPrayer(
  todayTimes: DayPrayerTimes,
  tomorrowFajr: Date,
  now = new Date(),
): { name: PrayerName; time: Date } {
  for (const p of PRAYERS) {
    if (todayTimes[p] > now) return { name: p, time: todayTimes[p] };
  }
  return { name: 'fajr', time: tomorrowFajr };
}

/** The prayer whose time window we are currently in, if any. */
export function currentPrayer(t: DayPrayerTimes, now = new Date()): PrayerName | null {
  if (now < t.fajr) return null;
  if (now < t.sunrise) return 'fajr';
  if (now < t.dhuhr) return null;
  if (now < t.asr) return 'dhuhr';
  if (now < t.maghrib) return 'asr';
  if (now < t.isha) return 'maghrib';
  return 'isha';
}

/**
 * A fard salah can only be marked as prayed once its time has begun.
 * Past days are always allowed (catch-up logging); future days never.
 */
export function salahTimeStarted(prayerStart: Date, date: ISODate, now = new Date()): boolean {
  const todayIso = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
  if (date < todayIso) return true;
  if (date > todayIso) return false;
  return now.getTime() >= prayerStart.getTime();
}

export function qiblaDirection(s: Pick<Settings, 'location'>): number {
  const loc = s.location ?? DEFAULT_LOCATION;
  return Qibla(new Coordinates(loc.lat, loc.lng));
}

const KAABA = { lat: 21.4225, lng: 39.8262 };

/** Great-circle distance from the user's location to the Ka'bah, in km. */
export function distanceToKaabaKm(s: Pick<Settings, 'location'>): number {
  const loc = s.location ?? DEFAULT_LOCATION;
  const rad = (x: number) => (x * Math.PI) / 180;
  const dLat = rad(KAABA.lat - loc.lat);
  const dLng = rad(KAABA.lng - loc.lng);
  const a = Math.sin(dLat / 2) ** 2 + Math.cos(rad(loc.lat)) * Math.cos(rad(KAABA.lat)) * Math.sin(dLng / 2) ** 2;
  return 6371 * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}
