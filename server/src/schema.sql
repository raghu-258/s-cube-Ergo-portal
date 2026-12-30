-- Applied on every start; every statement is safe to run again.

CREATE TABLE IF NOT EXISTS users (
  id SERIAL PRIMARY KEY,
  email TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  dept TEXT NOT NULL DEFAULT '',
  role TEXT NOT NULL DEFAULT 'employee',
  picture TEXT,
  birthday_month SMALLINT,
  birthday_day SMALLINT,
  joined_on TEXT,
  celebrate_opt_out BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  last_active TIMESTAMPTZ
);

CREATE TABLE IF NOT EXISTS courses (
  id TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  short TEXT NOT NULL,
  category TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  duration INTEGER NOT NULL,
  duration_pending BOOLEAN NOT NULL DEFAULT FALSE,
  required BOOLEAN NOT NULL DEFAULT FALSE,
  theme SMALLINT NOT NULL DEFAULT 0,
  youtube TEXT,
  video_label TEXT,
  video_key TEXT,
  file_name TEXT,
  chapters JSONB NOT NULL DEFAULT '[]',
  published_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  published_by INTEGER REFERENCES users(id),
  removed_at TIMESTAMPTZ
);

CREATE TABLE IF NOT EXISTS progress (
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  course_id TEXT NOT NULL REFERENCES courses(id) ON DELETE CASCADE,
  ranges JSONB NOT NULL DEFAULT '[]',
  pos REAL NOT NULL DEFAULT 0,
  pct SMALLINT NOT NULL DEFAULT 0,
  done BOOLEAN NOT NULL DEFAULT FALSE,
  last_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, course_id)
);

CREATE TABLE IF NOT EXISTS events (
  id SERIAL PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  course_id TEXT NOT NULL REFERENCES courses(id) ON DELETE CASCADE,
  type TEXT NOT NULL,
  at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS events_at_idx ON events (at);

-- Email sign-in codes. Only a keyed hash of each code is stored.
CREATE TABLE IF NOT EXISTS login_codes (
  id SERIAL PRIMARY KEY,
  email TEXT NOT NULL,
  code_hash TEXT NOT NULL,
  attempts INTEGER NOT NULL DEFAULT 0,
  used BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  expires_at TIMESTAMPTZ NOT NULL
);

CREATE INDEX IF NOT EXISTS login_codes_email_idx ON login_codes (email);

-- Set when someone chooses not to share their joining date (they aren't asked for it again).
ALTER TABLE users ADD COLUMN IF NOT EXISTS joined_skipped BOOLEAN NOT NULL DEFAULT FALSE;

-- A course is made of videos ("lectures") grouped into sections. Admins can add lectures at any time.
-- thumb: a small JPEG (base64) taken from the video in the browser while uploading.
CREATE TABLE IF NOT EXISTS lectures (
  id TEXT PRIMARY KEY,
  course_id TEXT NOT NULL REFERENCES courses(id) ON DELETE CASCADE,
  section TEXT NOT NULL DEFAULT '',
  title TEXT NOT NULL,
  position INTEGER NOT NULL DEFAULT 0,
  duration INTEGER NOT NULL,
  duration_pending BOOLEAN NOT NULL DEFAULT FALSE,
  youtube TEXT,
  video_key TEXT,
  file_name TEXT,
  thumb TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  removed_at TIMESTAMPTZ
);

CREATE INDEX IF NOT EXISTS lectures_course_idx ON lectures (course_id);

-- Watch progress per person and lecture. watched = seconds actually watched (capped at the lecture length).
-- The progress table above keeps one summary row per person and course (pct, done) for reports and events.
CREATE TABLE IF NOT EXISTS lecture_progress (
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  lecture_id TEXT NOT NULL REFERENCES lectures(id) ON DELETE CASCADE,
  ranges JSONB NOT NULL DEFAULT '[]',
  pos REAL NOT NULL DEFAULT 0,
  watched REAL NOT NULL DEFAULT 0,
  last_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, lecture_id)
);

-- Optional password sign-in (admins only). Only a salted scrypt hash is stored.
ALTER TABLE users ADD COLUMN IF NOT EXISTS password_hash TEXT;
ALTER TABLE users ADD COLUMN IF NOT EXISTS password_fails INTEGER NOT NULL DEFAULT 0;
ALTER TABLE users ADD COLUMN IF NOT EXISTS password_locked_until TIMESTAMPTZ;

-- Dashboard announcements, posted by admins. pinned ones stay at the top.
CREATE TABLE IF NOT EXISTS announcements (
  id SERIAL PRIMARY KEY,
  title TEXT NOT NULL,
  body TEXT NOT NULL DEFAULT '',
  pinned BOOLEAN NOT NULL DEFAULT FALSE,
  created_by INTEGER,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  removed_at TIMESTAMPTZ
);

-- HR policies: a summary and/or full text, plus an optional link to the document (e.g. Google Drive).
CREATE TABLE IF NOT EXISTS policies (
  id SERIAL PRIMARY KEY,
  title TEXT NOT NULL,
  category TEXT NOT NULL DEFAULT 'General',
  summary TEXT NOT NULL DEFAULT '',
  body TEXT NOT NULL DEFAULT '',
  link TEXT,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  removed_at TIMESTAMPTZ
);

-- Presentation slides for a policy (JPEG, base64), made from a PowerPoint or PDF file in the admin's browser.
-- policy_id is empty between uploading a slide and saving the policy; slides never saved are cleared later.
CREATE TABLE IF NOT EXISTS policy_slides (
  id SERIAL PRIMARY KEY,
  policy_id INTEGER REFERENCES policies(id) ON DELETE CASCADE,
  position INTEGER NOT NULL DEFAULT 0,
  data TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS policy_slides_policy_idx ON policy_slides (policy_id);

-- Company holidays. day is YYYY-MM-DD; location is one of HOLIDAY_LOCATIONS (content.js), or 'All' for every office.
CREATE TABLE IF NOT EXISTS holidays (
  id SERIAL PRIMARY KEY,
  day TEXT NOT NULL,
  name TEXT NOT NULL,
  location TEXT NOT NULL DEFAULT 'All',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS holidays_day_idx ON holidays (day);

-- Editable page content (leadership message, About S Cube, locations, quick links), stored as JSON text.
CREATE TABLE IF NOT EXISTS site_content (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Photos admins upload for locations (JPEG, base64). Removed when no location uses them.
CREATE TABLE IF NOT EXISTS site_images (
  id SERIAL PRIMARY KEY,
  data TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- One row per wish sent, so the daily job never emails the same celebration twice.
CREATE TABLE IF NOT EXISTS celebration_sends (
  day TEXT NOT NULL,
  key TEXT NOT NULL,
  sent_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (day, key)
);
