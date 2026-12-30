import express from 'express';
import { requireAdmin } from './auth.js';
import { query, tx } from './db.js';
import { HttpError, str } from './util.js';

// Dashboard and information pages: announcements, HR policies, holidays, and editable page content
// (leadership message, About S Cube, locations, quick links). Everyone reads; only admins change.
export const content = express.Router();

const ALL = 'All';
// The locations a holiday can be for. Keep the same names in HOLIDAY_LOCATIONS in web/src/lib/info.js.
const HOLIDAY_LOCATIONS = ['Indiranagar', 'Rampura Warehouse', 'Bidadi', 'Delhi', 'Maharashtra', 'Hyderabad'];
const MAX_HOLIDAYS_PER_IMPORT = 1000;
const MAX_SLIDES = 60;
const JPEG_BASE64 = /^[A-Za-z0-9+/]+={0,2}$/;

// ---- shapes sent to the browser ----
const announcementOut = (a) => ({
  id: String(a.id), title: a.title, body: a.body, pinned: a.pinned, at: new Date(a.created_at).getTime(),
});
const policyOut = (p, slides = []) => ({
  id: String(p.id), title: p.title, category: p.category, summary: p.summary, body: p.body, link: p.link || null,
  updatedAt: new Date(p.updated_at).getTime(), slides: slides.map((id) => `/api/policy-slides/${id}`),
});
const holidayOut = (h) => ({ id: String(h.id), day: h.day, name: h.name, location: h.location });

// What each editable block holds when nobody has saved it yet.
export const DEFAULTS = {
  leadership: { message: '', name: '', title: '' },
  // From scube-ergo.com (About Us and Contact pages), December 2026.
  about: {
    text: [
      'S Cube Ergonomics Pvt. Ltd. provides ergonomic workplace solutions, predominantly for commercial IT offices. We are an authorised manufacturing and distribution partner of Humanscale International Holdings Ltd. for India, Nepal, Bangladesh and Sri Lanka.',
      'The company was established in September 2014 by our Founder & Director, Mr. Sathish Nandagopal, who brings over 32 years of sales experience. Ergonomics transforms workplaces into healthier spaces, and our goal is to improve people’s performance through design that puts people first.',
    ].join('\n\n'),
  },
  // Experience Centres from scube-ergo.com/pages/contact; warehouses and the assembly unit from the About Us
  // page (their addresses aren't published, so admins add them). Photos are in web/public/about and /locations.
  locations: [
    {
      type: 'Experience Centre', name: 'Ergonomic Experience Centre, Indiranagar', city: 'Bengaluru', area: '2,400 sq. ft.',
      address: '3293, Ground Floor, 12th Main Road, HAL 2nd Stage, Doopanahalli, Indiranagar, Bengaluru, Karnataka 560038',
      phone: '+91 63665 68564', email: 'humanscale.india@scube-ergo.com',
      map: 'https://www.google.com/maps/search/?api=1&query=3293%2C+12th+Main+Road%2C+HAL+2nd+Stage%2C+Indiranagar%2C+Bengaluru+560038',
      image: '/company-photos/milestone-2020.gif',
    },
    {
      type: 'Experience Centre', name: 'Showroom & Ergonomic Experience Centre, Banjara Hills', city: 'Hyderabad', area: '2,300 sq. ft.',
      address: 'House No. 536, opp. Triumph Motorcycle Showroom, Road No. 12, NBT Nagar, Banjara Hills, Hyderabad, Telangana 500034',
      phone: '+91 90365 99548', email: 'humanscale.india@scube-ergo.com',
      map: 'https://www.google.com/maps/search/?api=1&query=536+Road+No.+12%2C+NBT+Nagar%2C+Banjara+Hills%2C+Hyderabad+500034',
      image: '/places/hyderabad.jpg',
    },
    {
      type: 'Experience Centre', name: 'Ergonomic Experience Centre, Viman Nagar', city: 'Pune', area: '',
      address: 'Shop No. 08, Poloroche Business Avenue, opp. Symbiosis Law School, Survey No. 235, MHADA Colony, Viman Nagar, Pune, Maharashtra 411032',
      phone: '+91 63665 68563', email: 'humanscale.india@scube-ergo.com',
      map: 'https://www.google.com/maps/search/?api=1&query=Poloroche+Business+Avenue%2C+Viman+Nagar%2C+Pune+411032',
      image: '/company-photos/milestone-2023.gif',
    },
    { type: 'Warehouse', name: 'Warehouse, Rampura', city: '', area: '36,000 sq. ft.', address: '', phone: '', email: '', map: '', image: '/company-photos/milestone-2025.gif' },
    { type: 'Warehouse', name: 'Warehouse, Yelahanka', city: 'Bengaluru', area: '12,000 sq. ft.', address: '', phone: '', email: '', map: '', image: '/company-photos/milestone-2019.gif' },
    { type: 'Assembly unit', name: 'Chair assembly unit, Bidadi', city: 'Bengaluru', area: '', address: '', phone: '', email: '', map: '', image: '/company-photos/milestone-2022.gif' },
  ],
  quicklinks: [],
};

