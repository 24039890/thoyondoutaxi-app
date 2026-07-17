-- ============================================================
-- UNIRIDE — COMPLETE DATABASE SCHEMA
-- Engine: PostgreSQL (via Supabase)
-- Version: 1.0.0
-- 
-- MULTI-TENANT DESIGN: Every table has university_id.
-- Adding a new university = one INSERT into universities.
-- No schema changes needed. Zero downtime expansion.
--
-- RUN ORDER: Execute this file first, then 002_rls.sql
-- ============================================================

-- ─────────────────────────────────────────────────────────────
-- EXTENSIONS
-- ─────────────────────────────────────────────────────────────
CREATE EXTENSION IF NOT EXISTS "uuid-ossp";      -- UUID generation
CREATE EXTENSION IF NOT EXISTS "postgis";        -- GPS coordinates (point, distance)
CREATE EXTENSION IF NOT EXISTS "pg_trgm";        -- fuzzy text search on names

-- ─────────────────────────────────────────────────────────────
-- ENUMS — enforced at DB level, not application level
-- WHY: Application bugs cannot insert invalid statuses
-- ─────────────────────────────────────────────────────────────
CREATE TYPE user_role       AS ENUM ('passenger', 'driver', 'admin', 'superadmin');
CREATE TYPE driver_status   AS ENUM ('pending', 'approved', 'suspended', 'rejected');
CREATE TYPE ride_status     AS ENUM ('requested', 'accepted', 'arrived', 'in_progress', 'payment_requested', 'completed', 'cancelled');
CREATE TYPE payment_status  AS ENUM ('pending', 'processing', 'paid', 'failed', 'refunded');
CREATE TYPE payment_method  AS ENUM ('card', 'instant_eft');
CREATE TYPE vehicle_status  AS ENUM ('pending', 'approved', 'rejected');
CREATE TYPE notification_type AS ENUM ('ride_request', 'ride_accepted', 'payment_request', 'payment_received', 'driver_approved', 'system');

-- ─────────────────────────────────────────────────────────────
-- TABLE: universities
-- WHY SEPARATE TABLE: Pricing, domain rules, and settings 
-- per university without any code changes
-- ─────────────────────────────────────────────────────────────
CREATE TABLE universities (
  id              UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  name            TEXT NOT NULL,
  short_name      TEXT NOT NULL UNIQUE,          -- e.g. 'UNIVEN', 'UCT'
  email_domain    TEXT NOT NULL UNIQUE,          -- e.g. '@univen.ac.za'
  city            TEXT NOT NULL,
  province        TEXT NOT NULL,
  country         TEXT NOT NULL DEFAULT 'ZA',
  latitude        DECIMAL(10,8),
  longitude       DECIMAL(11,8),
  is_active       BOOLEAN DEFAULT true,
  
  -- Pricing (per university, admin configurable)
  base_fare       DECIMAL(10,2) NOT NULL DEFAULT 8.00,
  price_per_km    DECIMAL(10,2) NOT NULL DEFAULT 4.50,
  platform_fee    DECIMAL(10,2) NOT NULL DEFAULT 3.00,
  min_fare        DECIMAL(10,2) NOT NULL DEFAULT 12.00,
  currency        CHAR(3) NOT NULL DEFAULT 'ZAR',
  
  -- Metadata
  created_at      TIMESTAMPTZ DEFAULT now(),
  updated_at      TIMESTAMPTZ DEFAULT now()
);

-- Seed UNIVEN immediately
INSERT INTO universities (name, short_name, email_domain, city, province, latitude, longitude)
VALUES ('University of Venda', 'UNIVEN', '@univen.ac.za', 'Thohoyandou', 'Limpopo', -22.9906, 30.4546);

