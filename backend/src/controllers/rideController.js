// src/controllers/rideController.js
const { supabaseAdmin } = require('../config/supabase');
const matchingService  = require('../services/matchingService');
const notifyService    = require('../services/notificationService');
const logger           = require('../config/logger');
const AppError         = require('../utils/AppError');

// ─────────────────────────────────────────────────────────────
// requestRide — passenger creates a ride request
// Flow: validate → check no active ride → find drivers → notify
// ─────────────────────────────────────────────────────────────
const requestRide = async (req, res, next) => {
  const { pickupAddress, pickupLat, pickupLng, dropoffAddress, dropoffLat, dropoffLng } = req.body;
  const { id: passengerId, universityId } = req.user;

  // Prevent duplicate active rides for same passenger
  const { data: existingRide } = await supabaseAdmin
    .from('rides')
    .select('id, status')
    .eq('passenger_id', passengerId)
    .in('status', ['requested', 'accepted', 'arrived', 'in_progress', 'payment_requested'])
    .maybeSingle();

  if (existingRide) {
    return next(new AppError(
      `You already have an active ride (${existingRide.status}). Complete or cancel it first.`,
      409, 'ACTIVE_RIDE_EXISTS'
    ));
  }

  // Create ride record
  const { data: ride, error } = await supabaseAdmin
    .from('rides')
    .insert({
      university_id: universityId,
      passenger_id:  passengerId,
      pickup_address: pickupAddress,
      pickup_lat:    pickupLat,
      pickup_lng:    pickupLng,
      dropoff_address: dropoffAddress,
      dropoff_lat:   dropoffLat,
      dropoff_lng:   dropoffLng,
      estimated_distance_km: req.body.estimatedDistanceKm,
      estimated_duration_min: req.body.estimatedDurationMin,
      status: 'requested',
    })
    .select('id, status, pickup_address, dropoff_address, created_at')
    .single();

  if (error) throw error;

  // Find and notify nearby drivers (non-blocking)
  matchingService.findAndNotifyDrivers({
    rideId:       ride.id,
    universityId,
    pickupLat,
    pickupLng,
    passengerId,
  }).catch(err => logger.error('Matching service error', { err: err.message, rideId: ride.id }));

  logger.info('Ride requested', { rideId: ride.id, passengerId, universityId });

  res.status(201).json({
    success: true,
    data: { ride },
  });
};

// ─────────────────────────────────────────────────────────────
// acceptRide — driver accepts an incoming ride
// ─────────────────────────────────────────────────────────────
const acceptRide = async (req, res, next) => {
  const { rideId } = req.params;
  const { id: driverId } = req.user;

  // Ensure driver has no other active ride
  const { data: activeRide } = await supabaseAdmin
    .from('rides')
    .select('id')
    .eq('driver_id', driverId)
    .in('status', ['accepted', 'arrived', 'in_progress', 'payment_requested'])
    .maybeSingle();

  if (activeRide) {
    return next(new AppError('You already have an active ride. Complete it first.', 409));
  }

  // Atomic update: only accept if still 'requested'
  // WHY: Two drivers might try to accept simultaneously.
  // This ensures only ONE succeeds via DB-level compare-and-swap.
  const { data: ride, error } = await supabaseAdmin
    .from('rides')
    .update({
      driver_id:   driverId,
      status:      'accepted',
      accepted_at: new Date().toISOString(),
    })
    .eq('id', rideId)
    .eq('status', 'requested')  // only update if still 'requested'
    .select('id, passenger_id, pickup_address, dropoff_address, status')
    .single();

  if (error || !ride) {
    return next(new AppError('Ride is no longer available (already accepted or cancelled)', 409, 'RIDE_UNAVAILABLE'));
  }

  // Set driver as busy (offline from new requests)
  await supabaseAdmin
    .from('driver_profiles')
    .update({ is_online: false }) // Mark unavailable during active ride
    .eq('user_id', driverId);

  // Notify passenger
  await notifyService.sendToUser(ride.passenger_id, {
    title: '🚗 Driver found!',
    body:  'Your driver has accepted and is on the way.',
    data:  { rideId: ride.id, type: 'ride_accepted' },
  });

  // Emit via socket for real-time UI update
  req.io?.to(`user:${ride.passenger_id}`).emit('ride:accepted', { rideId, driverId });

  logger.info('Ride accepted', { rideId, driverId, passengerId: ride.passenger_id });

  res.json({ success: true, data: { ride } });
};

