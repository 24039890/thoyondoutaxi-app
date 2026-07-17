// src/types/index.ts

// ─── User & Auth ────────────────────────────────────────────────────────────

export type UserRole = 'passenger' | 'driver' | 'admin';

export type DriverStatus = 'pending' | 'approved' | 'rejected' | 'suspended';

export interface User {
  id: string;
  email: string;
  fullName: string;
  phone: string;
  role: UserRole;
  profilePhoto?: string;
  createdAt: string;
}

export interface Driver extends User {
  driverStatus: DriverStatus;
  vehicleMake: string;
  vehicleModel: string;
  vehicleColor: string;
  vehicleYear: number;
  licensePlate: string;
  idNumber: string;
  licenseNumber: string;
  isOnline: boolean;
  rating: number;
  totalRides: number;
  earnings: number;
}

export interface AuthTokens {
  accessToken: string;
  refreshToken: string;
}

export interface AuthResponse {
  user: User;
  tokens: AuthTokens;
}

export interface RegisterPayload {
  email: string;
  password: string;
  fullName: string;
  phone: string;
  role: UserRole;
  // Driver-only fields
  vehicleMake?: string;
  vehicleModel?: string;
  vehicleColor?: string;
  vehicleYear?: number;
  licensePlate?: string;
  idNumber?: string;
  licenseNumber?: string;
}

export interface LoginPayload {
  email: string;
  password: string;
}

// ─── Location ───────────────────────────────────────────────────────────────

export interface Coordinates {
  latitude: number;
  longitude: number;
}

export interface LocationUpdate {
  rideId: string;
  latitude: number;
  longitude: number;
  heading?: number;
  speed?: number;
}

export interface NearbyDriver {
  driverId: string;
  fullName: string;
  vehicleMake: string;
  vehicleModel: string;
  vehicleColor: string;
  licensePlate: string;
  rating: number;
  latitude: number;
  longitude: number;
  distanceKm: number;
}

// ─── Rides ───────────────────────────────────────────────────────────────────

export type RideStatus =
  | 'requested'
  | 'accepted'
  | 'driver_arrived'
  | 'in_progress'
  | 'completed'
  | 'cancelled';

export interface Ride {
  id: string;
  passengerId: string;
  driverId?: string;
  status: RideStatus;
  pickupAddress: string;
  dropoffAddress: string;
  pickupLatitude: number;
  pickupLongitude: number;
  dropoffLatitude: number;
  dropoffLongitude: number;
  requestedAt: string;
  acceptedAt?: string;
  completedAt?: string;
  cancelledAt?: string;
  passenger?: User;
  driver?: Driver;
}

export interface RequestRidePayload {
  pickupAddress: string;
  dropoffAddress: string;
  pickupLatitude: number;
  pickupLongitude: number;
  dropoffLatitude: number;
  dropoffLongitude: number;
}

// ─── Payments ────────────────────────────────────────────────────────────────

export type PaymentStatus =
  | 'pending'
  | 'initiated'
  | 'completed'
  | 'failed'
  | 'cancelled';

export interface Payment {
  id: string;
  rideId: string;
  passengerId: string;
  driverId: string;
  agreedFare: number;
  platformFee: number;
  totalAmount: number;
  status: PaymentStatus;
  payfastPaymentId?: string;
  createdAt: string;
  completedAt?: string;
  ride?: Ride;
}

export interface RequestPaymentPayload {
  rideId: string;
  agreedFare: number;
}

export interface PaymentRequestResponse {
  paymentId: string;
  agreedFare: number;
  platformFee: number;
  totalAmount: number;
}

export interface InitiatePaymentResponse {
  payfastUrl: string;
  paymentId: string;
}

export interface Payout {
  id: string;
  driverId: string;
  amount: number;
  paymentId: string;
  status: 'pending' | 'paid';
  createdAt: string;
}

// ─── Admin ───────────────────────────────────────────────────────────────────

export interface AdminMetrics {
  totalUsers: number;
  totalDrivers: number;
  activeDrivers: number;
  totalRides: number;
  ridestoday: number;
  totalRevenue: number;
  revenueToday: number;
  pendingDrivers: number;
  activeRides: number;
}

export interface PendingDriver {
  id: string;
  userId: string;
  user: User;
  vehicleMake: string;
  vehicleModel: string;
  vehicleColor: string;
  vehicleYear: number;
  licensePlate: string;
  idNumber: string;
  licenseNumber: string;
  status: DriverStatus;
  createdAt: string;
}

// ─── API Response wrappers ───────────────────────────────────────────────────

export interface ApiResponse<T> {
  success: boolean;
  data: T;
  message?: string;
}

export interface ApiError {
  success: false;
  message: string;
  errors?: Record<string, string[]>;
}

// ─── Socket Events ───────────────────────────────────────────────────────────

export interface DriverLocationEvent {
  driverId: string;
  latitude: number;
  longitude: number;
  heading?: number;
}

export interface RideStatusEvent {
  rideId: string;
  status: RideStatus;
  driverId?: string;
}

export interface PaymentRequestEvent {
  paymentId: string;
  rideId: string;
  agreedFare: number;
  platformFee: number;
  totalAmount: number;
  driverName: string;
}

// ─── Navigation ──────────────────────────────────────────────────────────────

export type RootStackParamList = {
  Splash: undefined;
  Auth: undefined;
  PassengerTabs: undefined;
  DriverTabs: undefined;
  AdminTabs: undefined;
  Tracking: { rideId: string };
  Payment: { paymentId: string; totalAmount: number; rideId: string };
};

export type PassengerTabParamList = {
  Home: undefined;
  History: undefined;
  Profile: undefined;
};

export type DriverTabParamList = {
  DriverHome: undefined;
  Earnings: undefined;
  Profile: undefined;
};

export type AdminTabParamList = {
  Dashboard: undefined;
  DriverApproval: undefined;
  RideMonitor: undefined;
};

export type AuthStackParamList = {
  Login: undefined;
  Register: undefined;
};
