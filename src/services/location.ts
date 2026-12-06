import { AddressCoordinates } from '../types/booking';

import * as Location from 'expo-location';

export interface LocationPermission {
  granted: boolean;
  errorMessage?: string;
}

export const requestLocationPermission = async (): Promise<LocationPermission> => {
  try {
    const { status } = await Location.requestForegroundPermissionsAsync();
    if (status !== 'granted') {
      return { granted: false, errorMessage: 'مجوز دسترسی به موقعیت جغرافیایی رد شد.' };
    }
    return { granted: true };
  } catch (error) {
    return {
      granted: false,
      errorMessage: error instanceof Error ? error.message : 'خطای نامعتبر در درخواست موقعیت',
    };
  }
};

export type LocationFailure = 'permission_denied' | 'services_disabled' | 'timeout' | 'unavailable';
export type LocationResult =
  | { ok: true; coordinates: AddressCoordinates }
  | { ok: false; reason: LocationFailure };

export const getCurrentPositionDetails = async (): Promise<LocationResult> => {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const { status } = await Location.requestForegroundPermissionsAsync();
    if (status !== 'granted') return { ok: false, reason: 'permission_denied' };
    if (!(await Location.hasServicesEnabledAsync())) return { ok: false, reason: 'services_disabled' };

    // Prefer a recent fix; otherwise limit the balanced Android request to 15 seconds.
    const recent = await Location.getLastKnownPositionAsync({ maxAge: 2 * 60 * 1000, requiredAccuracy: 1_000 });
    const timedOut = Symbol('location-timeout');
    const location = recent ?? (await Promise.race([
      Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced, mayShowUserSettingsDialog: true }),
      new Promise<typeof timedOut>((resolve) => { timer = setTimeout(() => resolve(timedOut), 15_000); }),
    ]));
    if (location === timedOut) return { ok: false, reason: 'timeout' };
    const { latitude, longitude } = location.coords;
    if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) return { ok: false, reason: 'unavailable' };
    return { ok: true, coordinates: { latitude, longitude } };
  } catch {
    // Do not log provider errors: they can include device or location information.
    return { ok: false, reason: 'unavailable' };
  } finally {
    if (timer !== undefined) clearTimeout(timer);
  }
};

export const getCurrentPosition = async (): Promise<AddressCoordinates | null> => {
  const result = await getCurrentPositionDetails();
  return result.ok ? result.coordinates : null;
};

export const watchUserLocation = async (
  onUpdate: (coords: AddressCoordinates) => void,
  onStop: () => void,
): Promise<Location.LocationSubscription> => {
  const subscription = await Location.watchPositionAsync(
    {
      accuracy: Location.Accuracy.Balanced,
      timeInterval: 5000,
      distanceInterval: 10,
    },
    (location) => {
      onUpdate({
        latitude: location.coords.latitude,
        longitude: location.coords.longitude,
      });
    },
  );

  return {
    remove: () => {
      subscription.remove();
      onStop();
    },
  };
};
