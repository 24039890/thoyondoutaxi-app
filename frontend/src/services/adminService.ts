// src/services/adminService.ts
import apiClient from './apiClient';
import type {
  AdminMetrics,
  PendingDriver,
  Ride,
  DriverStatus,
  ApiResponse,
} from '../types';

export const adminService = {
  async getMetrics(): Promise<AdminMetrics> {
    const res = await apiClient.get<ApiResponse<AdminMetrics>>(
      '/admin/metrics',
    );
    return res.data.data;
  },

  async getPendingDrivers(): Promise<PendingDriver[]> {
    const res = await apiClient.get<ApiResponse<PendingDriver[]>>(
      '/admin/drivers/pending',
    );
    return res.data.data ?? [];
  },

  async updateDriverStatus(
    driverId: string,
    status: DriverStatus,
    reason?: string,
  ): Promise<PendingDriver> {
    const res = await apiClient.patch<ApiResponse<PendingDriver>>(
      `/admin/drivers/${driverId}/status`,
      { status, reason },
    );
    return res.data.data;
  },

  async getActiveRides(): Promise<Ride[]> {
    const res = await apiClient.get<ApiResponse<Ride[]>>('/admin/rides/active');
    return res.data.data ?? [];
  },

  async getAllDrivers(): Promise<PendingDriver[]> {
    const res = await apiClient.get<ApiResponse<PendingDriver[]>>(
      '/admin/drivers',
    );
    return res.data.data ?? [];
  },
};
