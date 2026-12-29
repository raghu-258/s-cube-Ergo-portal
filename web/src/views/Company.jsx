import { useRef, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { Icon } from '../components/Icon.jsx';
import { ModalHeader } from '../components/ui.jsx';
import { api } from '../lib/api.js';
import { safeLink } from '../lib/info.js';
import { usePortal } from '../portal.jsx';

// Milestones and pictures from scube-ergo.com/pages/about-us (images saved in web/public/company-photos).
const MILESTONES = [
  ['2014', 'The beginning', 'S Cube Ergonomics is established in September 2014.', 'milestone-2014.gif'],
  ['2016', 'First showroom, Bengaluru', 'A 1,700 sq. ft. showroom in K.R. Puram.', 'milestone-2016.gif'],
  ['2019', 'Strengthening operations', 'A 12,000 sq. ft. warehouse in Yelahanka.', 'milestone-2019.gif'],
  ['2020', 'A new experience in ergonomics', 'Bengaluru’s first exclusive Ergonomic Experience Centre, 2,400 sq. ft., in Indiranagar.', 'milestone-2020.gif'],
  ['2021', 'Expanding to Hyderabad', 'A 3,400 sq. ft. Experience Centre in HiTech City.', 'milestone-2021.gif'],
  ['2022', 'Proudly assembled in India', 'India’s first assembly unit for ergonomic chairs: 400 chairs a day.', 'milestone-2022.gif'],
  ['2023', 'Presence in Pune', 'Ergonomic Experience Centre in Pune at Global Business Hub (760 sq. ft.).', 'milestone-2023.gif'],
  ['2024', 'A landmark achievement', 'The 1,00,000th ergonomic chair assembled in India.', 'milestone-2024.jpg'],
  ['2025', 'Scaling for the future', 'A 36,000 sq. ft. warehouse at Rampura.', 'milestone-2025.gif'],
  ['2026', 'Hyderabad showroom', 'Upgraded our operations to better serve customers in Hyderabad.', 'milestone-2026.gif'],
];

// The page text is split into paragraphs: the first is the headline; paragraphs whose first line is a short
// title become titled cards; the rest are the story beside the photos.
function splitAbout(text) {
  const [lead = '', ...rest] = text.split(/\n{2,}/).map((t) => t.trim()).filter(Boolean);
  const story = [];
  const sections = [];
  rest.forEach((t) => {
    const [head, ...lines] = t.split('\n');
    if (lines.length && head.length <= 40) {
      if (!/^our milestones$/i.test(head.trim())) sections.push({ head, body: lines.join('\n') }); // shown as the timeline
    } else story.push(t);
  });
  return { lead, story, sections };
}

const OFFERS = [
  ['chair', 'Seating', 'Ergonomic task, executive and lounge chairs'],
  ['desk', 'Sit-stand desks', 'Height-adjustable desks for healthy work'],
  ['monitor', 'Monitor arms', 'Screens at the right height and distance'],
  ['lamp', 'Accessories', 'Task lights, keyboard systems and more'],
  ['box', 'Packages', 'Executive, student, Ergo Eco and custom bundles'],
];

export const LOCATION_TYPES = ['Experience Centre', 'Office', 'Warehouse', 'Assembly unit', 'Other'];
const TYPE_PLURAL = { 'Experience Centre': 'Experience Centres', Office: 'Offices', Warehouse: 'Warehouses', 'Assembly unit': 'Assembly units', Other: 'Other sites' };
const TYPE_ICON = { 'Experience Centre': 'building', Office: 'building', Warehouse: 'box', 'Assembly unit': 'chair', Other: 'pin' };
const typeOf = (l) => (LOCATION_TYPES.includes(l.type) ? l.type : 'Office');
const titleOf = (l) => l.name || l.city || 'Location';

function Milestones() {
  const ref = useRef(null);
  const scroll = (dir) => { const el = ref.current; if (el) el.scrollBy({ left: dir * el.clientWidth * 0.8, behavior: 'smooth' }); };
  return (
    <section>
      <div className="section-head">
        <h2>Our milestones</h2>
        <div className="cal-nav">
          <button onClick={() => scroll(-1)} aria-label="Earlier milestones"><Icon name="chevronLeft" size={18} /></button>
          <button onClick={() => scroll(1)} aria-label="Later milestones"><Icon name="chevron" size={18} /></button>
        </div>
      </div>
      <ol className="timeline" ref={ref}>
        {MILESTONES.map(([year, title, text, img]) => (
          <li key={year} className="milestone">
            <img src={`/company-photos/${img}`} alt="" loading="lazy" />
            <div>
              <span className="milestone-year">{year}</span>
              <strong>{title}</strong>
              <p>{text}</p>
            </div>
          </li>
        ))}
      </ol>
    </section>
  );
}

export function About() {
  const { data, me, openModal } = usePortal();
  const navigate = useNavigate();
  const { about, locations } = data.content;
  const { lead, story, sections } = splitAbout(about.text);
  const centres = locations.filter((l) => typeOf(l) === 'Experience Centre');
  const byType = LOCATION_TYPES.map((t) => [t, locations.filter((l) => typeOf(l) === t)]).filter(([, ls]) => ls.length);
  return (
    <>
      <div className="page-heading">
        <div><div className="eyebrow">About company</div><h1>About S Cube Ergonomics Pvt Ltd</h1></div>
        {me.role === 'admin' && <button className="ghost-button" onClick={() => openModal(<AboutForm />, 'modal wide')}><Icon name="edit" size={15} /> Edit page text</button>}
      </div>

      <section className="about-banner" style={{ backgroundImage: 'url(/company-photos/banner.jpg)' }}>
        <h2 className="about-name">S Cube Ergonomics Pvt. Ltd.</h2>
      </section>

      <section className="about-facts-row">
        <div><Icon name="calendar" size={22} /><strong>Since 2014</strong><span>Established in September 2014</span></div>
        <div><Icon name="link" size={22} /><strong>Humanscale</strong><span>Authorised manufacturing &amp; distribution partner</span></div>
        <div><Icon name="chair" size={22} /><strong>1,00,000+</strong><span>ergonomic chairs assembled in India</span></div>
        <div><Icon name="pin" size={22} /><strong>{centres.length} Experience {centres.length === 1 ? 'Centre' : 'Centres'}</strong><span>{centres.map((l) => l.city).filter(Boolean).join(' · ')}</span></div>
      </section>

      <section className="about-story">
        <img className="about-photo" src="/company-photos/story.jpg" alt="A Humanscale chair and stool in a bright office overlooking a city" loading="lazy" />
        <div className="about-story-copy">
          <div className="eyebrow">Who we are</div>
          <h2>Our story of comfort and sustainability</h2>
          {lead && <p className="about-story-lead">{lead}</p>}
          {story.map((t, i) => <p key={i}>{t}</p>)}
          {!lead && !story.length && <p className="muted">Add the company story with “Edit page text”.</p>}
          <div className="founder">
            <img src="/company-photos/founder.jpg" alt="Mr. Sathish Nandagopal" loading="lazy" />
            <div><strong>Mr. Sathish Nandagopal</strong><span>Founder &amp; Director</span></div>
          </div>
        </div>
      </section>

      <section>
        <div className="section-head"><h2>What we offer</h2></div>
        <div className="offer-grid">
          {OFFERS.map(([icon, title, text]) => (
            <div key={title} className="offer"><span className="offer-icon"><Icon name={icon} size={26} /></span><strong>{title}</strong><span>{text}</span></div>
          ))}
        </div>
      </section>

      <Milestones />

      {byType.length > 0 && (
        <section>
          <div className="section-head"><h2>Our presence</h2><button className="text-button" onClick={() => navigate('/locations')}>All locations <span>↗</span></button></div>
          <div className="presence-grid">
            {byType.map(([t, ls]) => {
              const pic = ls.find((l) => l.image);
              return (
                <button key={t} className="presence-card" onClick={() => navigate(`/locations?type=${encodeURIComponent(t)}`)}>
                  {pic ? <img src={pic.image} alt="" loading="lazy" /> : <span className="presence-fallback"><Icon name={TYPE_ICON[t]} size={30} /></span>}
                  <span className="presence-copy">
                    <strong>{ls.length} {ls.length === 1 ? t : TYPE_PLURAL[t]}</strong>
                    <small>{[...new Set(ls.map((l) => l.city).filter(Boolean))].join(' · ') || ls.map(titleOf).join(' · ')}</small>
                  </span>
                </button>
              );
            })}
          </div>
        </section>
      )}

      <section className="about-gallery">
        <figure><img src="/company-photos/experience-centre.jpg" alt="Humanscale chairs on display at an S Cube Ergonomic Experience Centre" loading="lazy" /><figcaption>Ergonomic Experience Centre</figcaption></figure>
        <figure><img src="/company-photos/humanscale.jpg" alt="A Humanscale showroom" loading="lazy" /><figcaption>Humanscale design</figcaption></figure>
      </section>

      {sections.length > 0 && (
        <section className="about-sections">
          {sections.map((s) => <article key={s.head} className="panel prose"><h2>{s.head}</h2><p>{s.body}</p></article>)}
        </section>
      )}
      <a className="text-button" href="https://www.scube-ergo.com/pages/about-us" target="_blank" rel="noreferrer">Read more on scube-ergo.com <span>↗</span></a>
    </>
  );
}

function AboutForm() {
  const { data, saveContent, closeModal, toast } = usePortal();
  const [text, setText] = useState(data.content.about.text);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const submit = async (e) => {
    e.preventDefault();
    setBusy(true);
    try {
      await saveContent('PUT', '/site/about', { value: { text } });
      toast('About S Cube saved');
      closeModal();
    } catch (err) {
      setError(err.message);
      setBusy(false);
    }
  };
  return (
    <>
      <ModalHeader eyebrow="About company" title="Edit About S Cube" />
      <form className="stack-form" onSubmit={submit} noValidate>
        <div className="field">
          <label htmlFor="about-text">Page text</label>
          <textarea id="about-text" rows={12} value={text} maxLength={6000} onChange={(e) => setText(e.target.value)} />
          <span className="fine">Leave a blank line between paragraphs. They appear under “Our story of comfort and sustainability”, beside the photo; the first one is shown a little larger. A paragraph that starts with a short title on its own line becomes a card lower on the page. The photos, products, milestones and locations are part of the page design (edit locations on the Locations page).</span>
        </div>
        {error && <p className="field-error">{error}</p>}
        <div className="modal-actions">
          <button type="button" className="ghost-button" onClick={closeModal}>Cancel</button>
          <button type="submit" className="primary-button" disabled={busy}>{busy ? 'Saving…' : 'Save'}</button>
        </div>
      </form>
    </>
  );
}

export function Locations() {
  const { data, me, openModal } = usePortal();
  const [params, setParams] = useSearchParams();
  const { locations } = data.content;
  const admin = me.role === 'admin';
  const present = LOCATION_TYPES.filter((t) => locations.some((l) => typeOf(l) === t));
  const filter = present.includes(params.get('type')) ? params.get('type') : 'All';
  const setFilter = (t) => setParams(t === 'All' ? {} : { type: t }, { replace: true });
  const groups = present.filter((t) => filter === 'All' || t === filter)
    .map((t) => [t, locations.map((l, i) => ({ l, i })).filter(({ l }) => typeOf(l) === t)]);

  return (
    <>
      <section className="loc-banner" style={{ backgroundImage: 'url(/places/banner.jpg)' }}>
        <div>
          <div className="eyebrow on-dark">About company</div>
          <h1>Our locations</h1>
          <p>{present.map((t) => { const n = locations.filter((l) => typeOf(l) === t).length; return `${n} ${n === 1 ? t : TYPE_PLURAL[t]}`; }).join(' · ') || 'No locations yet'}</p>
        </div>
        {admin && <button className="meet-button" onClick={() => openModal(<LocationForm />, 'modal wide')}><Icon name="plus" size={15} /> Add a location</button>}
      </section>
      {present.length > 1 && (
        <div className="chip-row" role="group" aria-label="Filter by type">
          {['All', ...present].map((t) => <button key={t} className="filter-chip" aria-pressed={t === filter} onClick={() => setFilter(t)}>{t === 'All' ? 'All locations' : TYPE_PLURAL[t]}</button>)}
        </div>
      )}
      {groups.length ? groups.map(([t, items]) => (
        <section key={t}>
          <div className="section-head"><h2>{TYPE_PLURAL[t]}</h2></div>
          <div className="location-grid">
            {items.map(({ l, i }) => <LocationCard key={i} l={l} index={i} admin={admin} />)}
          </div>
        </section>
      )) : <section className="panel empty-panel"><Icon name="pin" size={28} /><p>No locations yet.</p></section>}
    </>
  );
}

function LocationCard({ l, index, admin }) {
  const { openModal } = usePortal();
  const map = safeLink(l.map);
  const t = typeOf(l);
  return (
    <article className="location-card">
      <div className="location-photo">
        {l.image ? <img src={l.image} alt={titleOf(l)} loading="lazy" /> : <span className="presence-fallback"><Icon name={TYPE_ICON[t]} size={34} /></span>}
        <span className="location-type">{t}</span>
        {admin && <button className="location-edit" onClick={() => openModal(<LocationForm index={index} />, 'modal wide')} aria-label={`Edit ${titleOf(l)}`}><Icon name="edit" size={15} /></button>}
      </div>
      <div className="location-body">
        <h3>{titleOf(l)}</h3>
        <p className="location-meta">{[l.city, l.area].filter(Boolean).join(' · ')}</p>
        {l.address ? <p className="location-address"><Icon name="pin" size={15} />{l.address}</p> : <p className="muted">{admin ? 'Add the address with the edit button.' : 'Address not listed.'}</p>}
        <div className="location-lines">
          {l.phone && <a href={`tel:${l.phone.replace(/[^\d+]/g, '')}`}><Icon name="phone" size={15} />{l.phone}</a>}
          {l.email && <a href={`mailto:${l.email}`}><Icon name="mail" size={15} />{l.email}</a>}
        </div>
        {map && <a className="text-button" href={map} target="_blank" rel="noreferrer">Open in Maps <span>↗</span></a>}
      </div>
    </article>
  );
}

// Shrinks a photo in the browser to a JPEG of at most 1600 px (smaller if needed) and returns base64.
async function shrinkPhoto(file) {
  if (!/^image\/(jpeg|png|webp)$/.test(file.type)) throw new Error('Choose a JPEG, PNG or WebP photo.');
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('That photo couldn’t be opened.'));
      el.src = url;
    });
    for (const [max, q] of [[1600, 0.82], [1280, 0.75], [1024, 0.7]]) {
      const scale = Math.min(1, max / Math.max(img.naturalWidth, img.naturalHeight));
      const canvas = Object.assign(document.createElement('canvas'), { width: Math.round(img.naturalWidth * scale), height: Math.round(img.naturalHeight * scale) });
      const ctx = canvas.getContext('2d');
      ctx.fillStyle = '#fff';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
      const data = canvas.toDataURL('image/jpeg', q).split(',')[1];
      if (data.length <= 880000) return data;
    }
    throw new Error('That photo is too large. Try a smaller one.');
  } finally {
    URL.revokeObjectURL(url);
  }
}

