import { config } from './config.js';
import { query } from './db.js';
import { festivalMail, festivals } from './festivals.js';
import { sendMail } from './mail.js';
import { paragraph, pill, renderMail } from './mailLayout.js';
import { HttpError, esc } from './util.js';

// Birthday, work-anniversary and festival emails to ALL_EMPLOYEES_EMAIL (team@), plus the dashboard feed.
// Dates are plain calendar days in the office time zone (TIMEZONE), held as UTC-midnight Date objects.

// A full year, so the dashboard always has the next celebrations to show (it picks what to display).
const FEED_DAYS = 366;
const ymd = (y, m, d) => new Date(Date.UTC(y, m - 1, d));
const isoDay = (day) => day.toISOString().slice(0, 10);
const longDate = (day) => day.toLocaleDateString('en-GB', { timeZone: 'UTC', weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });

export function todayInTimezone(now = new Date()) {
  const [y, m, d] = new Intl.DateTimeFormat('en-CA', { timeZone: config.timezone, year: 'numeric', month: '2-digit', day: '2-digit' })
    .format(now).split('-').map(Number);
  return ymd(y, m, d);
}

// This year's date for a recurring day; 29 Feb falls on 28 Feb in non-leap years.
function onYear(month, day, year) {
  const leap = new Date(Date.UTC(year, 1, 29)).getUTCMonth() === 1;
  return ymd(year, month, month === 2 && day === 29 && !leap ? 28 : day);
}

const isSameDay = (month, day, date) => onYear(month, day, date.getUTCFullYear()).getTime() === date.getTime();

function nextOccurrence(month, day, today) {
  const t = onYear(month, day, today.getUTCFullYear());
  return t < today ? onYear(month, day, today.getUTCFullYear() + 1) : t;
}

export async function loadPeople() {
  const { rows } = await query(
    `SELECT id, name, email, dept, birthday_month, birthday_day, joined_on FROM users
     WHERE NOT celebrate_opt_out AND (birthday_month IS NOT NULL OR joined_on IS NOT NULL)`,
  );
  return rows.map((r) => {
    const j = r.joined_on ? String(r.joined_on).split('-').map(Number) : null;
    return {
      name: r.name, email: r.email, dept: r.dept,
      birthday: r.birthday_month ? { m: r.birthday_month, d: r.birthday_day } : null,
      joined: j ? { y: j[0], m: j[1], d: j[2] } : null,
    };
  });
}

// Every birthday and work anniversary that falls on the given day.
export function wishesOn(day, people) {
  const out = [];
  people.forEach((p) => {
    if (p.birthday && isSameDay(p.birthday.m, p.birthday.d, day)) out.push({ key: `birthday:${p.email}`, person: p, wish: birthdayWish(p) });
    if (p.joined && isSameDay(p.joined.m, p.joined.d, day)) {
      const years = day.getUTCFullYear() - p.joined.y;
      if (years >= 1) out.push({ key: `anniversary:${p.email}`, person: p, wish: anniversaryWish(p, years) });
    }
  });
  return out;
}

// Festivals (see festivals.js) that fall on the given day. They are for everyone, so there is no person.
export function festivalsOn(day) {
  return festivals.filter((f) => isSameDay(f.month, f.day, day) && (!f.year || f.year === day.getUTCFullYear())).map((f) => ({ key: `festival:${f.id}`, festival: f }));
}

// Upcoming dates for the dashboard: day and month only, never the birth year.
export function celebrationsFeed(people, today = todayInTimezone()) {
  const out = [];
  people.forEach((p) => {
    const base = { name: p.name, email: p.email, dept: p.dept };
    if (p.birthday && (nextOccurrence(p.birthday.m, p.birthday.d, today) - today) / 864e5 <= FEED_DAYS) {
      out.push({ ...base, type: 'birthday', month: p.birthday.m, day: p.birthday.d });
    }
    if (p.joined) {
      const next = nextOccurrence(p.joined.m, p.joined.d, today);
      if ((next - today) / 864e5 <= FEED_DAYS && next.getUTCFullYear() - p.joined.y >= 1) {
        out.push({ ...base, type: 'anniversary', month: p.joined.m, day: p.joined.d, since: p.joined.y });
      }
    }
  });
  return out;
}

