import { randomUUID, timingSafeEqual } from 'node:crypto';
import express from 'express';
import {
  endSession, requireAdmin, requirePortalHeader, requireUser, setOwnPassword, startSession, upsertUser,
  verifyGoogleCredential, verifyPassword,
} from './auth.js';
import { festivals } from './festivals.js';
import { celebrationsFeed, loadPeople, runDailyWishes, sendTestMail, todayInTimezone } from './celebrations.js';
import { config } from './config.js';
import { content, loadContent } from './content.js';
import { query, tx } from './db.js';
import { companyEmail, rateLimit, sendLoginCode, verifyLoginCode } from './otp.js';
import * as storage from './storage.js';
import { COMPLETE_AT, HttpError, mergeRanges, nameFromEmail, str, watchedSecs } from './util.js';

export const api = express.Router();

// ---- shapes sent to the browser ----
// Admins also get each person's birthday (day + month only) and joining date, to keep them up to date.
const userOut = (u, admin = false) => ({
  id: String(u.id), name: u.name, email: u.email, dept: u.dept, role: u.role,
  ...(admin ? {
    birthday: u.birthday_month ? { m: u.birthday_month, d: u.birthday_day } : null,
    joined: u.joined_on || null,
    signedIn: !!u.last_active,
  } : {}),
});

// Every lecture column except the thumbnail itself (served separately, see /lectures/:id/thumb).
const LECTURE_COLS = `id, course_id, section, title, position, duration, duration_pending, youtube, video_key, file_name,
  created_at, thumb IS NOT NULL AS has_thumb`;

const lectureOut = (l) => ({
  id: l.id, section: l.section, title: l.title, duration: l.duration, durationPending: l.duration_pending,
  youtube: l.youtube, hasVideo: !!l.video_key, file: l.file_name, hasThumb: !!l.has_thumb,
  addedAt: new Date(l.created_at).getTime(),
});

// A course's length is the sum of its lectures.
const courseOut = (c, lectures = []) => {
  const ls = lectures.map(lectureOut);
  return {
    id: c.id, title: c.title, short: c.short, category: c.category, desc: c.description,
    required: c.required, theme: c.theme, lectures: ls, duration: ls.reduce((s, l) => s + l.duration, 0),
    uploadedAt: new Date(c.published_at).getTime(), uploadedBy: c.published_by ? String(c.published_by) : null,
  };
};

// Active lectures of one course (or of all courses when id is omitted), grouped by course, in order.
async function lecturesByCourse(id) {
  const { rows } = id
    ? await query(`SELECT ${LECTURE_COLS} FROM lectures WHERE removed_at IS NULL AND course_id = $1 ORDER BY position, created_at`, [id])
    : await query(`SELECT ${LECTURE_COLS} FROM lectures WHERE removed_at IS NULL ORDER BY position, created_at`);
  const out = {};
  rows.forEach((l) => { (out[l.course_id] = out[l.course_id] || []).push(l); });
  return out;
}

async function courseWithLectures(id) {
  const { rows: [c] } = await query('SELECT * FROM courses WHERE id = $1', [id]);
  return courseOut(c, (await lecturesByCourse(id))[id]);
}

// Keeps courses.duration equal to the sum of its active lectures.
async function refreshDuration(courseId) {
  const { rows } = await query('SELECT duration FROM lectures WHERE course_id = $1 AND removed_at IS NULL', [courseId]);
  await query('UPDATE courses SET duration = $2 WHERE id = $1', [courseId, rows.reduce((s, r) => s + r.duration, 0)]);
}

// How much of a course someone has watched, over all its active lectures.
async function courseSummary(userId, courseId) {
  const { rows } = await query(
    `SELECT l.id, l.duration, lp.watched FROM lectures l LEFT JOIN lecture_progress lp ON lp.lecture_id = l.id AND lp.user_id = $1
     WHERE l.course_id = $2 AND l.removed_at IS NULL`,
    [userId, courseId],
  );
  const total = rows.reduce((s, r) => s + r.duration, 0);
  const watched = rows.reduce((s, r) => s + Math.min(r.duration, Number(r.watched) || 0), 0);
  return { watched, pct: total ? Math.min(100, Math.round((watched / total) * 100)) : 0 };
}

