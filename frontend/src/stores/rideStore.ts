// src/stores/rideStore.ts
import { create } from 'zustand';
import type { Ride, NearbyDriver, Coordinates, PaymentRequestEvent } from '../types';

interface RideState {
  // Passenger
  activeRide: Ride | null;
  nearbyDrivers: NearbyDriver[];
  driverLocation: Coordinates | null;
  pendingPaymentRequest: PaymentRequestEvent | null;

  // Driver
  isOnline: boolean;
  currentRide: Ride | null;
  availableRides: Ride[];

  // Shared
  userLocation: Coordinates | null;

  // Actions
  setActiveRide: (ride: Ride | null) => void;
  setNearbyDrivers: (drivers: NearbyDriver[]) => void;
  setDriverLocation: (coords: Coordinates | null) => void;
  setPendingPaymentRequest: (req: PaymentRequestEvent | null) => void;
  setIsOnline: (online: boolean) => void;
  setCurrentRide: (ride: Ride | null) => void;
  setAvailableRides: (rides: Ride[]) => void;
  setUserLocation: (coords: Coordinates) => void;
  clearRideState: () => void;
}

export const useRideStore = create<RideState>((set) => ({
  // Passenger
  activeRide: null,
  nearbyDrivers: [],
  driverLocation: null,
  pendingPaymentRequest: null,

  // Driver
  isOnline: false,
  currentRide: null,
  availableRides: [],

  // Shared
  userLocation: null,

  setActiveRide: (ride) => set({ activeRide: ride }),
  setNearbyDrivers: (drivers) => set({ nearbyDrivers: drivers }),
  setDriverLocation: (coords) => set({ driverLocation: coords }),
  setPendingPaymentRequest: (req) => set({ pendingPaymentRequest: req }),
  setIsOnline: (online) => set({ isOnline: online }),
  setCurrentRide: (ride) => set({ currentRide: ride }),
  setAvailableRides: (rides) => set({ availableRides: rides }),
  setUserLocation: (coords) => set({ userLocation: coords }),

  clearRideState: () =>
    set({
      activeRide: null,
      driverLocation: null,
      pendingPaymentRequest: null,
      currentRide: null,
    }),
}));
