import { badRequest, notFound } from './errors.js';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const isUuid = (v) => typeof v === 'string' && UUID.test(v);
/** For ids in URLs: a malformed id is simply "not found". */
export function uuidParam(v, message) { if (!isUuid(v)) throw notFound(message); return v.toLowerCase(); }

/** The JSON a person sent, always as a plain object. */
export function bodyOf(req) {
  const b = req.body;
  if (b === undefined || b === null) return {};
  if (typeof b !== 'object' || Array.isArray(b)) throw badRequest("We couldn't read that request.");
  return b;
}
// Characters nobody can see that can break a page or flip the direction of the words around them.
// eslint-disable-next-line no-control-regex
const UNSEEN = /[\u0000-\u0008\u000b-\u001f\u007f-\u009f\u200b\u200e\u200f\u2028-\u202e\u2060-\u2069\ufeff]/g;

export function text(v, field, { min = 0, max, label = field, multiline = false } = {}) {
  if (v === undefined || v === null) v = '';
  if (typeof v !== 'string') throw badRequest(`${label} must be text.`, field);
  if (multiline) v = v.replace(/\r\n?/g, '\n').replace(UNSEEN, ' ').replace(/\n{3,}/g, '\n\n').trim();
  else v = v.replace(UNSEEN, ' ').replace(/\s+/g, ' ').trim();
  if (v.length < min) throw badRequest(min === 1 ? `${label} can't be empty.` : `${label} needs at least ${min} characters.`, field);
  if (max && v.length > max) throw badRequest(`${label} can be at most ${max} characters.`, field);
  return v;
}
export function oneOf(v, field, allowed, label = field) {
  if (typeof v !== 'string' || !allowed.includes(v)) throw badRequest(`${label} must be one of: ${allowed.join(', ')}.`, field);
  return v;
}
export function integer(v, field, { min, max, label = field } = {}) {
  if (!Number.isSafeInteger(v) || v < min || v > max) throw badRequest(`${label} isn't valid.`, field);
  return v;
}
export function pageParams(query, { max = 48, def = 24 } = {}) {
  const limit = Math.min(max, Math.max(1, parseInt(query.limit, 10) || def));
  const offset = Math.min(10_000, Math.max(0, parseInt(query.offset, 10) || 0));
  return { limit, offset };
}