async function activeLecture(id) {
  const { rows } = await query(
    `SELECT l.* FROM lectures l JOIN courses c ON c.id = l.course_id
     WHERE l.id = $1 AND l.removed_at IS NULL AND c.removed_at IS NULL`,
    [String(id)],
  );
  if (!rows[0]) throw new HttpError(404, 'That video no longer exists.');
  return rows[0];
}

// Checks the fields of a new lecture: a title, a length, and an uploaded file or a YouTube link.
async function lectureFields(m) {
  const title = str(m.title, 160);
  if (!title) throw new HttpError(400, 'Add a title for the video.');
  const duration = Math.round(Number(m.duration));
  if (!(duration >= 1 && duration < 86400)) throw new HttpError(400, 'Add the video length.');
  const youtube = /^[\w-]{11}$/.test(String(m.youtube || '')) ? String(m.youtube) : null;
  const videoKey = m.videoKey ? String(m.videoKey) : null;
  if (videoKey && (!storage.validKey(videoKey) || !(await storage.exists(videoKey)))) {
    throw new HttpError(400, 'The video upload did not finish. Please upload it again.');
  }
  if (!youtube && !videoKey) throw new HttpError(400, 'Add a video file or a YouTube link.');
  // A small JPEG, base64 without the data: prefix. Anything else is ignored.
  const thumb = typeof m.thumb === 'string' && m.thumb.length <= 300000 && /^[A-Za-z0-9+/]+={0,2}$/.test(m.thumb) ? m.thumb : null;
  return {
    title, duration, youtube, videoKey, thumb,
    section: str(m.section, 120) || 'Introduction',
    durationPending: m.durationPending === true && !!youtube,
    fileName: videoKey ? str(m.fileName, 200) : null,
  };
}

async function insertLecture(courseId, f) {
  const { rows: [{ n }] } = await query('SELECT COALESCE(MAX(position), -1) + 1 AS n FROM lectures WHERE course_id = $1', [courseId]);
  const id = `v${randomUUID().replace(/-/g, '').slice(0, 12)}`;
  await query(
    `INSERT INTO lectures (id, course_id, section, title, position, duration, duration_pending, youtube, video_key, file_name, thumb)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)`,
    [id, courseId, f.section, f.title, Number(n), f.duration, f.durationPending, f.youtube, f.videoKey, f.fileName, f.thumb],
  );
  await refreshDuration(courseId);
  return id;
}

const asJson = (v) => (typeof v === 'string' ? JSON.parse(v) : v);

// Once an employee has filled in their details (department, birthday, and a joining date or the choice to
// skip it), they can no longer change them; only an admin can. Admins can always edit their own.
const profileLocked = (u) => u.role !== 'admin' && !!u.dept && !!u.birthday_month && (!!u.joined_on || !!u.joined_skipped);

async function activeCourse(id) {
  const { rows } = await query('SELECT * FROM courses WHERE id = $1 AND removed_at IS NULL', [String(id)]);
  if (!rows[0]) throw new HttpError(404, 'That course no longer exists.');
  return rows[0];
}

async function logEvent(userId, courseId, type) {
  await query('INSERT INTO events (user_id, course_id, type) VALUES ($1, $2, $3)', [userId, courseId, type]);
}

// ---- daily birthday, anniversary & festival job (Cloud Scheduler) ----
// Registered before the X-Portal check: the scheduler authenticates with the shared secret instead.
api.post('/cron/daily-wishes', async (req, res) => {
  const given = Buffer.from(String(req.get('X-Cron-Secret') || ''));
  const expected = Buffer.from(config.cronSecret);
  if (!config.cronSecret || given.length !== expected.length || !timingSafeEqual(given, expected)) {
    throw new HttpError(403, 'Forbidden.');
  }
  // ?only=festivals is the midnight run; birthdays and anniversaries wait for the 8 AM one.
  res.json(await runDailyWishes({ festivalsOnly: req.query.only === 'festivals' }));
});

api.use(requirePortalHeader);
api.use(express.json({ limit: '1mb' }));

