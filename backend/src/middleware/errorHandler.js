export class AppError extends Error {
  constructor(message, statusCode = 400, details = null) {
    super(message);
    this.statusCode = statusCode;
    this.details = details;
  }
}

export function asyncHandler(fn) {
  return (req, res, next) => {
    Promise.resolve(fn(req, res, next)).catch(next);
  };
}

export function errorHandler(err, req, res, next) {
  if (res.headersSent) {
    return next(err);
  }

  if (err instanceof AppError) {
    return res.status(err.statusCode).json({
      error: err.message,
      ...(err.details ? { details: err.details } : {}),
    });
  }

  if (err?.code === '23505') {
    return res.status(409).json({
      error: 'A record with these unique details already exists.',
      detail: err.detail || err.message,
    });
  }

  if (err?.code === '23503') {
    return res.status(400).json({
      error: 'Referenced parent record does not exist or cannot be deleted because related records exist.',
      detail: err.detail || err.message,
    });
  }

  if (err?.code === '23514' || err?.code === '22P02') {
    return res.status(400).json({
      error: 'Invalid field value or format.',
      detail: err.detail || err.message,
    });
  }

  console.error('Unhandled API Error:', err);
  return res.status(500).json({
    error: 'Internal server error.',
  });
}
