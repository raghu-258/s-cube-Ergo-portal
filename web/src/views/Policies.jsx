import { useState } from 'react';
import { Icon } from '../components/Icon.jsx';
import { Slides } from '../components/Slides.jsx';
import { Bar, ModalHeader } from '../components/ui.jsx';
import { api } from '../lib/api.js';
import { fmtDate } from '../lib/format.js';
import { POLICY_CATEGORIES, safeLink } from '../lib/info.js';
import { fileToSlides } from '../lib/slides.js';
import { usePortal } from '../portal.jsx';

export function Policies() {
  const { data, me, openModal } = usePortal();
  const admin = me.role === 'admin';
  const policies = data.content.policies;
  const [filter, setFilter] = useState('All');
  const [q, setQ] = useState('');
  const cats = ['All', ...new Set(policies.map((p) => p.category))];
  const active = cats.includes(filter) ? filter : 'All';
  const needle = q.trim().toLowerCase();
  const list = policies.filter((p) => (active === 'All' || p.category === active)
    && (!needle || `${p.title} ${p.summary} ${p.body} ${p.category}`.toLowerCase().includes(needle)));
  const decks = list.filter((p) => p.slides.length);
  const docs = list.filter((p) => !p.slides.length);

  return (
    <>
      <div className="page-heading">
        <div>
          <div className="eyebrow">HR &amp; policies</div><h1>HR policies</h1>
          <p className="heading-copy">The rules and guidelines that apply to everyone at S Cube. Open a policy to read it in full.</p>
        </div>
        {admin && (
          <div className="heading-actions">
            <button className="ghost-button" onClick={() => openModal(<PolicyForm />, 'modal wide')}><Icon name="plus" size={15} /> Add a policy</button>
            <button className="primary-button" onClick={() => openModal(<DeckForm />, 'modal wide')}><Icon name="upload" size={15} /> Upload PPT</button>
          </div>
        )}
      </div>
      {policies.length > 0 && (
        <div className="toolbar">
          <div className="chip-row" role="group" aria-label="Filter by category">
            {cats.map((c) => <button key={c} className="filter-chip" aria-pressed={c === active} onClick={() => setFilter(c)}>{c}</button>)}
          </div>
          <input className="search" type="search" placeholder="Search policies" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search policies" />
        </div>
      )}
      {decks.length > 0 && <Presentations decks={decks} />}
      {docs.length > 0 && (
        <div className="policy-grid">
          {docs.map((p) => (
            <button key={p.id} className="policy-card" onClick={() => openModal(<PolicyDrawer id={p.id} />, 'drawer')}>
              <span className="policy-icon"><Icon name="policy" size={20} /></span>
              <span className="tag">{p.category}</span>
              <strong>{p.title}</strong>
              {p.summary && <span className="policy-sum">{p.summary}</span>}
              <span className="policy-meta">Updated {fmtDate(p.updatedAt)}{p.link ? ' · Document attached' : ''}</span>
            </button>
          ))}
        </div>
      )}
      {!list.length && (
        <section className="panel empty-panel">
          <Icon name="policy" size={28} />
          <p>{policies.length ? 'No policies match your search.' : admin ? 'No policies yet. Upload a PowerPoint with “Upload PPT”, or write one with “Add a policy”.' : 'HR policies will appear here once HR adds them.'}</p>
        </section>
      )}
    </>
  );
}

// The presentation being read, with the others listed beside it.
function Presentations({ decks }) {
  const { me, openModal } = usePortal();
  const [picked, setPicked] = useState(null);
  const p = decks.find((d) => d.id === picked) || decks[0];
  return (
    <section className={`decks${decks.length > 1 ? ' many' : ''}`} aria-label="Presentations">
      <article className="deck">
        <div className="deck-head">
          <div><span className="tag">{p.category}</span><h2>{p.title}</h2>{p.summary && <p>{p.summary}</p>}</div>
          {me.role === 'admin' && <button className="icon-button" onClick={() => openModal(<DeckForm item={p} />, 'modal wide')} aria-label={`Edit ${p.title}`} data-tip="Edit"><Icon name="edit" size={16} /></button>}
        </div>
        <Slides key={p.slides[0]} slides={p.slides} title={p.title} />
      </article>
      {decks.length > 1 && (
        <div className="deck-list">
          {decks.map((d) => (
            <button key={d.id} className="deck-pick" aria-pressed={d.id === p.id} onClick={() => setPicked(d.id)}>
              <img src={d.slides[0]} alt="" loading="lazy" />
              <span><strong>{d.title}</strong><small>{d.category} · {d.slides.length} {d.slides.length === 1 ? 'slide' : 'slides'}</small></span>
            </button>
          ))}
        </div>
      )}
    </section>
  );
}