// ---- sign-in ----
// For Render's health check: the server is up and can reach the database.
api.get('/health', async (_req, res) => {
  await query('SELECT 1');
  res.json({ ok: true });
});

api.get('/config', (_req, res) => {
  res.json({ domain: config.domain, domainPrefix: config.domainPrefix, googleClientId: config.googleClientId, otpLogin: config.otpLogin });
});

api.post('/auth/google', async (req, res) => {
  if (!config.googleClientId) throw new HttpError(503, 'Google sign-in is not set up yet (GOOGLE_CLIENT_ID).');
  const user = await upsertUser(await verifyGoogleCredential(req.body && req.body.credential));
  startSession(res, user);
  res.json({ ok: true });
});

// Email sign-in, step 1: send a 6-digit code to the work address.
api.post('/auth/otp/request', rateLimit(10, 10 * 60e3), async (req, res) => {
  if (!config.otpLogin) throw new HttpError(404, 'Not found.');
  const email = companyEmail(req.body && req.body.email);
  res.json({ ok: true, ...(await sendLoginCode(email)) });
});

// Step 2: check the code and start the session.
api.post('/auth/otp/verify', rateLimit(30, 10 * 60e3), async (req, res) => {
  if (!config.otpLogin) throw new HttpError(404, 'Not found.');
  const email = companyEmail(req.body && req.body.email);
  await verifyLoginCode(email, req.body && req.body.code);
  const user = await upsertUser({ email, name: nameFromEmail(email), picture: null });
  startSession(res, user);
  res.json({ ok: true });
});

// Password sign-in, for admin accounts that have set a password on My profile.
api.post('/auth/password', rateLimit(10, 10 * 60e3), async (req, res) => {
  const email = companyEmail(req.body && req.body.email);
  const user = await verifyPassword(email, String((req.body && req.body.password) || ''));
  startSession(res, user);
  res.json({ ok: true });
});

// An admin sets or changes their own sign-in password.
api.put('/me/password', requireAdmin, async (req, res) => {
  const b = req.body || {};
  await setOwnPassword(req.user, b.current, b.password);
  res.json({ ok: true });
});

api.post('/auth/logout', (_req, res) => {
  endSession(res);
  res.json({ ok: true });
});

