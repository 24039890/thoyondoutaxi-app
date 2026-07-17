# ============================================================
# UNIRIDE — COMPLETE PROJECT README
# Full-Stack: Node.js + Express + Supabase + React Native/Expo
# ============================================================

## PROJECT STRUCTURE
```
uniride/
├── backend/                          ← Node.js + Express API
│   ├── src/
│   │   ├── config/
│   │   │   ├── supabase.js           ← Supabase client (singleton)
│   │   │   └── logger.js             ← Winston logger
│   │   ├── controllers/
│   │   │   ├── authController.js     ← register, login, refresh, logout
│   │   │   ├── rideController.js     ← request, accept, track, rate
│   │   │   └── paymentController.js  ← request payment, pay, payouts, cards
│   │   ├── middleware/
│   │   │   ├── auth.js               ← JWT verify, role guard, tenant isolation
│   │   │   └── errorHandler.js       ← Global error handler
│   │   ├── routes/
│   │   │   └── index.js              ← All routes: auth, rides, payments, admin
│   │   ├── services/
│   │   │   ├── matchingService.js    ← Sequential driver matching algorithm
│   │   │   └── notificationService.js← FCM push + in-app notifications
│   │   ├── sockets/
│   │   │   └── rideSocket.js         ← Socket.io: GPS, ride rooms, chat
│   │   ├── tests/
│   │   │   └── auth.test.js          ← Jest unit tests
│   │   └── server.js                 ← Express app + graceful shutdown
│   └── package.json
│
├── frontend/                         ← React Native / Expo
│   └── src/
│       ├── navigation/
│       │   └── AppNavigator.js       ← Role-based stack navigator
│       ├── screens/
│       │   ├── auth/                 ← SplashScreen, LoginScreen, RegisterScreen
│       │   ├── passenger/            ← HomeScreen, TrackingScreen, PaymentScreen, AddCard
│       │   ├── driver/               ← DriverHomeScreen, ActiveRideScreen, EarningsScreen
│       │   ├── admin/                ← AdminDashboard, DriverApproval, RideMonitor
│       │   └── shared/               ← HistoryScreen, ProfileScreen
│       ├── components/shared/        ← Button, Input, Card, Badge, Avatar, Skeleton, Toast
│       ├── hooks/
│       │   ├── useSocket.js          ← Socket.io singleton + event handlers
│       │   └── useLocation.js        ← GPS tracking with cleanup
│       ├── store/
│       │   ├── authStore.js          ← Zustand auth (SecureStore tokens)
│       │   └── rideStore.js          ← Zustand ride/payment state
│       ├── services/
│       │   └── api.js                ← Axios + auto token refresh interceptor
│       └── utils/
│           ├── theme.js              ← Design tokens
│           └── formatters.js         ← Date, currency, distance formatters
│
└── database/
    └── migrations/
        ├── 001_schema.sql            ← 11 tables + enums
        └── 002_indexes_rls.sql       ← 20+ indexes + RLS + PostGIS functions
```

---

## STEP 1 — DATABASE SETUP (Supabase)

1. Create project at https://supabase.com
2. Go to SQL Editor → Run `database/migrations/001_schema.sql`
3. Run `database/migrations/002_indexes_rls.sql`
4. Go to Settings → API → copy `URL` and `service_role` key

---

## STEP 2 — BACKEND SETUP

```bash
cd backend
npm install

# Create .env file:
cp .env.example .env
```

Edit `.env`:
```env
# Supabase
SUPABASE_URL=https://your-project.supabase.co
SUPABASE_SERVICE_KEY=eyJhbGc...   # service_role key (never expose to frontend)
SUPABASE_ANON_KEY=eyJhbGc...      # anon key

# JWT
JWT_SECRET=your-super-secret-jwt-key-min-32-chars

# Stripe (https://dashboard.stripe.com)
STRIPE_SECRET_KEY=sk_test_...
STRIPE_WEBHOOK_SECRET=whsec_...

# App
NODE_ENV=development
PORT=3000
LOG_LEVEL=info
ALLOWED_ORIGINS=http://localhost:8081,exp://localhost:8081
```

```bash
npm run dev        # Development (nodemon)
npm start          # Production
npm test           # Run Jest tests
```

---

## STEP 3 — FRONTEND SETUP

```bash
cd frontend
npm install

# Create .env file:
cp .env.example .env
```

Edit `.env`:
```env
EXPO_PUBLIC_API_URL=http://localhost:3000/api/v1
EXPO_PUBLIC_STRIPE_KEY=pk_test_...   # Stripe publishable key
```

```bash
npx expo start            # Start development server
npx expo run:android      # Build + run on Android
npx expo run:ios          # Build + run on iOS
```

