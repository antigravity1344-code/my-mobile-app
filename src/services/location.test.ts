import { getCurrentPosition, getCurrentPositionDetails } from './location';

import { beforeEach, describe, expect, it, vi } from 'vitest';

const mockLocation = vi.hoisted(() => ({
  Accuracy: { Balanced: 3 },
  requestForegroundPermissionsAsync: vi.fn(),
  hasServicesEnabledAsync: vi.fn(),
  getLastKnownPositionAsync: vi.fn(),
  getCurrentPositionAsync: vi.fn(),
}));

vi.mock('expo-location', () => mockLocation);

describe('getCurrentPosition', () => {
  beforeEach(() => {
    vi.resetAllMocks();
    mockLocation.requestForegroundPermissionsAsync.mockResolvedValue({ status: 'granted' });
    mockLocation.hasServicesEnabledAsync.mockResolvedValue(true);
    mockLocation.getLastKnownPositionAsync.mockResolvedValue(null);
  });

  it('distinguishes missing permission and disabled services', async () => {
    mockLocation.requestForegroundPermissionsAsync.mockResolvedValueOnce({ status: 'denied' });
    await expect(getCurrentPositionDetails()).resolves.toEqual({ ok: false, reason: 'permission_denied' });
    expect(mockLocation.hasServicesEnabledAsync).not.toHaveBeenCalled();
    mockLocation.hasServicesEnabledAsync.mockResolvedValue(false);
    await expect(getCurrentPositionDetails()).resolves.toEqual({ ok: false, reason: 'services_disabled' });
    expect(mockLocation.getLastKnownPositionAsync).not.toHaveBeenCalled();
  });

  it('reports the expiry of a fresh fix separately from an unexpected error', async () => {
    vi.useFakeTimers();
    try {
      mockLocation.getCurrentPositionAsync.mockReturnValue(new Promise(() => {}));
      const result = getCurrentPositionDetails();
      await vi.advanceTimersByTimeAsync(15000);
      await expect(result).resolves.toEqual({ ok: false, reason: 'timeout' });
    } finally { vi.useRealTimers(); }
    mockLocation.getCurrentPositionAsync.mockRejectedValue(new Error('provider failed'));
    await expect(getCurrentPositionDetails()).resolves.toEqual({ ok: false, reason: 'unavailable' });
  });

  it('uses a recent fix without waiting for a new GPS fix', async () => {
    mockLocation.getLastKnownPositionAsync.mockResolvedValue({
      coords: { latitude: 35.7, longitude: 51.4 },
    });

    await expect(getCurrentPosition()).resolves.toEqual({ latitude: 35.7, longitude: 51.4 });
    expect(mockLocation.getCurrentPositionAsync).not.toHaveBeenCalled();
  });

  it('does not request a fix when Android location services are disabled', async () => {
    mockLocation.hasServicesEnabledAsync.mockResolvedValue(false);

    await expect(getCurrentPosition()).resolves.toBeNull();
    expect(mockLocation.getLastKnownPositionAsync).not.toHaveBeenCalled();
  });

  it('requests a balanced fix and allows Android to show its settings dialog', async () => {
    mockLocation.getCurrentPositionAsync.mockResolvedValue({
      coords: { latitude: 35.71, longitude: 51.41 },
    });

    await expect(getCurrentPosition()).resolves.toEqual({ latitude: 35.71, longitude: 51.41 });
    expect(mockLocation.getCurrentPositionAsync).toHaveBeenCalledWith({
      accuracy: mockLocation.Accuracy.Balanced,
      mayShowUserSettingsDialog: true,
    });
  });
});
