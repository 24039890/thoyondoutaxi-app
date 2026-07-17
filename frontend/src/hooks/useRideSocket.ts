// src/hooks/useRideSocket.ts
import { useEffect } from 'react';
import * as Haptics from 'expo-haptics';
import { socketService } from '../services/socketService';
import { useRideStore } from '../stores/rideStore';
import type { RideStatus } from '../types';

/**
 * Passenger hook: subscribes to driver location + ride status updates.
 */
export function usePassengerRideSocket(rideId: string | null) {
  const { setDriverLocation, setActiveRide, activeRide, setPendingPaymentRequest } =
    useRideStore();

  useEffect(() => {
    if (!rideId) return;

    socketService.joinRide(rideId);

    const offLocation = socketService.onDriverLocation((data) => {
      setDriverLocation({ latitude: data.latitude, longitude: data.longitude });
    });

    const offStatus = socketService.onRideStatusUpdate((data) => {
      if (data.rideId !== rideId) return;
      if (activeRide) {
        setActiveRide({ ...activeRide, status: data.status as RideStatus });
      }
      // Haptic on key transitions
      if (
        data.status === 'accepted' ||
        data.status === 'driver_arrived' ||
        data.status === 'completed'
      ) {
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      }
    });

    const offPayment = socketService.onPaymentRequest((data) => {
      if (data.rideId === rideId) {
        setPendingPaymentRequest(data);
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning);
      }
    });

    return () => {
      offLocation();
      offStatus();
      offPayment();
      socketService.leaveRide(rideId);
    };
  }, [rideId]);
}

/**
 * Driver hook: subscribes to payment completion events.
 */
export function useDriverRideSocket(rideId: string | null) {
  const { setCurrentRide, currentRide } = useRideStore();

  useEffect(() => {
    if (!rideId) return;

    socketService.joinRide(rideId);

    const offStatus = socketService.onRideStatusUpdate((data) => {
      if (data.rideId !== rideId) return;
      if (currentRide) {
        setCurrentRide({ ...currentRide, status: data.status as RideStatus });
      }
    });

    const offPaymentDone = socketService.onPaymentCompleted((data) => {
      if (data.rideId === rideId) {
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      }
    });

    return () => {
      offStatus();
      offPaymentDone();
      socketService.leaveRide(rideId);
    };
  }, [rideId]);
}
