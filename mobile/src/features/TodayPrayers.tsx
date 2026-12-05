/**
 * Today's timetable on Home: sunrise/sunset with the sun's position, and each
 * fard prayer as a row with its start and end time. Tapping a row marks the
 * prayer as prayed (only once its time has begun).
 */
import { router } from 'expo-router';
import React from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, { FadeInDown, ZoomIn } from 'react-native-reanimated';
import Svg, { Circle, Path } from 'react-native-svg';
import { PRAYERS, salahTimeStarted, type DayPrayerTimes } from '@/domain/prayer';
import type { Amal, PrayerName } from '@/domain/types';
import { useNum, useT } from '@/i18n';
import { useData } from '@/store/data';
import { Card, Ionicons, PressableScale, type IconName } from '@/ui/components';
import { haptic } from '@/ui/haptics';
import { Text } from '@/ui/Text';
import { toast } from '@/ui/toast';
import { font, radius, useTheme } from '@/ui/theme';
import { formatClock } from './hooks';

const ICON: Record<PrayerName, IconName> = {
  fajr: 'partly-sunny-outline',
  dhuhr: 'sunny-outline',
  asr: 'cloudy-outline',
  maghrib: 'moon-outline',
  isha: 'star-outline',
};

export function TodayPrayers({
  date,
  times,
  salah,
  active,
  now,
}: {
  date: string;
  times: DayPrayerTimes;
  salah: Partial<Record<PrayerName, Amal>>;
  /** prayer whose time is running right now (today's) */
  active: PrayerName | null;
  now: Date;
}) {
  const t = useTheme();
  const tr = useT();
  const n = useNum();
  const lang = useData((s) => s.settings.language);
  const logs = useData((s) => s.logs);
  const hm = (d: Date) => n(formatClock(d, 'en', false));

  return (
    <Card style={styles.card}>
      <View style={styles.head}>
        <Text style={[font.h3, { color: t.text, flex: 1 }]}>{tr.ptimes.todayTitle}</Text>
        <PressableScale onPress={() => router.push('/prayer-times')} hitSlop={8} style={styles.more}>
          <Text style={[font.small, { color: t.primary, fontWeight: '700' }]}>{tr.ptimes.full}</Text>
          <Ionicons name="chevron-forward" size={15} color={t.primary} />
        </PressableScale>
      </View>

      <SunPanel sunrise={times.sunrise} sunset={times.sunset} now={now} lang={lang} />

      <View style={styles.colHead}>
        <Text style={[font.tiny, { color: t.muted, flex: 1, fontWeight: '600' }]}>{tr.salah}</Text>
        <Text style={[font.tiny, styles.timeCol, { color: t.muted, fontWeight: '600' }]}>{tr.ptimes.start}</Text>
        <Text style={[font.tiny, styles.timeCol, { color: t.muted, fontWeight: '600' }]}>{tr.ptimes.end}</Text>
      </View>

      {PRAYERS.map((p, i) => {
        const a = salah[p];
        const done = a ? (logs[`${date}|amal|${a.id}`]?.count ?? 0) >= 1 : false;
        const isNow = active === p;
        const started = salahTimeStarted(times[p], date, now);
        const over = now > new Date(times.ends[p].getTime() + 60_000);
        return (
          <Animated.View key={p} entering={FadeInDown.delay(80 + i * 40).duration(320)}>
            <PressableScale
              scaleTo={0.97}
              disabled={!a}
              onPress={() => {
                if (!a) return;
                if (!done && !started) {
                  haptic.warn();
                  toast(tr.salahNotYet(tr.prayer[p], n(formatClock(times[p], lang))), 'time-outline');
                  return;
                }
                useData.getState().setCount('amal', a.id, done ? 0 : 1, date);
                if (done) haptic.tap();
                else haptic.success();
              }}
              accessibilityRole="checkbox"
              accessibilityState={{ checked: done }}
              accessibilityLabel={`${tr.prayer[p]} ${hm(times[p])} – ${hm(times.ends[p])}`}
              style={[styles.row, isNow && { backgroundColor: t.primarySoft, borderColor: t.primary + '55' }]}
            >
              <View style={[styles.icon, { backgroundColor: done ? t.successSoft : isNow ? t.primary : t.surface2 }]}>
                {done ? (
                  <Animated.View entering={ZoomIn.springify()}>
                    <Ionicons name="checkmark" size={18} color={t.success} />
                  </Animated.View>
                ) : (
                  <Ionicons name={ICON[p]} size={17} color={isNow ? '#fff' : t.muted} />
                )}
              </View>
              <View style={{ flex: 1 }}>
                <Text style={[font.body, { color: t.text, fontWeight: '700' }]}>{tr.prayer[p]}</Text>
                {isNow ? (
                  <Text style={[font.tiny, { color: t.primaryDeep, fontWeight: '700' }]}>{tr.ptimes.running}</Text>
                ) : done ? (
                  <Text style={[font.tiny, { color: t.success, fontWeight: '600' }]}>{tr.ptimes.prayed}</Text>
                ) : over ? (
                  <Text style={[font.tiny, { color: t.faint, fontWeight: '500' }]}>{tr.ptimes.over}</Text>
                ) : null}
              </View>
              <Text style={[font.body, styles.timeCol, { color: isNow ? t.primaryDeep : t.text, fontWeight: '700' }]}>{hm(times[p])}</Text>
              <Text style={[font.body, styles.timeCol, { color: t.muted }]}>{hm(times.ends[p])}</Text>
            </PressableScale>
          </Animated.View>
        );
      })}
    </Card>
  );
}

