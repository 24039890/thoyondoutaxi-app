// src/routes/drivers.js
const router = require('express').Router();
const { body }                              = require('express-validator');
const { validate }                          = require('../middleware/validate');
const { authenticate, requireRole }         = require('../middleware/auth');
const { supabaseAdmin }                     = require('../config/supabase');

router.use((req, _res, next) => { req.io = req.app.get('io'); next(); });

// Get own driver profile
router.get('/profile', authenticate, requireRole('driver'), async (req, res) => {
  const { data, error } = await supabaseAdmin
    .from('driver_profiles')
    .select(`id, status, is_online, rating, total_rides, total_earnings, bank_name, bank_verified,
             vehicles(id, make, model, year, color, plate_number, status, is_active)`)
    .eq('user_id', req.user.id)
    .single();
  if (error) throw error;
  res.json({ success: true, data: { profile: data } });
});

// Toggle online/offline
router.patch('/online', authenticate, requireRole('driver'), [body('isOnline').isBoolean(), validate], async (req, res) => {
  const { isOnline } = req.body;
  await supabaseAdmin.from('driver_profiles').update({ is_online: isOnline }).eq('user_id', req.user.id);
  req.io?.to(`admin:${req.user.universityId}`).emit('driver:status_changed', { driverId: req.user.id, isOnline });
  res.json({ success: true, data: { isOnline } });
});

// Register vehicle
router.post('/vehicles', authenticate, requireRole('driver'), [
  body('make').notEmpty(), body('model').notEmpty(),
  body('year').isInt({ min: 2000, max: 2025 }),
  body('plateNumber').notEmpty(),
  validate,
], async (req, res) => {
  const { make, model, year, color, plateNumber } = req.body;
  const { data: dp } = await supabaseAdmin.from('driver_profiles').select('id').eq('user_id', req.user.id).single();
  const { data, error } = await supabaseAdmin.from('vehicles')
    .insert({ driver_id: dp.id, university_id: req.user.universityId, make, model, year, color, plate_number: plateNumber, status: 'pending' })
    .select().single();
  if (error) throw error;
  res.status(201).json({ success: true, data: { vehicle: data } });
});

// Earnings summary
router.get('/earnings/summary', authenticate, requireRole('driver'), async (req, res) => {
  const { data: profile } = await supabaseAdmin
    .from('driver_profiles').select('total_earnings, total_rides, rating').eq('user_id', req.user.id).single();
  const today = new Date(); today.setHours(0, 0, 0, 0);
  const { data: todayPayouts } = await supabaseAdmin
    .from('driver_payouts').select('amount_cents').eq('driver_id', req.user.id)
    .eq('status', 'paid').gte('completed_at', today.toISOString());
  const todayTotal = (todayPayouts || []).reduce((s, p) => s + p.amount_cents, 0);

  // Week earnings
  const weekStart = new Date(); weekStart.setDate(weekStart.getDate() - 7); weekStart.setHours(0,0,0,0);
  const { data: weekPayouts } = await supabaseAdmin
    .from('driver_payouts').select('amount_cents').eq('driver_id', req.user.id)
    .eq('status', 'paid').gte('completed_at', weekStart.toISOString());
  const weekTotal = (weekPayouts || []).reduce((s, p) => s + p.amount_cents, 0);

  res.json({
    success: true,
    data: {
      totalEarnings:      profile?.total_earnings || 0,
      totalRides:         profile?.total_rides    || 0,
      rating:             profile?.rating         || 0,
      todayEarningsRands: todayTotal / 100,
      weekEarnings:       weekTotal  / 100,
    },
  });
});

module.exports = router;
