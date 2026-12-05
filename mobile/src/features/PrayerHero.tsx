/**
 * Home header: a sky that follows the real time of day (sun / moon at their
 * actual position), a ring that fills as the current prayer's time runs out
 * with a live second-by-second countdown, sunrise/sunset, a forbidden-time
 * warning, and below it the day's five prayers with start–end and a tick.
 */
import { router } from 'expo-router';
import React, { useEffect, useMemo } from 'react';
import { StyleSheet, useWindowDimensions, View } from 'react-native';
import Animated, { Easing, FadeIn, FadeInDown, useAnimatedStyle, useSharedValue, withRepeat, withSequence, withTiming, ZoomIn } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Circle, Defs, LinearGradient, Path, RadialGradient, Rect, Stop } from 'react-native-svg';
import { activeWindow, PRAYERS, salahTimeStarted, type DayPrayerTimes } from '@/domain/prayer';
import type { Amal, PrayerName } from '@/domain/types';
import { areaLabel } from '@/geo/places';
import { useNum, useT } from '@/i18n';
import { unreadCount, useInbox } from '@/notifications/announcements';
import { useData } from '@/store/data';
import { Avatar, Ionicons, PressableScale, type IconName } from '@/ui/components';
import { haptic } from '@/ui/haptics';
import { Text } from '@/ui/Text';
import { toast } from '@/ui/toast';
import { font, radius, useTheme } from '@/ui/theme';
import { formatClock, gregorianDate, hijriDate, useNow } from './hooks';

type Phase = 'night' | 'dawn' | 'morning' | 'noon' | 'afternoon' | 'dusk';

const SKY: Record<Phase, [string, string, string]> = {
  night: ['#070B1F', '#101A3D', '#1C2A5C'],
  dawn: ['#141B45', '#4A3A7A', '#D9798A'],
  morning: ['#1F6FB5', '#4C9BD6', '#A9D6F2'],
  noon: ['#0F5EA8', '#2F86D1', '#7EC0EE'],
  afternoon: ['#7A4A2A', '#C4773D', '#F1B66E'],
  dusk: ['#24174A', '#7B3B6E', '#E8774A'],
};

const ICON: Record<PrayerName, IconName> = {
  fajr: 'partly-sunny-outline',
  dhuhr: 'sunny-outline',
  asr: 'cloudy-outline',
  maghrib: 'moon-outline',
  isha: 'star-outline',
};

function phaseOf(t: DayPrayerTimes, now: Date): Phase {
  if (now < t.fajr || now >= t.isha) return 'night';
  if (now < t.sunrise) return 'dawn';
  if (now < t.dhuhr) return 'morning';
  if (now < t.asr) return 'noon';
  if (now < new Date(t.sunset.getTime() - 25 * 60_000)) return 'afternoon';
  return 'dusk';
}

const pad = (v: number) => (v < 10 ? `0${v}` : `${v}`);
const hms = (ms: number) => {
  const s = Math.max(0, Math.floor(ms / 1000));
  return `${pad(Math.floor(s / 3600))}:${pad(Math.floor((s % 3600) / 60))}:${pad(s % 60)}`;
};