// ---- everything the app needs on load ----
// Admins get everyone's progress and the activity feed; employees only their own progress.
api.get('/bootstrap', requireUser, async (req, res) => {
  const me = req.user;
  const admin = me.role === 'admin';
  if (!me.last_active || Date.now() - new Date(me.last_active).getTime() > 3600e3) {
    await query('UPDATE users SET last_active = now() WHERE id = $1', [me.id]);
  }
  const activeLp = `FROM lecture_progress lp JOIN lectures l ON l.id = lp.lecture_id JOIN courses c ON c.id = l.course_id
    WHERE l.removed_at IS NULL AND c.removed_at IS NULL`;
  const [users, courses, lectures, watchedRows, mine, doneRows, events, people, site] = await Promise.all([
    query('SELECT id, name, email, dept, role, birthday_month, birthday_day, joined_on, last_active FROM users ORDER BY name'),
    query('SELECT * FROM courses WHERE removed_at IS NULL ORDER BY published_at'),
    lecturesByCourse(),
    // Seconds watched per person and lecture: everyone's for admins, only your own otherwise.
    admin
      ? query(`SELECT lp.user_id, l.course_id, l.duration, lp.watched, lp.last_at ${activeLp}`)
      : query(`SELECT lp.user_id, l.course_id, l.duration, lp.watched, lp.last_at ${activeLp} AND lp.user_id = $1`, [me.id]),
    // Your own watched parts of each lecture, to resume and to draw the progress bar.
    query(`SELECT lp.lecture_id, l.course_id, lp.ranges, lp.pos, lp.last_at ${activeLp} AND lp.user_id = $1`, [me.id]),
    admin
      ? query('SELECT p.user_id, p.course_id, p.done FROM progress p JOIN courses c ON c.id = p.course_id WHERE c.removed_at IS NULL')
      : query('SELECT p.user_id, p.course_id, p.done FROM progress p JOIN courses c ON c.id = p.course_id WHERE c.removed_at IS NULL AND p.user_id = $1', [me.id]),
    admin
      ? query(`SELECT e.user_id, e.course_id, e.type, e.at FROM events e JOIN courses c ON c.id = e.course_id
               WHERE c.removed_at IS NULL ORDER BY e.at DESC LIMIT 60`)
      : { rows: [] },
    loadPeople(),
    loadContent(),
  ]);

  // progress[user][course] = { watched (seconds), last, done }, plus lectures (your own only).
  const progressOut = {};
  const entry = (uid, cid) => {
    progressOut[uid] = progressOut[uid] || {};
    return (progressOut[uid][cid] = progressOut[uid][cid] || { watched: 0, last: 0, done: false });
  };
  watchedRows.rows.forEach((r) => {
    const p = entry(String(r.user_id), r.course_id);
    p.watched += Math.min(r.duration, Number(r.watched) || 0);
    p.last = Math.max(p.last, new Date(r.last_at).getTime());
  });
  doneRows.rows.forEach((r) => { if (r.done) entry(String(r.user_id), r.course_id).done = true; });
  mine.rows.forEach((r) => {
    const p = entry(String(me.id), r.course_id);
    p.lectures = p.lectures || {};
    p.lectures[r.lecture_id] = { ranges: asJson(r.ranges), pos: r.pos, last: new Date(r.last_at).getTime() };
  });

  res.json({
    me: String(me.id),
    profile: {
      name: me.name, dept: me.dept,
      birthday: me.birthday_month ? { m: me.birthday_month, d: me.birthday_day } : null,
      joined: me.joined_on || null,
      joinedSkipped: !!me.joined_skipped,
      optOut: me.celebrate_opt_out,
      locked: profileLocked(me),
      hasPassword: admin && !!me.password_hash,
    },
    users: users.rows.map((u) => userOut(u, admin)),
    courses: courses.rows.map((c) => courseOut(c, lectures[c.id])),
    progress: progressOut,
    events: events.rows.map((e) => ({ user: String(e.user_id), course: e.course_id, type: e.type, at: new Date(e.at).getTime() })),
    celebrations: celebrationsFeed(people),
    testEmailRecipients: admin ? config.testEmailRecipients : [],
    festivals: admin ? festivals.map((f) => ({ id: f.id, name: f.name })) : [],
    // Festivals on the dashboard calendar (year is set only for one-year festivals).
    calendarFestivals: festivals.map((f) => ({ name: f.name, month: f.month, day: f.day, year: f.year || null })),
    content: site,
  });
});

// ---- watch progress ----
// The browser sends the parts of each video it has watched; they are merged with what is already saved,
// so watching on two devices never loses progress. The % is worked out here, not trusted from the browser.
api.post('/progress', requireUser, async (req, res) => {
  const me = req.user;
  const entries = Array.isArray(req.body && req.body.entries) ? req.body.entries.slice(0, 20) : [];
  const out = {};
  const courses = {};
  for (const e of entries) {
    if (!e || typeof e.lecture !== 'string' || !Array.isArray(e.ranges)) continue;
    const lec = await activeLecture(e.lecture).catch(() => null);
    if (!lec) continue;
    const incoming = e.ranges.slice(0, 500)
      .filter((r) => Array.isArray(r) && r.length === 2 && Number.isFinite(r[0]) && Number.isFinite(r[1]) && r[0] >= 0 && r[1] >= r[0] && r[1] < 86400);
    const { rows: [prevLp] } = await query('SELECT ranges FROM lecture_progress WHERE user_id = $1 AND lecture_id = $2', [me.id, lec.id]);
    const ranges = mergeRanges([...(prevLp ? asJson(prevLp.ranges) : []), ...incoming]);
    const watched = Math.min(lec.duration, watchedSecs(ranges.map(([a, b]) => [Math.min(a, lec.duration), Math.min(b, lec.duration)])));
    const pos = Math.max(0, Number(e.pos) || 0);
    await query(
      `INSERT INTO lecture_progress (user_id, lecture_id, ranges, pos, watched, last_at) VALUES ($1, $2, $3, $4, $5, now())
       ON CONFLICT (user_id, lecture_id) DO UPDATE SET ranges = EXCLUDED.ranges, pos = EXCLUDED.pos, watched = EXCLUDED.watched, last_at = now()`,
      [me.id, lec.id, JSON.stringify(ranges), pos, watched],
    );

    // The course summary row: share of the whole course watched, and whether it is completed.
    const cid = lec.course_id;
    const sum = await courseSummary(me.id, cid);
    const { rows: [prev] } = await query('SELECT done FROM progress WHERE user_id = $1 AND course_id = $2', [me.id, cid]);
    const done = (prev && prev.done) || sum.pct >= COMPLETE_AT;
    await query(
      `INSERT INTO progress (user_id, course_id, pct, done, last_at) VALUES ($1, $2, $3, $4, now())
       ON CONFLICT (user_id, course_id) DO UPDATE SET pct = EXCLUDED.pct, done = EXCLUDED.done, last_at = now()`,
      [me.id, cid, sum.pct, done],
    );
    if (!prev) await logEvent(me.id, cid, 'started');
    if (done && !(prev && prev.done)) await logEvent(me.id, cid, 'completed');
    else if (e.leaving) {
      // One "watched part of" line per person and course: replace the older one.
      await query("DELETE FROM events WHERE user_id = $1 AND course_id = $2 AND type = 'watched'", [me.id, cid]);
      await logEvent(me.id, cid, 'watched');
    }
    out[lec.id] = { ranges, pos, last: Date.now() };
    courses[cid] = { watched: sum.watched, done };
  }
  res.json({ lectures: out, courses });
});

