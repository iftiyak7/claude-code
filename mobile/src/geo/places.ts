/** Bangladesh districts and upazilas (offline) for choosing the prayer-time area. */
import type { Settings } from '@/domain/types';
import DATA from './bd-places.json';

export interface Place {
  t: 'd' | 'u'; // district | upazila
  en: string;
  bn: string;
  den: string; // district (for upazila) or division (for district), English
  dbn: string; // … in Bangla
  lat: number;
  lng: number;
}

export const PLACES = DATA as Place[];
export const DISTRICTS = PLACES.filter((p) => p.t === 'd').sort((a, b) => a.bn.localeCompare(b.bn, 'bn'));

export function searchPlaces(q: string): Place[] {
  const k = q.trim().toLowerCase();
  if (!k) return DISTRICTS;
  const starts: Place[] = [];
  const contains: Place[] = [];
  for (const p of PLACES) {
    const names = [p.bn, p.en.toLowerCase(), p.dbn, p.den.toLowerCase()];
    if (names.slice(0, 2).some((n) => n.startsWith(k))) starts.push(p);
    else if (names.some((n) => n.includes(k))) contains.push(p);
  }
  const rank = (a: Place, b: Place) => (a.t === b.t ? 0 : a.t === 'd' ? -1 : 1);
  return [...starts.sort(rank), ...contains.sort(rank)].slice(0, 80);
}

const km = (a: number, b: number, c: number, d: number) => {
  const r = (x: number) => (x * Math.PI) / 180;
  const x = Math.sin(r(c - a) / 2) ** 2 + Math.cos(r(a)) * Math.cos(r(c)) * Math.sin(r(d - b) / 2) ** 2;
  return 6371 * 2 * Math.asin(Math.sqrt(x));
};

/** Closest known place (to name a GPS position), if one is within `maxKm`. */
export function nearestPlace(lat: number, lng: number, maxKm = 20): Place | null {
  let best: Place | null = null;
  let bestD = Infinity;
  for (const p of PLACES) {
    const d = km(lat, lng, p.lat, p.lng);
    if (d < bestD) {
      bestD = d;
      best = p;
    }
  }
  return bestD <= maxKm ? best : null;
}

export function locationFromPlace(p: Place): NonNullable<Settings['location']> {
  return {
    lat: p.lat,
    lng: p.lng,
    label: p.t === 'u' ? `${p.en}, ${p.den}` : p.en,
    labelBn: p.t === 'u' ? `${p.bn}, ${p.dbn}` : p.bn,
  };
}

/** Area name in the user's language. */
export function areaLabel(loc: Settings['location'], lang: 'bn' | 'en'): string | undefined {
  if (!loc) return undefined;
  const own = lang === 'bn' ? loc.labelBn : loc.label;
  if (own) return own;
  // older saves (or GPS names) may only have one language — name it from the offline list
  const near = nearestPlace(loc.lat, loc.lng, 25);
  if (near) return lang === 'bn' ? (near.t === 'u' ? `${near.bn}, ${near.dbn}` : near.bn) : near.t === 'u' ? `${near.en}, ${near.den}` : near.en;
  return loc.label ?? loc.labelBn;
}