export function PrayerHero({
  date,
  times,
  yesterday,
  tomorrow,
  salah,
  name,
}: {
  date: string;
  times: DayPrayerTimes;
  yesterday: DayPrayerTimes;
  tomorrow: DayPrayerTimes;
  salah: Partial<Record<PrayerName, Amal>>;
  name: string;
}) {
  const t = useTheme();
  const tr = useT();
  const n = useNum();
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const now = useNow(1000);
  const lang = useData((s) => s.settings.language);
  const location = useData((s) => s.settings.location);
  const unread = useInbox(unreadCount);

  const phase = phaseOf(times, now);
  const sky = SKY[phase];
  // stars only once the sun is down (night, and before sunrise)
  const night = phase === 'night' || phase === 'dawn';

  // what the ring counts down to: end of the running prayer, or start of the next one
  const win = activeWindow(times, yesterday, now);
  const ring = useMemo(() => {
    if (win) return { title: tr.prayer[win.name], sub: tr.ptimes.endsInShort, from: win.start.getTime(), to: win.end.getTime() + 60_000, live: true };
    const nextName = PRAYERS.find((p) => times[p] > now);
    const nextTime = nextName ? times[nextName] : tomorrow.fajr;
    const prevEnd = [...PRAYERS].reverse().map((p) => times.ends[p]).find((e) => e < now) ?? yesterday.ends.isha;
    return { title: tr.prayer[nextName ?? 'fajr'], sub: tr.ptimes.startsInShort, from: prevEnd.getTime() + 60_000, to: nextTime.getTime(), live: false };
  }, [win, times, tomorrow, yesterday, now, tr]);
  const left = ring.to - now.getTime();
  const progress = Math.min(1, Math.max(0, (now.getTime() - ring.from) / Math.max(1, ring.to - ring.from)));

  const forbidden = (Object.entries(times.forbidden) as [string, [Date, Date]][]).find(([, [a, b]]) => now >= a && now < new Date(b.getTime() + 60_000));

  const hijri = hijriDate(now, lang);
  const heroH = insets.top + 372 + (forbidden ? 44 : 0);

  return (
    <View>
      {/* ── sky ───────────────────────────────────────────── */}
      <View style={{ height: heroH, paddingTop: insets.top + 8 }}>
        <SkyBackground colors={sky} width={width} height={heroH} night={night} times={times} now={now} phase={phase} />

        <View style={styles.topRow}>
          <PressableScale onPress={() => router.push('/profile')}>
            <Avatar name={name} size={44} />
          </PressableScale>
          <View style={{ flex: 1 }}>
            <Text style={[font.tiny, { color: 'rgba(255,255,255,0.75)', fontWeight: '500' }]} numberOfLines={1}>
              {gregorianDate(now, lang)}
            </Text>
            <Text style={[font.small, { color: '#fff', fontWeight: '700' }]} numberOfLines={1}>
              {hijri ?? tr.greet.salam}
            </Text>
          </View>
          <GlassButton icon="notifications-outline" onPress={() => router.push('/inbox')} badge={unread} label={tr.inbox.title} />
          <GlassButton icon="options-outline" onPress={() => router.push('/settings')} label={tr.settings} />
        </View>

        {/* ring */}
        <Animated.View entering={FadeIn.duration(500)} style={styles.ringWrap}>
          <Ring progress={progress} size={248} live={ring.live} />
          <View style={styles.ringCenter} pointerEvents="none">
            <Text style={[font.small, { color: 'rgba(255,255,255,0.8)', fontWeight: '600' }]}>{ring.live ? tr.ptimes.now : tr.ptimes.next}</Text>
            <Text style={[font.display, { color: '#fff', fontSize: 34, lineHeight: 46 }]}>{ring.title}</Text>
            <Text style={[font.tiny, { color: 'rgba(255,255,255,0.75)', fontWeight: '600' }]}>{ring.sub}</Text>
            <Text style={[styles.countdown]}>{n(hms(left))}</Text>
          </View>
        </Animated.View>

        {/* chips */}
        <View style={styles.chips}>
          <PressableScale onPress={() => router.push('/location')} scaleTo={0.95} style={styles.glassChip}>
            <Ionicons name="location" size={14} color="#fff" />
            <Text style={[font.tiny, { color: '#fff', fontWeight: '700', flexShrink: 1 }]} numberOfLines={1}>
              {areaLabel(location, lang) ?? tr.area.choose}
            </Text>
            <Ionicons name="chevron-down" size={12} color="rgba(255,255,255,0.8)" />
          </PressableScale>
          <PressableScale onPress={() => router.push('/qibla')} scaleTo={0.95} style={styles.glassChip}>
            <Ionicons name="sunny" size={14} color="#FFD27A" />
            <Text style={[font.tiny, { color: '#fff', fontWeight: '700' }]}>{n(formatClock(times.sunrise, 'en', false))}</Text>
            <View style={styles.chipDivider} />
            <Ionicons name="moon" size={13} color="#FFB48A" />
            <Text style={[font.tiny, { color: '#fff', fontWeight: '700' }]}>{n(formatClock(times.sunset, 'en', false))}</Text>
          </PressableScale>
        </View>

        {forbidden && (
          <Animated.View entering={FadeInDown} style={styles.forbidden}>
            <Ionicons name="warning" size={15} color="#FFD27A" />
            <Text style={[font.tiny, { color: '#fff', fontWeight: '700', flexShrink: 1 }]} numberOfLines={1}>
              {tr.ptimes.forbiddenNow(n(formatClock(forbidden[1][1], lang)))}
            </Text>
          </Animated.View>
        )}
      </View>

      {/* ── today's prayers ───────────────────────────────── */}
      <Animated.View entering={FadeInDown.delay(120).duration(450).springify().damping(18)} style={[styles.sheet, { backgroundColor: t.surface }]}>
        <PrayerRows date={date} times={times} salah={salah} active={win && now >= times.fajr ? win.name : null} now={now} />
        <View style={[styles.actions, { borderTopColor: t.border }]}>
          <Action icon="alarm-outline" label={tr.ptimes.alarm} onPress={() => router.push('/setup')} />
          <View style={[styles.actionDivider, { backgroundColor: t.border }]} />
          <Action icon="calendar-outline" label={tr.ptimes.timetable} onPress={() => router.push('/prayer-times')} />
          <View style={[styles.actionDivider, { backgroundColor: t.border }]} />
          <Action icon="compass-outline" label={tr.ptimes.qibla} onPress={() => router.push('/qibla')} />
        </View>
      </Animated.View>
    </View>
  );
}