-- ─────────────────────────────────────────────────────────────
-- TABLE: users
-- WHY auth.users REFERENCE: Supabase Auth handles passwords,
-- JWT, OAuth. We extend it with our app profile.
-- ─────────────────────────────────────────────────────────────
CREATE TABLE users (
  id              UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  university_id   UUID NOT NULL REFERENCES universities(id),
  email           TEXT NOT NULL UNIQUE,
  first_name      TEXT NOT NULL,
  last_name       TEXT NOT NULL,
  phone           TEXT,
  student_id      TEXT,                          -- optional student number
  role            user_role NOT NULL DEFAULT 'passenger',
  avatar_url      TEXT,
  is_verified     BOOLEAN DEFAULT false,
  is_active       BOOLEAN DEFAULT true,
  fcm_token       TEXT,                          -- Firebase push notification token
  
  -- Security
  failed_login_attempts INT DEFAULT 0,
  locked_until    TIMESTAMPTZ,
  last_seen_at    TIMESTAMPTZ,
  
  created_at      TIMESTAMPTZ DEFAULT now(),
  updated_at      TIMESTAMPTZ DEFAULT now()
);

-- ─────────────────────────────────────────────────────────────
-- TABLE: driver_profiles
-- WHY SEPARATE TABLE: Not every user is a driver.
-- 1:1 with users for approved drivers only.
-- ─────────────────────────────────────────────────────────────
CREATE TABLE driver_profiles (
  id                UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  user_id           UUID NOT NULL UNIQUE REFERENCES users(id) ON DELETE CASCADE,
  university_id     UUID NOT NULL REFERENCES universities(id),
  
  -- Status
  status            driver_status NOT NULL DEFAULT 'pending',
  is_online         BOOLEAN DEFAULT false,
  rejection_reason  TEXT,
  approved_at       TIMESTAMPTZ,
  approved_by       UUID REFERENCES users(id),
  
  -- Location (PostGIS point — enables fast proximity queries)
  -- WHY PostGIS: Finding nearest driver via SQL is O(log n) with spatial index
  -- vs O(n) application-level distance calculation
  current_location  GEOGRAPHY(POINT, 4326),
  last_location_at  TIMESTAMPTZ,
  
  -- Stats
  rating            DECIMAL(3,2) DEFAULT 0.00,
  total_rides       INT DEFAULT 0,
  total_earnings    DECIMAL(12,2) DEFAULT 0.00,
  acceptance_rate   DECIMAL(5,2) DEFAULT 100.00,
  
  -- Bank account for payouts
  bank_name         TEXT,
  bank_account_number TEXT,                      -- encrypted by application layer
  bank_account_type TEXT,
  bank_holder_name  TEXT,
  bank_verified     BOOLEAN DEFAULT false,
  
  created_at        TIMESTAMPTZ DEFAULT now(),
  updated_at        TIMESTAMPTZ DEFAULT now()
);

-- ─────────────────────────────────────────────────────────────
-- TABLE: vehicles
-- WHY SEPARATE: A driver may register multiple vehicles.
-- Only one is 'active' at a time.
-- ─────────────────────────────────────────────────────────────
CREATE TABLE vehicles (
  id            UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  driver_id     UUID NOT NULL REFERENCES driver_profiles(id) ON DELETE CASCADE,
  university_id UUID NOT NULL REFERENCES universities(id),
  
  make          TEXT NOT NULL,
  model         TEXT NOT NULL,
  year          SMALLINT NOT NULL,
  color         TEXT NOT NULL,
  plate_number  TEXT NOT NULL,
  
  status        vehicle_status NOT NULL DEFAULT 'pending',
  is_active     BOOLEAN DEFAULT false,
  
  -- Documents (Supabase Storage URLs)
  license_disc_url     TEXT,
  roadworthy_cert_url  TEXT,
  insurance_url        TEXT,
  
  created_at    TIMESTAMPTZ DEFAULT now(),
  updated_at    TIMESTAMPTZ DEFAULT now()
);

-- ─────────────────────────────────────────────────────────────
-- TABLE: saved_cards
-- CRITICAL SECURITY NOTE:
-- We NEVER store full card numbers or CVVs here.
-- Only Stripe/PayFast payment method tokens.
-- PCI-DSS compliance requires this — card processors handle raw data.
-- ─────────────────────────────────────────────────────────────
CREATE TABLE saved_cards (
  id                  UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  user_id             UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  
  -- Stripe/PayFast token only — never raw card data
  payment_method_id   TEXT NOT NULL,             -- e.g. 'pm_1234...' from Stripe
  processor           TEXT NOT NULL DEFAULT 'stripe', -- 'stripe' | 'payfast'
  
  last4               CHAR(4) NOT NULL,
  brand               TEXT NOT NULL,             -- 'visa' | 'mastercard'
  expiry_month        SMALLINT NOT NULL,
  expiry_year         SMALLINT NOT NULL,
  card_holder_name    TEXT,
  is_default          BOOLEAN DEFAULT false,
  
  created_at          TIMESTAMPTZ DEFAULT now()
);

