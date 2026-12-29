import { useState } from 'react';
import { fmtDate, fmtRel } from '../lib/format.js';
import { usePortal } from '../portal.jsx';
import { Icon } from './Icon.jsx';
import { ModalHeader } from './ui.jsx';

// Newest first, pinned ones on top.
export const sortedAnnouncements = (list) => [...list].sort((a, b) => (b.pinned - a.pinned) || b.at - a.at);

const Paragraphs = ({ text }) => text.split(/\n{2,}/).map((p, i) => <p key={i}>{p}</p>);

export function AnnouncementDrawer({ id }) {
  const { data, me, openModal } = usePortal();
  const a = data.content.announcements.find((x) => x.id === id);
  if (!a) return <><ModalHeader title="Announcement" /><p className="muted">This announcement was removed.</p></>;
  return (
    <>
      <ModalHeader eyebrow={`${a.pinned ? 'Pinned · ' : ''}${fmtDate(a.at)}`} title={a.title} />
      <div className="prose">{a.body ? <Paragraphs text={a.body} /> : <p className="muted">No further details.</p>}</div>
      <div className="modal-actions spread">
        <button className="text-button" onClick={() => openModal(<AllAnnouncements />, 'drawer')}>All announcements</button>
        {me.role === 'admin' && <button className="ghost-button" onClick={() => openModal(<AnnouncementForm item={a} />)}><Icon name="edit" size={15} /> Edit</button>}
      </div>
    </>
  );
}

export function AllAnnouncements() {
  const { data, me, openModal } = usePortal();
  const list = sortedAnnouncements(data.content.announcements);
  return (
    <>
      <ModalHeader eyebrow={`${list.length} posted`} title="Announcements" />
      {me.role === 'admin' && (
        <button className="primary-button" onClick={() => openModal(<AnnouncementForm />)}><span>＋</span> New announcement</button>
      )}
      {list.length ? (
        <div className="ann-list">
          {list.map((a) => (
            <button key={a.id} className={`ann-row${a.pinned ? ' pinned' : ''}`} onClick={() => openModal(<AnnouncementDrawer id={a.id} />, 'drawer')}>
              <span className="ann-text"><strong>{a.title}</strong><small>{a.pinned ? 'Pinned · ' : ''}{fmtRel(a.at)}</small></span>
              <Icon name="chevron" size={16} />
            </button>
          ))}
        </div>
      ) : <p className="muted">No announcements yet.</p>}
    </>
  );
}

export function AnnouncementForm({ item }) {
  const { saveContent, openModal, closeModal, toast } = usePortal();
  const [form, setForm] = useState({ title: item ? item.title : '', body: item ? item.body : '', pinned: item ? item.pinned : false });
  const [armed, setArmed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const run = async (fn, done) => {
    setBusy(true);
    setError('');
    try {
      await fn();
      done();
    } catch (e) {
      setError(e.message);
      setBusy(false);
    }
  };
  const submit = (e) => {
    e.preventDefault();
    if (!form.title.trim()) return setError('Add a title.');
    return run(
      () => (item ? saveContent('PUT', `/announcements/${item.id}`, form) : saveContent('POST', '/announcements', form)),
      () => { toast(item ? 'Announcement saved' : 'Announcement posted. Everyone sees it on their dashboard.'); closeModal(); },
    );
  };
  const remove = () => {
    if (!armed) { setArmed(true); return; }
    run(() => saveContent('DELETE', `/announcements/${item.id}`), () => { toast('Announcement removed'); openModal(<AllAnnouncements />, 'drawer'); });
  };

  return (
    <>
      <ModalHeader eyebrow="Announcements" title={item ? 'Edit announcement' : 'New announcement'} />
      <form className="stack-form" onSubmit={submit} noValidate>
        <div className="field">
          <label htmlFor="ann-title">Title</label>
          <input id="ann-title" value={form.title} maxLength={160} onChange={(e) => setForm({ ...form, title: e.target.value })} placeholder="Holiday list 2027 is out" />
        </div>
        <div className="field">
          <label htmlFor="ann-body">Details <span className="muted">(optional)</span></label>
          <textarea id="ann-body" rows={6} value={form.body} maxLength={6000} onChange={(e) => setForm({ ...form, body: e.target.value })} />
        </div>
        <label className="check"><input type="checkbox" checked={form.pinned} onChange={(e) => setForm({ ...form, pinned: e.target.checked })} /> Pin to the top of the dashboard</label>
        {error && <p className="field-error">{error}</p>}
        <div className="modal-actions spread">
          {item ? <button type="button" className={`row-link danger${armed ? ' armed' : ''}`} disabled={busy} onClick={remove}>{armed ? 'Confirm remove' : 'Remove'}</button> : <span />}
          <span className="modal-actions">
            <button type="button" className="ghost-button" onClick={closeModal}>Cancel</button>
            <button type="submit" className="primary-button" disabled={busy}>{busy ? 'Saving…' : item ? 'Save' : 'Post'}</button>
          </span>
        </div>
      </form>
    </>
  );
}
