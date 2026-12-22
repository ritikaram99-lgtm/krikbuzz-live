import { AppError } from './AppError.js';

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const MIN_PASSWORD_LENGTH = 8;
const MAX_PASSWORD_BYTES = 72;

/**
 * Normalize an email address for consistent storage and lookup.
 */
export function normalizeEmail(email) {
  if (typeof email !== 'string') {
    return '';
  }
  return email.trim().toLowerCase();
}

/**
 * Validate and normalize signup input.
 */
export function validateSignupInput(body = {}) {
  const name = typeof body.name === 'string' ? body.name.trim() : '';
  const email = normalizeEmail(body.email);
  const password = typeof body.password === 'string' ? body.password : '';

  if (name.length < 2 || name.length > 80) {
    throw new AppError('Name must be between 2 and 80 characters', 400);
  }

  if (!EMAIL_REGEX.test(email)) {
    throw new AppError('Please provide a valid email address', 400);
  }

  if (password.length < MIN_PASSWORD_LENGTH) {
    throw new AppError(
      `Password must be at least ${MIN_PASSWORD_LENGTH} characters long`,
      400
    );
  }

  if (Buffer.byteLength(password, 'utf8') > MAX_PASSWORD_BYTES) {
    throw new AppError(
      `Password must not exceed ${MAX_PASSWORD_BYTES} UTF-8 bytes`,
      400
    );
  }

  return { name, email, password };
}

/**
 * Validate and normalize login input.
 */
export function validateLoginInput(body = {}) {
  const email = normalizeEmail(body.email);
  const password = typeof body.password === 'string' ? body.password : '';

  if (!EMAIL_REGEX.test(email)) {
    throw new AppError('Please provide a valid email address', 400);
  }

  if (password.length === 0) {
    throw new AppError('Password is required', 400);
  }

  return { email, password };
}