export function PolicyDrawer({ id }) {
  const { data, me, openModal } = usePortal();
  const p = data.content.policies.find((x) => x.id === id);
  if (!p) return <><ModalHeader title="Policy" /><p className="muted">This policy was removed.</p></>;
  const link = safeLink(p.link);
  return (
    <>
      <ModalHeader eyebrow={`${p.category} · Updated ${fmtDate(p.updatedAt)}`} title={p.title} />
      {p.summary && <p className="lead">{p.summary}</p>}
      {p.slides.length > 0 && <Slides slides={p.slides} title={p.title} />}
      {link && <a className="primary-button doc-link" href={link} target="_blank" rel="noreferrer"><Icon name="external" size={16} /> Open the policy document</a>}
      {p.body && <div className="prose">{p.body.split(/\n{2,}/).map((t, i) => <p key={i}>{t}</p>)}</div>}
      {me.role === 'admin' && (
        <div className="modal-actions"><button className="ghost-button" onClick={() => openModal(p.slides.length ? <DeckForm item={p} /> : <PolicyForm item={p} />, 'modal wide')}><Icon name="edit" size={15} /> Edit policy</button></div>
      )}
    </>
  );
}

// Upload a PowerPoint: pick the file, check the slides, save. The title is filled in from the file name.
function DeckForm({ item }) {
  const { data, saveContent, closeModal, toast } = usePortal();
  const [form, setForm] = useState({ title: item ? item.title : '', category: item ? item.category : POLICY_CATEGORIES[0], summary: item ? item.summary : '' });
  const [slides, setSlides] = useState(null); // newly converted slides (base64)
  const [step, setStep] = useState(null); // { label, pct } while converting or uploading
  const [armed, setArmed] = useState(false);
  const [error, setError] = useState('');
  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }));
  const cats = [...new Set([...POLICY_CATEGORIES, ...data.content.policies.map((p) => p.category)])];
  const shown = slides ? slides.map((s) => `data:image/jpeg;base64,${s}`) : item ? item.slides : [];

  const pick = async (file) => {
    if (!file) return;
    setError('');
    setStep({ label: 'Reading the slides…', pct: 0 });
    try {
      setSlides(await fileToSlides(file, (x) => setStep({ label: 'Reading the slides…', pct: Math.round(x * 100) })));
      const name = file.name.replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' ').trim();
      setForm((f) => ({ ...f, title: f.title || name.slice(0, 160) }));
    } catch (e) {
      setError(e.message);
    }
    setStep(null);
  };
  const run = async (fn, msg) => {
    setError('');
    try {
      await fn();
      toast(msg);
      closeModal();
    } catch (e) {
      setError(e.message);
      setStep(null);
    }
  };
  const submit = (e) => {
    e.preventDefault();
    if (!shown.length) return setError('Choose a PowerPoint or PDF file.');
    if (!form.title.trim()) return setError('Add a title.');
    return run(async () => {
      setStep({ label: 'Saving…', pct: 0 });
      const body = { ...form, body: item ? item.body : '', link: (item && item.link) || '' };
      if (slides) {
        body.slides = [];
        for (const [i, s] of slides.entries()) {
          body.slides.push((await api('/policy-slides', { method: 'POST', body: { data: s } })).id);
          setStep({ label: 'Saving…', pct: Math.round(((i + 1) / slides.length) * 100) });
        }
      }
      await (item ? saveContent('PUT', `/policies/${item.id}`, body) : saveContent('POST', '/policies', body));
    }, item ? 'Presentation saved' : 'Presentation added');
  };
  const remove = () => {
    if (!armed) { setArmed(true); return; }
    setStep({ label: 'Removing…', pct: 100 });
    run(() => saveContent('DELETE', `/policies/${item.id}`), `Removed “${item.title}”`);
  };

  return (
    <>
      <ModalHeader eyebrow="HR policies" title={item ? 'Edit presentation' : 'Upload a presentation'} />
      <form className="stack-form" onSubmit={submit} noValidate>
        <label className={`deck-drop${shown.length ? ' small' : ''}`}
          onDragOver={(e) => e.preventDefault()} onDrop={(e) => { e.preventDefault(); if (!step) pick(e.dataTransfer.files[0]); }}>
          <input type="file" accept=".pptx,.ppsx,.ppt,.pdf" disabled={!!step} onChange={(e) => { pick(e.target.files[0]); e.target.value = ''; }} />
          <Icon name="upload" size={shown.length ? 16 : 26} />
          <strong>{shown.length ? 'Choose a different file' : 'Choose a PowerPoint file, or drop it here'}</strong>
          {!shown.length && <small>.pptx or PDF, up to 60 slides</small>}
        </label>
        {step && <div className="upload-progress" role="status"><Bar pct={step.pct} /><small>{step.label}</small></div>}
        {shown.length > 0 && <Slides key={shown[0].slice(-40) + shown.length} slides={shown} title="Preview" />}
        {slides && <p className="fine">Check the slides before saving. Animations and videos aren’t shown. If a slide looks wrong, save the file as a PDF in PowerPoint and upload that instead.</p>}
        <div className="form-grid">
          <div className="field full">
            <label htmlFor="deck-title">Title</label>
            <input id="deck-title" value={form.title} maxLength={160} onChange={set('title')} placeholder="Leave policy 2027" />
          </div>
          <div className="field full">
            <label htmlFor="deck-cat">Category</label>
            <input id="deck-cat" list="deck-cats" value={form.category} maxLength={60} onChange={set('category')} />
            <datalist id="deck-cats">{cats.map((c) => <option key={c} value={c} />)}</datalist>
          </div>
          <div className="field full">
            <label htmlFor="deck-sum">Short summary <span className="muted">(optional)</span></label>
            <textarea id="deck-sum" rows={2} value={form.summary} maxLength={600} onChange={set('summary')} />
          </div>
        </div>
        {error && <p className="field-error" role="alert">{error}</p>}
        <div className="modal-actions spread">
          {item ? <button type="button" className={`row-link danger${armed ? ' armed' : ''}`} disabled={!!step} onClick={remove}>{armed ? 'Confirm remove' : 'Remove presentation'}</button> : <span />}
          <span className="modal-actions">
            <button type="button" className="ghost-button" onClick={closeModal}>Cancel</button>
            <button type="submit" className="primary-button" disabled={!!step}>{item ? 'Save' : 'Add presentation'}</button>
          </span>
        </div>
      </form>
    </>
  );
}

