import { env } from '../config/env.js';

/**
 * Centralized Express error-handling middleware.
 */
export function errorHandler(err, _req, res, _next) {
  // Handle Prisma unique constraint violations safely (e.g., concurrent duplicate signup)
  if (err?.code === 'P2002') {
    return res.status(409).json({
      error: 'A record with this unique value already exists',
    });
  }

  const statusCode = err.statusCode || 500;
  const response = {
    error: statusCode >= 500 && env.nodeEnv === 'production'
      ? 'Internal Server Error'
      : err.message || 'Internal Server Error',
  };

  if (env.nodeEnv === 'development' && err.stack) {
    response.stack = err.stack;
  }

  return res.status(statusCode).json(response);
}
