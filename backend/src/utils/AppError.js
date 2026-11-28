export class AppError extends Error {
  /**
   * @param {string} message human-readable message, safe to show the admin
   * @param {string} code stable machine-readable code the frontend can branch on
   * @param {number} status HTTP status
   * @param {{ details?: unknown, cause?: unknown }} [extra]
   */
  constructor(message, code = 'INTERNAL', status = 500, extra = {}) {
    super(message, { cause: extra.cause });
    this.name = 'AppError';
    this.code = code;
    this.status = status;
    this.details = extra.details;
  }

  static notFound(what = 'Resource') {
    return new AppError(`${what} not found`, 'NOT_FOUND', 404);
  }

  static conflict(message, code = 'CONFLICT') {
    return new AppError(message, code, 409);
  }

  static badRequest(message, code = 'BAD_REQUEST', details) {
    return new AppError(message, code, 400, { details });
  }
}
