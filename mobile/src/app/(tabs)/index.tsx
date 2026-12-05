import { router } from 'expo-router';
import React, { useEffect, useMemo, useState } from 'react';
import { AppState, Platform, ScrollView, StyleSheet, View } from 'react-native';
import Animated, { FadeInDown } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { amalDueOn, dayStats, medicineDueOn } from '@/domain/progress';
import type { Amal, PrayerName } from '@/domain/types';
import { AmalCard } from '@/features/AmalCard';
import { BannerSlider } from '@/features/BannerSlider';
import { usePrayerTimes, useToday } from '@/features/hooks';
import { PrayerHero } from '@/features/PrayerHero';
import { useNum, useT } from '@/i18n';
import { SURAHS } from '@/quran/data';
import { allGranted, getSetupStatus } from '@/permissions/reminderSetup';
import { useData } from '@/store/data';
import { useLive, useSettings } from '@/store/hooks';
import {
  Button,
  Card,
  Fab,
  Ionicons,
  PressableScale,
  ProgressBar,
  ProgressRing,
  Row,
  Section,
  SeeAll,
  cardShadow,
  type IconName,
} from '@/ui/components';
import { haptic } from '@/ui/haptics';
import { Text } from '@/ui/Text';
import { font, radius, space, useTheme } from '@/ui/theme';

