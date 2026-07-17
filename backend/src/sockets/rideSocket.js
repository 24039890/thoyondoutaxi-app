// src/sockets/rideSocket.js
const { Server } = require('socket.io');
const { supabaseAdmin } = require('../config/supabase');
const logger = require('../config/logger');

// Store active connections: userId → socketId
// WHY MAP not array: O(1) lookup vs O(n) search
// In production at scale: use Redis to share state across multiple server instances
const userSockets = new Map();

const initSocket = (httpServer) => {
  const io = new Server(httpServer, {
    cors: {
      origin: process.env.ALLOWED_ORIGINS?.split(',') || '*',
      methods: ['GET', 'POST'],
    },
    // Performance tuning
    pingTimeout:  60000,   // how long to wait before considering connection dead
    pingInterval: 25000,   // how often to ping
    maxHttpBufferSize: 1e4, // 10KB max message size (prevents memory attacks)
    transports: ['websocket', 'polling'], // websocket preferred, polling fallback
  });

  // ─────────────────────────────────────────────────────────
  // AUTHENTICATION MIDDLEWARE
  // Verify JWT before allowing socket connection
  // ─────────────────────────────────────────────────────────
  io.use(async (socket, next) => {
    const token = socket.handshake.auth?.token || socket.handshake.headers?.authorization?.split(' ')[1];

    if (!token) return next(new Error('Authentication token required'));

    try {
      const { data: { user }, error } = await supabaseAdmin.auth.getUser(token);
      if (error || !user) return next(new Error('Invalid token'));

      const { data: profile } = await supabaseAdmin
        .from('users')
        .select('id, role, university_id, first_name, is_active')
        .eq('id', user.id)
        .single();

      if (!profile?.is_active) return next(new Error('Account suspended'));

      socket.user = profile;
      next();
    } catch (err) {
      logger.error('Socket auth error', { err: err.message });
      next(new Error('Authentication failed'));
    }
  });

  // ─────────────────────────────────────────────────────────
  // CONNECTION HANDLER
  // ─────────────────────────────────────────────────────────
  io.on('connection', (socket) => {
    const { id: userId, role, universityId } = socket.user;

    // Track connection
    userSockets.set(userId, socket.id);
    logger.info('Socket connected', { userId, role, socketId: socket.id });

    // Auto-join user's personal room (for direct notifications)
    socket.join(`user:${userId}`);

    // Join university room (for university-wide broadcasts)
    socket.join(`university:${universityId}`);

    // If driver, join drivers room
    if (role === 'driver') socket.join(`drivers:${universityId}`);

    // ──────────────────────────────────────────────────────
    // DRIVER LOCATION UPDATE
    // Called every 3-5 seconds by driver app
    // ──────────────────────────────────────────────────────
    socket.on('driver:location_update', async ({ latitude, longitude, rideId, speed, heading }) => {
      if (role !== 'driver') return;

      // Update in Supabase
      await supabaseAdmin
        .from('driver_profiles')
        .update({
          current_location: `POINT(${longitude} ${latitude})`,
          last_location_at: new Date().toISOString(),
        })
        .eq('user_id', userId)
        .catch(err => logger.error('Location update failed', { err: err.message }));

      // If active ride, broadcast to passenger's room
      if (rideId) {
        socket.to(`ride:${rideId}`).emit('driver:location', {
          latitude, longitude, speed, heading, timestamp: Date.now(),
        });

        // Record to history (async, non-blocking)
        supabaseAdmin.from('ride_location_history').insert({
          ride_id: rideId, driver_id: userId,
          latitude, longitude,
          location: `POINT(${longitude} ${latitude})`,
          speed_kmh: speed, heading,
        }).catch(() => {});
      }
    });

    // ──────────────────────────────────────────────────────
    // JOIN RIDE ROOM — both driver and passenger join
    // Allows broadcasting to all participants of a ride
    // ──────────────────────────────────────────────────────
    socket.on('ride:join', async ({ rideId }) => {
      // Verify user is a participant of this ride
      const { data: ride } = await supabaseAdmin
        .from('rides')
        .select('passenger_id, driver_id')
        .eq('id', rideId)
        .single()
        .catch(() => ({ data: null }));

      if (!ride) return;
      if (ride.passenger_id !== userId && ride.driver_id !== userId) return;

      socket.join(`ride:${rideId}`);
      logger.debug('User joined ride room', { userId, rideId });
    });

    socket.on('ride:leave', ({ rideId }) => {
      socket.leave(`ride:${rideId}`);
    });

    // ──────────────────────────────────────────────────────
    // DRIVER ONLINE STATUS
    // ──────────────────────────────────────────────────────
    socket.on('driver:set_online', async ({ isOnline }) => {
      if (role !== 'driver') return;

      await supabaseAdmin
        .from('driver_profiles')
        .update({ is_online: isOnline })
        .eq('user_id', userId)
        .catch(() => {});

      // Broadcast to admin room
      io.to(`admin:${universityId}`).emit('driver:status_changed', { driverId: userId, isOnline });
    });

    // ──────────────────────────────────────────────────────
    // CHAT MESSAGES (within active ride)
    // ──────────────────────────────────────────────────────
    socket.on('ride:message', ({ rideId, message }) => {
      if (!message?.trim() || message.length > 500) return;

      socket.to(`ride:${rideId}`).emit('ride:message', {
        from:      userId,
        fromName:  socket.user.first_name,
        message:   message.trim(),
        timestamp: Date.now(),
      });
    });

    // ──────────────────────────────────────────────────────
    // DISCONNECT — cleanup
    // CRITICAL: Always cleanup to prevent memory leaks
    // ──────────────────────────────────────────────────────
    socket.on('disconnect', async (reason) => {
      userSockets.delete(userId);
      logger.info('Socket disconnected', { userId, reason, socketId: socket.id });

      // If driver disconnects, mark as offline after 30s
      // (handles brief network drops without marking offline immediately)
      if (role === 'driver') {
        setTimeout(async () => {
          // Only mark offline if they haven't reconnected
          if (!userSockets.has(userId)) {
            await supabaseAdmin
              .from('driver_profiles')
              .update({ is_online: false })
              .eq('user_id', userId)
              .catch(() => {});
          }
        }, 30000);
      }
    });

    socket.on('error', (err) => {
      logger.error('Socket error', { userId, err: err.message });
    });
  });

  // ─────────────────────────────────────────────────────────
  // SUPABASE REALTIME → SOCKET BRIDGE
  // Listen to DB changes and broadcast via socket
  // This decouples DB events from HTTP request cycle
  // ─────────────────────────────────────────────────────────
  // In production:
  // supabaseAdmin
  //   .channel('ride-changes')
  //   .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'rides' },
  //     (payload) => {
  //       const ride = payload.new;
  //       io.to(`ride:${ride.id}`).emit('ride:updated', ride);
  //     }
  //   )
  //   .subscribe();

  logger.info('Socket.io initialized');

  // Attach io to express app for use in controllers
  // Usage in controllers: req.io.to('user:xxx').emit(...)
  return io;
};

// Helper: check if a user is connected
const isUserOnline = (userId) => userSockets.has(userId);

// Helper: emit to specific user
const emitToUser = (io, userId, event, data) => {
  io.to(`user:${userId}`).emit(event, data);
};

module.exports = { initSocket, isUserOnline, emitToUser };
