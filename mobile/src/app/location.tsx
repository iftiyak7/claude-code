/** Choose the area for prayer times: GPS, or any district / upazila of Bangladesh (offline). */
import { router } from 'expo-router';
import React, { useMemo, useState } from 'react';
import { FlatList, Platform, StyleSheet, TextInput, View } from 'react-native';
import Animated, { FadeInDown } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { locateMe } from '@/features/location';
import { areaLabel, locationFromPlace, searchPlaces, type Place } from '@/geo/places';
import { useT } from '@/i18n';
import { useData } from '@/store/data';
import { useSettings } from '@/store/hooks';
import { IconButton, Ionicons, PressableScale } from '@/ui/components';
import { haptic } from '@/ui/haptics';
import { Text } from '@/ui/Text';
import { toast } from '@/ui/toast';
import { font, radius, useTheme } from '@/ui/theme';

export default function LocationPicker() {
  const t = useTheme();
  const tr = useT();
  const insets = useSafeAreaInsets();
  const s = useSettings();
  const lang = s.language;
  const [q, setQ] = useState('');
  const [busy, setBusy] = useState(false);
  const list = useMemo(() => searchPlaces(q), [q]);
  const cur = s.location;

  const done = (name: string | undefined) => {
    haptic.success();
    toast(tr.area.set(name ?? ''), 'location');
    if (router.canGoBack()) router.back();
    else router.replace('/prayer-times');
  };

  const pick = (p: Place) => {
    const loc = locationFromPlace(p);
    useData.getState().updateSettings({ location: loc });
    done(areaLabel(loc, lang));
  };

  const gps = async () => {
    setBusy(true);
    const r = await locateMe();
    setBusy(false);
    if (r === 'ok') done(areaLabel(useData.getState().settings.location, lang));
    else toast(r === 'denied' ? tr.qibla.denied : tr.qibla.failed, 'alert-circle-outline');
  };

  const selected = (p: Place) => !!cur && Math.abs(cur.lat - p.lat) < 1e-4 && Math.abs(cur.lng - p.lng) < 1e-4;

  const header = (
    <View style={{ gap: 12, marginBottom: 10 }}>
      <View style={[styles.current, { backgroundColor: t.hero }]}>
        <Ionicons name="location" size={20} color="#FFB48A" />
        <View style={{ flex: 1 }}>
          <Text style={[font.tiny, { color: 'rgba(255,255,255,0.65)', fontWeight: '600' }]}>{tr.area.current}</Text>
          <Text style={[font.body, { color: '#fff', fontWeight: '700' }]} numberOfLines={1}>
            {areaLabel(cur, lang) ?? tr.area.notSet}
          </Text>
        </View>
      </View>
      {Platform.OS !== 'web' && (
        <PressableScale onPress={gps} disabled={busy} style={[styles.gps, { backgroundColor: t.primarySoft }]}>
          <View style={[styles.gpsIcon, { backgroundColor: t.primary }]}>
            <Ionicons name={busy ? 'hourglass-outline' : 'locate'} size={20} color="#fff" />
          </View>
          <View style={{ flex: 1 }}>
            <Text style={[font.body, { color: t.text, fontWeight: '700' }]}>{tr.area.gps}</Text>
            <Text style={[font.tiny, { color: t.muted, fontWeight: '500' }]}>{tr.area.gpsHint}</Text>
          </View>
          <Ionicons name="chevron-forward" size={18} color={t.primary} />
        </PressableScale>
      )}
      <View style={[styles.search, { backgroundColor: t.surface, borderColor: t.border }]}>
        <Ionicons name="search" size={18} color={t.muted} />
        <TextInput value={q} onChangeText={setQ} placeholder={tr.area.search} placeholderTextColor={t.faint} style={[styles.input, { color: t.text }]} autoCorrect={false} />
        {q ? (
          <PressableScale onPress={() => setQ('')} hitSlop={10}>
            <Ionicons name="close-circle" size={18} color={t.faint} />
          </PressableScale>
        ) : null}
      </View>
      {!q && <Text style={[font.small, { color: t.muted, fontWeight: '600', marginTop: 4 }]}>{tr.area.districts}</Text>}
    </View>
  );

  return (
    <View style={{ flex: 1, backgroundColor: t.bg }}>
      <View style={[styles.top, { paddingTop: insets.top + 10 }]}>
        <IconButton icon="chevron-back" onPress={() => (router.canGoBack() ? router.back() : router.replace('/'))} />
        <View style={{ flex: 1 }}>
          <Text style={[font.h2, { color: t.text }]}>{tr.area.title}</Text>
          <Text style={[font.small, { color: t.muted }]} numberOfLines={2}>
            {tr.area.sub}
          </Text>
        </View>
      </View>
      <FlatList
        data={list}
        keyExtractor={(p) => `${p.t}:${p.en}:${p.den}`}
        ListHeaderComponent={header}
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={{ paddingHorizontal: 20, paddingBottom: insets.bottom + 40, gap: 8 }}
        initialNumToRender={16}
        renderItem={({ item, index }) => {
          const on = selected(item);
          return (
            <Animated.View entering={index < 12 ? FadeInDown.delay(index * 25).duration(260) : undefined}>
              <PressableScale onPress={() => pick(item)} style={[styles.row, { backgroundColor: t.surface, borderColor: on ? t.primary : t.border }]}>
                <View style={[styles.kind, { backgroundColor: item.t === 'd' ? t.lavenderSoft : t.surface2 }]}>
                  <Ionicons name={item.t === 'd' ? 'business' : 'home'} size={16} color={item.t === 'd' ? t.lavenderInk : t.muted} />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={[font.body, { color: t.text, fontWeight: '600' }]}>{lang === 'bn' ? item.bn : item.en}</Text>
                  <Text style={[font.tiny, { color: t.muted, fontWeight: '500' }]}>
                    {item.t === 'd' ? tr.area.district : tr.area.upazila} · {lang === 'bn' ? item.dbn : item.den}
                  </Text>
                </View>
                {on && <Ionicons name="checkmark-circle" size={22} color={t.primary} />}
              </PressableScale>
            </Animated.View>
          );
        }}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  top: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 20, paddingBottom: 14 },
  current: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 16, borderRadius: radius.lg },
  gps: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 14, borderRadius: radius.lg },
  gpsIcon: { width: 42, height: 42, borderRadius: 21, alignItems: 'center', justifyContent: 'center' },
  search: { flexDirection: 'row', alignItems: 'center', gap: 10, borderWidth: 1, borderRadius: radius.pill, paddingHorizontal: 16, height: 50 },
  input: { flex: 1, fontSize: 16 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 14, borderRadius: radius.md, borderWidth: 1 },
  kind: { width: 36, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center' },
});