const webLink = (v) => {
  const s = str(v, 500);
  if (!s) return '';
  if (!/^https?:\/\/[^\s]+$/i.test(s)) throw new HttpError(400, `“${s.slice(0, 60)}” isn’t a web link. Links start with https://`);
  return s;
};

export const LOCATION_TYPES = ['Experience Centre', 'Office', 'Warehouse', 'Assembly unit', 'Other'];

// A location photo: one shipped with the portal, or one an admin uploaded (see /site-images).
const imagePath = (v) => {
  const s = str(v, 200);
  return /^\/(company-photos|places)\/[\w.-]+\.(jpg|jpeg|png|gif|webp)$/i.test(s) || /^\/api\/site-images\/\d+$/.test(s) ? s : '';
};

// Checks and cleans what an admin saves in each block.
const CLEAN = {
  leadership: (v) => ({ message: str(v.message, 1500), name: str(v.name, 80), title: str(v.title, 80) }),
  about: (v) => ({ text: str(v.text, 6000) }),
  locations: (v) => {
    if (!Array.isArray(v) || v.length > 40) throw new HttpError(400, 'Add up to 40 locations.');
    return v.map((l) => ({
      type: LOCATION_TYPES.includes(l.type) ? l.type : 'Office',
      name: str(l.name, 100), city: str(l.city, 60), area: str(l.area, 40), address: str(l.address, 400),
      phone: str(l.phone, 60), email: str(l.email, 120), map: webLink(l.map), image: imagePath(l.image),
    })).filter((l) => l.name || l.city);
  },
  quicklinks: (v) => {
    if (!Array.isArray(v) || v.length > 12) throw new HttpError(400, 'Add up to 12 links.');
    return v.map((l) => ({ label: str(l.label, 60), url: webLink(l.url) })).filter((l) => l.label && l.url);
  },
};

// Everything the dashboard and the information pages show, for /bootstrap.
export async function loadContent() {
  const [ann, pol, hol, site, sld] = await Promise.all([
    query('SELECT * FROM announcements WHERE removed_at IS NULL ORDER BY created_at DESC LIMIT 100'),
    query('SELECT * FROM policies WHERE removed_at IS NULL ORDER BY category, title'),
    query('SELECT * FROM holidays ORDER BY day, name'),
    query('SELECT key, value FROM site_content'),
    query('SELECT id, policy_id FROM policy_slides WHERE policy_id IS NOT NULL ORDER BY position, id'),
  ]);
  const slidesOf = (id) => sld.rows.filter((s) => s.policy_id === id).map((s) => s.id);
  const saved = Object.fromEntries(site.rows.map((r) => [r.key, JSON.parse(r.value)]));
  return {
    announcements: ann.rows.map(announcementOut),
    policies: pol.rows.map((p) => policyOut(p, slidesOf(p.id))),
    holidays: hol.rows.map(holidayOut),
    ...Object.fromEntries(Object.keys(DEFAULTS).map((k) => [k, saved[k] ?? DEFAULTS[k]])),
  };
}