export default function Today() {
  const t = useTheme();
  const tr = useT();
  const n = useNum();
  const insets = useSafeAreaInsets();
  const settings = useSettings();
  const lang = settings.language;
  const date = useToday();
  const { today: times, tomorrow, yesterday } = usePrayerTimes(date);
  const amals = useLive('amals');
  const meds = useLive('medicines');
  const tasks = useLive('tasks');
  const logs = useData((s) => s.logs);
  const quranLast = settings.quran.lastRead;

  const [setupOk, setSetupOk] = useState(true);
  useEffect(() => {
    if (Platform.OS === 'web') return;
    const check = () => void getSetupStatus().then((s) => setSetupOk(allGranted(s)));
    check();
    const sub = AppState.addEventListener('change', (st) => st === 'active' && check());
    return () => sub.remove();
  }, []);

  const salah = useMemo(() => {
    const m: Partial<Record<PrayerName, Amal>> = {};
    for (const a of amals) if (a.kind === 'salah' && a.prayer && !a.archived) m[a.prayer] = a;
    return m;
  }, [amals]);

  const others = useMemo(
    () => amals.filter((a) => a.kind !== 'salah' && amalDueOn(a, date)).sort((a, b) => a.order - b.order),
    [amals, date],
  );
  const stats = useMemo(() => dayStats(date, amals, meds, tasks, logs, settings.waterGoalMl), [date, amals, meds, tasks, logs, settings.waterGoalMl]);
  const todayTasks = tasks.filter((x) => !x.done && x.date && x.date <= date).slice(0, 3);
  const medsDue = meds.filter((m) => medicineDueOn(m, date));
  const medDoses = medsDue.reduce((s, m) => s + m.times.length, 0);
  const medTaken = medsDue.reduce((s, m) => s + m.times.filter((tm) => (logs[`${date}|medicine|${m.id}|${tm}`]?.count ?? 0) > 0).length, 0);
  const water = logs[`${date}|water|water`]?.count ?? 0;
  const pct = stats.due ? stats.done / stats.due : 0;


  return (
    <View style={{ flex: 1, backgroundColor: t.bg }}>
      <ScrollView contentContainerStyle={{ paddingBottom: insets.bottom + 130 }} showsVerticalScrollIndicator={false}>
        {/* ── Sky header: live prayer ring + today's prayers ─── */}
        <PrayerHero date={date} times={times} yesterday={yesterday} tomorrow={tomorrow} salah={salah} name={settings.name} />
        <View style={{ paddingHorizontal: space(5) }}>
          {!setupOk && (
            <Animated.View entering={FadeInDown}>
              <Card style={[styles.notif, { backgroundColor: t.ink }]} onPress={() => router.push('/setup')}>
                <Ionicons name="alarm-outline" size={22} color={t.onInk} />
                <Text style={[font.small, { color: t.onInk, flex: 1 }]}>{tr.setup.banner}</Text>
                <Button small kind="accent" label={tr.setup.allow} onPress={() => router.push('/setup')} />
              </Card>
            </Animated.View>
          )}

          {/* ── Banners ────────────────────────────────────────── */}
          <Animated.View entering={FadeInDown.delay(90).duration(450)} style={{ marginTop: space(5) }}>
            <BannerSlider />
          </Animated.View>

          {/* ── Progress ───────────────────────────────────────── */}
          <Section title={tr.todayProgress} delay={100}>
            <Card style={styles.progress}>
              <ProgressRing size={104} stroke={12} progress={pct}>
                <Text style={[font.h2, { color: t.text }]}>{n(Math.round(pct * 100))}%</Text>
              </ProgressRing>
              <View style={{ flex: 1, gap: 14 }}>
                <Stat label={tr.amal} value={`${n(stats.done)}/${n(stats.due)}`} icon="checkmark-done" color={t.primary} bg={t.primarySoft} />
                <Stat label={tr.salah} value={`${n(stats.salahDone)}/${n(stats.salahDue)}`} icon="moon" color={t.lavenderInk} bg={t.lavenderSoft} />
                <Stat label={tr.points} value={n(stats.points)} icon="star" color={t.gold} bg={t.goldSoft} />
              </View>
            </Card>
          </Section>

          {/* ── Deen library: Quran, hadith, names, adhkar, qibla ─── */}
          <Section title={tr.deen.title} delay={130}>
            <PressableScale onPress={() => router.push('/quran')} style={[styles.quran, cardShadow(t), { backgroundColor: t.surface }]}>
              <View style={[styles.quranIcon, { backgroundColor: t.lavenderSoft }]}>
                <Ionicons name="book" size={24} color={t.lavenderInk} />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={[font.h3, { color: t.text }]}>{tr.quran.home}</Text>
                <Text style={[font.small, { color: t.muted }]} numberOfLines={1}>
                  {quranLast ? `${lang === 'bn' ? SURAHS[quranLast.surah - 1].bn : SURAHS[quranLast.surah - 1].en} · ${tr.quran.ayah} ${n(quranLast.ayah)}` : tr.quran.homeSub}
                </Text>
              </View>
              <View style={[styles.healthAct, { backgroundColor: t.ink }]}>
                <Ionicons name="arrow-forward" size={16} color={t.onInk} />
              </View>
            </PressableScale>
            <View style={styles.deenGrid}>
              <DeenTile icon="library" color={t.success} bg={t.successSoft} title={tr.deen.hadith} sub={tr.deen.hadithSub} onPress={() => router.push('/hadith')} delay={160} />
              <DeenTile icon="sparkles" color={t.gold} bg={t.goldSoft} title={tr.deen.names} sub={tr.deen.namesSub} onPress={() => router.push('/names')} delay={200} />
              <DeenTile icon="leaf" color={t.primary} bg={t.primarySoft} title={tr.deen.adhkar} sub={tr.deen.adhkarSub} onPress={() => router.push('/adhkar')} delay={240} />
              <DeenTile icon="compass" color={t.water} bg={t.waterSoft} title={tr.deen.qibla} sub={tr.deen.qiblaSub} onPress={() => router.push('/qibla')} delay={280} />
            </View>
          </Section>

          {/* ── Health ─────────────────────────────────────────── */}
          <Section delay={140}>
            <Row gap={12} style={{ alignItems: 'stretch' }}>
              <HealthCard
                icon="water"
                color={t.water}
                bg={t.waterSoft}
                title={tr.water}
                value={n(water)}
                unit={`/ ${n(settings.waterGoalMl)} ${tr.ml}`}
                progress={water / settings.waterGoalMl}
                actionIcon="add"
                onAction={() => {
                  useData.getState().bump('water', 'water', settings.glassMl, date);
                  haptic.light();
                }}
                onPress={() => router.push('/health')}
              />
              <HealthCard
                icon="medical"
                color={t.medicine}
                bg={t.medicineSoft}
                title={tr.medicine}
                value={n(medTaken)}
                unit={`/ ${n(medDoses)} ${tr.taken}`}
                progress={medDoses ? medTaken / medDoses : 0}
                actionIcon="arrow-forward"
                onAction={() => router.push('/health')}
                onPress={() => router.push('/health')}
              />
            </Row>
          </Section>

          {/* ── Amal ───────────────────────────────────────────── */}
          <Section title={tr.otherAmal} delay={180} action={<SeeAll label={tr.seeAll} onPress={() => router.push('/amal')} />}>
            {others.map((a, i) => (
              <AmalCard key={a.id} amal={a} date={date} index={i} />
            ))}
          </Section>

          {/* ── Tasks ──────────────────────────────────────────── */}
          {todayTasks.length > 0 && (
            <Section title={tr.todayTasks} delay={220} action={<SeeAll label={tr.seeAll} onPress={() => router.push('/plan')} />}>
              {todayTasks.map((task) => (
                <Card key={task.id} style={styles.task} onPress={() => useData.getState().toggleTask(task.id)}>
                  <View style={[styles.taskBox, { borderColor: task.date! < date ? t.danger : t.text }]} />
                  <View style={{ flex: 1 }}>
                    <Text style={[font.body, { color: t.text, fontWeight: '600' }]} numberOfLines={1}>
                      {task.title}
                    </Text>
                    {task.time ? <Text style={[font.small, { color: t.muted }]}>{n(task.time)}</Text> : null}
                  </View>
                  <Ionicons name="chevron-forward" size={18} color={t.faint} />
                </Card>
              ))}
            </Section>
          )}
        </View>
      </ScrollView>
      <Fab onPress={() => router.push('/add')} />
    </View>
  );
}

