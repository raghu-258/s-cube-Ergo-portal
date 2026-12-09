import { readFile } from 'node:fs/promises';
import pg from 'pg';
import { config } from './config.js';
import { mergeRanges, watchedSecs } from './util.js';

let pool;

export async function initDb() {
  if (config.databaseUrl === 'memory') {
    const { newDb } = await import('pg-mem');
    const mem = newDb();
    const adapter = mem.adapters.createPg();
    pool = new adapter.Pool();
    console.log('Using an in-memory database (local development). Data is lost when the server stops.');
  } else {
    pool = new pg.Pool({ connectionString: config.databaseUrl, max: 5 });
    pool.on('error', (e) => console.error('Database connection error:', e.message));
    try {
      const { rows: [r] } = await pool.query('SELECT current_database() AS db, version() AS v');
      console.log(`Connected to PostgreSQL database "${r.db}" on ${new URL(config.databaseUrl).hostname} (${r.v.split(',')[0]})`);
    } catch (e) {
      throw new Error(`Could not connect to the database in DATABASE_URL: ${e.message}. Check the connection string in server/.env.`);
    }
  }
  const schema = await readFile(new URL('./schema.sql', import.meta.url), 'utf8');
  for (const statement of schema.split(/;\s*$/m).map((s) => s.replace(/^\s*--.*$/gm, '').trim()).filter(Boolean)) {
    await pool.query(statement);
  }
  await moveToLectures();
}

// Courses used to be a single video. Each such course gets one lecture holding that video, and the
// progress people made on it is copied over. Safe to run on every start: merging watched parts twice
// changes nothing, and the old progress ranges are never written by the current code.
export async function moveToLectures() {
  const { rows: courses } = await pool.query('SELECT * FROM courses');
  const { rows: have } = await pool.query('SELECT DISTINCT course_id FROM lectures');
  const done = new Set(have.map((r) => r.course_id));
  for (const c of courses.filter((x) => !done.has(x.id))) {
    await pool.query(
      `INSERT INTO lectures (id, course_id, section, title, position, duration, duration_pending, youtube, video_key, file_name, created_at)
       VALUES ($1, $2, 'Introduction', $3, 0, $4, $5, $6, $7, $8, $9) ON CONFLICT (id) DO NOTHING`,
      [`l${c.id}`, c.id, c.title, c.duration, c.duration_pending, c.youtube, c.video_key, c.file_name, c.published_at],
    );
  }
  const { rows: old } = await pool.query(
    `SELECT p.user_id, p.ranges, p.pos, p.last_at, l.id AS lecture_id, l.duration FROM progress p
     JOIN lectures l ON l.id = 'l' || p.course_id`,
  );
  for (const p of old) {
    const ranges = typeof p.ranges === 'string' ? JSON.parse(p.ranges) : p.ranges;
    if (!ranges.length) continue;
    const { rows: [cur] } = await pool.query('SELECT ranges FROM lecture_progress WHERE user_id = $1 AND lecture_id = $2', [p.user_id, p.lecture_id]);
    const before = cur ? (typeof cur.ranges === 'string' ? JSON.parse(cur.ranges) : cur.ranges) : [];
    const merged = mergeRanges([...before, ...ranges]);
    if (cur && JSON.stringify(merged) === JSON.stringify(before)) continue;
    const watched = Math.min(p.duration, watchedSecs(merged.map(([a, b]) => [Math.min(a, p.duration), Math.min(b, p.duration)])));
    await pool.query(
      `INSERT INTO lecture_progress (user_id, lecture_id, ranges, pos, watched, last_at) VALUES ($1, $2, $3, $4, $5, $6)
       ON CONFLICT (user_id, lecture_id) DO UPDATE SET ranges = EXCLUDED.ranges, watched = EXCLUDED.watched`,
      [p.user_id, p.lecture_id, JSON.stringify(merged), p.pos, watched, p.last_at],
    );
  }
}

export const query = (text, params) => pool.query(text, params);

// Runs fn(client) inside a transaction.
export async function tx(fn) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const result = await fn(client);
    await client.query('COMMIT');
    return result;
  } catch (e) {
    await client.query('ROLLBACK').catch(() => {});
    throw e;
  } finally {
    client.release();
  }
}