// ---- announcements ----
function announcementFields(b) {
  const title = str(b.title, 160);
  if (!title) throw new HttpError(400, 'Add a title.');
  return { title, body: str(b.body, 6000), pinned: b.pinned === true };
}

content.post('/announcements', requireAdmin, async (req, res) => {
  const f = announcementFields(req.body || {});
  await query('INSERT INTO announcements (title, body, pinned, created_by) VALUES ($1, $2, $3, $4)', [f.title, f.body, f.pinned, req.user.id]);
  res.json({ ok: true });
});

content.put('/announcements/:id', requireAdmin, async (req, res) => {
  const f = announcementFields(req.body || {});
  const { rowCount } = await query('UPDATE announcements SET title = $2, body = $3, pinned = $4 WHERE id = $1 AND removed_at IS NULL',
    [Number(req.params.id) || 0, f.title, f.body, f.pinned]);
  if (!rowCount) throw new HttpError(404, 'That announcement no longer exists.');
  res.json({ ok: true });
});

content.delete('/announcements/:id', requireAdmin, async (req, res) => {
  await query('UPDATE announcements SET removed_at = now() WHERE id = $1', [Number(req.params.id) || 0]);
  res.json({ ok: true });
});

// ---- HR policies ----
function slideIds(v) {
  const ids = Array.isArray(v) ? [...new Set(v.map(Number))] : [];
  if (!ids.length || !ids.every((n) => Number.isInteger(n) && n > 0)) throw new HttpError(400, 'Choose a PowerPoint or PDF file with at least one slide.');
  if (ids.length > MAX_SLIDES) throw new HttpError(400, `Add up to ${MAX_SLIDES} slides.`);
  return ids;
}

// Makes these slides, in this order, the policy's presentation. Its earlier slides are deleted.
async function setSlides(db, policyId, ids) {
  const { rows: old } = await db.query('SELECT id FROM policy_slides WHERE policy_id = $1', [policyId]);
  for (const [i, id] of ids.entries()) {
    const { rowCount } = await db.query('UPDATE policy_slides SET policy_id = $1, position = $2 WHERE id = $3 AND (policy_id IS NULL OR policy_id = $1)', [policyId, i, id]);
    if (!rowCount) throw new HttpError(400, 'Some slides are missing. Choose the file again.');
  }
  for (const r of old.filter((x) => !ids.includes(x.id))) await db.query('DELETE FROM policy_slides WHERE id = $1', [r.id]);
  // Slides uploaded more than a day ago that were never saved with a policy.
  await db.query('DELETE FROM policy_slides WHERE policy_id IS NULL AND created_at < $1', [new Date(Date.now() - 864e5)]);
}

function policyFields(b, hasSlides = false) {
  const title = str(b.title, 160);
  if (!title) throw new HttpError(400, 'Add a title.');
  const f = { title, category: str(b.category, 60) || 'General', summary: str(b.summary, 600), body: str(b.body, 20000), link: webLink(b.link) || null };
  // Slide ids in order. Left out = keep the slides as they are.
  f.slides = b.slides === undefined ? null : slideIds(b.slides);
  if (!f.summary && !f.body && !f.link && !f.slides && !hasSlides) throw new HttpError(400, 'Add a summary, the policy text or a link to the document.');
  return f;
}

content.post('/policies', requireAdmin, async (req, res) => {
  const f = policyFields(req.body || {});
  await tx(async (db) => {
    const { rows: [p] } = await db.query('INSERT INTO policies (title, category, summary, body, link) VALUES ($1, $2, $3, $4, $5) RETURNING id',
      [f.title, f.category, f.summary, f.body, f.link]);
    if (f.slides) await setSlides(db, p.id, f.slides);
  });
  res.json({ ok: true });
});

