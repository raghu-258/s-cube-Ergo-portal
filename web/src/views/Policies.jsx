import { useState } from 'react';
import { Icon } from '../components/Icon.jsx';
import { ModalHeader } from '../components/ui.jsx';
import { fmtDate } from '../lib/format.js';
import { POLICY_CATEGORIES, safeLink } from '../lib/info.js';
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

  return (
    <>
      <div className="page-heading">
        <div>
          <div className="eyebrow">HR &amp; policies</div><h1>HR policies</h1>
          <p className="heading-copy">The rules and guidelines that apply to everyone at S Cube. Open a policy to read it in full.</p>
        </div>
        {admin && <button className="primary-button" onClick={() => openModal(<PolicyForm />, 'modal wide')}><span>＋</span> Add a policy</button>}
      </div>
      {policies.length > 0 && (
        <div className="toolbar">
          <div className="chip-row" role="group" aria-label="Filter by category">
            {cats.map((c) => <button key={c} className="filter-chip" aria-pressed={c === active} onClick={() => setFilter(c)}>{c}</button>)}
          </div>
          <input className="search" type="search" placeholder="Search policies" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search policies" />
        </div>
      )}
      {list.length ? (
        <div className="policy-grid">
          {list.map((p) => (
            <button key={p.id} className="policy-card" onClick={() => openModal(<PolicyDrawer id={p.id} />, 'drawer')}>
              <span className="policy-icon"><Icon name="policy" size={20} /></span>
              <span className="tag">{p.category}</span>
              <strong>{p.title}</strong>
              {p.summary && <span className="policy-sum">{p.summary}</span>}
              <span className="policy-meta">Updated {fmtDate(p.updatedAt)}{p.link ? ' · Document attached' : ''}</span>
            </button>
          ))}
        </div>
      ) : (
        <section className="panel empty-panel">
          <Icon name="policy" size={28} />
          <p>{policies.length ? 'No policies match your search.' : admin ? 'No policies yet. Add the first one with “Add a policy”.' : 'HR policies will appear here once HR adds them.'}</p>
        </section>
      )}
    </>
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
      {link && <a className="primary-button doc-link" href={link} target="_blank" rel="noreferrer"><Icon name="external" size={16} /> Open the policy document</a>}
      {p.body && <div className="prose">{p.body.split(/\n{2,}/).map((t, i) => <p key={i}>{t}</p>)}</div>}
      {me.role === 'admin' && (
        <div className="modal-actions"><button className="ghost-button" onClick={() => openModal(<PolicyForm item={p} />, 'modal wide')}><Icon name="edit" size={15} /> Edit policy</button></div>
      )}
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
        <p className="reach-note">For a PDF, upload it to Google Drive, share it with the company, and paste its link here.</p>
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