// ─────────────────────────────────────────────────────────────
// updateRideStatus — general status progression
// arrived → in_progress → completed / cancelled
// ─────────────────────────────────────────────────────────────
const updateRideStatus = async (req, res, next) => {
  const { rideId } = req.params;
  const { status, cancellationReason } = req.body;
  const { id: userId, role } = req.user;

  const VALID_TRANSITIONS = {
    passenger: {
      requested:     ['cancelled'],
      accepted:      ['cancelled'],
      payment_requested: [],       // passenger cannot transition after payment request
    },
    driver: {
      accepted:      ['arrived'],
      arrived:       ['in_progress'],
      in_progress:   ['payment_requested'],
      payment_requested: ['completed'],
    },
  };

  // Fetch current ride
  const { data: ride, error } = await supabaseAdmin
    .from('rides')
    .select('id, status, passenger_id, driver_id, university_id')
    .eq('id', rideId)
    .single();

  if (error || !ride) return next(new AppError('Ride not found', 404));

  // Auth: only participant can update
  if (ride.passenger_id !== userId && ride.driver_id !== userId) {
    return next(new AppError('Not authorized to update this ride', 403));
  }

  const allowed = VALID_TRANSITIONS[role]?.[ride.status] || [];
  if (!allowed.includes(status)) {
    return next(new AppError(
      `Invalid transition: ${ride.status} → ${status} for role ${role}`,
      400, 'INVALID_TRANSITION'
    ));
  }

  const updates = { status };
  if (status === 'arrived')        updates.arrived_at   = new Date().toISOString();
  if (status === 'in_progress')    updates.started_at   = new Date().toISOString();
  if (status === 'completed')      updates.completed_at = new Date().toISOString();
  if (status === 'cancelled') {
    updates.cancellation_reason = cancellationReason;
    updates.cancelled_by = userId;
  }

  await supabaseAdmin.from('rides').update(updates).eq('id', rideId);

  // Re-enable driver availability after ride ends
  if (['completed', 'cancelled'].includes(status) && ride.driver_id) {
    await supabaseAdmin
      .from('driver_profiles')
      .update({ is_online: true })
      .eq('user_id', ride.driver_id);
  }

  // Emit real-time event to both participants
  const notifyUserId = userId === ride.passenger_id ? ride.driver_id : ride.passenger_id;
  req.io?.to(`user:${notifyUserId}`).emit('ride:status_updated', { rideId, status });

  res.json({ success: true, data: { rideId, status } });
};

// ─────────────────────────────────────────────────────────────
// updateDriverLocation — called every 3-5s during active ride
// PERFORMANCE: Uses upsert + no SELECT to minimize DB load
// ─────────────────────────────────────────────────────────────
const updateDriverLocation = async (req, res) => {
  const { latitude, longitude, speed, heading, rideId } = req.body;
  const { id: driverId } = req.user;

  // Update driver's current position (indexed geography column)
  await supabaseAdmin
    .from('driver_profiles')
    .update({
      current_location: `POINT(${longitude} ${latitude})`,
      last_location_at: new Date().toISOString(),
    })
    .eq('user_id', driverId);

  // If active ride, record GPS history for audit trail
  if (rideId) {
    await supabaseAdmin
      .from('ride_location_history')
      .insert({
        ride_id:    rideId,
        driver_id:  driverId,
        latitude,
        longitude,
        location:   `POINT(${longitude} ${latitude})`,
        speed_kmh:  speed,
        heading,
        recorded_at: new Date().toISOString(),
      });

    // Broadcast location to passenger via socket (real-time map update)
    req.io?.to(`ride:${rideId}`).emit('driver:location', { latitude, longitude, speed, heading });
  }

  // Lightweight response — this endpoint fires every few seconds
  res.status(204).send();
};

