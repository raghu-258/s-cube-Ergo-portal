import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { CATEGORIES } from '../lib/format.js';
import { sectionsOf } from '../lib/progress.js';
import { usePortal } from '../portal.jsx';
import { ModalHeader } from './ui.jsx';
import { UploadProgress, VideoDrop, lectureFromForm, uploadPicked, useVideoFile } from './VideoPicker.jsx';

// Publishes a new course with its first video. More videos are added later with AddLectureModal.
export function UploadModal() {
  const { data, me, requestUpload, publishCourse, closeModal, toast } = usePortal();
  const navigate = useNavigate();
  const cats = [...new Set([...CATEGORIES, ...data.courses.map((c) => c.category)])];
  const [form, setForm] = useState({ yt: '', title: '', video: '', section: 'Introduction', category: cats[0], mins: '', desc: '', required: false });
  const [picked, choose] = useVideoFile((name) => setForm((f) => ({ ...f, video: f.video || name, title: f.title || name })));
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(null); // null | 'uploading' | 'publishing'
  const [progress, setProgress] = useState(0);
  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.type === 'checkbox' ? e.target.checked : e.target.value }));

  const submit = async (e) => {
    e.preventDefault();
    setError('');
    const title = form.title.trim();
    let lecture;
    try {
      lecture = lectureFromForm({ picked, yt: form.yt, mins: form.mins, title: form.video || title, section: form.section || 'Introduction' });
    } catch (err) { return setError(err.message); }
    if (!title) return setError('Add a course title.');
    const desc = form.desc.trim() || `A new course from ${me.name}.`;
    try {
      setBusy('uploading');
      lecture = await uploadPicked(picked, lecture, requestUpload, setProgress);
      setBusy('publishing');
      const course = await publishCourse({
        title, short: title.length > 18 ? `${title.slice(0, 16).trim()}…` : title, category: form.category, desc,
        required: form.required, lecture,
      });
      closeModal();
      toast(`Published “${title}” to all ${data.users.length} employees`);
      navigate(`/watch/${course.id}`);
    } catch (err) {
      setError(err.message);
      setBusy(null);
    }
  };

  const needMins = (picked?.file && !picked.duration) || (!picked?.file && form.yt.trim());
  return (
    <>
      <ModalHeader eyebrow="Admin" title="Upload a course" />
      <form onSubmit={submit} noValidate style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
        <VideoDrop picked={picked} onChoose={choose} disabled={!!busy} />
        {!picked?.file && (
          <div className="field"><label htmlFor="up-yt">Or paste a YouTube link</label><input id="up-yt" type="url" placeholder="https://youtu.be/…" value={form.yt} onChange={set('yt')} /></div>
        )}
        <div className="form-grid">
          <div className="field full"><label htmlFor="up-title">Course title</label><input id="up-title" type="text" placeholder="e.g. AI for faster month-end close" value={form.title} onChange={set('title')} /></div>
          <div className="field"><label htmlFor="up-section">First section</label><input id="up-section" type="text" placeholder="Introduction" value={form.section} onChange={set('section')} /></div>
          <div className="field"><label htmlFor="up-video">Title of this video</label><input id="up-video" type="text" placeholder="e.g. Welcome" value={form.video} onChange={set('video')} /></div>
          <div className="field"><label htmlFor="up-cat">Category</label><select id="up-cat" value={form.category} onChange={set('category')}>{cats.map((c) => <option key={c}>{c}</option>)}</select></div>
          {needMins && (
            <div className="field"><label htmlFor="up-mins">Length (minutes)</label><input id="up-mins" type="number" min="1" step="0.5" placeholder={form.yt ? 'read from YouTube' : '10'} value={form.mins} onChange={set('mins')} /></div>
          )}
          <div className="field full"><label htmlFor="up-desc">Short description</label><textarea id="up-desc" placeholder="What will people be able to do after watching?" value={form.desc} onChange={set('desc')} /></div>
          <label className="check full" htmlFor="up-req"><input id="up-req" type="checkbox" checked={form.required} onChange={set('required')} /> Required for all employees</label>
        </div>
        <p className="reach-note">Publishing makes this course visible to all {data.users.length} employees straight away. You can add more videos and sections to it at any time.</p>
        {busy === 'uploading' && picked?.file && <UploadProgress progress={progress} />}
        {error && <p className="field-error">{error}</p>}
        <div className="modal-actions">
          <button type="button" className="ghost-button" onClick={closeModal} disabled={!!busy}>Cancel</button>
          <button type="submit" className="primary-button" disabled={!!busy}>{busy === 'uploading' ? 'Uploading…' : busy === 'publishing' ? 'Publishing…' : 'Publish course'}</button>
        </div>
      </form>
    </>
  );
}

