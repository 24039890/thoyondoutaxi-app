// src/routes/rides.js
const router = require('express').Router();
const { body, query, param } = require('express-validator');
const { validate }                          = require('../middleware/validate');
const { authenticate, requireRole }         = require('../middleware/auth');
const ctrl                                  = require('../controllers/rideController');

// Attach Socket.io to req for realtime broadcasts
router.use((req, _res, next) => { req.io = req.app.get('io'); next(); });

router.post('/', authenticate, requireRole('passenger'), [
  body('pickupAddress').notEmpty(),
  body('pickupLat').isFloat({ min: -90,  max: 90  }),
  body('pickupLng').isFloat({ min: -180, max: 180 }),
  body('dropoffAddress').notEmpty(),
  body('dropoffLat').isFloat({ min: -90,  max: 90  }),
  body('dropoffLng').isFloat({ min: -180, max: 180 }),
  validate,
], ctrl.requestRide);

router.post('/:rideId/accept',   authenticate, requireRole('driver'),    [param('rideId').isUUID(), validate], ctrl.acceptRide);
router.patch('/:rideId/status',  authenticate,                           [param('rideId').isUUID(), body('status').isIn(['arrived','in_progress','completed','cancelled']), validate], ctrl.updateRideStatus);
router.post('/location',         authenticate, requireRole('driver'),    [body('latitude').isFloat(), body('longitude').isFloat(), validate], ctrl.updateDriverLocation);
router.get('/nearby-drivers',    authenticate, requireRole('passenger'), [query('lat').isFloat(), query('lng').isFloat(), validate], ctrl.getNearbyDrivers);
router.get('/history',           authenticate,                           ctrl.getRideHistory);
router.post('/:rideId/rating',   authenticate,                           [param('rideId').isUUID(), body('rating').isInt({ min:1, max:5 }), validate], ctrl.submitRating);

module.exports = router;