function PolicyForm({ item }) {
  const { data, saveContent, closeModal, toast } = usePortal();
  const [form, setForm] = useState({
    title: item ? item.title : '', category: item ? item.category : POLICY_CATEGORIES[0],
    summary: item ? item.summary : '', body: item ? item.body : '', link: (item && item.link) || '',
  });
  const [armed, setArmed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }));
  const cats = [...new Set([...POLICY_CATEGORIES, ...data.content.policies.map((p) => p.category)])];

  const run = async (fn, msg) => {
    setBusy(true);
    setError('');
    try {
      await fn();
      toast(msg);
      closeModal();
    } catch (e) {
      setError(e.message);
      setBusy(false);
    }
  };
  const submit = (e) => {
    e.preventDefault();
    if (!form.title.trim()) return setError('Add a title.');
    if (form.link.trim() && !safeLink(form.link.trim())) return setError('The document link should start with https://');
    return run(() => (item ? saveContent('PUT', `/policies/${item.id}`, form) : saveContent('POST', '/policies', form)), item ? 'Policy saved' : 'Policy added');
  };
  const remove = () => {
    if (!armed) { setArmed(true); return; }
    run(() => saveContent('DELETE', `/policies/${item.id}`), `Removed “${item.title}”`);
  };

  return (
    <>
      <ModalHeader eyebrow="HR policies" title={item ? 'Edit policy' : 'Add a policy'} />
      <form className="stack-form" onSubmit={submit} noValidate>
        <div className="form-grid">
          <div className="field full">
            <label htmlFor="pol-title">Title</label>
            <input id="pol-title" value={form.title} maxLength={160} onChange={set('title')} placeholder="Code of conduct" />
          </div>
          <div className="field">
            <label htmlFor="pol-cat">Category</label>
            <input id="pol-cat" list="pol-cats" value={form.category} maxLength={60} onChange={set('category')} />
            <datalist id="pol-cats">{cats.map((c) => <option key={c} value={c} />)}</datalist>
          </div>
          <div className="field">
            <label htmlFor="pol-link">Document link <span className="muted">(optional)</span></label>
            <input id="pol-link" type="url" value={form.link} maxLength={500} onChange={set('link')} placeholder="https://drive.google.com/…" />
          </div>
          <div className="field full">
            <label htmlFor="pol-sum">Short summary</label>
            <textarea id="pol-sum" rows={2} value={form.summary} maxLength={600} onChange={set('summary')} placeholder="One or two lines shown on the card" />
          </div>
          <div className="field full">
            <label htmlFor="pol-body">Full text <span className="muted">(optional; leave a blank line between paragraphs)</span></label>
            <textarea id="pol-body" rows={8} value={form.body} maxLength={20000} onChange={set('body')} />
          </div>
        </div>
        <p className="reach-note">To show slides on this page, use “Upload PPT” instead. For other documents, share them in Google Drive and paste the link here.</p>
        {error && <p className="field-error">{error}</p>}
        <div className="modal-actions spread">
          {item ? <button type="button" className={`row-link danger${armed ? ' armed' : ''}`} disabled={busy} onClick={remove}>{armed ? 'Confirm remove' : 'Remove policy'}</button> : <span />}
          <span className="modal-actions">
            <button type="button" className="ghost-button" onClick={closeModal}>Cancel</button>
            <button type="submit" className="primary-button" disabled={busy}>{busy ? 'Saving…' : item ? 'Save' : 'Add policy'}</button>
          </span>
        </div>
      </form>
    </>
  );
}
