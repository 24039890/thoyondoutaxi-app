// src/routes/admin.js
const router = require('express').Router();
const { body, param, query } = require('express-validator');
const { validate }                          = require('../middleware/validate');
const { authenticate, requireRole }         = require('../middleware/auth');
const ctrl                                  = require('../controllers/adminController');

const isAdmin = [authenticate, requireRole('admin', 'superadmin')];

router.use((req, _res, next) => { req.io = req.app.get('io'); next(); });

router.get('/metrics',                     ...isAdmin, ctrl.getMetrics);
router.get('/drivers/pending',             ...isAdmin, ctrl.getPendingDrivers);
router.patch('/drivers/:driverId/status',  ...isAdmin, [param('driverId').isUUID(), body('status').isIn(['approved','rejected','suspended']), validate], ctrl.updateDriverStatus);
router.get('/rides/live',                  ...isAdmin, ctrl.getLiveRides);
router.patch('/users/:userId/ban',         ...isAdmin, [param('userId').isUUID(), validate], ctrl.banUser);
router.get('/payments/logs',               ...isAdmin, ctrl.getPaymentLogs);

module.exports = router;