function DeenTile({ icon, color, bg, title, sub, onPress, delay }: { icon: IconName; color: string; bg: string; title: string; sub: string; onPress: () => void; delay: number }) {
  const t = useTheme();
  return (
    <Animated.View entering={FadeInDown.delay(delay).duration(400).springify().damping(18)} style={styles.deenTileWrap}>
      <PressableScale onPress={onPress} style={[styles.deenTile, cardShadow(t), { backgroundColor: t.surface }]}>
        <View style={[styles.deenIcon, { backgroundColor: bg }]}>
          <Ionicons name={icon} size={22} color={color} />
        </View>
        <Text style={[font.body, { color: t.text, fontWeight: '700', marginTop: 12 }]} numberOfLines={1}>
          {title}
        </Text>
        <Text style={[font.tiny, { color: t.muted, fontWeight: '500' }]} numberOfLines={1}>
          {sub}
        </Text>
      </PressableScale>
    </Animated.View>
  );
}

function Stat({ icon, color, bg, value, label }: { icon: IconName; color: string; bg: string; value: string; label: string }) {
  const t = useTheme();
  return (
    <Row gap={10}>
      <View style={[styles.statIcon, { backgroundColor: bg }]}>
        <Ionicons name={icon} size={14} color={color} />
      </View>
      <Text style={[font.small, { color: t.muted, flex: 1 }]}>{label}</Text>
      <Text style={[font.body, { color: t.text, fontWeight: '700' }]}>{value}</Text>
    </Row>
  );
}

function HealthCard(p: {
  icon: IconName;
  color: string;
  bg: string;
  title: string;
  value: string;
  unit: string;
  progress: number;
  actionIcon: IconName;
  onAction: () => void;
  onPress: () => void;
}) {
  const t = useTheme();
  return (
    <PressableScale onPress={p.onPress} style={[styles.health, cardShadow(t), { backgroundColor: t.surface }]}>
      <Row style={{ justifyContent: 'space-between' }}>
        <View style={[styles.healthIcon, { backgroundColor: p.bg }]}>
          <Ionicons name={p.icon} size={20} color={p.color} />
        </View>
        <PressableScale onPress={p.onAction} scaleTo={0.85} hitSlop={8} style={[styles.healthAct, { backgroundColor: t.ink }]}>
          <Ionicons name={p.actionIcon} size={16} color={t.onInk} />
        </PressableScale>
      </Row>
      <Text style={[font.small, { color: t.muted, marginTop: 14 }]}>{p.title}</Text>
      <Text style={[font.h2, { color: t.text, marginTop: 2 }]}>{p.value}</Text>
      <Text style={[font.tiny, { color: t.muted, fontWeight: '500' }]} numberOfLines={1}>
        {p.unit}
      </Text>
      <View style={{ marginTop: 12 }}>
        <ProgressBar progress={p.progress} color={p.color} track={p.bg} height={6} />
      </View>
    </PressableScale>
  );
}

const styles = StyleSheet.create({
  metaRow: { flexDirection: 'row', alignItems: 'center', gap: 10, marginTop: 14 },
  nowBox: { borderRadius: 16, padding: 12, gap: 10, marginTop: 12 },
  nowTop: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  liveDot: { width: 8, height: 8, borderRadius: 4 },
  areaChip: { flexDirection: 'row', alignItems: 'center', gap: 5, paddingHorizontal: 12, paddingVertical: 8, borderRadius: radius.pill, flexShrink: 1 },
  deenGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 12, marginTop: 12 },
  deenTileWrap: { width: '47.5%', flexGrow: 1 },
  deenTile: { borderRadius: radius.lg, padding: 16 },
  deenIcon: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center' },
  badge: { position: 'absolute', top: -4, right: -4, minWidth: 20, height: 20, borderRadius: 10, paddingHorizontal: 4, alignItems: 'center', justifyContent: 'center', borderWidth: 2 },
  hero: { marginTop: space(5), padding: space(5), borderRadius: radius.xl },
  countdown: { flexDirection: 'row', alignItems: 'center', gap: 6, alignSelf: 'flex-start', paddingHorizontal: 12, paddingVertical: 6, borderRadius: radius.pill, marginTop: 12 },
  notif: { flexDirection: 'row', alignItems: 'center', gap: 10, marginTop: space(4), paddingVertical: 12 },
  progress: { flexDirection: 'row', alignItems: 'center', gap: 22 },
  statIcon: { width: 26, height: 26, borderRadius: 13, alignItems: 'center', justifyContent: 'center' },
  quran: { flexDirection: 'row', alignItems: 'center', gap: 14, borderRadius: radius.lg, padding: 16 },
  quranIcon: { width: 50, height: 50, borderRadius: 25, alignItems: 'center', justifyContent: 'center' },
  health: { flex: 1, borderRadius: radius.lg, padding: 16 },
  healthIcon: { width: 42, height: 42, borderRadius: 21, alignItems: 'center', justifyContent: 'center' },
  healthAct: { width: 32, height: 32, borderRadius: 16, alignItems: 'center', justifyContent: 'center' },
  task: { flexDirection: 'row', alignItems: 'center', gap: 14, marginBottom: 10, paddingVertical: 16 },
  taskBox: { width: 22, height: 22, borderRadius: 7, borderWidth: 2 },
});
