// src/services/socketService.ts
import { io, Socket } from 'socket.io-client';
import * as SecureStore from 'expo-secure-store';
import { SOCKET_URL, STORAGE_KEYS } from '../utils/constants';
import type {
  DriverLocationEvent,
  RideStatusEvent,
  PaymentRequestEvent,
} from '../types';

type EventCallback<T> = (data: T) => void;

class SocketService {
  private socket: Socket | null = null;
  private reconnectAttempts = 0;
  private readonly maxReconnectAttempts = 5;

  async connect(): Promise<void> {
    if (this.socket?.connected) return;

    const token = await SecureStore.getItemAsync(STORAGE_KEYS.ACCESS_TOKEN);

    this.socket = io(SOCKET_URL, {
      auth: { token },
      transports: ['websocket'],
      reconnectionAttempts: this.maxReconnectAttempts,
      reconnectionDelay: 1000,
      timeout: 10000,
    });

    this.socket.on('connect', () => {
      console.log('[Socket] Connected:', this.socket?.id);
      this.reconnectAttempts = 0;
    });

    this.socket.on('disconnect', (reason) => {
      console.log('[Socket] Disconnected:', reason);
    });

    this.socket.on('connect_error', (err) => {
      console.error('[Socket] Connection error:', err.message);
      this.reconnectAttempts++;
    });
  }

  disconnect(): void {
    if (this.socket) {
      this.socket.disconnect();
      this.socket = null;
    }
  }

  isConnected(): boolean {
    return this.socket?.connected ?? false;
  }

  // ─── Emit ──────────────────────────────────────────────────────────────

  joinRide(rideId: string): void {
    this.socket?.emit('join_ride', { rideId });
  }

  leaveRide(rideId: string): void {
    this.socket?.emit('leave_ride', { rideId });
  }

  sendLocation(data: {
    rideId: string;
    latitude: number;
    longitude: number;
    heading?: number;
  }): void {
    this.socket?.emit('driver_location', data);
  }

  driverOnline(data: { latitude: number; longitude: number }): void {
    this.socket?.emit('driver_online', data);
  }

  driverOffline(): void {
    this.socket?.emit('driver_offline');
  }

  // ─── Subscribe ─────────────────────────────────────────────────────────

  onDriverLocation(cb: EventCallback<DriverLocationEvent>): () => void {
    this.socket?.on('driver_location', cb);
    return () => this.socket?.off('driver_location', cb);
  }

  onRideStatusUpdate(cb: EventCallback<RideStatusEvent>): () => void {
    this.socket?.on('ride_status_update', cb);
    return () => this.socket?.off('ride_status_update', cb);
  }

  onNewRideRequest(cb: EventCallback<{ rideId: string }>): () => void {
    this.socket?.on('new_ride_request', cb);
    return () => this.socket?.off('new_ride_request', cb);
  }

  onPaymentRequest(cb: EventCallback<PaymentRequestEvent>): () => void {
    this.socket?.on('payment_request', cb);
    return () => this.socket?.off('payment_request', cb);
  }

  onPaymentCompleted(cb: EventCallback<{ paymentId: string; rideId: string }>): () => void {
    this.socket?.on('payment_completed', cb);
    return () => this.socket?.off('payment_completed', cb);
  }

  onRideCancelled(cb: EventCallback<{ rideId: string }>): () => void {
    this.socket?.on('ride_cancelled', cb);
    return () => this.socket?.off('ride_cancelled', cb);
  }
}

// Singleton
export const socketService = new SocketService();