// ---- profile: name, department, birthday, joining date ----
// Checks the fields of a profile form (used by employees for themselves and by admins for anyone).
function profileFields(p) {
  const name = str(p.name, 80);
  if (!name) throw new HttpError(400, 'Add a name.');
  let bm = null, bd = null;
  if (p.birthday) {
    bm = Number(p.birthday.m);
    bd = Number(p.birthday.d);
    const check = new Date(Date.UTC(2000, bm - 1, bd));
    if (!(bm >= 1 && bm <= 12 && bd >= 1) || check.getUTCMonth() !== bm - 1) throw new HttpError(400, 'That birthday is not a real date.');
  }
  let joined = null;
  if (p.joined) {
    const m = String(p.joined).match(/^(\d{4})-(\d{2})-(\d{2})$/);
    const d = m && new Date(Date.UTC(+m[1], +m[2] - 1, +m[3]));
    if (!d || d.getUTCMonth() !== +m[2] - 1 || +m[1] < 1950 || d > todayInTimezone()) {
      throw new HttpError(400, 'Enter a joining date that isn’t in the future.');
    }
    joined = m[0];
  }
  return { name, dept: str(p.dept, 80), bm, bd, joined };
}

api.put('/profile', requireUser, async (req, res) => {
  if (profileLocked(req.user)) {
    throw new HttpError(403, 'Your details are already saved. Ask an admin if something needs to change.');
  }
  const p = req.body || {};
  const f = profileFields(p);
  await query(
    `UPDATE users SET name = $2, dept = $3, birthday_month = $4, birthday_day = $5, joined_on = $6, celebrate_opt_out = $7,
       joined_skipped = $8
     WHERE id = $1`,
    // Skipping only counts while no joining date is given.
    [req.user.id, f.name, f.dept, f.bm, f.bd, f.joined, p.optOut === true, !f.joined && p.joinedSkipped === true],
  );
  res.json({ ok: true });
});

// ---- lectures (the videos of a course) ----
api.get('/lectures/:id/video', requireUser, async (req, res) => {
  const lec = await activeLecture(req.params.id);
  if (!lec.video_key) throw new HttpError(404, 'This video has no uploaded file.');
  res.json({ url: await storage.playUrl(lec.video_key) });
});

// The thumbnail saved at upload. A lecture's thumbnail never changes, so browsers may keep it.
api.get('/lectures/:id/thumb', requireUser, async (req, res) => {
  const { rows: [l] } = await query('SELECT thumb FROM lectures WHERE id = $1', [String(req.params.id)]);
  if (!l || !l.thumb) throw new HttpError(404, 'No thumbnail.');
  res.set('Cache-Control', 'private, max-age=31536000, immutable');
  res.type('jpeg').send(Buffer.from(l.thumb, 'base64'));
});