function PrayerRows({ date, times, salah, active, now }: { date: string; times: DayPrayerTimes; salah: Partial<Record<PrayerName, Amal>>; active: PrayerName | null; now: Date }) {
  const t = useTheme();
  const tr = useT();
  const n = useNum();
  const lang = useData((s) => s.settings.language);
  const logs = useData((s) => s.logs);
  const hm = (d: Date) => n(formatClock(d, 'en', false));
  return (
    <View style={{ paddingVertical: 6 }}>
      {PRAYERS.map((p, i) => {
        const a = salah[p];
        const done = a ? (logs[`${date}|amal|${a.id}`]?.count ?? 0) >= 1 : false;
        const isNow = active === p;
        const started = salahTimeStarted(times[p], date, now);
        const toggle = () => {
          if (!a) return;
          if (!done && !started) {
            haptic.warn();
            toast(tr.salahNotYet(tr.prayer[p], n(formatClock(times[p], lang))), 'time-outline');
            return;
          }
          useData.getState().setCount('amal', a.id, done ? 0 : 1, date);
          if (done) haptic.tap();
          else haptic.success();
        };
        return (
          <Animated.View key={p} entering={FadeInDown.delay(160 + i * 45).duration(320)}>
            <PressableScale
              onPress={toggle}
              scaleTo={0.98}
              disabled={!a}
              accessibilityRole="checkbox"
              accessibilityState={{ checked: done }}
              accessibilityLabel={`${tr.prayer[p]} ${hm(times[p])} – ${hm(times.ends[p])}`}
              style={[styles.row, isNow && { backgroundColor: t.primarySoft }]}
            >
              {isNow && <View style={[styles.nowBar, { backgroundColor: t.primary }]} />}
              <Ionicons name={ICON[p]} size={22} color={isNow ? t.primary : started ? t.text : t.muted} />
              <Text style={[font.body, { color: isNow ? t.text : started ? t.text : t.muted, fontWeight: isNow ? '700' : '600', flex: 1 }]}>{tr.prayer[p]}</Text>
              {isNow && <View style={[styles.liveDot, { backgroundColor: t.primary }]} />}
              <Text style={[font.body, { color: isNow ? t.text : t.muted, fontWeight: isNow ? '700' : '500' }]}>
                {hm(times[p])} – {hm(times.ends[p])}
              </Text>
              <View style={[styles.tick, done ? { backgroundColor: t.success, borderColor: t.success } : { borderColor: started ? t.faint : t.border }]}>
                {done && (
                  <Animated.View entering={ZoomIn.springify().damping(12)}>
                    <Ionicons name="checkmark" size={16} color="#fff" />
                  </Animated.View>
                )}
              </View>
            </PressableScale>
          </Animated.View>
        );
      })}
    </View>
  );
}

