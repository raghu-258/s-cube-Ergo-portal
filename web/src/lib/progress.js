import { COMPLETE_AT, byNewest } from './format.js';

export const watchedSecs = (ranges) => ranges.reduce((s, [a, b]) => s + (b - a), 0);

// Returns a new list with [a, b] added and overlapping parts merged.
export function addRange(ranges, a, b) {
  const out = [];
  [...ranges, [a, b]].sort((x, y) => x[0] - y[0]).forEach(([s, e]) => {
    const l = out[out.length - 1];
    if (l && s <= l[1] + 0.3) l[1] = Math.max(l[1], e);
    else out.push([s, e]);
  });
  return out.map(([s, e]) => [Math.round(s * 10) / 10, Math.round(e * 10) / 10]);
}

// Seconds of one lecture watched, from its watched parts (anything past the end doesn't count).
export function lectureWatched(ranges, lecture) {
  return Math.min(lecture.duration, watchedSecs(ranges.map(([a, b]) => [Math.min(a, lecture.duration), Math.min(b, lecture.duration)])));
}

export const pctOfLecture = (ranges, lecture) => (lecture.duration ? Math.min(100, Math.round((lectureWatched(ranges, lecture) / lecture.duration) * 100)) : 0);

// Your own saved progress on one lecture, or null.
export function myLecture(progress, uid, course, lecture) {
  const p = progress[uid] && progress[uid][course.id];
  return (p && p.lectures && p.lectures[lecture.id]) || null;
}

// Seconds of a course watched, over all its lectures.
export function courseWatched(progress, uid, c) {
  const p = progress[uid] && progress[uid][c.id];
  return p ? Math.min(c.duration, p.watched || 0) : 0;
}

export function pctOf(progress, uid, c) {
  return c.duration ? Math.min(100, Math.round((courseWatched(progress, uid, c) / c.duration) * 100)) : 0;
}

export function userStats(progress, courses, uid) {
  let total = 0, watched = 0, done = 0, inProgress = 0, last = 0;
  courses.forEach((c) => {
    total += c.duration;
    const p = progress[uid] && progress[uid][c.id];
    if (p) { watched += courseWatched(progress, uid, c); last = Math.max(last, p.last || 0); }
    const pct = pctOf(progress, uid, c);
    if (pct >= COMPLETE_AT) done++; else if (pct > 0) inProgress++;
  });
  return { pct: total ? Math.round((watched / total) * 100) : 0, watched, done, inProgress, last, total };
}

export function courseStats(progress, users, c) {
  const ps = users.map((u) => pctOf(progress, u.id, c));
  return {
    avg: ps.length ? Math.round(ps.reduce((a, b) => a + b, 0) / ps.length) : 0,
    done: ps.filter((p) => p >= COMPLETE_AT).length,
    started: ps.filter((p) => p > 0).length,
  };
}

// The course to resume, or the next one to start (required and newest first).
export function continueCourse(progress, courses, uid) {
  const withP = courses.map((c) => ({ c, p: pctOf(progress, uid, c), last: (progress[uid] && progress[uid][c.id] && progress[uid][c.id].last) || 0 }));
  const inProg = withP.filter((x) => x.p > 0 && x.p < COMPLETE_AT).sort((a, b) => b.last - a.last);
  if (inProg.length) return inProg[0];
  const fresh = withP.filter((x) => x.p === 0).sort((a, b) => (b.c.required - a.c.required) || byNewest(a.c, b.c));
  return fresh[0] || null;
}

// Lectures grouped into sections, in course order. Sections appear in the order of their first lecture.
export function sectionsOf(course) {
  const out = [];
  const byName = new Map();
  course.lectures.forEach((l) => {
    const name = l.section || 'Videos';
    if (!byName.has(name)) { const s = { name, lectures: [] }; byName.set(name, s); out.push(s); }
    byName.get(name).lectures.push(l);
  });
  let n = 0;
  return out.map((s) => ({
    ...s,
    lectures: s.lectures.map((l) => ({ ...l, n: ++n })),
    duration: s.lectures.reduce((a, l) => a + l.duration, 0),
  }));
}

// All lectures in the order they are shown and played.
export const playOrder = (course) => sectionsOf(course).flatMap((s) => s.lectures);

// The lecture to open: the one you watched last if unfinished, else the first unfinished one, else the first.
export function resumeLecture(progress, uid, course) {
  const ls = playOrder(course);
  if (!ls.length) return null;
  const st = ls.map((l) => {
    const p = myLecture(progress, uid, course, l);
    return { l, last: p ? p.last : 0, pct: p ? pctOfLecture(p.ranges, l) : 0 };
  });
  const recent = st.filter((x) => x.last && x.pct < COMPLETE_AT).sort((a, b) => b.last - a.last)[0];
  return (recent || st.find((x) => x.pct < COMPLETE_AT) || st[0]).l;
}