// Add a location (no index) or edit one. The whole list is saved, so the order stays as it is.
function LocationForm({ index }) {
  const { data, saveContent, closeModal, toast } = usePortal();
  const editing = index != null;
  const blank = { type: 'Experience Centre', name: '', city: '', area: '', address: '', phone: '', email: '', map: '', image: '' };
  const [form, setForm] = useState(editing ? { ...blank, ...data.content.locations[index], type: typeOf(data.content.locations[index]) } : blank);
  const [busy, setBusy] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [armed, setArmed] = useState(false);
  const [error, setError] = useState('');
  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }));

  const pickPhoto = async (file) => {
    if (!file) return;
    setError('');
    setUploading(true);
    try {
      const { path } = await api('/site-images', { method: 'POST', body: { data: await shrinkPhoto(file) } });
      setForm((f) => ({ ...f, image: path }));
    } catch (e) {
      setError(e.message);
    }
    setUploading(false);
  };
  const save = async (list, msg) => {
    setBusy(true);
    setError('');
    try {
      await saveContent('PUT', '/site/locations', { value: list });
      toast(msg);
      closeModal();
    } catch (e) {
      setError(e.message);
      setBusy(false);
    }
  };
  const submit = (e) => {
    e.preventDefault();
    if (!form.name.trim() && !form.city.trim()) return setError('Add a name or a city.');
    if (form.map.trim() && !safeLink(form.map.trim())) return setError('The Maps link should start with https://');
    const list = [...data.content.locations];
    if (editing) list[index] = form; else list.push(form);
    return save(list, editing ? 'Location saved' : `Added ${titleOf(form)}`);
  };
  const remove = () => {
    if (!armed) { setArmed(true); return; }
    save(data.content.locations.filter((_, j) => j !== index), `Removed ${titleOf(form)}`);
  };

  return (
    <>
      <ModalHeader eyebrow="Locations" title={editing ? `Edit ${titleOf(form)}` : 'Add a location'} />
      <form className="stack-form" onSubmit={submit} noValidate>
        <div className="loc-photo-field">
          <div className="loc-photo-preview">
            {form.image ? <img src={form.image} alt="" /> : <span className="presence-fallback"><Icon name={TYPE_ICON[form.type]} size={30} /></span>}
          </div>
          <div className="loc-photo-actions">
            <label className="ghost-button file-button">
              <Icon name="upload" size={15} /> {uploading ? 'Uploading…' : form.image ? 'Change photo' : 'Upload a photo'}
              <input type="file" accept="image/jpeg,image/png,image/webp" disabled={uploading} onChange={(e) => pickPhoto(e.target.files[0])} />
            </label>
            {form.image && <button type="button" className="text-button" onClick={() => setForm((f) => ({ ...f, image: '' }))}>Remove photo</button>}
            <span className="fine">JPEG, PNG or WebP. Large photos are shrunk automatically.</span>
          </div>
        </div>
        <div className="form-grid">
          <div className="field">
            <label htmlFor="loc-type">Type</label>
            <select id="loc-type" value={form.type} onChange={set('type')}>{LOCATION_TYPES.map((t) => <option key={t}>{t}</option>)}</select>
          </div>
          <div className="field"><label htmlFor="loc-city">City</label><input id="loc-city" value={form.city} maxLength={60} onChange={set('city')} placeholder="Bengaluru" /></div>
          <div className="field full"><label htmlFor="loc-name">Name</label><input id="loc-name" value={form.name} maxLength={100} onChange={set('name')} placeholder="Warehouse, Yelahanka" /></div>
          <div className="field"><label htmlFor="loc-area">Size <span className="muted">(optional)</span></label><input id="loc-area" value={form.area} maxLength={40} onChange={set('area')} placeholder="12,000 sq. ft." /></div>
          <div className="field"><label htmlFor="loc-phone">Phone</label><input id="loc-phone" value={form.phone} maxLength={60} onChange={set('phone')} /></div>
          <div className="field full"><label htmlFor="loc-addr">Address</label><textarea id="loc-addr" rows={2} value={form.address} maxLength={400} onChange={set('address')} /></div>
          <div className="field"><label htmlFor="loc-mail">Email</label><input id="loc-mail" type="email" value={form.email} maxLength={120} onChange={set('email')} /></div>
          <div className="field"><label htmlFor="loc-map">Google Maps link</label><input id="loc-map" type="url" value={form.map} maxLength={500} onChange={set('map')} placeholder="https://maps.app.goo.gl/…" /></div>
        </div>
        {error && <p className="field-error">{error}</p>}
        <div className="modal-actions spread">
          {editing ? <button type="button" className={`row-link danger${armed ? ' armed' : ''}`} disabled={busy} onClick={remove}>{armed ? 'Confirm remove' : 'Remove location'}</button> : <span />}
          <span className="modal-actions">
            <button type="button" className="ghost-button" onClick={closeModal}>Cancel</button>
            <button type="submit" className="primary-button" disabled={busy || uploading}>{busy ? 'Saving…' : editing ? 'Save' : 'Add location'}</button>
          </span>
        </div>
      </form>
    </>
  );
}
