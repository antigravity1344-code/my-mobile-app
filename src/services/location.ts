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

export const getCurrentPosition = async (): Promise<AddressCoordinates | null> => {
  try {
    const { status } = await Location.requestForegroundPermissionsAsync();
    if (status !== 'granted') return null;

    // High-accuracy GPS can wait indefinitely indoors on Android. Prefer a
    // recent device fix, then ask Android for a balanced foreground fix and
    // let it offer its own location-settings dialog when necessary.
    if (!(await Location.hasServicesEnabledAsync())) return null;
    const recent = await Location.getLastKnownPositionAsync({
      maxAge: 2 * 60 * 1000,
      requiredAccuracy: 1_000,
    });
    const location =
      recent ??
      (await Promise.race([
        Location.getCurrentPositionAsync({
          accuracy: Location.Accuracy.Balanced,
          mayShowUserSettingsDialog: true,
        }),
        new Promise<null>((resolve) => setTimeout(() => resolve(null), 15_000)),
      ]));
    if (!location) return null;

    return {
      latitude: location.coords.latitude,
      longitude: location.coords.longitude,
    };
  } catch (error) {
    console.warn('[Location] getCurrentPosition failed:', error);
    return null;
  }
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
