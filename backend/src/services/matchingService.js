// src/services/matchingService.js
// ─────────────────────────────────────────────────────────────
// MATCHING ALGORITHM
//
// Algorithm: Nearest available driver within same university
// Strategy:
//   1. Query nearest N drivers via PostGIS spatial function
//   2. Notify first driver — give 30s to accept
//   3. If rejected/timeout → notify next driver
//   4. Repeat up to 5 drivers before giving passenger "no driver" response
//   5. If all reject → cancel ride, notify passenger
//
// WHY NOT NOTIFY ALL AT ONCE:
//   Notifying all drivers simultaneously causes race conditions where
//   multiple drivers are "assigned" to one ride. Sequential assignment
//   gives each driver a fair exclusive window.
// ─────────────────────────────────────────────────────────────
const { supabaseAdmin }  = require('../config/supabase');
const notifyService      = require('./notificationService');
const logger             = require('../config/logger');

const ACCEPT_TIMEOUT_MS  = 30_000; // 30s per driver
const MAX_DRIVERS_TO_TRY = 5;
const SEARCH_RADIUS_KM   = 5;

const findAndNotifyDrivers = async ({ rideId, universityId, pickupLat, pickupLng, passengerId }) => {
  logger.info('Matching: searching for drivers', { rideId, pickupLat, pickupLng });

  // Find nearest available drivers using PostGIS function
  const { data: drivers, error } = await supabaseAdmin
    .rpc('find_nearby_drivers', {
      p_university_id: universityId,
      p_latitude:      pickupLat,
      p_longitude:     pickupLng,
      p_radius_km:     SEARCH_RADIUS_KM,
      p_limit:         MAX_DRIVERS_TO_TRY,
    });

  if (error || !drivers?.length) {
    logger.warn('Matching: no drivers found', { rideId });
    await notifyService.sendToUser(passengerId, {
      title: '😔 No drivers available',
      body:  'No drivers found nearby. Please try again in a few minutes.',
      data:  { type: 'no_drivers', rideId },
    });
    await supabaseAdmin.from('rides')
      .update({ status: 'cancelled', cancellation_reason: 'No drivers available' })
      .eq('id', rideId);
    return;
  }

  logger.info('Matching: found drivers', { rideId, count: drivers.length, drivers: drivers.map(d => d.driver_id) });

  // Sequential notification with timeout
  for (let i = 0; i < drivers.length; i++) {
    const driver = drivers[i];

    // Check ride still 'requested' (not cancelled by passenger while waiting)
    const { data: currentRide } = await supabaseAdmin
      .from('rides').select('status').eq('id', rideId).single();

    if (currentRide?.status !== 'requested') {
      logger.info('Matching: ride no longer available', { rideId, status: currentRide?.status });
      return;
    }

    // Notify this driver
    await notifyService.sendToUser(driver.user_id, {
      title: '🚗 New Ride Request!',
      body:  `Pickup: nearby · ${driver.distance_km}km away`,
      data:  {
        type:         'ride_request',
        rideId,
        distanceKm:   driver.distance_km,
        timeoutSecs:  ACCEPT_TIMEOUT_MS / 1000,
      },
    });

    logger.info('Matching: notified driver', { rideId, driverId: driver.user_id, attempt: i + 1 });

    // Wait for acceptance or timeout
    const accepted = await waitForAcceptance(rideId, driver.user_id, ACCEPT_TIMEOUT_MS);

    if (accepted) {
      logger.info('Matching: driver accepted', { rideId, driverId: driver.user_id });
      return; // Done
    }

    logger.info('Matching: driver did not accept, trying next', { rideId, attempt: i + 1 });
  }

  // All drivers exhausted
  logger.warn('Matching: all drivers exhausted', { rideId });
  await notifyService.sendToUser(passengerId, {
    title: '😔 No drivers accepted',
    body:  'All nearby drivers are busy. Please try again shortly.',
    data:  { type: 'matching_failed', rideId },
  });
  await supabaseAdmin.from('rides')
    .update({ status: 'cancelled', cancellation_reason: 'No drivers accepted' })
    .eq('id', rideId);
};

// Poll DB until driver accepts or timeout
const waitForAcceptance = (rideId, driverId, timeoutMs) => {
  return new Promise((resolve) => {
    const startTime = Date.now();
    const poll = setInterval(async () => {
      const elapsed = Date.now() - startTime;

      if (elapsed >= timeoutMs) {
        clearInterval(poll);
        return resolve(false); // timeout
      }

      const { data } = await supabaseAdmin
        .from('rides')
        .select('status, driver_id')
        .eq('id', rideId)
        .single();

      if (data?.status === 'accepted' && data?.driver_id === driverId) {
        clearInterval(poll);
        return resolve(true);
      }

      if (['cancelled', 'completed'].includes(data?.status)) {
        clearInterval(poll);
        return resolve(false);
      }
    }, 2000); // poll every 2s
  });
};

module.exports = { findAndNotifyDrivers };

// ─────────────────────────────────────────────────────────────
// src/services/notificationService.js
// ─────────────────────────────────────────────────────────────