/** Sunrise · sun's path · sunset. */
function SunPanel({ sunrise, sunset, now, lang }: { sunrise: Date; sunset: Date; now: Date; lang: 'bn' | 'en' }) {
  const t = useTheme();
  const tr = useT();
  const n = useNum();
  const day = now >= sunrise && now <= sunset;
  const p = Math.min(1, Math.max(0, (now.getTime() - sunrise.getTime()) / (sunset.getTime() - sunrise.getTime())));
  const W = 120;
  const H = 46;
  const x = 8 + p * (W - 16);
  const y = H - 6 - Math.sin(p * Math.PI) * (H - 14);
  return (
    <PressableScale onPress={() => router.push('/qibla')} scaleTo={0.98} style={[styles.sun, { backgroundColor: t.surface2 }]}>
      <View style={styles.sunSide}>
        <View style={[styles.sunIcon, { backgroundColor: t.goldSoft }]}>
          <Ionicons name="sunny" size={18} color={t.gold} />
        </View>
        <Text style={[font.tiny, { color: t.muted, fontWeight: '600' }]}>{tr.qibla.sunrise}</Text>
        <Text style={[font.h3, { color: t.text }]}>{n(formatClock(sunrise, lang))}</Text>
      </View>
      <Svg width={W} height={H} viewBox={`0 0 ${W} ${H}`}>
        <Path d={`M8 ${H - 6} Q ${W / 2} ${-H + 22} ${W - 8} ${H - 6}`} stroke={t.faint} strokeWidth={1.5} strokeDasharray="3 5" fill="none" />
        <Path d={`M0 ${H - 6} H ${W}`} stroke={t.border} strokeWidth={1} />
        {day ? (
          <>
            <Circle cx={x} cy={y} r={9} fill={t.gold} opacity={0.25} />
            <Circle cx={x} cy={y} r={5.5} fill={t.gold} />
          </>
        ) : (
          <Circle cx={W / 2} cy={H - 6} r={4} fill={t.lavender} />
        )}
      </Svg>
      <View style={styles.sunSide}>
        <View style={[styles.sunIcon, { backgroundColor: t.primarySoft }]}>
          <Ionicons name="partly-sunny" size={17} color={t.primary} />
        </View>
        <Text style={[font.tiny, { color: t.muted, fontWeight: '600' }]}>{tr.qibla.sunset}</Text>
        <Text style={[font.h3, { color: t.text }]}>{n(formatClock(sunset, lang))}</Text>
      </View>
    </PressableScale>
  );
}

const styles = StyleSheet.create({
  card: { marginTop: 14, gap: 4 },
  head: { flexDirection: 'row', alignItems: 'center', marginBottom: 8 },
  more: { flexDirection: 'row', alignItems: 'center', gap: 2 },
  sun: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', borderRadius: radius.lg, paddingVertical: 12, paddingHorizontal: 14, marginBottom: 10 },
  sunSide: { alignItems: 'center', gap: 2, minWidth: 84 },
  sunIcon: { width: 34, height: 34, borderRadius: 17, alignItems: 'center', justifyContent: 'center', marginBottom: 2 },
  colHead: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 10, paddingBottom: 2 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 10, paddingVertical: 9, borderRadius: radius.md, borderWidth: 1, borderColor: 'transparent' },
  icon: { width: 36, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center' },
  timeCol: { width: 64, textAlign: 'right' },
});
