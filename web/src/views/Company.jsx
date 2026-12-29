import { useState } from 'react';
import { Icon } from '../components/Icon.jsx';
import { ModalHeader } from '../components/ui.jsx';
import { safeLink } from '../lib/info.js';
import { usePortal } from '../portal.jsx';

export function About() {
  const { data, me, openModal } = usePortal();
  const { about, locations } = data.content;
  const [first, ...rest] = about.text.split(/\n{2,}/).filter(Boolean);
  return (
    <>
      <div className="page-heading">
        <div><div className="eyebrow">About company</div><h1>About S Cube</h1></div>
        {me.role === 'admin' && <button className="ghost-button" onClick={() => openModal(<AboutForm />, 'modal wide')}><Icon name="edit" size={15} /> Edit page</button>}
      </div>
      <section className="about-hero">
        <div className="about-copy">
          <img src="/scube-mark.png" alt="" width="48" height="48" />
          {first ? <p className="about-lead">{first}</p> : <p className="about-lead">Nothing here yet.</p>}
        </div>
        <div className="about-facts">
          <div><strong>Since 2014</strong><span>Established in September 2014</span></div>
          <div><strong>Humanscale</strong><span>Authorised manufacturing &amp; distribution partner</span></div>
          <div><strong>1,00,000+</strong><span>ergonomic chairs assembled in India</span></div>
          <div><strong>{locations.length} {locations.length === 1 ? 'centre' : 'centres'}</strong><span>{locations.map((l) => l.city).join(' · ')}</span></div>
        </div>
      </section>
      {rest.length > 0 && (
        <section className="about-sections">
          {rest.map((t, i) => {
            // A paragraph whose first line is short and followed by more lines reads as a titled section.
            const [head, ...lines] = t.split('\n');
            const titled = lines.length > 0 && head.length <= 40;
            return (
              <article key={i} className="panel prose">
                {titled ? <><h2>{head}</h2><p>{lines.join('\n')}</p></> : <p>{t}</p>}
              </article>
            );
          })}
        </section>
      )}
      <a className="text-button" href="https://www.scube-ergo.com/" target="_blank" rel="noreferrer">Visit scube-ergo.com <span>↗</span></a>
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
          <span className="fine">The first paragraph is shown large at the top. Leave a blank line between paragraphs.</span>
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
