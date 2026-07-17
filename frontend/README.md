# CampusRide — Frontend

React Native + Expo frontend for CampusRide, the UNIVEN student ride-hailing app.

---

## Prerequisites

| Tool | Version |
|------|---------|
| Node.js | ≥ 18 |
| npm / yarn | latest |
| Expo CLI | `npm i -g expo-cli` |
| Expo Go (Android) | Play Store |

---

## ⚙️ Setup (do this first)

### 1. Install dependencies

```bash
npm install
```

### 2. Set your PC's local IP

Open `src/utils/constants.ts` and replace `MY_PC_IP` with your actual LAN IP:

```ts
export const API_BASE_URL = 'http://192.168.0.105:3000/api/v1';  // ← your IP
export const SOCKET_URL   = 'http://192.168.0.105:3000';
```

> **How to find your IP:**
> - Windows: `ipconfig` → look for "IPv4 Address" under your Wi-Fi adapter
> - Your phone and PC must be on **the same Wi-Fi network**

### 3. Add Google Maps API Key

In `app.json`, replace `YOUR_GOOGLE_MAPS_API_KEY`:

```json
"config": {
  "googleMaps": {
    "apiKey": "AIza..."
  }
}
```

> For demo/testing you can use a key with Maps SDK for Android enabled.
> Without a key, the map will load but show a watermark.

### 4. Start the dev server

```bash
npm start
# or for Android directly:
npm run android
```

Scan the QR code with **Expo Go** on your Android phone.

---

## 🏗️ Project Structure

```
CampusRide/
├── App.tsx                        # Root: QueryClient + Navigator
├── app.json                       # Expo config
├── src/
│   ├── types/index.ts             # All TypeScript interfaces
│   ├── utils/
│   │   ├── constants.ts           # API URL, colours, spacing, tokens
│   │   └── helpers.ts             # Formatters, validators, utils
│   ├── services/
│   │   ├── apiClient.ts           # Axios + token refresh interceptor
│   │   ├── authService.ts         # Login, register, getMe
│   │   ├── rideService.ts         # Ride CRUD + location
│   │   ├── paymentService.ts      # PayFast payment flow
│   │   ├── adminService.ts        # Admin metrics + driver approval
│   │   └── socketService.ts       # Socket.io singleton
│   ├── stores/
│   │   ├── authStore.ts           # Zustand auth (SecureStore persistence)
│   │   └── rideStore.ts           # Zustand ride state
│   ├── hooks/
│   │   ├── useLocation.ts         # expo-location watcher
│   │   ├── useDriverLocationBroadcast.ts  # 3s GPS → REST + Socket
│   │   └── useRideSocket.ts       # Passenger + driver socket subscriptions
│   ├── components/common/
│   │   ├── Button.tsx             # Variant button (primary/secondary/outline/danger)
│   │   ├── Input.tsx              # Labelled input with icons + password toggle
│   │   ├── Card.tsx               # Styled card container
│   │   ├── Badge.tsx              # Status badge pill
│   │   ├── Avatar.tsx             # Initials or photo avatar
│   │   ├── LoadingOverlay.tsx     # Full-screen spinner
│   │   └── EmptyState.tsx         # Empty list placeholder
│   ├── navigation/
│   │   ├── index.tsx              # Root navigator (role-based routing)
│   │   ├── AuthStack.tsx          # Login / Register
│   │   ├── PassengerTabs.tsx      # Home · History · Profile
│   │   ├── DriverTabs.tsx         # Drive · Earnings · Profile
│   │   └── AdminTabs.tsx          # Dashboard · Approvals · Monitor
│   └── screens/
│       ├── auth/
│       │   ├── LoginScreen.tsx
│       │   └── RegisterScreen.tsx
│       ├── passenger/
│       │   ├── HomeScreen.tsx     # Map + nearby drivers + ride request
│       │   ├── TrackingScreen.tsx # Live driver map + payment request modal
│       │   └── PaymentScreen.tsx  # PayFast redirect screen
│       ├── driver/
│       │   ├── DriverHomeScreen.tsx  # Online toggle + rides + payment modal
│       │   └── EarningsScreen.tsx    # Payout history + summary tiles
│       ├── admin/
│       │   ├── AdminDashboardScreen.tsx   # Metrics grid
│       │   ├── DriverApprovalScreen.tsx   # Approve/reject with reason
│       │   └── RideMonitorScreen.tsx      # Live ride list
│       └── shared/
│           ├── SplashScreen.tsx
│           ├── HistoryScreen.tsx  # Rides + payments tabs
│           └── ProfileScreen.tsx  # All roles
```

---

## 🔐 Demo Accounts

| Role | Email | Password |
|------|-------|----------|
| Passenger | mudau@univen.ac.za | TestPass1 |
| Driver | maphaha@univen.ac.za | TestPass1 |
| Admin | admin@univen.ac.za | TestPass1 |

> All emails **must** end with `@univen.ac.za` — enforced client-side and server-side.

---

## 💳 Payment Flow (PayFast)

```
Driver enters agreed fare (e.g. R25)
       ↓
POST /payments/request  →  backend stores payment, adds R3 fee
       ↓
Passenger receives socket event: payment_request { total: R28 }
       ↓
Passenger taps "Pay Now"
       ↓
POST /payments/initiate  →  backend returns PayFast URL
       ↓
Linking.openURL(payfastUrl)  →  system browser opens PayFast
       ↓
PayFast ITN webhook → POST /payments/payfast/notify
       ↓
Driver gets R25 instantly, platform keeps R3
```

---

## 📡 Real-time Events (Socket.io)

| Event | Direction | Payload |
|-------|-----------|---------|
| `driver_online` | client → server | `{ latitude, longitude }` |
| `driver_offline` | client → server | — |
| `driver_location` | client → server | `{ rideId, lat, lng, heading }` |
| `driver_location` | server → client | `{ driverId, lat, lng }` |
| `ride_status_update` | server → client | `{ rideId, status }` |
| `payment_request` | server → client | `{ paymentId, total, driverName }` |
| `payment_completed` | server → client | `{ paymentId, rideId }` |
| `new_ride_request` | server → client | `{ rideId }` |

---

## 🔧 Key Config Points

### Network cleartext (Android)
`app.json` includes `"usesCleartextTraffic": true` for HTTP to your dev machine.
Remove this for production (use HTTPS).

### Token storage
Tokens are stored in **expo-secure-store** (Android Keystore), not AsyncStorage.
Keys: `campus_ride_access_token`, `campus_ride_refresh_token`, `campus_ride_user`.

### Location updates
The driver location broadcast sends to both the REST endpoint (`POST /rides/location`)
and the socket every **3 seconds** while a ride is `in_progress`.

---

## 🚀 Building for Production

```bash
# Install EAS CLI
npm install -g eas-cli

# Configure
eas build:configure

# Build APK
eas build --platform android --profile preview
```

Set `usesCleartextTraffic: false` and use your production HTTPS API URL first.

---

## Known Limitations / TODO

- [ ] Google Maps API key required for full map functionality
- [ ] Push notifications (Expo Notifications) not yet implemented
- [ ] Driver real-time location on map uses socket; REST fallback is every 3s
- [ ] Ozow payment integration (planned next sprint)
- [ ] Profile photo upload
- [ ] Rating system UI
