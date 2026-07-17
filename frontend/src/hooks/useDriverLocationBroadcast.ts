// src/hooks/useDriverLocationBroadcast.ts
import { useEffect, useRef, useCallback } from 'react';
import * as Location from 'expo-location';
import { socketService } from '../services/socketService';
import { rideService } from '../services/rideService';
import { LOCATION_UPDATE_INTERVAL } from '../utils/constants';

interface Options {
  rideId: string;
  enabled: boolean;
}

/**
 * Broadcasts driver GPS position every LOCATION_UPDATE_INTERVAL ms.
 * Uses both the REST endpoint and the socket for redundancy.
 */
export function useDriverLocationBroadcast({ rideId, enabled }: Options) {
  const intervalRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const lastSentRef = useRef<number>(0);

  const broadcast = useCallback(async () => {
    try {
      const loc = await Location.getCurrentPositionAsync({
        accuracy: Location.Accuracy.High,
      });
      const { latitude, longitude, heading, speed } = loc.coords;

      // Throttle: don't send more than once per interval
      const now = Date.now();
      if (now - lastSentRef.current < LOCATION_UPDATE_INTERVAL - 200) return;
      lastSentRef.current = now;

      // REST update (required by backend)
      await rideService.sendLocation({ rideId, latitude, longitude });

      // Socket update (real-time map for passenger)
      socketService.sendLocation({ rideId, latitude, longitude, heading: heading ?? undefined });
    } catch (err) {
      console.warn('[LocationBroadcast] Error:', err);
    }
  }, [rideId]);

  useEffect(() => {
    if (!enabled) {
      if (intervalRef.current) {
        clearInterval(intervalRef.current);
        intervalRef.current = null;
      }
      return;
    }

    // Broadcast immediately then on interval
    broadcast();
    intervalRef.current = setInterval(broadcast, LOCATION_UPDATE_INTERVAL);

    return () => {
      if (intervalRef.current) {
        clearInterval(intervalRef.current);
        intervalRef.current = null;
      }
    };
  }, [enabled, broadcast]);
}
