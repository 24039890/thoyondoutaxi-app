// src/controllers/authController.js
const { supabaseAdmin, supabasePublic } = require('../config/supabase');
const logger  = require('../config/logger');
const AppError = require('../utils/AppError');

// ─────────────────────────────────────────────────────────────
// register
// ─────────────────────────────────────────────────────────────
const register = async (req, res, next) => {
  try {
    const { email, password, firstName, lastName, phone, studentId, role = 'passenger' } = req.body;

    console.log('[REGISTER] Starting for:', email, 'role:', role);

    if (!['passenger', 'driver'].includes(role)) {
      return next(new AppError('Invalid role. Only passenger or driver allowed.', 400));
    }

    // Resolve university from email domain
    const domain = '@' + email.split('@')[1];
    console.log('[REGISTER] Looking up domain:', domain);

    const { data: university, error: uniErr } = await supabaseAdmin
      .from('universities')
      .select('id, name, is_active')
      .eq('email_domain', domain)
      .single();

    console.log('[REGISTER] University lookup result:', university?.name, 'error:', uniErr?.message);

    if (uniErr || !university) {
      return next(new AppError(
        'Email domain not recognised. Please use your university email (e.g. @univen.ac.za)',
        400, 'UNRECOGNIZED_DOMAIN'
      ));
    }

    if (!university.is_active) {
      return next(new AppError('Your university is not yet active on CampusRide.', 403));
    }

    // Create auth user in Supabase Auth
    console.log('[REGISTER] Creating auth user...');
    const { data: authData, error: authErr } = await supabaseAdmin.auth.admin.createUser({
      email,
      password,
      email_confirm: true,
      user_metadata: { firstName, lastName, role },
    });

    console.log('[REGISTER] Auth user created:', authData?.user?.id, 'error:', authErr?.message);

    if (authErr) {
      if (authErr.message?.includes('already registered') || authErr.message?.includes('already exists')) {
        return next(new AppError('An account with this email already exists.', 409, 'EMAIL_EXISTS'));
      }
      return next(new AppError(authErr.message || 'Failed to create account.', 400));
    }

    // Create user profile
    console.log('[REGISTER] Creating user profile...');
    const { error: profileErr } = await supabaseAdmin
      .from('users')
      .insert({
        id:            authData.user.id,
        university_id: university.id,
        email,
        first_name:    firstName,
        last_name:     lastName,
        phone,
        student_id:    studentId,
        role,
        is_verified:   true,
      });

    if (profileErr) {
      console.log('[REGISTER] Profile error:', profileErr.message);
      // Rollback auth user
      await supabaseAdmin.auth.admin.deleteUser(authData.user.id).catch(() => {});
      return next(new AppError('Failed to create user profile: ' + profileErr.message, 500));
    }

    // If driver, create driver_profile record
    if (role === 'driver') {
      console.log('[REGISTER] Creating driver profile...');
      const { error: dpErr } = await supabaseAdmin
        .from('driver_profiles')
        .insert({
          user_id:       authData.user.id,
          university_id: university.id,
          status:        'pending',
        });

      if (dpErr) {
        console.log('[REGISTER] Driver profile error:', dpErr.message);
      }
    }

    console.log('[REGISTER] ✅ Success for:', email);
    logger.info('User registered', { userId: authData.user.id, university: university.name, role });

    res.status(201).json({
      success: true,
      message: role === 'driver'
        ? 'Registration successful. Your driver account is pending admin approval.'
        : 'Registration successful. You can now log in.',
      data: {
        userId:     authData.user.id,
        email,
        role,
        university: university.name,
      },
    });
  } catch (err) {
    console.error('[REGISTER] Unexpected error:', err.message, err.stack);
    next(err);
  }
};