// Adds a video to an existing course, in one of its sections or a new one.
export function AddLectureModal({ courseId, section }) {
  const { data, requestUpload, addLecture, closeModal, toast } = usePortal();
  const course = data.courses.find((c) => c.id === courseId);
  const sections = course ? sectionsOf(course).map((s) => s.name) : [];
  const NEW = '__new__';
  const [form, setForm] = useState({ yt: '', video: '', section: section || sections[sections.length - 1] || NEW, newSection: '', mins: '' });
  const [picked, choose] = useVideoFile((name) => setForm((f) => ({ ...f, video: f.video || name })));
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(null);
  const [progress, setProgress] = useState(0);
  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }));
  if (!course) return null;

  const submit = async (e) => {
    e.preventDefault();
    setError('');
    const sec = form.section === NEW ? form.newSection.trim() : form.section;
    if (!sec) return setError('Name the new section.');
    let lecture;
    try {
      lecture = lectureFromForm({ picked, yt: form.yt, mins: form.mins, title: form.video, section: sec });
    } catch (err) { return setError(err.message); }
    try {
      setBusy('uploading');
      lecture = await uploadPicked(picked, lecture, requestUpload, setProgress);
      setBusy('publishing');
      await addLecture(course.id, lecture);
      closeModal();
      toast(`Added “${lecture.title}” to ${course.title}`);
    } catch (err) {
      setError(err.message);
      setBusy(null);
    }
  };

  const needMins = (picked?.file && !picked.duration) || (!picked?.file && form.yt.trim());
  return (
    <>
      <ModalHeader eyebrow={course.title} title="Add a video" />
      <form onSubmit={submit} noValidate style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
        <VideoDrop picked={picked} onChoose={choose} disabled={!!busy} />
        {!picked?.file && (
          <div className="field"><label htmlFor="al-yt">Or paste a YouTube link</label><input id="al-yt" type="url" placeholder="https://youtu.be/…" value={form.yt} onChange={set('yt')} /></div>
        )}
        <div className="form-grid">
          <div className="field full"><label htmlFor="al-video">Video title</label><input id="al-video" type="text" placeholder="e.g. How LLMs and chatbots work" value={form.video} onChange={set('video')} /></div>
          <div className="field">
            <label htmlFor="al-section">Section</label>
            <select id="al-section" value={form.section} onChange={set('section')}>
              {sections.map((s) => <option key={s} value={s}>{s}</option>)}
              <option value={NEW}>＋ New section…</option>
            </select>
          </div>
          {form.section === NEW && (
            <div className="field"><label htmlFor="al-new">New section name</label><input id="al-new" type="text" placeholder="e.g. Hands-on practice" value={form.newSection} onChange={set('newSection')} /></div>
          )}
          {needMins && (
            <div className="field"><label htmlFor="al-mins">Length (minutes)</label><input id="al-mins" type="number" min="1" step="0.5" placeholder={form.yt ? 'read from YouTube' : '10'} value={form.mins} onChange={set('mins')} /></div>
          )}
        </div>
        <p className="reach-note">The video is added to the end of its section and shows up for everyone straight away.</p>
        {busy === 'uploading' && picked?.file && <UploadProgress progress={progress} />}
        {error && <p className="field-error">{error}</p>}
        <div className="modal-actions">
          <button type="button" className="ghost-button" onClick={closeModal} disabled={!!busy}>Cancel</button>
          <button type="submit" className="primary-button" disabled={!!busy}>{busy === 'uploading' ? 'Uploading…' : busy === 'publishing' ? 'Adding…' : 'Add video'}</button>
        </div>
      </form>
    </>
  );
}
