import { useState } from 'react';
import { Icon } from '../components/Icon.jsx';
import { ModalHeader } from '../components/ui.jsx';
import { safeLink } from '../lib/info.js';
import { usePortal } from '../portal.jsx';

// Milestones and pictures from scube-ergo.com/pages/about-us (images saved in web/public/about).
const MILESTONES = [
  ['2014', 'The beginning', 'S Cube Ergonomics is established in September 2014.', 'milestone-2014.gif'],
  ['2016', 'First showroom, Bengaluru', 'A 1,700 sq. ft. showroom in K.R. Puram.', 'milestone-2016.gif'],
  ['2019', 'Strengthening operations', 'A 12,000 sq. ft. warehouse in Yelahanka.', 'milestone-2019.gif'],
  ['2020', 'A new experience in ergonomics', 'Ergonomic Experience Centre in Indiranagar, Bengaluru.', 'milestone-2020.gif'],
  ['2021', 'Expanding to Hyderabad', 'A 3,400 sq. ft. Experience Centre in HiTech City.', 'milestone-2021.gif'],
  ['2022', 'Proudly assembled in India', 'India’s first assembly unit for ergonomic chairs: 400 chairs a day.', 'milestone-2022.gif'],
  ['2023', 'Presence in Pune', 'Ergonomic Experience Centre in Pune.', 'milestone-2023.gif'],
  ['2024', 'A landmark achievement', 'The 1,00,000th ergonomic chair assembled in India.', 'milestone-2024.jpg'],
  ['2025', 'Scaling for the future', 'A 36,000 sq. ft. warehouse at Rampura.', 'milestone-2025.gif'],
  ['2026', 'Hyderabad showroom', 'A new milestone for the Hyderabad showroom.', 'milestone-2026.gif'],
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

export function About() {
  const { data, me, openModal } = usePortal();
  const { about, locations } = data.content;
  const { lead, story, sections } = splitAbout(about.text);
  return (
    <>
      <div className="page-heading">
        <div><div className="eyebrow">About company</div><h1>About S Cube Ergonomics Pvt Ltd</h1></div>
        {me.role === 'admin' && <button className="ghost-button" onClick={() => openModal(<AboutForm />, 'modal wide')}><Icon name="edit" size={15} /> Edit page text</button>}
      </div>

      <section className="about-banner" style={{ backgroundImage: 'url(/about/banner.jpg)' }}>
        <h2 className="about-name">S Cube Ergonomics Pvt. Ltd.</h2>
      </section>

      <section className="about-facts-row">
        <div><strong>Since 2014</strong><span>Established in September 2014</span></div>
        <div><strong>Humanscale</strong><span>Authorised manufacturing &amp; distribution partner</span></div>
        <div><strong>1,00,000+</strong><span>ergonomic chairs assembled in India</span></div>
        <div><strong>{locations.length} {locations.length === 1 ? 'centre' : 'centres'}</strong><span>{locations.map((l) => l.city).join(' · ')}</span></div>
      </section>

      <section className="about-story">
        <img className="about-photo" src="/about/story.jpg" alt="A Humanscale chair and stool in a bright office overlooking a city" loading="lazy" />
        <div className="about-story-copy">
          <h2>Our story of comfort and sustainability</h2>
          {lead && <p className="about-story-lead">{lead}</p>}
          {story.map((t, i) => <p key={i}>{t}</p>)}
          {!lead && !story.length && <p className="muted">Add the company story with “Edit page text”.</p>}
          <div className="founder">
            <img src="/about/founder.jpg" alt="Mr. Sathish Nandagopal" loading="lazy" />
            <div><strong>Mr. Sathish Nandagopal</strong><span>Founder &amp; Director</span></div>
          </div>
        </div>
      </section>

      <section>
        <div className="section-head"><h2>Our milestones</h2></div>
        <ol className="timeline">
          {MILESTONES.map(([year, title, text, img]) => (
            <li key={year} className="milestone">
              <img src={`/about/${img}`} alt="" loading="lazy" />
              <div>
                <span className="milestone-year">{year}</span>
                <strong>{title}</strong>
                <p>{text}</p>
              </div>
            </li>
          ))}
        </ol>
      </section>

      <section className="about-gallery">
        <figure><img src="/about/experience-centre.jpg" alt="Humanscale chairs on display at an S Cube Ergonomic Experience Centre" loading="lazy" /><figcaption>Ergonomic Experience Centre</figcaption></figure>
        <figure><img src="/about/humanscale.jpg" alt="A Humanscale showroom" loading="lazy" /><figcaption>Humanscale design</figcaption></figure>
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
          <span className="fine">Leave a blank line between paragraphs. The paragraphs appear under “Our story of comfort and sustainability”, beside the photo; the first one is shown a little larger. A paragraph that starts with a short title on its own line (like “Contact”) becomes a card. The milestones and photos are part of the page design.</span>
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
  const { locations } = data.content;
  const admin = me.role === 'admin';
  return (
    <>
      <div className="page-heading">
        <div>
          <div className="eyebrow">About company</div><h1>Locations</h1>
          <p className="heading-copy">Where to find the S Cube offices.</p>
        </div>
        {admin && <button className="ghost-button" onClick={() => openModal(<LocationsForm />, 'modal wide')}><Icon name="edit" size={15} /> Edit locations</button>}
      </div>
      {locations.length ? (
        <div className="location-grid">
          {locations.map((l) => {
            const map = safeLink(l.map);
            return (
              <article key={l.city} className="location-card">
                <span className="location-pin"><Icon name="pin" size={20} /></span>
                <h2>{l.city}</h2>
                {l.address ? <p className="location-address">{l.address}</p> : <p className="muted">{admin ? 'Add the address with “Edit locations”.' : 'Address coming soon.'}</p>}
                <div className="location-lines">
                  {l.phone && <a href={`tel:${l.phone.replace(/[^\d+]/g, '')}`}><Icon name="phone" size={15} />{l.phone}</a>}
                  {l.email && <a href={`mailto:${l.email}`}><Icon name="mail" size={15} />{l.email}</a>}
                </div>
                {map && <a className="text-button" href={map} target="_blank" rel="noreferrer">Open in Maps <span>↗</span></a>}
              </article>
            );
          })}
        </div>
      ) : <section className="panel empty-panel"><Icon name="pin" size={28} /><p>No locations yet.</p></section>}
    </>
  );
}

function LocationsForm() {
  const { data, saveContent, closeModal, toast } = usePortal();
  const blank = { city: '', address: '', phone: '', email: '', map: '' };
  const [list, setList] = useState(data.content.locations.length ? data.content.locations.map((l) => ({ ...blank, ...l })) : [blank]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const set = (i, k) => (e) => setList((ls) => ls.map((l, j) => (j === i ? { ...l, [k]: e.target.value } : l)));
  const submit = async (e) => {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      await saveContent('PUT', '/site/locations', { value: list });
      toast('Locations saved');
      closeModal();
    } catch (err) {
      setError(err.message);
      setBusy(false);
    }
  };
  return (
    <>
      <ModalHeader eyebrow="About company" title="Edit locations" />
      <form className="stack-form" onSubmit={submit} noValidate>
        {list.map((l, i) => (
          <fieldset key={i} className="loc-fieldset">
            <div className="form-grid">
              <div className="field"><label htmlFor={`loc-city-${i}`}>City</label><input id={`loc-city-${i}`} value={l.city} maxLength={60} onChange={set(i, 'city')} /></div>
              <div className="field"><label htmlFor={`loc-phone-${i}`}>Phone</label><input id={`loc-phone-${i}`} value={l.phone} maxLength={60} onChange={set(i, 'phone')} /></div>
              <div className="field full"><label htmlFor={`loc-addr-${i}`}>Address</label><textarea id={`loc-addr-${i}`} rows={2} value={l.address} maxLength={400} onChange={set(i, 'address')} /></div>
              <div className="field"><label htmlFor={`loc-mail-${i}`}>Email</label><input id={`loc-mail-${i}`} type="email" value={l.email} maxLength={120} onChange={set(i, 'email')} /></div>
              <div className="field"><label htmlFor={`loc-map-${i}`}>Google Maps link</label><input id={`loc-map-${i}`} type="url" value={l.map} maxLength={500} onChange={set(i, 'map')} placeholder="https://maps.app.goo.gl/…" /></div>
            </div>
            <button type="button" className="row-link danger" onClick={() => setList((ls) => ls.filter((_, j) => j !== i))}>Remove {l.city || 'this office'}</button>
          </fieldset>
        ))}
        <button type="button" className="ghost-button align-start" onClick={() => setList((ls) => [...ls, blank])}><Icon name="plus" size={15} /> Add an office</button>
        {error && <p className="field-error">{error}</p>}
        <div className="modal-actions">
          <button type="button" className="ghost-button" onClick={closeModal}>Cancel</button>
          <button type="submit" className="primary-button" disabled={busy}>{busy ? 'Saving…' : 'Save locations'}</button>
        </div>
      </form>
    </>
  );
}
