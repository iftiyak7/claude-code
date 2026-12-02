/**
 * Set the user's location from GPS. GPS needs no internet, so this works fully
 * offline; only the town name lookup needs a connection and is skipped if it
 * fails. Everything computed from the location (prayer times, sunrise/sunset,
 * qibla) is calculated on the device.
 */
import * as Location from 'expo-location';
import { nearestPlace } from '@/geo/places';
import { useData } from '@/store/data';

export type LocateResult = 'ok' | 'denied' | 'failed';

export async function locateMe(): Promise<LocateResult> {
  try {
    const { status } = await Location.requestForegroundPermissionsAsync();
    if (status !== 'granted') return 'denied';
    const pos =
      (await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced }).catch(() => null)) ??
      (await Location.getLastKnownPositionAsync());
    if (!pos) return 'failed';
    let label: string | undefined;
    try {
      const [place] = await Location.reverseGeocodeAsync(pos.coords);
      label = place?.city ?? place?.district ?? place?.subregion ?? place?.region ?? undefined;
    } catch {
      /* offline — keep coordinates only */
    }
    // name the spot in Bangla from the offline list (nearest upazila / district)
    const near = nearestPlace(pos.coords.latitude, pos.coords.longitude);
    useData.getState().updateSettings({
      location: {
        lat: pos.coords.latitude,
        lng: pos.coords.longitude,
        label: label ?? (near ? (near.t === 'u' ? `${near.en}, ${near.den}` : near.en) : undefined),
        labelBn: near ? (near.t === 'u' ? `${near.bn}, ${near.dbn}` : near.bn) : label,
      },
    });
    return 'ok';
  } catch {
    return 'failed';
  }
}
