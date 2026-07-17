// src/middleware/errorHandler.js
const logger = require('../config/logger');
const AppError = require('../utils/AppError');

const errorHandler = (err, req, res, _next) => {
  // Log everything with context
  logger.error('Request error', {
    message: err.message,
    stack: err.stack,
    statusCode: err.statusCode,
    requestId: req.id,
    userId: req.user?.id,
    path: req.path,
    method: req.method,
  });

  // Supabase/PostgreSQL errors
  if (err.code === '23505') {
    return res.status(409).json({ success: false, message: 'Record already exists', code: 'DUPLICATE' });
  }
  if (err.code === '23503') {
    return res.status(400).json({ success: false, message: 'Referenced record not found', code: 'FK_VIOLATION' });
  }
  if (err.code === '22P02') {
    return res.status(400).json({ success: false, message: 'Invalid UUID format', code: 'INVALID_UUID' });
  }

  // JWT errors
  if (err.name === 'JsonWebTokenError') {
    return res.status(401).json({ success: false, message: 'Invalid token', code: 'INVALID_TOKEN' });
  }
  if (err.name === 'TokenExpiredError') {
    return res.status(401).json({ success: false, message: 'Token expired', code: 'TOKEN_EXPIRED' });
  }

  // Known operational errors (our AppError class)
  if (err.isOperational) {
    return res.status(err.statusCode).json({
      success: false,
      message: err.message,
      code: err.code,
    });
  }

  // Unknown/programming errors — don't leak details in production
  const isProd = process.env.NODE_ENV === 'production';
  res.status(500).json({
    success: false,
    message: isProd ? 'Internal server error' : err.message,
    ...(isProd ? {} : { stack: err.stack }),
  });
};

const notFoundHandler = (req, res) => {
  res.status(404).json({
    success: false,
    message: `Route ${req.method} ${req.path} not found`,
    code: 'NOT_FOUND',
  });
};

module.exports = { errorHandler, notFoundHandler };
