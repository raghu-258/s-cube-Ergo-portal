import { isoDate, startOfToday } from './celebrations.js';
import { DAY } from './format.js';

export const ALL_OFFICES = 'All';
// The locations a holiday can be for. Keep the same names in HOLIDAY_LOCATIONS in server/src/content.js.
export const HOLIDAY_LOCATIONS = ['Indiranagar', 'Rampura Warehouse', 'Bidadi', 'Delhi', 'Maharashtra', 'Hyderabad'];
// Other spellings accepted in an uploaded sheet (lower case, letters only).
const LOCATION_SPELLINGS = {
  indranagar: 'Indiranagar', rampura: 'Rampura Warehouse', warehouserampura: 'Rampura Warehouse', bhidadi: 'Bidadi',
  dehil: 'Delhi', newdelhi: 'Delhi', maharastra: 'Maharashtra', hyderbad: 'Hyderabad',
};
const lettersOf = (s) => s.toLowerCase().replace(/[^a-z]/g, '');

// A location as written in a sheet -> its name in the portal, or null when it isn't one of ours.
export function holidayLocation(text) {
  const key = lettersOf(text);
  if (/^all(offices|locations)?$/.test(key)) return ALL_OFFICES;
  return HOLIDAY_LOCATIONS.find((l) => lettersOf(l) === key) || LOCATION_SPELLINGS[key] || null;
}
export const POLICY_CATEGORIES = ['Leave & attendance', 'Code of conduct', 'POSH', 'Travel & expenses', 'IT & data', 'Benefits', 'General'];
export const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

// "2027-01-26" -> local Date at midnight.
export const dayDate = (iso) => { const [y, m, d] = iso.split('-').map(Number); return new Date(y, m - 1, d); };
export const fmtHoliday = (iso, opts = { day: 'numeric', month: 'short', year: 'numeric' }) => dayDate(iso).toLocaleDateString('en-GB', opts);
export const weekday = (iso) => dayDate(iso).toLocaleDateString('en-GB', { weekday: 'long' });
export const officeLabel = (loc) => (loc === ALL_OFFICES ? 'All offices' : loc);

// Every dated thing in one month for the dashboard calendar: holidays, festivals, birthdays and anniversaries.
// Returns { 'YYYY-MM-DD': [{ kind, label, sub }] }.
export function monthItems(data, year, month) {
  const out = {};
  const add = (iso, item) => { (out[iso] = out[iso] || []).push(item); };
  const prefix = `${year}-${String(month + 1).padStart(2, '0')}-`;
  const holidays = (data.content && data.content.holidays) || [];
  holidays.filter((h) => h.day.startsWith(prefix)).forEach((h) => add(h.day, { kind: 'holiday', label: h.name, sub: officeLabel(h.location) }));
  const holidayNames = new Set(holidays.filter((h) => h.day.startsWith(prefix)).map((h) => `${h.day}|${h.name.toLowerCase()}`));
  (data.calendarFestivals || []).forEach((f) => {
    if (f.month !== month + 1 || (f.year && f.year !== year)) return;
    const iso = isoDate(new Date(year, month, f.day));
    if (!holidayNames.has(`${iso}|${f.name.toLowerCase()}`)) add(iso, { kind: 'festival', label: f.name, sub: 'Festival' });
  });
  (data.celebrations || []).forEach((c) => {
    if (c.month !== month + 1) return;
    const lastDay = new Date(year, month + 1, 0).getDate();
    const iso = isoDate(new Date(year, month, Math.min(c.day, lastDay)));
    if (c.type === 'birthday') add(iso, { kind: 'celebration', label: `${c.name}’s birthday`, sub: 'Birthday' });
    else if (year - c.since > 0) add(iso, { kind: 'celebration', label: `${c.name}: ${year - c.since}-year anniversary`, sub: 'Work anniversary' });
  });
  return out;
}

// The next few holidays and festivals from today (for the calendar's "Upcoming" list).
export function upcomingDays(data, count = 4) {
  const t = startOfToday();
  const list = [];
  for (let i = 0; i < 13 && list.length < count; i++) {
    const d = new Date(t.getFullYear(), t.getMonth() + i, 1);
    const items = monthItems(data, d.getFullYear(), d.getMonth());
    Object.keys(items).sort().forEach((iso) => {
      if (dayDate(iso) < t) return;
      items[iso].filter((x) => x.kind !== 'celebration').forEach((x) => list.push({ iso, ...x }));
    });
  }
  return list.slice(0, count);
}

export const daysFromToday = (iso) => Math.round((dayDate(iso) - startOfToday()) / DAY);

// The days off in a row around a holiday, when it joins a weekend: { from, to } as dates, or null.
// Saturday and Sunday count as days off, and so do other holidays at the same office.
export function longWeekend(holiday, holidays) {
  const off = new Set(holidays.filter((h) => h.location === ALL_OFFICES || h.location === holiday.location).map((h) => h.day));
  off.add(holiday.day);
  const day = dayDate(holiday.day);
  const move = (d, n) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);
  const weekend = (d) => d.getDay() === 0 || d.getDay() === 6;
  const free = (d) => weekend(d) || off.has(isoDate(d));
  let from = day;
  let to = day;
  while (free(move(from, -1))) from = move(from, -1);
  while (free(move(to, 1))) to = move(to, 1);
  const days = [];
  for (let d = from; d <= to; d = move(d, 1)) days.push(d);
  return days.length >= 3 && days.some(weekend) ? { from, to } : null;
}

