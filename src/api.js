/** The one place the web app talks to the server. Throws ApiError with a message fit to show. */
export class ApiError extends Error {
  constructor(status, { code = 'server', message = 'Something broke on our side. Try again.', field } = {}, body = {}) {
    super(message); this.status = status; this.code = code; this.field = field; this.body = body;
  }
}
let transport = async (method, path, body, { signal } = {}) => {
  let res;
  try {
    const raw = body instanceof Blob;
    res = await fetch(`/api${path}`, {
      method, signal, credentials: 'same-origin',
      headers: body === undefined ? undefined : { 'Content-Type': raw ? 'application/octet-stream' : 'application/json' },
      body: body === undefined ? undefined : raw ? body : JSON.stringify(body),
    });
  } catch (err) {
    if (err.name === 'AbortError') throw err;
    throw new ApiError(0, { code: 'offline', message: "You're offline, or we are. Check your connection and try again." });
  }
  const data = res.status === 204 ? null : await res.json().catch(() => ({}));
  if (!res.ok) throw new ApiError(res.status, data?.error, data);
  return data;
};
/** Tests and the no-server demo can swap in their own transport(method, path, body, options). */
export const setTransport = (fn) => { transport = fn; };
export const api = {
  get: (path, opts) => transport('GET', path, undefined, opts),
  post: (path, body = {}, opts) => transport('POST', path, body, opts),
  put: (path, body, opts) => transport('PUT', path, body, opts),
  patch: (path, body, opts) => transport('PATCH', path, body, opts),
  delete: (path, body, opts) => transport('DELETE', path, body, opts),
};
