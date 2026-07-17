// src/hooks/useLocation.ts
import { useState, useEffect, useCallback, useRef } from 'react';
import * as Location from 'expo-location';
import { useRideStore } from '../stores/rideStore';
import type { Coordinates } from '../types';

interface UseLocationReturn {
  location: Coordinates | null;
  hasPermission: boolean;
  isLoading: boolean;
  error: string | null;
  requestPermission: () => Promise<boolean>;
  getCurrentLocation: () => Promise<Coordinates | null>;
}

export function useLocation(): UseLocationReturn {
  const [location, setLocation] = useState<Coordinates | null>(null);
  const [hasPermission, setHasPermission] = useState(false);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const setUserLocation = useRideStore((s) => s.setUserLocation);
  const watchRef = useRef<Location.LocationSubscription | null>(null);

  const requestPermission = useCallback(async (): Promise<boolean> => {
    const { status } = await Location.requestForegroundPermissionsAsync();
    const granted = status === 'granted';
    setHasPermission(granted);
    if (!granted) {
      setError('Location permission is required to use CampusRide.');
    }
    return granted;
  }, []);

  const getCurrentLocation = useCallback(async (): Promise<Coordinates | null> => {
    try {
      const loc = await Location.getCurrentPositionAsync({
        accuracy: Location.Accuracy.High,
      });
      const coords: Coordinates = {
        latitude: loc.coords.latitude,
        longitude: loc.coords.longitude,
      };
      setLocation(coords);
      setUserLocation(coords);
      return coords;
    } catch (err) {
      setError('Could not get current location.');
      return null;
    }
  }, [setUserLocation]);

  useEffect(() => {
    let active = true;

    (async () => {
      setIsLoading(true);
      const granted = await requestPermission();
      if (!granted || !active) {
        setIsLoading(false);
        return;
      }

      // Get initial position
      await getCurrentLocation();

      // Watch for updates
      watchRef.current = await Location.watchPositionAsync(
        {
          accuracy: Location.Accuracy.High,
          distanceInterval: 10, // update every 10m
          timeInterval: 3000,
        },
        (loc) => {
          if (!active) return;
          const coords: Coordinates = {
            latitude: loc.coords.latitude,
            longitude: loc.coords.longitude,
          };
          setLocation(coords);
          setUserLocation(coords);
        },
      );

      if (active) setIsLoading(false);
    })();

    return () => {
      active = false;
      watchRef.current?.remove();
    };
  }, []);

  return { location, hasPermission, isLoading, error, requestPermission, getCurrentLocation };
}
