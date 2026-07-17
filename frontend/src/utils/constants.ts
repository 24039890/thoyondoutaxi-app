// src/utils/constants.ts

// ─── API ─────────────────────────────────────────────────────────────────────
// Replace MY_PC_IP with your actual local IP address (e.g. 192.168.0.105)
export const API_BASE_URL = 'http://MY_PC_IP:3000/api/v1';
export const SOCKET_URL = 'http://MY_PC_IP:3000';

export const PLATFORM_FEE = 3; // R3 per ride

// ─── Secure Store Keys ───────────────────────────────────────────────────────
export const STORAGE_KEYS = {
  ACCESS_TOKEN: 'campus_ride_access_token',
  REFRESH_TOKEN: 'campus_ride_refresh_token',
  USER: 'campus_ride_user',
} as const;

// ─── Map Defaults (UNIVEN, Thohoyandou) ──────────────────────────────────────
export const DEFAULT_REGION = {
  latitude: -22.9087,
  longitude: 30.4594,
  latitudeDelta: 0.02,
  longitudeDelta: 0.02,
};

export const UNIVEN_COORDS = {
  latitude: -22.9087,
  longitude: 30.4594,
};

// ─── Location ────────────────────────────────────────────────────────────────
export const LOCATION_UPDATE_INTERVAL = 3000; // 3 seconds
export const NEARBY_DRIVERS_RADIUS = 5; // km

// ─── Design Tokens ───────────────────────────────────────────────────────────
export const COLORS = {
  // Brand
  primary: '#00D4AA',       // Teal-green – CampusRide accent
  primaryDark: '#00A884',
  primaryLight: '#33DDBB',
  secondary: '#FF6B35',     // Orange for actions
  secondaryDark: '#E55A24',

  // Backgrounds
  bg: '#0A0F1E',            // Deep navy-black
  bgCard: '#111827',
  bgElevated: '#1A2235',
  bgInput: '#1E2A3A',

  // Text
  textPrimary: '#F0F4FF',
  textSecondary: '#8B9EB7',
  textMuted: '#4A5568',
  textInverse: '#0A0F1E',

  // Semantic
  success: '#10B981',
  warning: '#F59E0B',
  error: '#EF4444',
  info: '#3B82F6',

  // Borders
  border: '#1E2A3A',
  borderLight: '#2D3A4E',

  // Role colours
  passenger: '#3B82F6',
  driver: '#00D4AA',
  admin: '#8B5CF6',

  // Status colours
  statusRequested: '#F59E0B',
  statusAccepted: '#3B82F6',
  statusInProgress: '#00D4AA',
  statusCompleted: '#10B981',
  statusCancelled: '#EF4444',

  white: '#FFFFFF',
  black: '#000000',
  transparent: 'transparent',
} as const;

export const FONTS = {
  regular: 'System',
  medium: 'System',
  semiBold: 'System',
  bold: 'System',
} as const;

export const SPACING = {
  xs: 4,
  sm: 8,
  md: 16,
  lg: 24,
  xl: 32,
  xxl: 48,
} as const;

export const RADIUS = {
  sm: 8,
  md: 12,
  lg: 16,
  xl: 24,
  full: 9999,
} as const;

export const SHADOWS = {
  sm: {
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.3,
    shadowRadius: 3,
    elevation: 2,
  },
  md: {
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.4,
    shadowRadius: 8,
    elevation: 5,
  },
  lg: {
    shadowColor: '#00D4AA',
    shadowOffset: { width: 0, height: 0 },
    shadowOpacity: 0.3,
    shadowRadius: 16,
    elevation: 10,
  },
} as const;

// ─── Ride Status Labels ───────────────────────────────────────────────────────
export const RIDE_STATUS_LABELS: Record<string, string> = {
  requested: 'Looking for driver…',
  accepted: 'Driver on the way',
  driver_arrived: 'Driver has arrived',
  in_progress: 'On your way',
  completed: 'Ride complete',
  cancelled: 'Ride cancelled',
};

export const RIDE_STATUS_COLORS: Record<string, string> = {
  requested: COLORS.statusRequested,
  accepted: COLORS.statusAccepted,
  driver_arrived: COLORS.info,
  in_progress: COLORS.statusInProgress,
  completed: COLORS.statusCompleted,
  cancelled: COLORS.statusCancelled,
};
