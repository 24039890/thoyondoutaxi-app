// src/routes/payments.js — PayFast + Ozow (no Stripe)
const router  = require('express').Router();
const { body, param } = require('express-validator');
const { validate }                  = require('../middleware/validate');
const { authenticate, requireRole } = require('../middleware/auth');
const ctrl                          = require('../controllers/paymentController');

router.use((req, _res, next) => { req.io = req.app.get('io'); next(); });

// ── Driver sends payment request ──────────────────────────────
router.post('/request',
  authenticate, requireRole('driver'),
  [body('rideId').isUUID(), body('agreedAmountRands').isFloat({ min: 1, max: 500 }), validate],
  ctrl.requestPayment
);

// ── Passenger initiates payment (gets PayFast or Ozow URL) ────
router.post('/initiate',
  authenticate, requireRole('passenger'),
  [body('paymentRequestId').isUUID(), body('method').isIn(['payfast', 'ozow']), validate],
  ctrl.initiatePayment
);

// ── PayFast callbacks ─────────────────────────────────────────
// ITN: PayFast POSTs here after payment — MUST respond 200 within 30s
router.post('/payfast/notify',  ctrl.handlePayFastITN);
router.get( '/payfast/return',  ctrl.handlePayFastReturn);
router.get( '/payfast/cancel',  ctrl.handlePayFastCancel);

// ── Ozow callbacks ────────────────────────────────────────────
router.post('/ozow/notify',  ctrl.handleOzowNotify);
router.get( '/ozow/success', ctrl.handleOzowSuccess);
router.get( '/ozow/cancel',  ctrl.handleOzowCancel);
router.get( '/ozow/error',   ctrl.handleOzowError);

// ── History ───────────────────────────────────────────────────
router.get('/history', authenticate, ctrl.getPaymentHistory);
router.get('/payouts', authenticate, requireRole('driver'), ctrl.getDriverPayouts);

module.exports = router;
