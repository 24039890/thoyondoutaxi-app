-- ============================================================
-- UNIRIDE — INDEXES, RLS POLICIES, TRIGGERS & FUNCTIONS
-- ============================================================

-- ─────────────────────────────────────────────────────────────
-- INDEXES
-- WHY EACH INDEX EXISTS:
-- Every SELECT without an index = full table scan.
-- At 100k rows this is ~50ms. At 10M rows it's 5+ seconds.
-- ─────────────────────────────────────────────────────────────

-- users: most common filter is by university (tenant isolation)
CREATE INDEX idx_users_university     ON users(university_id);
CREATE INDEX idx_users_email          ON users(email);           -- login lookup
CREATE INDEX idx_users_role           ON users(role);            -- admin queries
CREATE INDEX idx_users_phone          ON users(phone);           -- phone lookup

-- driver_profiles: nearest driver query is the most critical path
CREATE INDEX idx_drivers_university   ON driver_profiles(university_id);
CREATE INDEX idx_drivers_status       ON driver_profiles(status);
CREATE INDEX idx_drivers_online       ON driver_profiles(is_online) WHERE is_online = true;
-- Spatial index: ST_DWithin queries on current_location use this
-- Without this, finding nearest driver scans ALL driver rows
CREATE INDEX idx_drivers_location     ON driver_profiles USING GIST(current_location);
-- Partial index: only online approved drivers (hot path)
CREATE INDEX idx_drivers_available    ON driver_profiles(university_id, last_location_at)
  WHERE status = 'approved' AND is_online = true;

-- rides: most queries filter by status + date range
CREATE INDEX idx_rides_passenger      ON rides(passenger_id, created_at DESC);
CREATE INDEX idx_rides_driver         ON rides(driver_id, created_at DESC);
CREATE INDEX idx_rides_university     ON rides(university_id, created_at DESC);
CREATE INDEX idx_rides_status         ON rides(status);
-- Composite: admin dashboard query (university + status + date)
CREATE INDEX idx_rides_admin_query    ON rides(university_id, status, created_at DESC);
-- Active rides lookup (most frequent query in matching service)
CREATE INDEX idx_rides_active         ON rides(status, university_id)
  WHERE status IN ('requested', 'accepted', 'arrived', 'in_progress');

-- payment_requests
CREATE INDEX idx_payments_ride        ON payment_requests(ride_id);
CREATE INDEX idx_payments_passenger   ON payment_requests(passenger_id, requested_at DESC);
CREATE INDEX idx_payments_driver      ON payment_requests(driver_id, requested_at DESC);
CREATE INDEX idx_payments_status      ON payment_requests(status);
CREATE INDEX idx_payments_reference   ON payment_requests(reference);  -- unique lookup
CREATE INDEX idx_payments_stripe      ON payment_requests(stripe_payment_intent_id)
  WHERE stripe_payment_intent_id IS NOT NULL;

-- driver_payouts
CREATE INDEX idx_payouts_driver       ON driver_payouts(driver_id, initiated_at DESC);

-- ride_location_history: always queried by ride_id + time order
CREATE INDEX idx_location_ride        ON ride_location_history(ride_id, recorded_at DESC);
CREATE INDEX idx_location_spatial     ON ride_location_history USING GIST(location);

-- notifications: user inbox query
CREATE INDEX idx_notif_user_unread    ON notifications(user_id, sent_at DESC)
  WHERE is_read = false;

-- saved_cards
CREATE INDEX idx_cards_user           ON saved_cards(user_id);
CREATE INDEX idx_cards_default        ON saved_cards(user_id) WHERE is_default = true;

-- audit_logs: by actor and time
CREATE INDEX idx_audit_actor          ON audit_logs(actor_id, created_at DESC);
CREATE INDEX idx_audit_resource       ON audit_logs(resource_type, resource_id);

-- ─────────────────────────────────────────────────────────────
-- AUTOMATIC updated_at TRIGGER
-- WHY: Never rely on application to set updated_at.
-- DB trigger is atomic and cannot be bypassed.
-- ─────────────────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION set_updated_at()
RETURNS TRIGGER AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER trg_users_updated_at
  BEFORE UPDATE ON users
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

CREATE TRIGGER trg_rides_updated_at
  BEFORE UPDATE ON rides
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

CREATE TRIGGER trg_drivers_updated_at
  BEFORE UPDATE ON driver_profiles
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

CREATE TRIGGER trg_payments_updated_at
  BEFORE UPDATE ON payment_requests
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

-- ─────────────────────────────────────────────────────────────
-- GEOGRAPHY SYNC TRIGGER
-- Keeps GEOGRAPHY column in sync with lat/lng decimals
-- WHY: Application sends lat/lng. PostGIS queries need GEOGRAPHY.
-- Trigger converts automatically — no application coupling.
-- ─────────────────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION sync_ride_geography()
RETURNS TRIGGER AS $$
BEGIN
  NEW.pickup_location  = ST_SetSRID(ST_MakePoint(NEW.pickup_lng,  NEW.pickup_lat),  4326);
  NEW.dropoff_location = ST_SetSRID(ST_MakePoint(NEW.dropoff_lng, NEW.dropoff_lat), 4326);
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER trg_rides_geography
  BEFORE INSERT OR UPDATE ON rides
  FOR EACH ROW EXECUTE FUNCTION sync_ride_geography();

-- ─────────────────────────────────────────────────────────────
-- FIND NEAREST AVAILABLE DRIVERS FUNCTION
-- Called by matching service. Returns drivers within radius,
-- ordered by distance. Uses spatial index = O(log n).
-- ─────────────────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION find_nearby_drivers(
  p_university_id  UUID,
  p_latitude       DECIMAL,
  p_longitude      DECIMAL,
  p_radius_km      DECIMAL DEFAULT 5.0,
  p_limit          INT     DEFAULT 10
)
RETURNS TABLE (
  driver_id       UUID,
  user_id         UUID,
  distance_km     DECIMAL,
  rating          DECIMAL,
  lat             DECIMAL,
  lng             DECIMAL
) AS $$
DECLARE
  search_point GEOGRAPHY;
