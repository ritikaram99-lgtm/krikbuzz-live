/**
 * Health check controller.
 * Returns service status without requiring a live database connection yet.
 */
export function getHealth(_req, res) {
  res.status(200).json({ status: 'ok' });
}
