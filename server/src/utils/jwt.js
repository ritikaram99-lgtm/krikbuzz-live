import jwt from 'jsonwebtoken';
import { env } from '../config/env.js';
import { AppError } from './AppError.js';

function getJwtSecret() {
  if (!env.jwtSecret) {
    throw new AppError('JWT_SECRET is not configured on the server', 500);
  }
  return env.jwtSecret;
}

/**
 * Sign a JWT for an authenticated user.
 */
export function signToken(user) {
  const payload = {
    sub: user.id,
    role: user.role,
  };

  return jwt.sign(payload, getJwtSecret(), {
    algorithm: 'HS256',
    expiresIn: env.jwtExpiresIn,
  });
}

/**
 * Verify a JWT and return its decoded payload.
 */
export function verifyToken(token) {
  return jwt.verify(token, getJwtSecret(), {
    algorithms: ['HS256'],
  });
}
