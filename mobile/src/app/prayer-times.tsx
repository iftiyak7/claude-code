/** Full prayer timetable for the chosen area: start and end of every prayer, forbidden times. */
import { router } from 'expo-router';
import React, { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, { FadeIn, FadeInDown } from 'react-native-reanimated';
import { addDays, parseISODate } from '@/domain/dates';
import { activeWindow, prayerTimesFor, PRAYERS } from '@/domain/prayer';
import type { PrayerName } from '@/domain/types';
import { formatClock, formatCountdown, gregorianDate, hijriDate, useNow, useToday } from '@/features/hooks';
import { areaLabel } from '@/geo/places';
import { useNum, useT } from '@/i18n';
import { useSettings } from '@/store/hooks';
import { Card, IconButton, Ionicons, PressableScale, ProgressBar, Screen, type IconName } from '@/ui/components';
import { haptic } from '@/ui/haptics';
import { Text } from '@/ui/Text';
import { font, radius, useTheme } from '@/ui/theme';

const ICON: Record<PrayerName, IconName> = {
  fajr: 'partly-sunny-outline',
  dhuhr: 'sunny-outline',
  asr: 'cloudy-outline',
  maghrib: 'moon-outline',
  isha: 'star-outline',
};

export default function PrayerTimesScreen() {
  const t = useTheme();
  const tr = useT();
  const n = useNum();
  const s = useSettings();
  const lang = s.language;
  const today = useToday();
  const now = useNow(15_000);
  const [offset, setOffset] = useState(0);
  const date = addDays(today, offset);
  const times = prayerTimesFor(date, s);
  const isToday = offset === 0;
  const win = isToday ? activeWindow(times, prayerTimesFor(addDays(today, -1), s), now) : null;
  const clock = (d: Date) => n(formatClock(d, lang));
  const nextUp = isToday ? PRAYERS.find((p) => times[p] > now) : undefined;
  const area = areaLabel(s.location, lang);

  const step = (d: -1 | 1) => {
    haptic.tap();
    setOffset((o) => o + d);
  };

  return (
    <Screen title={tr.ptimes.title} back>
      {/* area */}
      <PressableScale onPress={() => router.push('/location')} style={[styles.area, { backgroundColor: s.location ? t.surface : t.goldSoft, borderColor: s.location ? t.border : t.gold }]}>
        <Ionicons name="location" size={20} color={s.location ? t.primary : t.gold} />
        <View style={{ flex: 1 }}>
          <Text style={[font.body, { color: t.text, fontWeight: '700' }]} numberOfLines={1}>
            {area ?? tr.area.notSet}
          </Text>
        </View>
        <Text style={[font.small, { color: t.primary, fontWeight: '700' }]}>{s.location ? tr.area.change : tr.area.choose}</Text>
      </PressableScale>

      {/* day navigator */}
      <View style={styles.dayNav}>
        <IconButton icon="chevron-back" size={40} onPress={() => step(-1)} label={tr.ptimes.prevDay} />
        <PressableScale onPress={() => setOffset(0)} style={{ flex: 1, alignItems: 'center' }}>
          <Text style={[font.body, { color: t.text, fontWeight: '700' }]}>{isToday ? tr.ptimes.today : gregorianDate(parseISODate(date), lang)}</Text>
          <Text style={[font.tiny, { color: t.muted, fontWeight: '500' }]}>{isToday ? gregorianDate(parseISODate(date), lang) : (hijriDate(parseISODate(date), lang) ?? '')}</Text>
        </PressableScale>
        <IconButton icon="chevron-forward" size={40} onPress={() => step(1)} label={tr.ptimes.nextDay} />
      </View>

      {/* now */}
      {isToday && (
        <Animated.View entering={FadeInDown.duration(350)}>
          <View style={[styles.hero, { backgroundColor: t.hero }]}>
            {win ? (
              <>
                <Text style={[font.small, { color: '#FFB48A', fontWeight: '600' }]}>{tr.ptimes.now}</Text>
                <Text style={[font.display, { color: '#fff', fontSize: 34 }]}>{tr.prayer[win.name]}</Text>
                <Text style={[font.body, { color: 'rgba(255,255,255,0.85)' }]}>
                  {clock(win.start)} – {clock(win.end)}
                </Text>
                <View style={{ marginTop: 14 }}>
                  <ProgressBar
                    progress={(now.getTime() - win.start.getTime()) / Math.max(1, win.end.getTime() + 60_000 - win.start.getTime())}
                    color="#FFB48A"
                    track="rgba(255,255,255,0.15)"
                    height={8}
                  />
                </View>
                <Text style={[font.small, { color: 'rgba(255,255,255,0.75)', marginTop: 8 }]}>
                  {tr.ptimes.endsIn(n(formatCountdown(win.end.getTime() + 60_000 - now.getTime(), lang)))}
                </Text>
              </>
            ) : (
              <>
                <Text style={[font.body, { color: '#fff', fontWeight: '700' }]}>{tr.ptimes.noneNow}</Text>
                {nextUp && (
                  <Text style={[font.small, { color: 'rgba(255,255,255,0.75)', marginTop: 6 }]}>
                    {tr.ptimes.next}: {tr.prayer[nextUp]} · {tr.ptimes.startsIn(n(formatCountdown(times[nextUp].getTime() - now.getTime(), lang)))}
                  </Text>
                )}
              </>
            )}
          </View>
        </Animated.View>
      )}

      {/* timetable */}
      <Animated.View key={date} entering={FadeIn.duration(250)}>
        <Card style={{ marginTop: 12, paddingVertical: 6 }}>
          <View style={styles.headRow}>
            <Text style={[font.tiny, { color: t.muted, flex: 1, fontWeight: '600' }]}> </Text>
            <Text style={[font.tiny, styles.col, { color: t.muted, fontWeight: '600' }]}>{tr.ptimes.start}</Text>
            <Text style={[font.tiny, styles.col, { color: t.muted, fontWeight: '600' }]}>{tr.ptimes.end}</Text>
          </View>
          {PRAYERS.map((p) => {
            const on = win?.name === p && (p !== 'isha' || now >= times.isha);
            return (
              <React.Fragment key={p}>
                <View style={[styles.row, on && { backgroundColor: t.primarySoft }]}>
                  <View style={[styles.icon, { backgroundColor: on ? t.primary : t.surface2 }]}>
                    <Ionicons name={ICON[p]} size={17} color={on ? '#fff' : t.muted} />
                  </View>
                  <Text style={[font.body, { color: t.text, fontWeight: '700', flex: 1 }]}>{tr.prayer[p]}</Text>
                  <Text style={[font.body, styles.col, { color: t.text, fontWeight: '700' }]}>{clock(times[p])}</Text>
                  <Text style={[font.body, styles.col, { color: t.muted }]}>{clock(times.ends[p])}</Text>
                </View>
                {p === 'fajr' && (
                  <View style={styles.subRow}>
                    <Ionicons name="sunny" size={14} color={t.gold} />
                    <Text style={[font.small, { color: t.muted, flex: 1 }]}>{tr.ptimes.sunrise}</Text>
                    <Text style={[font.small, { color: t.text, fontWeight: '600' }]}>{clock(times.sunrise)}</Text>
                  </View>
                )}
                {p === 'isha' && (
                  <View style={styles.subRow}>
                    <Ionicons name="moon" size={13} color={t.lavenderInk} />
                    <Text style={[font.small, { color: t.muted, flex: 1 }]}>{tr.ptimes.ishaBest(clock(times.midnight))}</Text>
                  </View>
                )}
              </React.Fragment>
            );
          })}
        </Card>

        {/* sehri / iftar */}
        <View style={styles.pair}>
          <Card style={{ flex: 1, gap: 4 }}>
            <Text style={[font.tiny, { color: t.muted, fontWeight: '600' }]}>{tr.ptimes.sehri}</Text>
            <Text style={[font.h2, { color: t.text }]}>{clock(new Date(times.fajr.getTime() - 60_000))}</Text>
            <Text style={[font.tiny, { color: t.faint, fontWeight: '500' }]}>{tr.ptimes.sehriNote}</Text>
          </Card>
          <Card style={{ flex: 1, gap: 4 }}>
            <Text style={[font.tiny, { color: t.muted, fontWeight: '600' }]}>{tr.ptimes.iftar}</Text>
            <Text style={[font.h2, { color: t.text }]}>{clock(times.maghrib)}</Text>
            <Text style={[font.tiny, { color: t.faint, fontWeight: '500' }]}>{tr.qibla.sunset}</Text>
          </Card>
        </View>

        {/* forbidden times */}
        <Card style={{ marginTop: 12, gap: 10 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
            <Ionicons name="ban" size={18} color={t.danger} />
            <Text style={[font.h3, { color: t.text }]}>{tr.ptimes.forbidden}</Text>
          </View>
          {(
            [
              [tr.ptimes.fSunrise, times.forbidden.sunrise],
              [tr.ptimes.fZawal, times.forbidden.zawal],
              [tr.ptimes.fSunset, times.forbidden.sunset],
            ] as [string, [Date, Date]][]
          ).map(([label, [a, b]]) => (
            <View key={label} style={styles.fRow}>
              <Text style={[font.body, { color: t.text, flex: 1 }]}>{label}</Text>
              <Text style={[font.body, { color: t.danger, fontWeight: '600' }]}>
                {clock(a)} – {clock(b)}
              </Text>
            </View>
          ))}
          <Text style={[font.tiny, { color: t.muted, fontWeight: '500', lineHeight: 18 }]}>{tr.ptimes.forbiddenNote}</Text>
        </Card>

        {/* tahajjud */}
        <Card style={[styles.fRow, { marginTop: 12 }]}>
          <Ionicons name="moon-outline" size={18} color={t.lavenderInk} />
          <Text style={[font.body, { color: t.text, flex: 1 }]}>{tr.ptimes.tahajjud}</Text>
          <Text style={[font.body, { color: t.text, fontWeight: '700' }]}>{clock(times.lastThird)}</Text>
        </Card>

        {/* method */}
        <Card style={{ marginTop: 12, gap: 8 }} onPress={() => router.push('/settings')}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
            <Ionicons name="calculator-outline" size={18} color={t.primary} />
            <Text style={[font.h3, { color: t.text, flex: 1 }]}>{tr.ptimes.method}</Text>
            <Ionicons name="chevron-forward" size={18} color={t.faint} />
          </View>
          <Text style={[font.small, { color: t.text, lineHeight: 21 }]}>
            {tr.ptimes.methodDesc(s.calcMethod === 'Karachi' ? tr.ptimes.karachi : s.calcMethod, s.madhab === 'hanafi' ? tr.ptimes.hanafi : tr.ptimes.shafi)}
          </Text>
          <Text style={[font.tiny, { color: t.muted, lineHeight: 18, fontWeight: '500' }]}>{tr.ptimes.accuracy}</Text>
        </Card>
      </Animated.View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  area: { flexDirection: 'row', alignItems: 'center', gap: 10, padding: 14, borderRadius: radius.lg, borderWidth: 1 },
  dayNav: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 14, marginBottom: 6 },
  hero: { borderRadius: radius.lg, padding: 20, marginTop: 8 },
  headRow: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 10, paddingTop: 6, paddingBottom: 2 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 10, paddingVertical: 12, borderRadius: radius.md },
  subRow: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingLeft: 56, paddingRight: 10, paddingBottom: 8, marginTop: -4 },
  icon: { width: 34, height: 34, borderRadius: 17, alignItems: 'center', justifyContent: 'center' },
  col: { width: 86, textAlign: 'right' },
  pair: { flexDirection: 'row', gap: 10, marginTop: 12 },
  fRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
});
