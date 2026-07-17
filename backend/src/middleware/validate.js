// src/middleware/validate.js
const { validationResult } = require('express-validator');
const AppError = require('../utils/AppError');

/**
 * Reads express-validator results and returns a clean 400 error if any fail.
 * Usage: place after validator chain in any route.
 */
const validate = (req, _res, next) => {
  const errors = validationResult(req);
  if (!errors.isEmpty()) {
    const messages = errors.array().map(e => `${e.path}: ${e.msg}`).join('; ');
    return next(new AppError(`Validation failed — ${messages}`, 400, 'VALIDATION_ERROR'));
  }
  next();
};

module.exports = { validate };