// ─────────────────────────────────────────────────────────────
// login
// ─────────────────────────────────────────────────────────────
const login = async (req, res, next) => {
  try {
    const { email, password } = req.body;

    console.log('[LOGIN] Attempting login for:', email);

    if (!email || !password) {
      return next(new AppError('Email and password are required.', 400));
    }

    // Authenticate with Supabase
    console.log('[LOGIN] Calling supabasePublic.auth.signInWithPassword...');
    const { data, error } = await supabasePublic.auth.signInWithPassword({ email, password });

    console.log('[LOGIN] Supabase auth result - error:', error?.message, '| user:', data?.user?.id);

    if (error) {
      return next(new AppError('Invalid email or password.', 401, 'INVALID_CREDENTIALS'));
    }

    // Fetch user profile
    console.log('[LOGIN] Fetching user profile...');
    const { data: profile, error: profileErr } = await supabaseAdmin
      .from('users')
      .select(`
        id, first_name, last_name, role,
        university_id, is_active, avatar_url,
        universities ( name, short_name, currency )
      `)
      .eq('id', data.user.id)
      .single();

    console.log('[LOGIN] Profile result:', profile?.role, 'error:', profileErr?.message);

    if (profileErr || !profile) {
      return next(new AppError('User profile not found. Please contact support.', 404));
    }

    if (!profile.is_active) {
      return next(new AppError('Account suspended. Contact support@campusride.co.za', 403));
    }

    // Update last seen (fire and forget)
    supabaseAdmin
      .from('users')
      .update({ last_seen_at: new Date().toISOString(), failed_login_attempts: 0 })
      .eq('id', data.user.id)
      .then(() => {})
      .catch(() => {});

    console.log('[LOGIN] ✅ Login success for:', email, 'role:', profile.role);
    logger.info('User logged in', { userId: data.user.id, role: profile.role });

    res.json({
      success: true,
      data: {
        accessToken:  data.session.access_token,
        refreshToken: data.session.refresh_token,
        expiresAt:    data.session.expires_at,
        user: {
          id:           profile.id,
          firstName:    profile.first_name,
          lastName:     profile.last_name,
          email:        data.user.email,
          role:         profile.role,
          universityId: profile.university_id,
          university:   profile.universities,
          avatarUrl:    profile.avatar_url,
        },
      },
    });
  } catch (err) {
    console.error('[LOGIN] Unexpected error:', err.message);
    console.error('[LOGIN] Stack:', err.stack);
    next(err);
  }
};

// ─────────────────────────────────────────────────────────────
// refresh
// ─────────────────────────────────────────────────────────────
const refresh = async (req, res, next) => {
  try {
    const { refreshToken } = req.body;
    if (!refreshToken) return next(new AppError('Refresh token required.', 400));

    console.log('[REFRESH] Refreshing token...');
    const { data, error } = await supabasePublic.auth.refreshSession({ refresh_token: refreshToken });

    if (error) {
      console.log('[REFRESH] Error:', error.message);
      return next(new AppError('Invalid or expired refresh token.', 401));
    }

    console.log('[REFRESH] ✅ Token refreshed');
    res.json({
      success: true,
      data: {
        accessToken:  data.session.access_token,
        refreshToken: data.session.refresh_token,
        expiresAt:    data.session.expires_at,
      },
    });
  } catch (err) {
    console.error('[REFRESH] Unexpected error:', err.message);
    next(err);
  }
};

// ─────────────────────────────────────────────────────────────
// logout
// ─────────────────────────────────────────────────────────────
const logout = async (req, res) => {
  try {
    await supabaseAdmin
      .from('users')
      .update({ fcm_token: null })
      .eq('id', req.user.id);
  } catch {}

  res.json({ success: true, message: 'Logged out successfully.' });
};

// ─────────────────────────────────────────────────────────────
// updateFcmToken
// ─────────────────────────────────────────────────────────────
const updateFcmToken = async (req, res) => {
  const { fcmToken } = req.body;
  await supabaseAdmin
    .from('users')
    .update({ fcm_token: fcmToken })
    .eq('id', req.user.id);

  res.json({ success: true, message: 'Push token updated.' });
};

module.exports = { register, login, refresh, logout, updateFcmToken };