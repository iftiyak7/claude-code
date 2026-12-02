import React from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, { ZoomIn } from 'react-native-reanimated';
import { PRAYERS, salahTimeStarted, type DayPrayerTimes } from '@/domain/prayer';
import type { Amal, PrayerName } from '@/domain/types';
import { useNum, useT } from '@/i18n';
import { useData } from '@/store/data';
import { Ionicons, PressableScale } from '@/ui/components';
import { haptic } from '@/ui/haptics';
import { Text } from '@/ui/Text';
import { toast } from '@/ui/toast';
import { font, useTheme } from '@/ui/theme';
import { formatClock, useNow } from './hooks';

/** Five fard prayers as tappable capsules. */
export function PrayerStrip({
  date,
  times,
  salah,
  current,
}: {
  date: string;
  times: DayPrayerTimes;
  salah: Partial<Record<PrayerName, Amal>>;
  current: PrayerName | null;
}) {
  const t = useTheme();
  const tr = useT();
  const n = useNum();
  const logs = useData((s) => s.logs);
  const now = useNow(15_000);
  const lang = useData((s) => s.settings.language);
  return (
    <View style={styles.row}>
      {PRAYERS.map((p) => {
        const a = salah[p];
        const done = a ? (logs[`${date}|amal|${a.id}`]?.count ?? 0) >= 1 : false;
        const isNow = current === p && !done;
        const started = salahTimeStarted(times[p], date, now);
        return (
          <PressableScale
            key={p}
            scaleTo={0.9}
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
            style={[styles.item, !started && !done && { opacity: 0.45 }]}
            accessibilityRole="checkbox"
            accessibilityState={{ checked: done }}
            accessibilityLabel={tr.prayer[p]}
          >
            <Text style={[font.tiny, { color: isNow ? t.primary : t.muted, fontWeight: isNow ? '700' : '500' }]} numberOfLines={1}>
              {tr.prayer[p]}
            </Text>
            <View
              style={[
                styles.capsule,
                done
                  ? { backgroundColor: t.successSoft }
                  : isNow
                    ? { backgroundColor: t.primary }
                    : { backgroundColor: t.surface2 },
              ]}
            >
              {done ? (
                <Animated.View entering={ZoomIn.springify()} style={[styles.check, { borderColor: t.success }]}>
                  <Ionicons name="checkmark" size={15} color={t.success} />
                </Animated.View>
              ) : (
                <Ionicons name={(a?.icon as never) ?? 'ellipse-outline'} size={18} color={isNow ? '#fff' : t.muted} />
              )}
            </View>
            <View style={{ alignItems: 'center' }}>
              <Text style={[font.small, { color: isNow ? t.primary : t.text, fontWeight: '700' }]}>{n(formatClock(times[p], 'en', false))}</Text>
              <Text style={[font.tiny, { color: t.muted, fontWeight: '500', fontSize: 10.5 }]} numberOfLines={1}>
                {tr.ptimes.end} {n(formatClock(times.ends[p], 'en', false))}
              </Text>
            </View>
          </PressableScale>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', justifyContent: 'space-between', gap: 8 },
  item: { flex: 1, alignItems: 'center', gap: 6 },
  capsule: { width: '100%', height: 58, borderRadius: 29, alignItems: 'center', justifyContent: 'center' },
  check: { width: 28, height: 28, borderRadius: 14, borderWidth: 1.5, alignItems: 'center', justifyContent: 'center' },
});