// The daily job (Cloud Scheduler calls POST /api/cron/daily-wishes around 8 AM).
// Each wish is recorded before sending, so a repeated run on the same day sends nothing twice.
// festivalsOnly is the midnight run. The 8 AM run covers festivals too, so it retries one that failed at midnight.
export async function runDailyWishes({ festivalsOnly = false } = {}) {
  const day = todayInTimezone();
  const to = config.testRecipient || config.allEmployees;
  const tag = config.testRecipient ? '[TEST] ' : '';
  let sent = 0;
  const failed = [];
  const wishes = festivalsOnly ? festivalsOn(day) : [...festivalsOn(day), ...wishesOn(day, await loadPeople())];
  for (const w of wishes) {
    try {
      await query('INSERT INTO celebration_sends (day, key) VALUES ($1, $2)', [isoDay(day), w.key]);
    } catch (e) {
      if (e.code === '23505' || /duplicate|unique/i.test(e.message)) continue; // already sent today
      throw e;
    }
    try {
      const mail = w.festival
        ? festivalMail(w.festival)
        : { ...wishMail(w.wish), cc: config.testRecipient ? '' : w.person.email };
      await sendMail({ ...mail, to, subject: tag + mail.subject });
      sent++;
    } catch (e) {
      await query('DELETE FROM celebration_sends WHERE day = $1 AND key = $2', [isoDay(day), w.key]);
      failed.push(`${w.key}: ${e.message}`);
    }
  }
  if (failed.length) console.error('Daily wishes failed:', failed);
  return { day: isoDay(day), sent, failed: failed.length, testMode: !!config.testRecipient };
}

// Sends the next real celebration right now, exactly as team@ will get it on the day, but only to one
// test address. If nobody has saved dates yet, it sends a sample birthday and anniversary instead.
// With a festival id, it sends that festival's email instead.
export async function sendTestMail(to, festivalId) {
  to = String(to || '').trim().toLowerCase();
  if (!config.testEmailRecipients.includes(to) && to !== config.testRecipient) {
    throw new HttpError(400, `Test emails can only go to addresses in TEST_EMAIL_RECIPIENTS (${to || 'none given'} isn't).`);
  }
  const today = todayInTimezone();
  if (festivalId) {
    const f = festivals.find((x) => x.id === festivalId);
    if (!f) throw new HttpError(400, 'That festival is not in the list.');
    const when = longDate(f.year ? onYear(f.month, f.day, f.year) : nextOccurrence(f.month, f.day, today));
    const mail = festivalMail(f, `Test email. On ${when} this goes to ${config.allEmployees} (everyone).`);
    await sendMail({ ...mail, to, subject: `[TEST] ${mail.subject}` });
    return { to, sent: 1, forDate: when, real: true };
  }
  const people = await loadPeople();
  for (let i = 0; i <= 366; i++) {
    const day = new Date(today.getTime() + i * 864e5);
    const wishes = wishesOn(day, people);
    if (!wishes.length) continue;
    const when = longDate(day);
    for (const w of wishes) {
      const mail = wishMail(w.wish, `Test email. On ${when} this goes to ${config.allEmployees} (everyone), with ${w.person.email} in CC.`);
      await sendMail({ ...mail, to, subject: `[TEST] ${mail.subject}` });
    }
    return { to, sent: wishes.length, forDate: when, real: true };
  }
  const p = { name: 'Sample Employee', email: to, dept: 'S Cube Ergonomics' };
  const note = `Test email with sample data: nobody has saved a birthday or joining date yet. Real wishes go to ${config.allEmployees}.`;
  for (const wish of [birthdayWish(p), anniversaryWish(p, 3)]) {
    const mail = wishMail(wish, note);
    await sendMail({ ...mail, to, subject: `[TEST] ${mail.subject}` });
  }
  return { to, sent: 2, real: false };
}

// ---- email content ----
export function birthdayWish(p) {
  return {
    art: { name: 'birthday', alt: 'Happy Birthday' },
    subject: `🎂 Happy Birthday, ${p.name}!`,
    heading: `It's ${p.name}'s day!`,
    lines: [
      `Today is <b>${esc(p.name)}</b>'s birthday. The best seat in the office is taken.`,
      `Please join us in wishing ${esc(p.name)} a wonderful day and a great year ahead! 🎉`,
    ],
    name: p.name,
    dept: p.dept,
  };
}

export function anniversaryWish(p, years) {
  const span = `${years} year${years > 1 ? 's' : ''}`;
  return {
    art: { name: 'anniversary', alt: 'Happy Work Anniversary' },
    subject: `🎉 Happy ${years}-year work anniversary, ${p.name}!`,
    heading: `${p.name}: ${span} with S\u00a0Cube Ergonomics`,
    lines: [
      `<b>${esc(p.name)}</b> completes <b>${span}</b> at S&nbsp;Cube Ergonomics today.`,
      'Thank you for everything you bring to the team. Here is to many more! 🙌',
    ],
    name: p.name,
    dept: p.dept,
  };
}

export const wishMail = (wish, note) => renderMail({
  ...wish, note,
  preview: `Reply-all to send ${firstName(wish.name)} your wishes.`,
  body: (wish.dept ? pill(`Department: <b>${esc(wish.dept)}</b>`) : '')
    + wish.lines.map(paragraph).join('')
    + paragraph(`<span style="color:#5d6b69;font-size:14px">Reply-all to send ${esc(firstName(wish.name))} your wishes.</span>`),
  signOff: ['With warm wishes,', 'Team S Cube Ergonomics'],
});

const firstName = (name) => String(name).split(' ')[0];
