/** An error that is safe to show the person: { error: { code, message, field? } } */
export class ApiError extends Error {
  constructor(status, code, message, field) {
    super(message);
    this.status = status; this.code = code; this.field = field;
  }
}
export const badRequest = (message, field) => new ApiError(400, 'invalid', message, field);
export const signInNeeded = (message = 'Sign in first.') => new ApiError(401, 'sign_in', message);
export const forbidden = (message = "You can't do that.") => new ApiError(403, 'forbidden', message);
export const notFound = (message = "We couldn't find that.") => new ApiError(404, 'not_found', message);
export const conflict = (message, field) => new ApiError(409, 'conflict', message, field);
export const tooMany = (message = 'Too many tries. Wait a minute and try again.') => new ApiError(429, 'slow_down', message);

export function errorHandler(err, req, res, _next) {
  if (res.headersSent) return res.destroy();
  if (err instanceof ApiError) {
    return res.status(err.status).json({ error: { code: err.code, message: err.message, field: err.field } });
  }
  const status = err.status || err.statusCode;                       // body-parser errors
  if (status >= 400 && status < 500) {
    const message = status === 413 ? 'That is too much to send at once. Make it shorter and try again.' : "We couldn't read that request. Reload the page and try again.";
    return res.status(status).json({ error: { code: 'invalid', message } });
  }
  console.error(`${req.method} ${req.path}`, err);
  res.status(500).json({ error: { code: 'server', message: 'Something broke on our side. Try again.' } });
}