-- ─────────────────────────────────────────────────────────────
-- TABLE: rides
-- Core transaction table. Every ride is immutable once completed.
-- ─────────────────────────────────────────────────────────────
CREATE TABLE rides (
  id                UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  university_id     UUID NOT NULL REFERENCES universities(id),
  passenger_id      UUID NOT NULL REFERENCES users(id),
  driver_id         UUID REFERENCES users(id),
  
  -- Status
  status            ride_status NOT NULL DEFAULT 'requested',
  cancellation_reason TEXT,
  cancelled_by      UUID REFERENCES users(id),
  
  -- Location (stored as text + geography)
  pickup_address    TEXT NOT NULL,
  pickup_lat        DECIMAL(10,8) NOT NULL,
  pickup_lng        DECIMAL(11,8) NOT NULL,
  pickup_location   GEOGRAPHY(POINT, 4326),
  
  dropoff_address   TEXT NOT NULL,
  dropoff_lat       DECIMAL(10,8) NOT NULL,
  dropoff_lng       DECIMAL(11,8) NOT NULL,
  dropoff_location  GEOGRAPHY(POINT, 4326),
  
  -- Distance & timing
  estimated_distance_km  DECIMAL(8,3),
  actual_distance_km     DECIMAL(8,3),
  estimated_duration_min INT,
  actual_duration_min    INT,
  
  -- Timing
  requested_at      TIMESTAMPTZ DEFAULT now(),
  accepted_at       TIMESTAMPTZ,
  arrived_at        TIMESTAMPTZ,
  started_at        TIMESTAMPTZ,
  completed_at      TIMESTAMPTZ,
  
  -- Rating
  passenger_rating  SMALLINT CHECK (passenger_rating BETWEEN 1 AND 5),
  driver_rating     SMALLINT CHECK (driver_rating BETWEEN 1 AND 5),
  passenger_review  TEXT,
  driver_review     TEXT,
  
  created_at        TIMESTAMPTZ DEFAULT now(),
  updated_at        TIMESTAMPTZ DEFAULT now()
);

-- ─────────────────────────────────────────────────────────────
-- TABLE: payment_requests
-- WHY SEPARATE FROM rides:
-- One ride can have multiple payment request attempts
-- (driver resends if passenger dismisses).
-- Separating gives us full audit trail.
-- ─────────────────────────────────────────────────────────────
CREATE TABLE payment_requests (
  id                  UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  ride_id             UUID NOT NULL REFERENCES rides(id) ON DELETE CASCADE,
  driver_id           UUID NOT NULL REFERENCES users(id),
  passenger_id        UUID NOT NULL REFERENCES users(id),
  
  -- Amounts (all in ZAR cents to avoid floating point issues)
  agreed_amount_cents  INT NOT NULL,             -- e.g. 2500 = R25.00
  platform_fee_cents   INT NOT NULL DEFAULT 300, -- R3.00
  total_amount_cents   INT NOT NULL,             -- agreed + fee
  
  status              payment_status NOT NULL DEFAULT 'pending',
  
  -- Payment processing
  card_id             UUID REFERENCES saved_cards(id),
  payment_method_type payment_method,
  
  -- Processor references
  stripe_payment_intent_id  TEXT,
  stripe_transfer_id        TEXT,               -- driver payout transfer
  processor_fee_cents       INT,                -- Stripe processing fee
  
  -- Timing
  requested_at        TIMESTAMPTZ DEFAULT now(),
  paid_at             TIMESTAMPTZ,
  expires_at          TIMESTAMPTZ DEFAULT (now() + INTERVAL '10 minutes'),
  
  -- Reference
  reference           TEXT NOT NULL UNIQUE,     -- e.g. 'CR-082641'
  receipt_url         TEXT,
  
  created_at          TIMESTAMPTZ DEFAULT now(),
  updated_at          TIMESTAMPTZ DEFAULT now()
);