content.put('/policies/:id', requireAdmin, async (req, res) => {
  const id = Number(req.params.id) || 0;
  const { rows: have } = await query('SELECT id FROM policy_slides WHERE policy_id = $1 LIMIT 1', [id]);
  const f = policyFields(req.body || {}, have.length > 0);
  await tx(async (db) => {
    const { rowCount } = await db.query(
      'UPDATE policies SET title = $2, category = $3, summary = $4, body = $5, link = $6, updated_at = now() WHERE id = $1 AND removed_at IS NULL',
      [id, f.title, f.category, f.summary, f.body, f.link],
    );
    if (!rowCount) throw new HttpError(404, 'That policy no longer exists.');
    if (f.slides) await setSlides(db, id, f.slides);
  });
  res.json({ ok: true });
});

// One slide picture, sent before the policy is saved.
content.post('/policy-slides', requireAdmin, async (req, res) => {
  const data = String((req.body && req.body.data) || '');
  if (!JPEG_BASE64.test(data) || data.length > 900000 || !data.startsWith('/9j/')) throw new HttpError(400, 'That slide couldn’t be read. Choose the file again.');
  const { rows: [s] } = await query('INSERT INTO policy_slides (data) VALUES ($1) RETURNING id', [data]);
  res.json({ id: s.id });
});

content.get('/policy-slides/:id', async (req, res) => {
  const { rows: [s] } = await query(
    'SELECT s.data FROM policy_slides s JOIN policies p ON p.id = s.policy_id WHERE s.id = $1 AND p.removed_at IS NULL', [Number(req.params.id) || 0]);
  if (!s) throw new HttpError(404, 'No such slide.');
  res.set('Cache-Control', 'private, max-age=31536000, immutable');
  res.type('jpeg').send(Buffer.from(s.data, 'base64'));
});

content.delete('/policies/:id', requireAdmin, async (req, res) => {
  await query('UPDATE policies SET removed_at = now() WHERE id = $1', [Number(req.params.id) || 0]);
  res.json({ ok: true });
});

// ---- holidays ----
const validDay = (d) => {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(d || ''));
  if (!m) return false;
  const date = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3]));
  return date.getUTCMonth() === +m[2] - 1 && +m[1] >= 2000 && +m[1] <= 2100;
};

function holidayFields(h, where = '') {
  const day = String(h.day || '');
  if (!validDay(day)) throw new HttpError(400, `${where}Enter the date as a real day, like 2027-01-26.`);
  const name = str(h.name, 100);
  if (!name) throw new HttpError(400, `${where}Add the holiday’s name.`);
  const loc = str(h.location, 60);
  if (!loc || /^all( offices| locations)?$/i.test(loc)) return { day, name, location: ALL };
  const location = HOLIDAY_LOCATIONS.find((l) => l.toLowerCase() === loc.toLowerCase());
  if (!location) throw new HttpError(400, `${where}“${loc}” isn’t one of the holiday locations.`);
  return { day, name, location };
}

const holidayKey = (h) => `${h.day}|${h.location.toLowerCase()}|${h.name.toLowerCase()}`;

content.post('/holidays', requireAdmin, async (req, res) => {
  const h = holidayFields(req.body || {});
  const { rows } = await query('SELECT * FROM holidays WHERE day = $1', [h.day]);
  if (rows.some((r) => holidayKey(r) === holidayKey(h))) throw new HttpError(409, `${h.name} on that day is already in the list.`);
  await query('INSERT INTO holidays (day, name, location) VALUES ($1, $2, $3)', [h.day, h.name, h.location]);
  res.json({ ok: true });
});