// YouTube lectures are added with a placeholder length; the first player to load reports the real one.
api.post('/lectures/:id/duration', requireUser, async (req, res) => {
  const lec = await activeLecture(req.params.id);
  const secs = Math.round(Number(req.body && req.body.secs));
  if (!lec.duration_pending || !(secs >= 1 && secs < 86400)) return res.json({ ok: false });
  await query('UPDATE lectures SET duration = $2, duration_pending = FALSE WHERE id = $1 AND duration_pending', [lec.id, secs]);
  await refreshDuration(lec.course_id);
  res.json({ ok: true });
});

// An admin adds a video to a course, in an existing or a new section. Everyone sees it on their next refresh.
api.post('/courses/:id/lectures', requireAdmin, async (req, res) => {
  const course = await activeCourse(req.params.id);
  const f = await lectureFields(req.body || {});
  await insertLecture(course.id, f);
  await logEvent(req.user.id, course.id, 'added');
  res.json({ course: await courseWithLectures(course.id) });
});

api.delete('/lectures/:id', requireAdmin, async (req, res) => {
  const lec = await activeLecture(req.params.id);
  const { rows: [{ n }] } = await query('SELECT COUNT(*)::int AS n FROM lectures WHERE course_id = $1 AND removed_at IS NULL', [lec.course_id]);
  if (Number(n) <= 1) throw new HttpError(400, 'A course needs at least one video. Remove the whole course instead.');
  await query('UPDATE lectures SET removed_at = now() WHERE id = $1', [lec.id]);
  if (lec.video_key) await storage.remove(lec.video_key);
  await refreshDuration(lec.course_id);
  res.json({ course: await courseWithLectures(lec.course_id) });
});

// ---- courses ----

// Step 1 of an upload: a signed URL the browser PUTs the video file to directly.
api.post('/uploads', requireAdmin, async (req, res) => {
  const { fileName, size, contentType } = req.body || {};
  if (!/^video\/[\w.+-]+$/.test(String(contentType))) throw new HttpError(400, 'Choose a video file (MP4, WebM or MOV).');
  if (!(Number(size) > 0 && Number(size) <= 5 * 1024 ** 3)) throw new HttpError(400, 'Video files must be smaller than 5 GB.');
  const safe = str(fileName, 200).replace(/[^\w.-]+/g, '-').slice(-100).replace(/^[-.]+|-+$/g, '') || 'video.mp4';
  const key = `videos/${randomUUID()}/${safe}`;
  res.json({ key, ...(await storage.uploadTarget(key, contentType)) });
});

// Step 2: publish the course with its first video, once the file is uploaded (or with a YouTube link).
// More videos are added later with POST /courses/:id/lectures.
api.post('/courses', requireAdmin, async (req, res) => {
  const m = req.body || {};
  const title = str(m.title, 120);
  if (!title) throw new HttpError(400, 'Add a course title.');
  const f = await lectureFields(m.lecture || {});
  const { rows: [{ n }] } = await query('SELECT COUNT(*)::int AS n FROM courses');
  const id = `c${randomUUID().replace(/-/g, '').slice(0, 10)}`;
  await query(
    `INSERT INTO courses (id, title, short, category, description, duration, required, theme, published_by)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)`,
    [id, title, str(m.short, 40) || title.slice(0, 18), str(m.category, 40) || 'General', str(m.desc, 1000), f.duration,
      m.required === true, Number(n) % 8, req.user.id],
  );
  await insertLecture(id, f);
  await logEvent(req.user.id, id, 'published');
  res.json({ course: await courseWithLectures(id) });
});

api.patch('/courses/:id', requireAdmin, async (req, res) => {
  const course = await activeCourse(req.params.id);
  await query('UPDATE courses SET required = $2 WHERE id = $1', [course.id, req.body && req.body.required === true]);
  res.json({ ok: true });
});

api.delete('/courses/:id', requireAdmin, async (req, res) => {
  const course = await activeCourse(req.params.id);
  await query('UPDATE courses SET removed_at = now() WHERE id = $1', [course.id]);
  const { rows: files } = await query('SELECT video_key FROM lectures WHERE course_id = $1 AND video_key IS NOT NULL', [course.id]);
  for (const f of files) await storage.remove(f.video_key);
  res.json({ ok: true });
});