---

## STEP 4 — STRIPE SETUP

1. Create account at https://stripe.com
2. Get API keys from Dashboard → Developers → API Keys
3. For driver payouts: Enable Stripe Connect (Express accounts)
4. For webhooks: Dashboard → Webhooks → Add endpoint: `https://your-domain.com/api/v1/payments/stripe/webhook`
   - Events to listen: `payment_intent.succeeded`, `payment_intent.payment_failed`, `transfer.created`

---

## COMPLETE PAYMENT FLOW (Technical)

```
DRIVER                          BACKEND                          PASSENGER
  │                                │                                │
  │── POST /payments/request ──────►│                                │
  │   { rideId, agreedAmount:25 }   │ Creates PaymentRequest         │
  │                                │ total = 25 + 3 = R28           │
  │◄── { payReqId, total: 28 } ────│                                │
  │                                │── socket.emit(payment:requested)►│
  │                                │                                │
  │                                │◄── POST /payments/pay ─────────│
  │                                │    { payReqId, cardId }        │
  │                                │                                │
  │                                │── Stripe.charge(R28) ─────────►│Stripe
  │                                │◄── payment_intent.succeeded ───│
  │                                │                                │
  │                                │── Stripe.transfer(R25) ───────►│Driver Bank
  │                                │   (instant payout)             │
  │                                │                                │
  │◄── socket.emit(payment:confirmed)│                               │
  │    { amount: R25, ref: CR-xxx } │◄── { receipt, ref: CR-xxx } ──│
```

---

## KEY PERFORMANCE DECISIONS

| Decision | Reason |
|---|---|
| PostGIS spatial index | `find_nearby_drivers` in O(log n), not O(n) full table scan |
| Amounts stored in cents | Avoids floating-point errors (0.1 + 0.2 ≠ 0.3 in JS/SQL) |
| Atomic ride acceptance | `WHERE status = 'requested'` prevents two drivers accepting same ride |
| Cursor pagination | No OFFSET penalty at scale — O(log n) regardless of page depth |
| Socket.io singleton | One WebSocket connection per app session, not per component |
| SecureStore for tokens | Encrypted iOS Keychain / Android Keystore — not plaintext AsyncStorage |
| AbortController on fetches | Cancels in-flight requests on unmount — no stale state updates |
| useMemo on fare calc | Haversine formula only recalculates when coordinates change |
| Split Zustand stores | Auth store (stable) and ride store (frequent) — minimize re-renders |
| RLS on all tables | Database-level security — API bugs cannot leak cross-user data |
| Sequential matching | One driver at a time with 30s window — prevents race conditions |
| Composite indexes | `(university_id, status, created_at)` covers admin dashboard query exactly |

---

## SECURITY CHECKLIST

- [x] JWT verified via Supabase on every request
- [x] RLS policies on all tables (DB-level isolation)
- [x] University tenant isolation middleware
- [x] Rate limiting: 3 tiers (global, auth, payment)
- [x] Helmet.js: 14 security HTTP headers
- [x] Body size limit: 10KB (prevents payload attacks)
- [x] Card data: Stripe tokenization only — never stored raw
- [x] Bank details: encrypted at rest (AES-256)
- [x] Stripe webhook signature verification
- [x] SQL injection: impossible (parameterized queries via Supabase SDK)
- [x] Max 3 payment requests per ride (anti-spam)
- [x] Payment requests expire after 10 minutes
- [x] Admin audit log: every admin action recorded immutably

---

## PRODUCTION DEPLOYMENT

### Backend — Railway / Render / Fly.io
```bash
# Dockerfile already configured below
docker build -t uniride-api .
docker run -p 3000:3000 --env-file .env uniride-api
```

### Frontend — EAS Build (Expo Application Services)
```bash
npm install -g eas-cli
eas login
eas build --platform android   # APK for Android
eas build --platform ios        # IPA for iOS
eas submit                      # Submit to app stores
```

### Monitoring
- **Sentry**: Error tracking + crash reporting
- **Datadog RUM**: Real user monitoring + session replay
- **Supabase Dashboard**: DB query performance + slow query log
- **Stripe Dashboard**: Payment success rates + payout status
- **Expo Updates**: OTA JavaScript updates without app store review

---

## SCALING ROADMAP

| Users | Action Required |
|---|---|
| 0–1,000 | Current setup works perfectly |
| 1,000–10,000 | Add Redis for Socket.io session sharing across multiple API servers |
| 10,000–100,000 | Add read replicas for Supabase, partition `ride_location_history` by month |
| 100,000+ | Microservices: split matching, payments, notifications into separate services |
| Multi-university | Zero code changes — add row to `universities` table |