// From an Excel or CSV file (read in the browser). With replace, the holidays already saved for the years
// in the file are removed first, so the file becomes the list for those years. A file for one office only
// replaces that office's holidays and leaves the others.
content.post('/holidays/import', requireAdmin, async (req, res) => {
  const rows = Array.isArray(req.body && req.body.rows) ? req.body.rows : [];
  if (!rows.length) throw new HttpError(400, 'The file has no holidays to add.');
  if (rows.length > MAX_HOLIDAYS_PER_IMPORT) throw new HttpError(400, `Add up to ${MAX_HOLIDAYS_PER_IMPORT} holidays at a time.`);
  const list = rows.map((r, i) => holidayFields(r, `Row ${i + 1}: `));
  const replace = req.body.replace === true;
  const years = [...new Set(list.map((h) => h.day.slice(0, 4)))];
  const only = list[0].location !== ALL && list.every((h) => h.location === list[0].location) ? list[0].location : null;
  const result = await tx(async (db) => {
    let removed = 0;
    if (replace) {
      for (const y of years) {
        const span = [`${y}-01-01`, `${y}-12-31`];
        const r = only
          ? await db.query('DELETE FROM holidays WHERE day >= $1 AND day <= $2 AND location = $3', [...span, only])
          : await db.query('DELETE FROM holidays WHERE day >= $1 AND day <= $2', span);
        removed += r.rowCount || 0;
      }
    }
    const { rows: have } = await db.query('SELECT day, name, location FROM holidays');
    const seen = new Set(have.map(holidayKey));
    let added = 0;
    for (const h of list) {
      if (seen.has(holidayKey(h))) continue;
      seen.add(holidayKey(h));
      await db.query('INSERT INTO holidays (day, name, location) VALUES ($1, $2, $3)', [h.day, h.name, h.location]);
      added++;
    }
    return { added, skipped: list.length - added, removed };
  });
  res.json(result);
});

content.delete('/holidays/:id', requireAdmin, async (req, res) => {
  await query('DELETE FROM holidays WHERE id = $1', [Number(req.params.id) || 0]);
  res.json({ ok: true });
});

// ---- uploaded photos (locations) ----
// The browser shrinks the photo to a JPEG of at most ~1600 px before sending it, so it fits in one request.
content.post('/site-images', requireAdmin, async (req, res) => {
  const data = String((req.body && req.body.data) || '');
  if (!/^[A-Za-z0-9+/]+={0,2}$/.test(data) || data.length > 900000) throw new HttpError(400, 'Choose a JPEG or PNG photo under about 650 KB after resizing.');
  const bytes = Buffer.from(data, 'base64');
  if (!(bytes[0] === 0xff && bytes[1] === 0xd8)) throw new HttpError(400, 'That photo couldn’t be read. Try a JPEG or PNG file.');
  const { rows: [img] } = await query('INSERT INTO site_images (data) VALUES ($1) RETURNING id', [data]);
  res.json({ path: `/api/site-images/${img.id}` });
});

content.get('/site-images/:id', async (req, res) => {
  const { rows: [img] } = await query('SELECT data FROM site_images WHERE id = $1', [Number(req.params.id) || 0]);
  if (!img) throw new HttpError(404, 'No such photo.');
  res.set('Cache-Control', 'private, max-age=31536000, immutable');
  res.type('jpeg').send(Buffer.from(img.data, 'base64'));
});

// ---- editable page content ----
content.put('/site/:key', requireAdmin, async (req, res) => {
  const key = String(req.params.key);
  if (!CLEAN[key]) throw new HttpError(404, 'Not found.');
  const value = JSON.stringify(CLEAN[key]((req.body && typeof req.body.value === 'object' && req.body.value) || {}));
  const { rowCount } = await query('UPDATE site_content SET value = $2, updated_at = now() WHERE key = $1', [key, value]);
  if (!rowCount) await query('INSERT INTO site_content (key, value) VALUES ($1, $2)', [key, value]);
  if (key === 'locations') {
    // Uploaded photos that no location uses any more are deleted.
    const used = new Set(JSON.parse(value).map((l) => l.image).filter((p) => p.startsWith('/api/site-images/')).map((p) => Number(p.split('/').pop())));
    const { rows } = await query('SELECT id FROM site_images');
    for (const r of rows.filter((x) => !used.has(Number(x.id)))) await query('DELETE FROM site_images WHERE id = $1', [r.id]);
  }
  res.json({ ok: true });
});