BEGIN
  search_point := ST_SetSRID(ST_MakePoint(p_longitude, p_latitude), 4326);

  RETURN QUERY
    SELECT
      dp.id                                              AS driver_id,
      dp.user_id                                         AS user_id,
      ROUND((ST_Distance(dp.current_location, search_point) / 1000)::DECIMAL, 2) AS distance_km,
      dp.rating                                          AS rating,
      ST_Y(dp.current_location::geometry)::DECIMAL      AS lat,
      ST_X(dp.current_location::geometry)::DECIMAL      AS lng
    FROM driver_profiles dp
    WHERE
      dp.university_id = p_university_id
      AND dp.status = 'approved'
      AND dp.is_online = true
      AND dp.current_location IS NOT NULL
      AND ST_DWithin(dp.current_location, search_point, p_radius_km * 1000)
      -- Exclude drivers already on a ride
      AND NOT EXISTS (
        SELECT 1 FROM rides r
        WHERE r.driver_id = dp.user_id
          AND r.status IN ('accepted', 'arrived', 'in_progress', 'payment_requested')
      )
    ORDER BY dp.current_location <-> search_point   -- KNN spatial sort
    LIMIT p_limit;
END;
$$ LANGUAGE plpgsql STABLE;

-- ─────────────────────────────────────────────────────────────
-- PAYMENT REFERENCE GENERATOR
-- ─────────────────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION generate_payment_ref()
RETURNS TEXT AS $$
BEGIN
  RETURN 'CR-' || LPAD(FLOOR(RANDOM() * 900000 + 100000)::TEXT, 6, '0');
END;
$$ LANGUAGE plpgsql;

-- ─────────────────────────────────────────────────────────────
-- ROW LEVEL SECURITY POLICIES
-- WHY RLS: Even if your API has a bug and returns data it shouldn't,
-- Supabase/PostgreSQL will block it at the database level.
-- Defense in depth — two independent security layers.
-- ─────────────────────────────────────────────────────────────
ALTER TABLE users              ENABLE ROW LEVEL SECURITY;
ALTER TABLE driver_profiles    ENABLE ROW LEVEL SECURITY;
ALTER TABLE vehicles           ENABLE ROW LEVEL SECURITY;
ALTER TABLE saved_cards        ENABLE ROW LEVEL SECURITY;
ALTER TABLE rides              ENABLE ROW LEVEL SECURITY;
ALTER TABLE payment_requests   ENABLE ROW LEVEL SECURITY;
ALTER TABLE driver_payouts     ENABLE ROW LEVEL SECURITY;
ALTER TABLE notifications      ENABLE ROW LEVEL SECURITY;
ALTER TABLE ride_location_history ENABLE ROW LEVEL SECURITY;

-- USERS: read own profile; admins read their university's users
CREATE POLICY "users_read_own"
  ON users FOR SELECT
  USING (auth.uid() = id);

CREATE POLICY "users_update_own"
  ON users FOR UPDATE
  USING (auth.uid() = id);

CREATE POLICY "admins_read_university_users"
  ON users FOR SELECT
  USING (
    EXISTS (
      SELECT 1 FROM users u
      WHERE u.id = auth.uid()
        AND u.role IN ('admin', 'superadmin')
        AND u.university_id = users.university_id
    )
  );

-- DRIVER PROFILES: own record + passengers can see approved drivers
CREATE POLICY "drivers_own_profile"
  ON driver_profiles FOR ALL
  USING (user_id = auth.uid());

CREATE POLICY "approved_drivers_visible"
  ON driver_profiles FOR SELECT
  USING (status = 'approved' AND is_online = true);

-- RIDES: passenger or driver of that ride
CREATE POLICY "ride_participants"
  ON rides FOR SELECT
  USING (passenger_id = auth.uid() OR driver_id = auth.uid());

CREATE POLICY "passenger_create_ride"
  ON rides FOR INSERT
  WITH CHECK (passenger_id = auth.uid());

CREATE POLICY "ride_participants_update"
  ON rides FOR UPDATE
  USING (passenger_id = auth.uid() OR driver_id = auth.uid());

-- PAYMENT REQUESTS: only passenger or driver of that payment
CREATE POLICY "payment_participants"
  ON payment_requests FOR SELECT
  USING (passenger_id = auth.uid() OR driver_id = auth.uid());

-- SAVED CARDS: strictly own cards only
CREATE POLICY "own_cards_only"
  ON saved_cards FOR ALL
  USING (user_id = auth.uid());

-- NOTIFICATIONS: own notifications only
CREATE POLICY "own_notifications"
  ON notifications FOR ALL
  USING (user_id = auth.uid());

-- DRIVER PAYOUTS: own payouts
CREATE POLICY "own_payouts"
  ON driver_payouts FOR SELECT
  USING (driver_id = auth.uid());

-- ─────────────────────────────────────────────────────────────
-- REALTIME PUBLICATIONS
-- Only expose tables needed for live updates.
-- WHY: Publishing all tables = security risk + bandwidth waste.
-- ─────────────────────────────────────────────────────────────
ALTER PUBLICATION supabase_realtime ADD TABLE rides;
ALTER PUBLICATION supabase_realtime ADD TABLE payment_requests;
ALTER PUBLICATION supabase_realtime ADD TABLE driver_profiles;
ALTER PUBLICATION supabase_realtime ADD TABLE notifications;