// ---- reading a holiday list from Excel or CSV ----
// Columns are found by their headings: Date, Holiday (or Name / Occasion), Location (or Office / City).
// A blank location comes back as '': the upload form says which office those rows are for.
const HEADS = { day: /^date/i, name: /^(holiday|name|occasion|festival|description)/i, location: /^(location|office|city|branch)/i };

function cellDate(v) {
  if (v instanceof Date && !Number.isNaN(v.getTime())) {
    // Excel dates arrive as midnight in UTC or in local time; noon of that day gives the same date either way.
    const n = new Date(v.getTime() + 12 * 3600e3);
    return `${n.getUTCFullYear()}-${String(n.getUTCMonth() + 1).padStart(2, '0')}-${String(n.getUTCDate()).padStart(2, '0')}`;
  }
  if (typeof v === 'number' && v > 20000 && v < 80000) return cellDate(new Date(Date.UTC(1899, 11, 30) + v * DAY));
  const s = String(v == null ? '' : v).trim();
  let m = /^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})$/.exec(s);
  if (m) return `${m[1]}-${m[2].padStart(2, '0')}-${m[3].padStart(2, '0')}`;
  m = /^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})$/.exec(s); // day first, as written in India
  if (m) return `${m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`;
  const parsed = /[a-z]/i.test(s) && /\d{4}/.test(s) ? new Date(s.replace(/(\d)(st|nd|rd|th)\b/gi, '$1')) : null;
  return parsed && !Number.isNaN(parsed.getTime()) ? isoDate(parsed) : '';
}

const realDay = (iso) => {
  if (!iso) return false;
  const d = dayDate(iso);
  return isoDate(d) === iso;
};

// rows: the sheet as an array of rows (arrays of cells). Returns { holidays, problems }.
export function holidaysFromRows(rows) {
  const headAt = rows.findIndex((r) => r.some((c) => HEADS.day.test(String(c || '').trim())));
  if (headAt < 0) return { holidays: [], problems: ['Couldn’t find a “Date” column. The first row should have the headings Date, Holiday and Location.'] };
  const head = rows[headAt].map((c) => String(c || '').trim());
  const col = Object.fromEntries(Object.entries(HEADS).map(([k, re]) => [k, head.findIndex((h) => re.test(h))]));
  if (col.name < 0) return { holidays: [], problems: ['Couldn’t find a “Holiday” column with the holiday names.'] };
  const holidays = [];
  const problems = [];
  rows.slice(headAt + 1).forEach((r, i) => {
    const raw = (k) => (col[k] >= 0 ? r[col[k]] : '');
    if (r.every((c) => c == null || String(c).trim() === '')) return;
    const line = headAt + i + 2;
    const day = cellDate(raw('day'));
    const name = String(raw('name') == null ? '' : raw('name')).trim();
    if (!realDay(day)) { problems.push(`Row ${line}: “${String(raw('day') || '').trim() || 'blank'}” isn’t a date I can read. Use a format like 26-01-2027.`); return; }
    if (!name) { problems.push(`Row ${line}: the holiday name is missing.`); return; }
    const loc = String(raw('location') == null ? '' : raw('location')).trim();
    const location = loc ? holidayLocation(loc) : '';
    if (location === null) { problems.push(`Row ${line}: “${loc}” isn’t one of the locations (${HOLIDAY_LOCATIONS.join(', ')} or All).`); return; }
    holidays.push({ day, name, location });
  });
  return { holidays, problems };
}

// A small CSV reader (quoted fields, commas and new lines inside quotes).
export function parseCsv(text) {
  const rows = [];
  let row = [], cell = '', quoted = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (quoted) {
      if (ch === '"' && text[i + 1] === '"') { cell += '"'; i++; } else if (ch === '"') quoted = false; else cell += ch;
    } else if (ch === '"') quoted = true;
    else if (ch === ',') { row.push(cell); cell = ''; } else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && text[i + 1] === '\n') i++;
      row.push(cell); rows.push(row); row = []; cell = '';
    } else cell += ch;
  }
  if (cell || row.length) { row.push(cell); rows.push(row); }
  return rows;
}

export async function readHolidayFile(file) {
  if (/\.csv$/i.test(file.name)) return holidaysFromRows(parseCsv((await file.text()).replace(/^\uFEFF/, '')));
  if (!/\.xlsx$/i.test(file.name)) throw new Error('Choose an Excel file (.xlsx) or a CSV file. Older .xls files: save them as .xlsx first.');
  const { readSheet } = await import('read-excel-file/browser');
  return holidaysFromRows(await readSheet(file));
}

// A template people can fill in: opens in Excel, then save as .xlsx or .csv.
export function downloadHolidayTemplate() {
  const csv = '\uFEFFDate,Holiday,Location\n26-01-2027,Republic Day,All\n15-08-2027,Independence Day,All\n02-10-2027,Gandhi Jayanti,All\n01-05-2027,Maharashtra Day,Maharashtra\n01-11-2027,Kannada Rajyotsava,Indiranagar\n01-11-2027,Kannada Rajyotsava,Rampura Warehouse\n01-11-2027,Kannada Rajyotsava,Bidadi\n';
  const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv' }));
  const a = Object.assign(document.createElement('a'), { href: url, download: 'holiday-list-template.csv' });
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export const safeLink = (url) => (/^https?:\/\//i.test(String(url || '')) ? url : null);
