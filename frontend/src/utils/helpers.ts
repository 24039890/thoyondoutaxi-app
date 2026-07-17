// src/utils/helpers.ts
import { COLORS, RIDE_STATUS_COLORS, RIDE_STATUS_LABELS } from './constants';
import type { RideStatus, PaymentStatus, DriverStatus } from '../types';

// ─── Currency ────────────────────────────────────────────────────────────────
export function formatCurrency(amount: number): string {
  return `R${amount.toFixed(2)}`;
}

export function formatCurrencyShort(amount: number): string {
  return `R${Math.round(amount)}`;
}

// ─── Date / Time ─────────────────────────────────────────────────────────────
export function formatDate(iso: string): string {
  const d = new Date(iso);
  return d.toLocaleDateString('en-ZA', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
}

export function formatTime(iso: string): string {
  const d = new Date(iso);
  return d.toLocaleTimeString('en-ZA', {
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function formatDateTime(iso: string): string {
  return `${formatDate(iso)} ${formatTime(iso)}`;
}

export function timeAgo(iso: string): string {
  const now = Date.now();
  const then = new Date(iso).getTime();
  const diff = Math.floor((now - then) / 1000);

  if (diff < 60) return `${diff}s ago`;
  if (diff < 3600) return `${Math.floor(diff / 60)}m ago`;
  if (diff < 86400) return `${Math.floor(diff / 3600)}h ago`;
  return `${Math.floor(diff / 86400)}d ago`;
}

// ─── Ride / Payment Status ───────────────────────────────────────────────────
export function getRideStatusLabel(status: RideStatus): string {
  return RIDE_STATUS_LABELS[status] ?? status;
}

export function getRideStatusColor(status: RideStatus): string {
  return RIDE_STATUS_COLORS[status] ?? COLORS.textMuted;
}

export function getPaymentStatusColor(status: PaymentStatus): string {
  const map: Record<PaymentStatus, string> = {
    pending: COLORS.warning,
    initiated: COLORS.info,
    completed: COLORS.success,
    failed: COLORS.error,
    cancelled: COLORS.textMuted,
  };
  return map[status] ?? COLORS.textMuted;
}

export function getDriverStatusColor(status: DriverStatus): string {
  const map: Record<DriverStatus, string> = {
    pending: COLORS.warning,
    approved: COLORS.success,
    rejected: COLORS.error,
    suspended: COLORS.textMuted,
  };
  return map[status] ?? COLORS.textMuted;
}

// ─── Distance ────────────────────────────────────────────────────────────────
export function formatDistance(km: number): string {
  if (km < 1) return `${Math.round(km * 1000)}m`;
  return `${km.toFixed(1)}km`;
}

/**
 * Haversine distance between two coordinate pairs (returns km).
 */
export function haversineKm(
  lat1: number, lon1: number,
  lat2: number, lon2: number,
): number {
  const R = 6371;
  const dLat = ((lat2 - lat1) * Math.PI) / 180;
  const dLon = ((lon2 - lon1) * Math.PI) / 180;
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos((lat1 * Math.PI) / 180) *
      Math.cos((lat2 * Math.PI) / 180) *
      Math.sin(dLon / 2) ** 2;
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

// ─── Validation ──────────────────────────────────────────────────────────────
export function isUnivenEmail(email: string): boolean {
  return email.toLowerCase().endsWith('@univen.ac.za');
}

// ─── String helpers ──────────────────────────────────────────────────────────
export function initials(name: string): string {
  return name
    .split(' ')
    .slice(0, 2)
    .map((n) => n[0]?.toUpperCase() ?? '')
    .join('');
}

export function capitalize(str: string): string {
  return str.charAt(0).toUpperCase() + str.slice(1);
}

export function truncate(str: string, max: number): string {
  return str.length > max ? `${str.slice(0, max)}…` : str;
}

// ─── Phone ───────────────────────────────────────────────────────────────────
export function formatSAPhone(phone: string): string {
  const digits = phone.replace(/\D/g, '');
  if (digits.startsWith('27') && digits.length === 11) {
    return `+27 ${digits.slice(2, 4)} ${digits.slice(4, 7)} ${digits.slice(7)}`;
  }
  if (digits.length === 10) {
    return `${digits.slice(0, 3)} ${digits.slice(3, 6)} ${digits.slice(6)}`;
  }
  return phone;
}