/** Gradient sky with the sun or moon at its real place, and a few stars at night. */
const SkyBackground = React.memo(function SkyBackground({
  colors,
  width,
  height,
  night,
  times,
  now,
  phase,
}: {
  colors: [string, string, string];
  width: number;
  height: number;
  night: boolean;
  times: DayPrayerTimes;
  now: Date;
  phase: Phase;
}) {
  // body position along a gentle arc across the sky
  const day = now >= times.sunrise && now <= times.sunset;
  let p: number;
  if (day) p = (now.getTime() - times.sunrise.getTime()) / (times.sunset.getTime() - times.sunrise.getTime());
  else {
    // night runs from sunset to the next sunrise
    const DAY = 24 * 3_600_000;
    const nightLen = DAY - (times.sunset.getTime() - times.sunrise.getTime());
    const since = now > times.sunset ? now.getTime() - times.sunset.getTime() : now.getTime() - (times.sunset.getTime() - DAY);
    p = Math.min(1, Math.max(0, since / nightLen));
  }
  const bx = 30 + p * (width - 60);
  const by = 150 - Math.sin(p * Math.PI) * 90;
  const float = useSharedValue(0);
  useEffect(() => {
    float.set(withRepeat(withSequence(withTiming(1, { duration: 2600, easing: Easing.inOut(Easing.quad) }), withTiming(0, { duration: 2600, easing: Easing.inOut(Easing.quad) })), -1));
  }, [float]);
  const bodyStyle = useAnimatedStyle(() => ({ transform: [{ translateY: float.get() * 4 }] }));
  const stars = useMemo(() => Array.from({ length: 22 }, (_, i) => ({ x: (i * 97) % width, y: 20 + ((i * 53) % 220), r: i % 4 === 0 ? 1.4 : 0.8 })), [width]);
  return (
    <View style={StyleSheet.absoluteFill} pointerEvents="none">
      <Svg width={width} height={height}>
        <Defs>
          <LinearGradient id="sky" x1="0" y1="0" x2="0" y2="1">
            <Stop offset="0" stopColor={colors[0]} />
            <Stop offset="0.55" stopColor={colors[1]} />
            <Stop offset="1" stopColor={colors[2]} />
          </LinearGradient>
          <RadialGradient id="glow" cx="50%" cy="50%" r="50%">
            <Stop offset="0" stopColor={day ? '#FFE8A8' : '#E8ECFF'} stopOpacity={0.55} />
            <Stop offset="1" stopColor={day ? '#FFE8A8' : '#E8ECFF'} stopOpacity={0} />
          </RadialGradient>
        </Defs>
        <Rect x={0} y={0} width={width} height={height} fill="url(#sky)" />
        {night && stars.map((s, i) => <Circle key={i} cx={s.x} cy={s.y} r={s.r} fill="#fff" opacity={phase === 'night' ? 0.8 : 0.35} />)}
        {/* soft hills */}
        <Path d={`M0 ${height - 70} Q ${width * 0.25} ${height - 110} ${width * 0.5} ${height - 80} T ${width} ${height - 95} V ${height} H 0 Z`} fill="#000" opacity={0.12} />
      </Svg>
      <Animated.View style={[{ position: 'absolute', left: bx - 40, top: by - 40 }, bodyStyle]}>
        <Svg width={80} height={80}>
          <Circle cx={40} cy={40} r={38} fill="url(#glow)" />
          <Circle cx={40} cy={40} r={day ? 15 : 13} fill={day ? '#FFD45E' : '#F2F0E6'} />
          {!day && <Circle cx={46} cy={36} r={11} fill={colors[1]} opacity={0.9} />}
        </Svg>
      </Animated.View>
    </View>
  );
});

/** 270° ring that fills as the time runs out; a knob marks "now". */
function Ring({ progress, size, live }: { progress: number; size: number; live: boolean }) {
  const r = size / 2 - 12;
  const c = size / 2;
  const start = 135; // degrees, gap at the bottom
  const sweep = 270;
  const arc = (from: number, to: number) => {
    const a0 = ((from - 90) * Math.PI) / 180;
    const a1 = ((to - 90) * Math.PI) / 180;
    const x0 = c + r * Math.cos(a0);
    const y0 = c + r * Math.sin(a0);
    const x1 = c + r * Math.cos(a1);
    const y1 = c + r * Math.sin(a1);
    const large = to - from > 180 ? 1 : 0;
    return `M ${x0} ${y0} A ${r} ${r} 0 ${large} 1 ${x1} ${y1}`;
  };
  const end = start + 90 + sweep * Math.max(0.001, progress);
  const ka = ((end - 90) * Math.PI) / 180;
  return (
    <Svg width={size} height={size}>
      <Path d={arc(start + 90, start + 90 + sweep)} stroke="rgba(255,255,255,0.18)" strokeWidth={10} strokeLinecap="round" fill="none" />
      <Path d={arc(start + 90, end)} stroke={live ? '#FFFFFF' : '#FFD27A'} strokeWidth={10} strokeLinecap="round" fill="none" />
      <Circle cx={c + r * Math.cos(ka)} cy={c + r * Math.sin(ka)} r={9} fill={live ? '#FFFFFF' : '#FFD27A'} />
      <Circle cx={c + r * Math.cos(ka)} cy={c + r * Math.sin(ka)} r={4} fill="#F2703F" />
    </Svg>
  );
}

