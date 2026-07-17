// src/middleware/auth.js
const { supabaseAdmin } = require('../config/supabase');
const logger = require('../config/logger');
const AppError = require('../utils/AppError');

// ─────────────────────────────────────────────────────────────
// authenticate — verifies Supabase JWT on every protected route
//
// WHY SUPABASE JWT VERIFICATION (not manual JWT.verify):
// Supabase handles token rotation, expiry, and invalidation.
// Manual JWT.verify would miss revoked tokens.
// ─────────────────────────────────────────────────────────────
const authenticate = async (req, _res, next) => {
  const authHeader = req.headers.authorization;

  if (!authHeader?.startsWith('Bearer ')) {
    return next(new AppError('No authorization token provided', 401));
  }

  const token = authHeader.split(' ')[1];

  try {
    // Verify token with Supabase (checks signature + expiry + revocation)
    const { data: { user }, error } = await supabaseAdmin.auth.getUser(token);

    if (error || !user) {
      return next(new AppError('Invalid or expired token', 401));
    }

    // Fetch full user profile from our users table
    // WHY: auth.users only has email/id. Our table has role, university, etc.
    const { data: profile, error: profileErr } = await supabaseAdmin
      .from('users')
      .select('id, first_name, last_name, role, university_id, is_active, locked_until')
      .eq('id', user.id)
      .single();

    if (profileErr || !profile) {
      return next(new AppError('User profile not found', 401));
    }

    if (!profile.is_active) {
      return next(new AppError('Account is suspended. Contact support.', 403));
    }

    if (profile.locked_until && new Date(profile.locked_until) > new Date()) {
      return next(new AppError('Account temporarily locked. Try again later.', 403));
    }

    // Attach user to request — available in all downstream handlers
    req.user = {
      id: profile.id,
      firstName: profile.first_name,
      lastName: profile.last_name,
      role: profile.role,
      universityId: profile.university_id,
    };

    // Update last seen (non-blocking — don't await)
    supabaseAdmin
      .from('users')
      .update({ last_seen_at: new Date().toISOString() })
      .eq('id', profile.id)
      .then(() => {}) // fire and forget
      .catch(() => {}); // never fail the request for this

    next();
  } catch (err) {
    logger.error('Authentication error', { err: err.message });
    next(new AppError('Authentication failed', 401));
  }
};

// ─────────────────────────────────────────────────────────────
// requireRole — role-based access control
// Usage: router.get('/admin/users', authenticate, requireRole('admin'), handler)
// ─────────────────────────────────────────────────────────────
const requireRole = (...roles) => (req, _res, next) => {
  if (!req.user) return next(new AppError('Not authenticated', 401));
  if (!roles.includes(req.user.role)) {
    logger.warn('Unauthorized role access attempt', {
      userId: req.user.id,
      requiredRoles: roles,
      actualRole: req.user.role,
      path: req.path,
    });
    return next(new AppError(`Access denied. Required role: ${roles.join(' or ')}`, 403));
  }
  next();
};

// ─────────────────────────────────────────────────────────────
// requireSameUniversity — tenant isolation
// Prevents a UNIVEN user accessing UL data
// ─────────────────────────────────────────────────────────────
const requireSameUniversity = (universityIdGetter) => async (req, _res, next) => {
  const targetUniversityId = typeof universityIdGetter === 'function'
    ? universityIdGetter(req)
    : req.params[universityIdGetter] || req.body[universityIdGetter];

  if (req.user?.role === 'superadmin') return next(); // superadmin crosses tenants

  if (targetUniversityId && targetUniversityId !== req.user?.universityId) {
    return next(new AppError('Cross-university access denied', 403));
  }
  next();
};

module.exports = { authenticate, requireRole, requireSameUniversity };
