import { useEffect, useMemo, useState } from 'react';
import { addDays, toISODate } from '@/domain/dates';
import { prayerTimesFor } from '@/domain/prayer';
import { useData } from '@/store/data';

/** Re-render every `ms` (for countdowns / day rollover). */
export function useNow(ms = 30_000): Date {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const id = setInterval(() => setNow(new Date()), ms);
    return () => clearInterval(id);
  }, [ms]);
  return now;
}

/** Today's ISO date, updating at midnight. */
export function useToday(): string {
  // a string, so consumers only re-render when the calendar date actually changes
  return toISODate(useNow(60_000));
}

export function usePrayerTimes(date: string) {
  const location = useData((s) => s.settings.location);
  const calcMethod = useData((s) => s.settings.calcMethod);
  const madhab = useData((s) => s.settings.madhab);
  const prayerAdjust = useData((s) => s.settings.prayerAdjust);
  return useMemo(() => {
    const s = { location, calcMethod, madhab, prayerAdjust };
    return { today: prayerTimesFor(date, s), tomorrow: prayerTimesFor(addDays(date, 1), s), yesterday: prayerTimesFor(addDays(date, -1), s) };
  }, [date, location, calcMethod, madhab, prayerAdjust]);
}

export function useLogCount(ref: 'amal' | 'medicine' | 'water' | 'routine', refId: string, date: string, slot?: string) {
  const id = `${date}|${ref}|${refId}${slot ? `|${slot}` : ''}`;
  return useData((s) => {
    const l = s.logs[id];
    return l && !l.deleted ? l.count : 0;
  });
}

export function formatCountdown(ms: number, lang: 'bn' | 'en'): string {
  if (ms <= 0) return lang === 'bn' ? 'এখনই' : 'now';
  // round up: 59 s left reads "1 minute", never "0 minutes"
  const total = Math.ceil(ms / 60_000);
  const h = Math.floor(total / 60);
  const m = total % 60;
  if (lang === 'bn') return h > 0 ? (m ? `${h} ঘণ্টা ${m} মিনিট` : `${h} ঘণ্টা`) : `${m} মিনিট`;
  return h > 0 ? (m ? `${h}h ${m}m` : `${h}h`) : `${m}m`;
}

/** 12-hour clock; Bangla uses day-part words (ভোর/সকাল/দুপুর/বিকাল/সন্ধ্যা/রাত). */
export function formatClock(d: Date, lang: 'bn' | 'en' = 'en', withPeriod = true): string {
  const h = d.getHours();
  const m = d.getMinutes();
  const hm = `${h % 12 === 0 ? 12 : h % 12}:${m < 10 ? '0' : ''}${m}`;
  if (!withPeriod) return hm;
  if (lang === 'bn') {
    const part = h < 4 ? 'রাত' : h < 6 ? 'ভোর' : h < 12 ? 'সকাল' : h < 15 ? 'দুপুর' : h < 17 ? 'বিকাল' : h < 20 ? 'সন্ধ্যা' : 'রাত';
    return `${part} ${hm}`;
  }
  return `${hm} ${h < 12 ? 'AM' : 'PM'}`;
}

export function hijriDate(d: Date, lang: 'bn' | 'en'): string | null {
  try {
    return new Intl.DateTimeFormat(lang === 'bn' ? 'bn-BD-u-ca-islamic-umalqura' : 'en-u-ca-islamic-umalqura', {
      day: 'numeric',
      month: 'long',
      year: 'numeric',
    })
      .format(d)
      .replace(/\s*(যুগ|AH|এএইচ)$/u, lang === 'bn' ? ' হিজরি' : ' AH');
  } catch {
    return null;
  }
}

export function gregorianDate(d: Date, lang: 'bn' | 'en'): string {
  try {
    return new Intl.DateTimeFormat(lang === 'bn' ? 'bn-BD' : 'en-GB', { weekday: 'long', day: 'numeric', month: 'long' }).format(d);
  } catch {
    return d.toDateString();
  }
}
