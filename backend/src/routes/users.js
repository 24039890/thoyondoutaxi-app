// src/routes/users.js
const router = require('express').Router();
const { body } = require('express-validator');
const { validate }     = require('../middleware/validate');
const { authenticate } = require('../middleware/auth');
const { supabaseAdmin } = require('../config/supabase');

// Get own profile
router.get('/me', authenticate, async (req, res) => {
  const { data, error } = await supabaseAdmin
    .from('users')
    .select('id, first_name, last_name, email, phone, student_id, role, avatar_url, university_id, is_verified, universities(name, short_name, currency)')
    .eq('id', req.user.id).single();
  if (error) throw error;
  res.json({ success: true, data: { user: data } });
});

// Update profile
router.patch('/me', authenticate, [
  body('firstName').optional().trim().isLength({ min: 2 }),
  body('lastName').optional().trim().isLength({ min: 2 }),
  body('phone').optional().matches(/^(\+27|0)[6-8][0-9]{8}$/),
  validate,
], async (req, res) => {
  const { firstName, lastName, phone } = req.body;
  const updates = {};
  if (firstName) updates.first_name = firstName;
  if (lastName)  updates.last_name  = lastName;
  if (phone)     updates.phone      = phone;
  const { data, error } = await supabaseAdmin
    .from('users').update(updates).eq('id', req.user.id)
    .select('id, first_name, last_name, phone').single();
  if (error) throw error;
  res.json({ success: true, data: { user: data } });
});

// Get notifications
router.get('/notifications', authenticate, async (req, res) => {
  const { data } = await supabaseAdmin
    .from('notifications')
    .select('id, type, title, body, data, is_read, sent_at')
    .eq('user_id', req.user.id)
    .order('sent_at', { ascending: false })
    .limit(50);
  res.json({ success: true, data: { notifications: data || [] } });
});

// Mark all notifications read
router.patch('/notifications/read-all', authenticate, async (req, res) => {
  await supabaseAdmin.from('notifications').update({ is_read: true })
    .eq('user_id', req.user.id).eq('is_read', false);
  res.json({ success: true });
});

module.exports = router;