function GlassButton({ icon, onPress, badge, label }: { icon: IconName; onPress: () => void; badge?: number; label: string }) {
  const n = useNum();
  return (
    <PressableScale onPress={onPress} scaleTo={0.9} style={styles.glassBtn} accessibilityLabel={label}>
      <Ionicons name={icon} size={20} color="#fff" />
      {!!badge && badge > 0 && (
        <View style={styles.badge}>
          <Text style={{ color: '#fff', fontSize: 10, fontWeight: '700' }}>{n(badge > 9 ? '9+' : badge)}</Text>
        </View>
      )}
    </PressableScale>
  );
}

function Action({ icon, label, onPress }: { icon: IconName; label: string; onPress: () => void }) {
  const t = useTheme();
  return (
    <PressableScale onPress={onPress} scaleTo={0.95} style={styles.action}>
      <Ionicons name={icon} size={18} color={t.primary} />
      <Text style={[font.small, { color: t.text, fontWeight: '600' }]}>{label}</Text>
    </PressableScale>
  );
}

const styles = StyleSheet.create({
  topRow: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 20 },
  glassBtn: { width: 42, height: 42, borderRadius: 21, alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(255,255,255,0.16)', borderWidth: 1, borderColor: 'rgba(255,255,255,0.22)' },
  badge: { position: 'absolute', top: -2, right: -2, minWidth: 18, height: 18, borderRadius: 9, paddingHorizontal: 4, backgroundColor: '#F2703F', alignItems: 'center', justifyContent: 'center' },
  ringWrap: { alignSelf: 'center', marginTop: 2, width: 248, height: 248, alignItems: 'center', justifyContent: 'center' },
  ringCenter: { position: 'absolute', alignItems: 'center', top: 46 },
  countdown: { color: '#fff', fontSize: 27, fontWeight: '700', letterSpacing: 0.5, marginTop: 2, fontVariant: ['tabular-nums'] },
  chips: { flexDirection: 'row', justifyContent: 'center', gap: 8, paddingHorizontal: 20, marginTop: -22 },
  glassChip: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 12, paddingVertical: 8, borderRadius: radius.pill, backgroundColor: 'rgba(255,255,255,0.16)', borderWidth: 1, borderColor: 'rgba(255,255,255,0.22)', flexShrink: 1 },
  chipDivider: { width: 1, height: 14, backgroundColor: 'rgba(255,255,255,0.35)', marginHorizontal: 2 },
  forbidden: { flexDirection: 'row', alignItems: 'center', gap: 6, alignSelf: 'center', marginTop: 10, paddingHorizontal: 12, paddingVertical: 6, borderRadius: radius.pill, backgroundColor: 'rgba(0,0,0,0.28)' },
  sheet: { marginTop: -34, marginHorizontal: 14, borderRadius: radius.xl, paddingHorizontal: 6, shadowColor: '#000', shadowOpacity: 0.15, shadowRadius: 20, shadowOffset: { width: 0, height: 8 }, elevation: 8 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 14, paddingVertical: 12, borderRadius: radius.md, overflow: 'hidden' },
  nowBar: { position: 'absolute', left: 0, top: 10, bottom: 10, width: 3, borderRadius: 2 },
  liveDot: { width: 7, height: 7, borderRadius: 4 },
  tick: { width: 26, height: 26, borderRadius: 13, borderWidth: 2, alignItems: 'center', justifyContent: 'center' },
  actions: { flexDirection: 'row', alignItems: 'center', borderTopWidth: StyleSheet.hairlineWidth, paddingVertical: 4 },
  action: { flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, paddingVertical: 12 },
  actionDivider: { width: 1, height: 22 },
});
