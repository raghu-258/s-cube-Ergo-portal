import { randomBytes, scrypt, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';
import { OAuth2Client } from 'google-auth-library';
import jwt from 'jsonwebtoken';
import { allowedDomain, config } from './config.js';
import { query } from './db.js';
import { HttpError, nameFromEmail } from './util.js';

const google = new OAuth2Client();
const SESSION_DAYS = 7;

// Checks a Google Sign-In credential and that it belongs to a verified account on our Workspace domain.
export async function verifyGoogleCredential(credential) {
  let payload;
  try {
    const ticket = await google.verifyIdToken({ idToken: String(credential || ''), audience: config.googleClientId });
    payload = ticket.getPayload();
  } catch {
    throw new HttpError(401, 'Google sign-in failed. Please try again.');
  }
  const email = String(payload.email || '').toLowerCase();
  // hd is set only for Workspace accounts; personal Gmail has none.
  if (!payload.email_verified || !allowedDomain(payload.hd) || email.split('@')[1] !== String(payload.hd).toLowerCase()) {
    throw new HttpError(403, `Only @${config.domainPrefix}… Google Workspace accounts can sign in.`);
  }
  return { email, name: payload.name || nameFromEmail(email), picture: payload.picture || null };
}

// Creates the user on first sign-in. Emails in ADMIN_EMAILS are always admins.
export async function upsertUser({ email, name, picture }) {
  const role = config.adminEmails.includes(email) ? 'admin' : 'employee';
  const { rows } = await query(
    `INSERT INTO users (email, name, picture, role, last_active) VALUES ($1, $2, $3, $4, now())
     ON CONFLICT (email) DO UPDATE SET picture = COALESCE(EXCLUDED.picture, users.picture), last_active = now(),
       role = CASE WHEN EXCLUDED.role = 'admin' THEN 'admin' ELSE users.role END
     RETURNING *`,
    [email, name, picture, role],
  );
  return rows[0];
}

// ---- password sign-in (admins only) ----
const scryptAsync = promisify(scrypt);
export const MIN_PASSWORD = 10;
const MAX_FAILS = 5;
const LOCK_MINUTES = 15;

// Stored as "scrypt$<salt>$<hash>" (base64). Never the password itself.
export async function hashPassword(password) {
  const salt = randomBytes(16);
  const hash = await scryptAsync(String(password), salt, 64);
  return `scrypt$${salt.toString('base64')}$${hash.toString('base64')}`;
}

async function passwordMatches(password, stored) {
  const [kind, salt, hash] = String(stored || '').split('$');
  if (kind !== 'scrypt' || !salt || !hash) return false;
  const expected = Buffer.from(hash, 'base64');
  const got = await scryptAsync(String(password), Buffer.from(salt, 'base64'), expected.length);
  return timingSafeEqual(got, expected);
}

// Checks email + password. The same message is used for every failure, so the page never reveals
// which accounts exist or have a password. After 5 wrong tries the account is locked for 15 minutes.
export async function verifyPassword(email, password) {
  const fail = () => new HttpError(401, 'That email and password don’t match.');
  const { rows: [user] } = await query('SELECT * FROM users WHERE email = $1', [email]);
  if (!user || !user.password_hash || user.role !== 'admin') {
    await hashPassword('timing'); // takes as long as a real check
    throw fail();
  }
  if (user.password_locked_until && new Date(user.password_locked_until) > new Date()) {
    throw new HttpError(429, `Too many wrong passwords. Try again in ${LOCK_MINUTES} minutes, or sign in with an emailed code.`);
  }
  if (!(await passwordMatches(password, user.password_hash))) {
    const fails = (user.password_fails || 0) + 1;
    const locked = fails >= MAX_FAILS ? new Date(Date.now() + LOCK_MINUTES * 60e3) : null;
    await query('UPDATE users SET password_fails = $2, password_locked_until = $3 WHERE id = $1', [user.id, locked ? 0 : fails, locked]);
    if (locked) throw new HttpError(429, `Too many wrong passwords. Try again in ${LOCK_MINUTES} minutes, or sign in with an emailed code.`);
    throw fail();
  }
  const { rows: [fresh] } = await query(
    'UPDATE users SET password_fails = 0, password_locked_until = NULL, last_active = now() WHERE id = $1 RETURNING *', [user.id],
  );
  return fresh;
}

// An admin sets or changes their own password. Changing it needs the current one.
export async function setOwnPassword(user, current, next) {
  if (user.role !== 'admin') throw new HttpError(403, 'Only admins can sign in with a password.');
  if (String(next || '').length < MIN_PASSWORD) throw new HttpError(400, `Use at least ${MIN_PASSWORD} characters.`);
  if (String(next).length > 200) throw new HttpError(400, 'That password is too long.');
  if (user.password_hash && !(await passwordMatches(current, user.password_hash))) {
    throw new HttpError(400, 'Your current password isn’t right.');
  }
  await query('UPDATE users SET password_hash = $2, password_fails = 0, password_locked_until = NULL WHERE id = $1',
    [user.id, await hashPassword(next)]);
}

export function startSession(res, user) {
  const token = jwt.sign({ uid: user.id }, config.sessionSecret, { expiresIn: `${SESSION_DAYS}d` });
  res.cookie('sid', token, { httpOnly: true, secure: config.production, sameSite: 'lax', maxAge: SESSION_DAYS * 864e5, path: '/' });
}

export function endSession(res) {
  res.clearCookie('sid', { path: '/' });
}

// Attaches req.user when the session cookie is valid.
export async function loadUser(req, _res, next) {
  const token = req.cookies && req.cookies.sid;
  if (token) {
    try {
      const { uid } = jwt.verify(token, config.sessionSecret);
      const { rows } = await query('SELECT * FROM users WHERE id = $1', [uid]);
      req.user = rows[0] || null;
    } catch {
      req.user = null;
    }
  }
  next();
}

export function requireUser(req, _res, next) {
  if (!req.user) throw new HttpError(401, 'Please sign in.');
  next();
}

export function requireAdmin(req, _res, next) {
  if (!req.user) throw new HttpError(401, 'Please sign in.');
  if (req.user.role !== 'admin') throw new HttpError(403, 'Only portal admins can do that.');
  next();
}

// Requests that change data must carry this header. A plain cross-site form or link can't set it,
// which (with the SameSite cookie) blocks cross-site request forgery.
export function requirePortalHeader(req, _res, next) {
  if (['GET', 'HEAD', 'OPTIONS'].includes(req.method) || req.get('X-Portal') === '1') return next();
  throw new HttpError(403, 'Bad request.');
}
