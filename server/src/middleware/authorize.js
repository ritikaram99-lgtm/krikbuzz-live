import { AppError } from '../utils/AppError.js';

/**
 * Middleware factory that enforces server-side role authorization.
 * Must be used after `authenticate`.
 */
export function authorize(...allowedRoles) {
  return (req, _res, next) => {
    if (!req.user) {
      return next(new AppError('Authentication required', 401));
    }

    if (!allowedRoles.includes(req.user.role)) {
      return next(new AppError('Forbidden: insufficient permissions', 403));
    }

    return next();
  };
}
