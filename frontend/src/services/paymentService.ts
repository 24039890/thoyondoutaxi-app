// src/services/paymentService.ts
import apiClient from './apiClient';
import type {
  Payment,
  RequestPaymentPayload,
  PaymentRequestResponse,
  InitiatePaymentResponse,
  Payout,
  ApiResponse,
} from '../types';

export const paymentService = {
  /**
   * Driver calls this to request payment after a ride.
   * Backend adds R3 platform fee on top of agreedFare.
   */
  async requestPayment(
    payload: RequestPaymentPayload,
  ): Promise<PaymentRequestResponse> {
    const res = await apiClient.post<ApiResponse<PaymentRequestResponse>>(
      '/payments/request',
      payload,
    );
    return res.data.data;
  },

  /**
   * Passenger calls this to get the PayFast redirect URL.
   * Opens in the system browser; PayFast handles the transaction.
   */
  async initiatePayment(
    paymentId: string,
  ): Promise<InitiatePaymentResponse> {
    const res = await apiClient.post<ApiResponse<InitiatePaymentResponse>>(
      '/payments/initiate',
      { paymentId },
    );
    return res.data.data;
  },

  async getPaymentHistory(): Promise<Payment[]> {
    const res = await apiClient.get<ApiResponse<Payment[]>>(
      '/payments/history',
    );
    return res.data.data ?? [];
  },

  async getDriverPayouts(): Promise<Payout[]> {
    const res = await apiClient.get<ApiResponse<Payout[]>>(
      '/payments/payouts',
    );
    return res.data.data ?? [];
  },

  async getPayment(paymentId: string): Promise<Payment> {
    const res = await apiClient.get<ApiResponse<Payment>>(
      `/payments/${paymentId}`,
    );
    return res.data.data;
  },
};
