// src/utils/AppError.js
class AppError extends Error {
  constructor(message, statusCode = 500, code = null) {
    super(message);
    this.statusCode = statusCode;
    this.code = code;
    this.isOperational = true; // distinguishes expected errors from bugs
    Error.captureStackTrace(this, this.constructor);
  }
}
module.exports = AppError;

// ─────────────────────────────────────────────────────────────
// src/middleware/errorHandler.js
// ─────────────────────────────────────────────────────────────
