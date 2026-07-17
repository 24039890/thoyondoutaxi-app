// src/controllers/adminController.js
const { supabaseAdmin } = require('../config/supabase');
const logger            = require('../config/logger');
const AppError          = require('../utils/AppError');

// ─── Dashboard metrics ────────────────────────────────────────
const getMetrics = async (req, res) => {
  const uniId = req.user.universityId;
  const today = new Date(); today.setHours(0, 0, 0, 0);

  const [rides, drivers, users, payments] = await Promise.all([
    supabaseAdmin.from('rides').select('id, status', { count: 'exact', head: false })
      .eq('university_id', uniId).gte('created_at', today.toISOString()),
    supabaseAdmin.from('driver_profiles').select('id, is_online, status', { count: 'exact' })
      .eq('university_id', uniId),
    supabaseAdmin.from('users').select('id', { count: 'exact', head: true })
      .eq('university_id', uniId),
    supabaseAdmin.from('payment_requests').select('total_amount_cents, platform_fee_cents')
      .eq('status', 'paid').gte('paid_at', today.toISOString()),
  ]);

  const todayRevenue   = (payments.data || []).reduce((s, p) => s + p.total_amount_cents, 0);
  const todayFees      = (payments.data || []).reduce((s, p) => s + p.platform_fee_cents, 0);
  const onlineDrivers  = (drivers.data || []).filter(d => d.is_online).length;
  const pendingDrivers = (drivers.data || []).filter(d => d.status === 'pending').length;
  const activeRides    = (rides.data   || []).filter(r => !['completed', 'cancelled'].includes(r.status)).length;

  res.json({
    success: true,
    data: {
      todayRides:         rides.count   || 0,
      activeRides,
      totalUsers:         users.count   || 0,
      onlineDrivers,
      pendingDrivers,
      todayRevenue:       todayRevenue  / 100,
      todayPlatformFees:  todayFees     / 100,
    },
  });
};

// ─── Pending driver applications ─────────────────────────────
const getPendingDrivers = async (req, res) => {
  const { data, error } = await supabaseAdmin
    .from('driver_profiles')
    .select(`
      id, status, created_at, rejection_reason,
      users(id, first_name, last_name, email, phone, student_id),
      vehicles(make, model, year, color, plate_number, status)
    `)
    .eq('university_id', req.user.universityId)
    .eq('status', 'pending')
    .order('created_at', { ascending: true });

  if (error) throw error;
  res.json({ success: true, data: { drivers: data } });
};

// ─── Approve / reject driver ─────────────────────────────────
const updateDriverStatus = async (req, res, next) => {
  const { driverId }                     = req.params;
  const { status, rejectionReason }      = req.body;

  const { data, error } = await supabaseAdmin
    .from('driver_profiles')
    .update({
      status,
      rejection_reason: rejectionReason || null,
      approved_at:      status === 'approved' ? new Date().toISOString() : null,
      approved_by:      status === 'approved' ? req.user.id : null,
    })
    .eq('id', driverId)
    .eq('university_id', req.user.universityId)
    .select('user_id, status')
    .single();

  if (error) throw error;

  // Immutable audit log
  await supabaseAdmin.from('audit_logs').insert({
    actor_id:      req.user.id,
    action:        `driver_${status}`,
    resource_type: 'driver_profiles',
    resource_id:   driverId,
    new_data:      { status, rejectionReason },
    ip_address:    req.ip,
  });

  // Realtime notification to driver
  req.app.get('io')?.to(`user:${data.user_id}`).emit('account:status_changed', { status });

  logger.info('Driver status updated', { driverId, status, adminId: req.user.id });
  res.json({ success: true, data: { driverId, status } });
};

// ─── Live ride monitoring ─────────────────────────────────────
const getLiveRides = async (req, res) => {
  const { data, error } = await supabaseAdmin
    .from('rides')
    .select(`
      id, status, pickup_address, dropoff_address, created_at, accepted_at,
      users!rides_passenger_id_fkey(first_name, last_name),
      drivers:users!rides_driver_id_fkey(first_name, last_name)
    `)
    .eq('university_id', req.user.universityId)
    .in('status', ['requested', 'accepted', 'arrived', 'in_progress', 'payment_requested'])
    .order('created_at', { ascending: false });

  if (error) throw error;
  res.json({ success: true, data: { rides: data } });
};

// ─── Ban user ────────────────────────────────────────────────
const banUser = async (req, res) => {
  const { userId } = req.params;
  const { reason } = req.body;

  await supabaseAdmin.from('users').update({ is_active: false })
    .eq('id', userId).eq('university_id', req.user.universityId);

  await supabaseAdmin.from('audit_logs').insert({
    actor_id:      req.user.id,
    action:        'user_banned',
    resource_type: 'users',
    resource_id:   userId,
    new_data:      { reason },
    ip_address:    req.ip,
  });

  res.json({ success: true, message: 'User banned successfully' });
};

// ─── Payment logs ────────────────────────────────────────────
const getPaymentLogs = async (req, res) => {
  const { page = 1, limit = 20 } = req.query;
  const offset = (page - 1) * limit;

  const { data, error, count } = await supabaseAdmin
    .from('payment_requests')
    .select(`
      id, agreed_amount_cents, platform_fee_cents, total_amount_cents,
      status, reference, paid_at, created_at,
      rides!inner(university_id, pickup_address, dropoff_address),
      passenger:users!payment_requests_passenger_id_fkey(first_name, last_name),
      driver:users!payment_requests_driver_id_fkey(first_name, last_name)
    `, { count: 'exact' })
    .eq('rides.university_id', req.user.universityId)
    .order('created_at', { ascending: false })
    .range(offset, offset + limit - 1);

  if (error) throw error;
  res.json({
    success: true,
    data: {
      payments: (data || []).map(p => ({
        ...p,
        totalAmountRands:  p.total_amount_cents  / 100,
        agreedAmountRands: p.agreed_amount_cents  / 100,
        platformFeeRands:  p.platform_fee_cents   / 100,
      })),
      pagination: { total: count, page: +page, limit: +limit, totalPages: Math.ceil(count / limit) },
    },
  });
};

module.exports = { getMetrics, getPendingDrivers, updateDriverStatus, getLiveRides, banUser, getPaymentLogs };
