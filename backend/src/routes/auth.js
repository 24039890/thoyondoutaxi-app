// src/routes/auth.js
const router = require('express').Router();
const { body } = require('express-validator');
const { validate }     = require('../middleware/validate');
const { authenticate } = require('../middleware/auth');
const ctrl             = require('../controllers/authController');

const passwordRules = [
  body('password').isLength({ min: 8 }).withMessage('Password must be at least 8 characters')
    .matches(/[A-Z]/).withMessage('Must contain an uppercase letter')
    .matches(/[0-9]/).withMessage('Must contain a number'),
];

router.post('/register', [
  body('email').isEmail().normalizeEmail().withMessage('Valid email required'),
  body('firstName').trim().isLength({ min: 2 }).withMessage('First name required'),
  body('lastName').trim().isLength({ min: 2 }).withMessage('Last name required'),
  body('phone').matches(/^(\+27|0)[6-8][0-9]{8}$/).withMessage('Valid SA phone required'),
  body('role').optional().isIn(['passenger', 'driver']),
  ...passwordRules,
  validate,
], ctrl.register);

router.post('/login', [
  body('email').isEmail().normalizeEmail(),
  body('password').notEmpty(),
  validate,
], ctrl.login);

router.post('/refresh', [body('refreshToken').notEmpty(), validate], ctrl.refresh);
router.post('/logout',  authenticate, ctrl.logout);
router.put('/fcm-token', authenticate, [body('fcmToken').notEmpty(), validate], ctrl.updateFcmToken);

module.exports = router;
