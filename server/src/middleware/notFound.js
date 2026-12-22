/**
 * 404 Not Found middleware for unmatched routes.
 */
export function notFound(req, res, _next) {
  res.status(404).json({
    error: `Route not found: ${req.method} ${req.originalUrl}`,
  });
}
