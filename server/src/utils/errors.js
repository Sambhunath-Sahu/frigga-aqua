export class AppError extends Error {
  constructor(status, code, message, details) {
    super(message);
    this.status = status;
    this.code = code;
    this.details = details;
  }
}
export const badRequest = (msg, code = 'BAD_REQUEST', details) => new AppError(400, code, msg, details);
export const unauthorized = (msg = 'Please sign in', code = 'UNAUTHORIZED') => new AppError(401, code, msg);
export const forbidden = (msg = 'You do not have access to this', code = 'FORBIDDEN') => new AppError(403, code, msg);
export const notFound = (what = 'Resource') => new AppError(404, 'NOT_FOUND', `${what} not found`);
export const conflict = (msg, code = 'CONFLICT', details) => new AppError(409, code, msg, details);
export const isDuplicateKey = (err) => err?.code === 11000;
