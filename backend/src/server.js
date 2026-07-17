// src/server.js
require('dotenv').config();
require('express-async-errors');

const express     = require('express');
const http        = require('http');
const helmet      = require('helmet');
const cors        = require('cors');
const compression = require('compression');
const morgan      = require('morgan');
const rateLimit   = require('express-rate-limit');
const { v4: uuid } = require('uuid');

console.log('[1] Dependencies loaded');

const logger              = require('./config/logger');
console.log('[2] Logger loaded');

const { initSocket }      = require('./sockets/rideSocket');
console.log('[3] Socket loaded');

const authRoutes          = require('./routes/auth');
console.log('[4] Auth routes loaded');

const rideRoutes          = require('./routes/rides');
console.log('[5] Ride routes loaded');

const driverRoutes        = require('./routes/drivers');
console.log('[6] Driver routes loaded');

const paymentRoutes       = require('./routes/payments');
console.log('[7] Payment routes loaded');

const adminRoutes         = require('./routes/admin');
console.log('[8] Admin routes loaded');

const userRoutes          = require('./routes/users');
console.log('[9] User routes loaded');

const { errorHandler, notFoundHandler } = require('./middleware/errorHandler');
console.log('[10] Error handler loaded');

const app    = express();
const server = http.createServer(app);
console.log('[11] Express app created');

// ── Security ──────────────────────────────────────────────────
app.use(helmet());
app.use(cors({
  origin: (origin, cb) => {
    const allowed = (process.env.ALLOWED_ORIGINS || '').split(',');
    if (!origin || allowed.includes(origin)) return cb(null, true);
    cb(new Error(`CORS blocked: ${origin}`));
  },
  credentials: true,
  methods: ['GET','POST','PUT','PATCH','DELETE'],
}));
console.log('[12] Security middleware attached');

// ── Rate limiting ─────────────────────────────────────────────
const globalLimiter  = rateLimit({ windowMs: 15*60*1000, max: 200, standardHeaders: true });
const authLimiter    = rateLimit({ windowMs: 15*60*1000, max: 10  });
const paymentLimiter = rateLimit({ windowMs:    60*1000, max: 5   });
app.use(globalLimiter);
console.log('[13] Rate limiters attached');

// ── General middleware ────────────────────────────────────────
app.use(compression({ threshold: 1024 }));
app.use(express.json({ limit: '10kb' }));
app.use(express.urlencoded({ extended: true, limit: '10kb' }));
app.use((req, _res, next) => { req.id = req.headers['x-request-id'] || uuid(); next(); });
app.use(morgan('combined', {
  stream: { write: msg => logger.http(msg.trim()) },
  skip: req => req.path === '/health',
}));
console.log('[14] General middleware attached');

// ── Health check ─────────────────────────────────────────────
app.get('/health', (_req, res) => res.json({
  status: 'ok',
  uptime: process.uptime(),
  timestamp: new Date().toISOString(),
}));
console.log('[15] Health route registered');

// ── Routes ────────────────────────────────────────────────────
app.use('/api/v1/auth',     authLimiter,    authRoutes);
app.use('/api/v1/rides',                    rideRoutes);
app.use('/api/v1/drivers',                  driverRoutes);
app.use('/api/v1/payments', paymentLimiter, paymentRoutes);
app.use('/api/v1/admin',                    adminRoutes);
app.use('/api/v1/users',                    userRoutes);
console.log('[16] All routes registered');

// ── Socket.io ─────────────────────────────────────────────────
console.log('[17] Starting Socket.io...');
const io = initSocket(server);
app.set('io', io);
console.log('[18] Socket.io ready');

// ── Error handlers ────────────────────────────────────────────
app.use(notFoundHandler);
app.use(errorHandler);
console.log('[19] Error handlers attached');

// ── Start server ──────────────────────────────────────────────
const PORT = process.env.PORT || 3000;
console.log('[20] About to listen on port', PORT);

server.listen(PORT, () => {
  console.log('[21] ✅ CampusRide API running on port', PORT, '[' + process.env.NODE_ENV + ']');
  logger.info(`CampusRide API running on port ${PORT} [${process.env.NODE_ENV}]`);
});

// ── Graceful shutdown ─────────────────────────────────────────
const shutdown = (signal) => {
  logger.info(`${signal} received — shutting down`);
  server.close(() => { logger.info('Server closed'); process.exit(0); });
  setTimeout(() => process.exit(1), 30000);
};
process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('SIGINT',  () => shutdown('SIGINT'));
process.on('unhandledRejection', (reason) => {
  console.error('[ERROR] Unhandled rejection:', reason);
  logger.error('Unhandled rejection', { reason });
});
process.on('uncaughtException', (err) => {
  console.error('[ERROR] Uncaught exception:', err.message);
  logger.error('Uncaught exception', { err });
  process.exit(1);
});

module.exports = { app, server };