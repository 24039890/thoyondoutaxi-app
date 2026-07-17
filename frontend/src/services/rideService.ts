// src/services/rideService.ts
import apiClient from './apiClient';
import type {
  Ride,
  RequestRidePayload,
  LocationUpdate,
  NearbyDriver,
  ApiResponse,
  RideStatus,
} from '../types';

export const rideService = {
  async requestRide(payload: RequestRidePayload): Promise<Ride> {
    const res = await apiClient.post<ApiResponse<Ride>>('/rides', payload);
    return res.data.data;
  },

  async acceptRide(rideId: string): Promise<Ride> {
    const res = await apiClient.post<ApiResponse<Ride>>(
      `/rides/${rideId}/accept`,
    );
    return res.data.data;
  },

  async updateRideStatus(rideId: string, status: RideStatus): Promise<Ride> {
    const res = await apiClient.patch<ApiResponse<Ride>>(
      `/rides/${rideId}/status`,
      { status },
    );
    return res.data.data;
  },

  async sendLocation(payload: LocationUpdate): Promise<void> {
    await apiClient.post('/rides/location', payload);
  },

  async getNearbyDrivers(
    latitude: number,
    longitude: number,
    radiusKm = 5,
  ): Promise<NearbyDriver[]> {
    const res = await apiClient.get<ApiResponse<NearbyDriver[]>>(
      '/rides/nearby-drivers',
      { params: { latitude, longitude, radiusKm } },
    );
    return res.data.data ?? [];
  },

  async getRide(rideId: string): Promise<Ride> {
    const res = await apiClient.get<ApiResponse<Ride>>(`/rides/${rideId}`);
    return res.data.data;
  },

  async getMyRides(): Promise<Ride[]> {
    const res = await apiClient.get<ApiResponse<Ride[]>>('/rides/my-rides');
    return res.data.data ?? [];
  },

  async cancelRide(rideId: string): Promise<Ride> {
    const res = await apiClient.patch<ApiResponse<Ride>>(
      `/rides/${rideId}/status`,
      { status: 'cancelled' },
    );
    return res.data.data;
  },

  // Driver: get pending ride requests near their location
  async getAvailableRides(): Promise<Ride[]> {
    const res = await apiClient.get<ApiResponse<Ride[]>>('/rides/available');
    return res.data.data ?? [];
  },
};