// ---- people (admins) ----
// Registers an employee before their first sign-in, with their details. Signing in later keeps these details.
api.post('/users', requireAdmin, async (req, res) => {
  const p = req.body || {};
  const email = companyEmail(p.email);
  const f = profileFields(p);
  const role = config.adminEmails.includes(email) ? 'admin' : 'employee';
  const { rows: [user] } = await query(
    `INSERT INTO users (email, name, dept, role, birthday_month, birthday_day, joined_on) VALUES ($1, $2, $3, $4, $5, $6, $7)
     ON CONFLICT (email) DO NOTHING RETURNING *`,
    [email, f.name, f.dept, role, f.bm, f.bd, f.joined],
  );
  if (!user) throw new HttpError(409, `${email} is already registered. Find them in the list to edit their details.`);
  res.json({ user: userOut(user, true) });
});

// An admin updates someone's name, department, birthday and joining date.
api.put('/users/:id/profile', requireAdmin, async (req, res) => {
  const f = profileFields(req.body || {});
  const { rows: [user] } = await query(
    `UPDATE users SET name = $2, dept = $3, birthday_month = $4, birthday_day = $5, joined_on = $6 WHERE id = $1 RETURNING *`,
    [Number(req.params.id) || 0, f.name, f.dept, f.bm, f.bd, f.joined],
  );
  if (!user) throw new HttpError(404, 'That person was not found.');
  res.json({ user: userOut(user, true) });
});

api.patch('/users/:id', requireAdmin, async (req, res) => {
  const role = req.body && req.body.role;
  if (!['admin', 'employee'].includes(role)) throw new HttpError(400, 'Unknown role.');
  const { rows: [user] } = await query('SELECT * FROM users WHERE id = $1', [Number(req.params.id) || 0]);
  if (!user) throw new HttpError(404, 'That person was not found.');
  if (user.id === req.user.id && role !== 'admin') throw new HttpError(400, 'You can’t remove your own admin access.');
  if (role !== 'admin' && config.adminEmails.includes(user.email)) {
    throw new HttpError(400, `${user.email} is listed in ADMIN_EMAILS, so they stay an admin.`);
  }
  await query('UPDATE users SET role = $2 WHERE id = $1', [user.id, role]);
  res.json({ ok: true });
});

// An admin removes someone: their profile, watch progress and activity are deleted (progress and events
// cascade). Courses they published stay. Their session stops working at once. Anyone with a company email
// can still sign in again later, which starts a fresh, empty profile.
api.delete('/users/:id', requireAdmin, async (req, res) => {
  const { rows: [user] } = await query('SELECT * FROM users WHERE id = $1', [Number(req.params.id) || 0]);
  if (!user) throw new HttpError(404, 'That person was not found.');
  if (user.id === req.user.id) throw new HttpError(400, 'You can’t remove yourself.');
  if (config.adminEmails.includes(user.email)) {
    throw new HttpError(400, `${user.email} is listed in ADMIN_EMAILS, so they can’t be removed here.`);
  }
  await tx(async (db) => {
    await db.query('UPDATE courses SET published_by = NULL WHERE published_by = $1', [user.id]);
    await db.query('DELETE FROM login_codes WHERE email = $1', [user.email]);
    await db.query('DELETE FROM users WHERE id = $1', [user.id]);
  });
  res.json({ ok: true });
});

// ---- celebrations ----
api.post('/celebrations/test', requireAdmin, async (req, res) => {
  res.json(await sendTestMail(req.body && req.body.email, req.body && req.body.festival));
});

// ---- local video files (development only; production uses Cloud Storage) ----
api.put('/local-files/:key', requireAdmin, async (req, res) => {
  await storage.saveLocal(req.params.key, req);
  res.json({ ok: true });
});

api.get('/local-files/:key', requireUser, (req, res) => {
  storage.sendLocal(req.params.key, res);
});

// ---- announcements, HR policies, holidays, page content ----
api.use(requireUser, content);

api.use((_req, _res) => {
  throw new HttpError(404, 'Not found.');
});