// ─────────────────────────────────────────────────────────────
// getRideHistory — paginated ride history
// ─────────────────────────────────────────────────────────────
const getRideHistory = async (req, res) => {
  const { id: userId, role } = req.user;
  const { page = 1, limit = 20, status } = req.query;
  const offset = (page - 1) * Math.min(limit, 50); // max 50 per page

  let query = supabaseAdmin
    .from('rides')
    .select(`
      id, status, pickup_address, dropoff_address,
      estimated_distance_km, actual_distance_km,
      requested_at, completed_at,
      passenger_rating, driver_rating,
      payment_requests(total_amount_cents, status, reference)
    `, { count: 'exact' })
    .order('created_at', { ascending: false })
    .range(offset, offset + limit - 1);

  // Filter by role
  if (role === 'passenger') query = query.eq('passenger_id', userId);
  if (role === 'driver')    query = query.eq('driver_id', userId);
  if (status)               query = query.eq('status', status);

  const { data, error, count } = await query;
  if (error) throw error;

  res.json({
    success: true,
    data: {
      rides: data,
      pagination: {
        total: count,
        page: parseInt(page),
        limit: parseInt(limit),
        totalPages: Math.ceil(count / limit),
      },
    },
  });
};

// ─────────────────────────────────────────────────────────────
// getNearbyDrivers — real-time map: show drivers near passenger
// ─────────────────────────────────────────────────────────────
const getNearbyDrivers = async (req, res) => {
  const { lat, lng, radius = 5 } = req.query;
  const { universityId } = req.user;

  const { data, error } = await supabaseAdmin
    .rpc('find_nearby_drivers', {
      p_university_id: universityId,
      p_latitude:  parseFloat(lat),
      p_longitude: parseFloat(lng),
      p_radius_km: Math.min(parseFloat(radius), 10), // cap at 10km
      p_limit:     10,
    });

  if (error) throw error;

  res.json({ success: true, data: { drivers: data } });
};

// ─────────────────────────────────────────────────────────────
// submitRating — post-ride rating
// ─────────────────────────────────────────────────────────────
const submitRating = async (req, res, next) => {
  const { rideId } = req.params;
  const { rating, review } = req.body;
  const { id: userId, role } = req.user;

  if (rating < 1 || rating > 5) return next(new AppError('Rating must be 1–5', 400));

  const updateField = role === 'passenger'
    ? { passenger_rating: rating, passenger_review: review }
    : { driver_rating: rating, driver_review: review };

  const { error } = await supabaseAdmin
    .from('rides')
    .update(updateField)
    .eq('id', rideId)
    .eq(role === 'passenger' ? 'passenger_id' : 'driver_id', userId)
    .eq('status', 'completed');

  if (error) throw error;

  // Recalculate driver average rating
  if (role === 'passenger') {
    const { data: ride } = await supabaseAdmin
      .from('rides').select('driver_id').eq('id', rideId).single();

    if (ride?.driver_id) {
      const { data: stats } = await supabaseAdmin
        .from('rides')
        .select('driver_rating')
        .eq('driver_id', ride.driver_id)
        .eq('status', 'completed')
        .not('driver_rating', 'is', null);

      if (stats?.length) {
        const avg = stats.reduce((s, r) => s + r.driver_rating, 0) / stats.length;
        await supabaseAdmin
          .from('driver_profiles')
          .update({ rating: Math.round(avg * 100) / 100 })
          .eq('user_id', ride.driver_id);
      }
    }
  }

  res.json({ success: true, message: 'Rating submitted. Thank you!' });
};

module.exports = {
  requestRide, acceptRide, updateRideStatus,
  updateDriverLocation, getRideHistory,
  getNearbyDrivers, submitRating,
};