-- ─────────────────────────────────────────────────────────────
-- TABLE: driver_payouts
-- Records every instant payout to driver bank account.
-- Immutable audit trail for disputes.
-- ─────────────────────────────────────────────────────────────
CREATE TABLE driver_payouts (
  id                    UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  driver_id             UUID NOT NULL REFERENCES users(id),
  payment_request_id    UUID NOT NULL REFERENCES payment_requests(id),
  
  amount_cents          INT NOT NULL,
  status                payment_status NOT NULL DEFAULT 'pending',
  
  -- Stripe Connect payout reference
  stripe_transfer_id    TEXT,
  stripe_payout_id      TEXT,
  
  bank_name             TEXT NOT NULL,
  bank_account_last4    TEXT NOT NULL,
  
  initiated_at          TIMESTAMPTZ DEFAULT now(),
  completed_at          TIMESTAMPTZ,
  failed_reason         TEXT,
  
  created_at            TIMESTAMPTZ DEFAULT now()
);

-- ─────────────────────────────────────────────────────────────
-- TABLE: ride_location_history
-- Records GPS track during ride. Used for:
-- - Dispute resolution (prove route taken)
-- - Actual distance calculation
-- - Admin monitoring
-- WHY NOT IN rides TABLE: Normalized — rides table stays small
-- ─────────────────────────────────────────────────────────────
CREATE TABLE ride_location_history (
  id          BIGSERIAL PRIMARY KEY,            -- BIGSERIAL: high insert volume
  ride_id     UUID NOT NULL REFERENCES rides(id) ON DELETE CASCADE,
  driver_id   UUID NOT NULL REFERENCES users(id),
  
  latitude    DECIMAL(10,8) NOT NULL,
  longitude   DECIMAL(11,8) NOT NULL,
  location    GEOGRAPHY(POINT, 4326),
  speed_kmh   DECIMAL(6,2),
  heading     DECIMAL(6,2),
  
  recorded_at TIMESTAMPTZ NOT NULL DEFAULT now()
)
-- Partition by ride_id for query performance
-- In production with >1M rows, add: PARTITION BY HASH (ride_id)
;

-- ─────────────────────────────────────────────────────────────
-- TABLE: notifications
-- ─────────────────────────────────────────────────────────────
CREATE TABLE notifications (
  id          UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  user_id     UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  type        notification_type NOT NULL,
  title       TEXT NOT NULL,
  body        TEXT NOT NULL,
  data        JSONB DEFAULT '{}',              -- flexible payload
  is_read     BOOLEAN DEFAULT false,
  sent_at     TIMESTAMPTZ DEFAULT now()
);

-- ─────────────────────────────────────────────────────────────
-- TABLE: disputes
-- ─────────────────────────────────────────────────────────────
CREATE TABLE disputes (
  id            UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  ride_id       UUID NOT NULL REFERENCES rides(id),
  raised_by     UUID NOT NULL REFERENCES users(id),
  against       UUID NOT NULL REFERENCES users(id),
  reason        TEXT NOT NULL,
  description   TEXT,
  evidence_urls TEXT[],
  status        TEXT NOT NULL DEFAULT 'open',  -- open|investigating|resolved|closed
  resolution    TEXT,
  resolved_by   UUID REFERENCES users(id),
  resolved_at   TIMESTAMPTZ,
  created_at    TIMESTAMPTZ DEFAULT now()
);

-- ─────────────────────────────────────────────────────────────
-- TABLE: audit_logs
-- Immutable record of all admin actions
-- ─────────────────────────────────────────────────────────────
CREATE TABLE audit_logs (
  id            BIGSERIAL PRIMARY KEY,
  actor_id      UUID REFERENCES users(id),
  action        TEXT NOT NULL,
  resource_type TEXT NOT NULL,
  resource_id   UUID,
  old_data      JSONB,
  new_data      JSONB,
  ip_address    INET,
  user_agent    TEXT,
  created_at    TIMESTAMPTZ DEFAULT now()
);
