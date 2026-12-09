import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { CelebrationsPanel } from '../components/Celebrations.jsx';
import { ActivityList, Avatar, Bar, ModalHeader, ProgressRows, Ring, Thumb } from '../components/ui.jsx';
import { AddLectureModal, UploadModal } from '../components/UploadModal.jsx';
import { COMPLETE_AT, DAY, byNewest, firstName, fmtClock, fmtDate, fmtDur, fmtRel, greeting, heatClass, todayLabel } from '../lib/format.js';
import { MONTHS, isoDate, startOfToday } from '../lib/celebrations.js';
import { courseStats, pctOf, userStats } from '../lib/progress.js';
import { usePortal } from '../portal.jsx';

export function Overview() {
  const { data, me, openModal } = usePortal();
  const navigate = useNavigate();
  const { users, courses, progress } = data;
  const n = users.length;
  const stats = users.map((p) => ({ p, s: userStats(progress, courses, p.id) }));
  const avg = n ? Math.round(stats.reduce((a, x) => a + x.s.pct, 0) / n) : 0;
  const active = stats.filter((x) => Date.now() - x.s.last < 7 * DAY).length;
  const secs = stats.reduce((a, x) => a + x.s.watched, 0);
  const req = courses.filter((c) => c.required);
  const reqDone = users.filter((p) => req.every((c) => pctOf(progress, p.id, c) >= COMPLETE_AT)).length;
  const recent = [...stats].sort((a, b) => b.s.last - a.s.last).slice(0, 5);

  return (
    <>
      <div className="page-heading">
        <div>
          <div className="eyebrow"><span className="live-dot" />{todayLabel()}</div>
          <h1>{greeting()}, {firstName(me.name)}<span className="accent-dot">.</span></h1>
          <p className="heading-copy">Here is how {n} {n === 1 ? 'employee is' : 'employees are'} getting on with the AI course library. Updates every minute.</p>
        </div>
        <div className="heading-actions">
          <button className="ghost-button" onClick={() => openModal(<PersonForm />, 'modal wide')}><span>＋</span> Register employee</button>
          <button className="primary-button" onClick={() => openModal(<UploadModal />, 'modal wide')}><span>＋</span> Upload a course</button>
        </div>
      </div>
      <section className="kpi-grid">
        <article className="kpi"><span className="kpi-label">Team completion</span><span className="kpi-value tnum">{avg}<span>%</span></span><span className="kpi-sub">average profile completion</span></article>
        <article className="kpi"><span className="kpi-label">Active this week</span><span className="kpi-value tnum">{active}<span>/{n}</span></span><span className="kpi-sub">{n - active ? `${n - active} not seen in 7+ days` : 'everyone watched something'}</span></article>
        <article className="kpi"><span className="kpi-label">Video watched</span><span className="kpi-value tnum">{(secs / 3600).toFixed(1)}<span> h</span></span><span className="kpi-sub">across all courses and people</span></article>
        <article className="kpi">
          <span className="kpi-label">Required courses done</span><span className="kpi-value tnum">{reqDone}<span>/{n}</span></span>
          <span className={`kpi-sub ${reqDone === n ? 'status-good' : 'status-crit'}`}>{req.length ? (reqDone === n ? '✓ Everyone is up to date' : `● ${n - reqDone} people still to finish`) : 'No required courses set'}</span>
        </article>
      </section>
      <section className="content-grid">
        <article className="panel">
          <div className="panel-heading">
            <div><div className="eyebrow">By course</div><h2>Average share watched</h2><p>Per employee, across {n} people. Select a course to see who has watched it.</p></div>
            <button className="text-button" onClick={() => navigate('/admin/courses')}>Manage courses <span>↗</span></button>
          </div>
          <div className="perf-list">
            {[...courses].sort(byNewest).map((c) => {
              const cs = courseStats(progress, users, c);
              return (
                <button key={c.id} className="perf-row" onClick={() => openModal(<CourseDrawer id={c.id} />, 'drawer')} data-tip={`${cs.done} of ${n} completed · ${cs.started} started`}>
                  <span className="perf-name">{c.title}{c.required && <span className="tag tag-req">Required</span>}</span>
                  <Bar pct={cs.avg} /><span className="perf-val tnum">{cs.avg}%</span>
                </button>
              );
            })}
            {!courses.length && <p className="muted">No courses yet. Upload the first one.</p>}
          </div>
        </article>
        <article className="panel">
          <div className="panel-heading"><div><div className="eyebrow">Live</div><h2>Recent activity</h2></div></div>
          <ActivityList limit={7} />
        </article>
      </section>
      <CelebrationsPanel />
      <section className="panel">
        <div className="panel-heading">
          <div><div className="eyebrow">Most recently active</div><h2>People</h2></div>
          <button className="text-button" onClick={() => navigate('/admin/people')}>See everyone <span>↗</span></button>
        </div>
        <div className="table-wrap"><table>
          <thead><tr><th>Employee</th><th>Department</th><th>Completed</th><th>Profile completion</th><th>Last active</th></tr></thead>
          <tbody>
            {recent.map(({ p, s }) => (
              <tr key={p.id} className="clickable" onClick={() => openModal(<PersonDrawer id={p.id} />, 'drawer')}>
                <td><div className="employee"><Avatar user={p} /><span><strong>{p.name}</strong><small>{p.email}</small></span></div></td>
                <td>{p.dept || '–'}</td><td className="tnum">{s.done} / {courses.length}</td>
                <td><div className="table-progress"><Bar pct={s.pct} /><b className="tnum">{s.pct}%</b></div></td>
                <td>{fmtRel(s.last)}</td>
              </tr>
            ))}
          </tbody>
        </table></div>
      </section>
    </>
  );
}

export function Manage() {
  const { data, openModal, setRequired, removeCourse, toast } = usePortal();
  const navigate = useNavigate();
  const [armed, setArmed] = useState(null);
  const n = data.users.length;

  const toggleRequired = (c) => setRequired(c.id, !c.required).then(
    () => toast(!c.required ? `“${c.title}” is now required for everyone` : `“${c.title}” is now optional`),
    (e) => toast(e.message),
  );
  const remove = (c) => {
    if (armed !== c.id) {
      setArmed(c.id);
      setTimeout(() => setArmed((a) => (a === c.id ? null : a)), 3500);
      return;
    }
    removeCourse(c.id).then(() => toast(`Removed “${c.title}”`), (e) => toast(e.message));
  };

  return (
    <>
      <div className="page-heading">
        <div>
          <div className="eyebrow">Admin</div><h1>Manage courses</h1>
          <p className="heading-copy">Every course here is visible to all {n} employees. Add videos to a course at any time. Mark a course as required to track it on the overview.</p>
        </div>
        <button className="primary-button" onClick={() => openModal(<UploadModal />, 'modal wide')}><span>＋</span> Upload a course</button>
      </div>
      <section className="panel"><div className="table-wrap"><table>
        <thead><tr><th>Course</th><th>Length</th><th>Average watched</th><th>Completed</th><th>Published</th><th>Required</th><th /></tr></thead>
        <tbody>
          {[...data.courses].sort(byNewest).map((c) => {
            const cs = courseStats(data.progress, data.users, c);
            return (
              <tr key={c.id}>
                <td><div className="course-cell"><Thumb course={c} /><div>
                  <button onClick={() => openModal(<CourseDrawer id={c.id} />, 'drawer')}>{c.title}</button>
                  <small>{c.category} · {c.lectures.length} {c.lectures.length === 1 ? 'video' : 'videos'}</small>
                </div></div></td>
                <td className="tnum">{fmtClock(c.duration)}</td>
                <td><div className="table-progress"><Bar pct={cs.avg} /><b className="tnum">{cs.avg}%</b></div></td>
                <td className="tnum">{cs.done} / {n}</td>
                <td>{fmtDate(c.uploadedAt)}</td>
                <td><button className="switch" onClick={() => toggleRequired(c)} aria-pressed={c.required} aria-label={`Required: ${c.title}`}><span /></button></td>
                <td><div className="row-actions">
                  <button className="row-link" onClick={() => openModal(<AddLectureModal courseId={c.id} />, 'modal wide')}>＋ Add video</button>
                  <button className="row-link" onClick={() => navigate(`/watch/${c.id}`)}>Videos</button>
                  <button className="row-link" onClick={() => openModal(<CourseDrawer id={c.id} />, 'drawer')}>Who watched</button>
                  <button className={`row-link danger${armed === c.id ? ' armed' : ''}`} onClick={() => remove(c)}>{armed === c.id ? 'Confirm remove' : 'Remove'}</button>
                </div></td>
              </tr>
            );
          })}
          {!data.courses.length && <tr className="empty-row"><td colSpan={7}>No courses yet. Upload the first one.</td></tr>}
        </tbody>
      </table></div></section>
    </>
  );
}

const LEGEND = [['h0', 'Not started'], ['h1', '1–24%'], ['h2', '25–49%'], ['h3', '50–74%'], ['h4', `75–${COMPLETE_AT - 1}%`], ['h5', `${COMPLETE_AT}%+ completed`]];

const birthdayLabel = (b) => (b ? `${b.d} ${MONTHS[b.m - 1]}` : 'Not added');
const joinedLabel = (iso) => (iso ? new Date(`${iso}T00:00:00`).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' }) : 'Not added');

// Register a new employee (person = null) or edit someone's details. Used by admins only.
function PersonForm({ person }) {
  const { data, config, registerUser, updateUser, closeModal, openModal, toast } = usePortal();
  const editing = !!person;
  const [form, setForm] = useState({
    email: person ? person.email : '', name: person ? person.name : '', dept: person ? person.dept : '',
    day: person && person.birthday ? String(person.birthday.d) : '', month: person && person.birthday ? String(person.birthday.m) : '',
    joined: (person && person.joined) || '',
  });
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }));
  const today = isoDate(startOfToday());
  const domain = config ? config.domain : 'scube-ergo.com';
  const depts = [...new Set(data.users.map((u) => u.dept).filter(Boolean))].sort();

  const submit = async (e) => {
    e.preventDefault();
    setError('');
    const d = Number(form.day), m = Number(form.month);
    const email = form.email.trim().toLowerCase();
    if (!editing && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return setError(`Enter their full work email, like name@${domain}.`);
    if (!form.name.trim()) return setError('Add their name.');
    if (!d !== !m) return setError('Pick both the day and the month of the birthday, or leave both empty.');
    if (d && new Date(2000, m - 1, d).getMonth() !== m - 1) return setError(`${MONTHS[m - 1]} doesn’t have ${d} days.`);
    if (form.joined && (form.joined > today || form.joined < '1950-01-01')) return setError('Enter a joining date that isn’t in the future.');
    const body = { name: form.name.trim(), dept: form.dept.trim(), birthday: d ? { m, d } : null, joined: form.joined || null };
    setBusy(true);
    try {
      if (editing) {
        await updateUser(person.id, body);
        toast(`Saved ${body.name}’s details`);
        openModal(<PersonDrawer id={person.id} />, 'drawer');
      } else {
        await registerUser({ ...body, email });
        toast(`${body.name} is registered. They can sign in with ${email}.`);
        closeModal();
      }
    } catch (err) {
      setError(err.message);
      setBusy(false);
    }
  };

  return (
    <>
      <ModalHeader eyebrow={editing ? 'Edit employee' : 'New employee'} title={editing ? person.name : 'Register an employee'} />
      <p className="muted" style={{ marginTop: -6 }}>
        {editing
          ? 'Birthday and joining date drive the company-wide celebration emails. Only the day and month of the birthday are kept.'
          : 'Add someone before they first sign in. When they sign in with this work email, these details are already on their profile.'}
      </p>
      <form className="form-grid" onSubmit={submit} noValidate>
        <div className="field full">
          <label htmlFor="pr-email">Work email</label>
          <input id="pr-email" type="email" inputMode="email" placeholder={`name@${domain}`} value={form.email} onChange={set('email')} readOnly={editing} autoFocus={!editing} />
        </div>
        <div className="field"><label htmlFor="pr-name">Full name</label><input id="pr-name" value={form.name} onChange={set('name')} maxLength={80} autoFocus={editing} /></div>
        <div className="field">
          <label htmlFor="pr-dept">Department</label>
          <input id="pr-dept" list="pr-depts" value={form.dept} onChange={set('dept')} maxLength={80} placeholder="e.g. Sales" />
          <datalist id="pr-depts">{depts.map((x) => <option key={x} value={x} />)}</datalist>
        </div>
        <div className="field">
          <label htmlFor="pr-day">Date of birth (day &amp; month)</label>
          <div className="inline-field">
            <select id="pr-day" aria-label="Birthday day" value={form.day} onChange={set('day')}>
              <option value="">Day</option>
              {Array.from({ length: 31 }, (_, i) => <option key={i + 1} value={i + 1}>{i + 1}</option>)}
            </select>
            <select aria-label="Birthday month" value={form.month} onChange={set('month')}>
              <option value="">Month</option>
              {MONTHS.map((name, i) => <option key={name} value={i + 1}>{name}</option>)}
            </select>
          </div>
        </div>
        <div className="field"><label htmlFor="pr-joined">Date of joining</label><input id="pr-joined" type="date" min="1950-01-01" max={today} value={form.joined} onChange={set('joined')} /></div>
        {error && <p className="field-error full" role="alert">{error}</p>}
        <div className="modal-actions full">
          <button type="button" className="ghost-button" onClick={() => (editing ? openModal(<PersonDrawer id={person.id} />, 'drawer') : closeModal())}>Cancel</button>
          <button type="submit" className="primary-button" disabled={busy}>{busy ? 'Saving…' : editing ? 'Save details' : 'Register employee'}</button>
        </div>
      </form>
    </>
  );
}

export function People() {
  const { data, openModal } = usePortal();
  const [q, setQ] = useState('');
  const [dept, setDept] = useState('All');
  const depts = ['All', ...new Set(data.users.map((u) => u.dept || '–'))];
  const courses = [...data.courses].sort((a, b) => a.uploadedAt - b.uploadedAt);
  const needle = q.trim().toLowerCase();
  const rows = data.users
    .filter((p) => (dept === 'All' || (p.dept || '–') === dept) && (!needle || p.name.toLowerCase().includes(needle) || p.email.includes(needle)))
    .map((p) => ({ p, s: userStats(data.progress, data.courses, p.id) }))
    .sort((a, b) => b.s.pct - a.s.pct);

  return (
    <>
      <div className="page-heading">
        <div>
          <div className="eyebrow">Admin</div><h1>People & progress</h1>
          <p className="heading-copy">How much of each course every employee has watched. Register people before they sign in, or select anyone to see their profile and update their birthday and joining date.</p>
        </div>
        <button className="primary-button" onClick={() => openModal(<PersonForm />, 'modal wide')}><span>＋</span> Register employee</button>
      </div>
      <section className="panel">
        <div className="toolbar">
          <div className="toolbar-left">
            <input className="search" type="search" placeholder="Search by name or email" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search people" />
            <select className="select" value={dept} onChange={(e) => setDept(e.target.value)} aria-label="Department">{depts.map((d) => <option key={d}>{d}</option>)}</select>
          </div>
          <div className="heat-legend" aria-label="Colour key">{LEGEND.map(([k, l]) => <span key={k}><i className={k} />{l}</span>)}</div>
        </div>
        <div className="table-wrap"><table className="heat-table">
          <thead><tr><th>Employee</th><th>Profile completion</th>{courses.map((c) => <th key={c.id} className="hc" title={c.title}><span>{c.short}</span></th>)}</tr></thead>
          <tbody>
            {rows.map(({ p, s }) => (
              <tr key={p.id} className="clickable" onClick={() => openModal(<PersonDrawer id={p.id} />, 'drawer')}>
                <td><div className="employee"><Avatar user={p} /><span><strong>{p.name}</strong><small>{p.dept || 'No department'} · {p.signedIn === false ? 'Not signed in yet' : fmtRel(s.last)}</small></span></div></td>
                <td className="overall-cell"><div className="table-progress"><Bar pct={s.pct} /><b className="tnum">{s.pct}%</b></div></td>
                {courses.map((c) => {
                  const v = pctOf(data.progress, p.id, c);
                  return <td key={c.id} className="hc"><span className={`heat ${heatClass(v)}`} data-tip={`${p.name} · ${c.title}: ${v}% watched`}>{v ? `${v}%` : '–'}</span></td>;
                })}
              </tr>
            ))}
            {!rows.length && <tr className="empty-row"><td colSpan={courses.length + 2}>No one matches that search.</td></tr>}
          </tbody>
        </table></div>
      </section>
    </>
  );
}

function PersonDrawer({ id }) {
  const { data, me, setRole, removeUser, toast, openModal, closeModal } = usePortal();
  const [busy, setBusy] = useState(false);
  const [confirmRemove, setConfirmRemove] = useState(false);
  const p = data.users.find((u) => u.id === id);
  if (!p) return null;
  const remove = async () => {
    if (!confirmRemove) {
      setConfirmRemove(true);
      return;
    }
    setBusy(true);
    try {
      await removeUser(p.id);
      closeModal();
      toast(`Removed ${p.name} from the portal`);
    } catch (e) {
      toast(e.message);
      setBusy(false);
      setConfirmRemove(false);
    }
  };
  const st = userStats(data.progress, data.courses, id);
  const req = data.courses.filter((c) => c.required);
  const reqLeft = req.filter((c) => pctOf(data.progress, id, c) < COMPLETE_AT);
  const changeRole = async () => {
    setBusy(true);
    const role = p.role === 'admin' ? 'employee' : 'admin';
    try {
      await setRole(p.id, role);
      toast(role === 'admin' ? `${p.name} is now an admin` : `${p.name} is no longer an admin`);
    } catch (e) {
      toast(e.message);
    }
    setBusy(false);
  };
  return (
    <>
      <ModalHeader>
        <div className="acct-card"><Avatar user={p} size="lg" /><div><strong>{p.name}</strong><small>{p.email}{p.dept ? ` · ${p.dept}` : ''}</small></div></div>
      </ModalHeader>
      <div className="drawer-stats">
        <Ring pct={st.pct} label="complete" size="sm" />
        <div className="stat-list">
          <div className="stat"><span>Completed</span><strong className="tnum">{st.done} / {data.courses.length}</strong></div>
          <div className="stat"><span>Video watched</span><strong className="tnum">{fmtDur(st.watched)}</strong></div>
          <div className="stat"><span>Last active</span><strong>{fmtRel(st.last)}</strong></div>
          <div className="stat"><span>Required</span><strong className={reqLeft.length ? 'status-crit' : 'status-good'} style={{ fontSize: 15 }}>{req.length ? (reqLeft.length ? `● ${reqLeft.length} not done` : '✓ All done') : 'None set'}</strong></div>
        </div>
      </div>
      <div className="role-row">
        <div className="person-facts">
          <span><small>Date of birth</small><strong>{birthdayLabel(p.birthday)}</strong></span>
          <span><small>Date of joining</small><strong>{joinedLabel(p.joined)}</strong></span>
          <span><small>Department</small><strong>{p.dept || 'Not added'}</strong></span>
        </div>
        <button className="ghost-button" onClick={() => openModal(<PersonForm person={p} />, 'modal wide')}>Edit details</button>
      </div>
      <div className="role-row">
        <span><strong>Portal role:</strong> {p.role === 'admin' ? 'Admin' : 'Employee'}{p.signedIn === false ? ' · not signed in yet' : ''}</span>
        {p.id !== me.id && <button className="ghost-button" onClick={changeRole} disabled={busy}>{p.role === 'admin' ? 'Remove admin access' : 'Make admin'}</button>}
      </div>
      <h3>Course by course</h3>
      <ProgressRows user={p} clickable={false} />
      {p.id !== me.id && (
        <div className="role-row">
          <span className="muted">
            {confirmRemove
              ? `Remove ${p.name}? Their profile, watch progress and activity are deleted. This can’t be undone.`
              : 'Remove this person and all their portal data.'}
          </span>
          <div className="heading-actions">
            {confirmRemove && <button className="ghost-button" onClick={() => setConfirmRemove(false)} disabled={busy}>Cancel</button>}
            <button className={confirmRemove ? 'danger-button' : 'ghost-button'} onClick={remove} disabled={busy}>
              {busy ? 'Removing…' : confirmRemove ? 'Confirm remove' : 'Remove employee'}
            </button>
          </div>
        </div>
      )}
    </>
  );
}

function CourseDrawer({ id }) {
  const { data } = usePortal();
  const c = data.courses.find((x) => x.id === id);
  if (!c) return null;
  const cs = courseStats(data.progress, data.users, c);
  const rows = data.users.map((u) => ({ u, p: pctOf(data.progress, u.id, c) })).sort((a, b) => b.p - a.p);
  const started = rows.filter((r) => r.p > 0);
  const notStarted = rows.filter((r) => r.p === 0);
  return (
    <>
      <ModalHeader eyebrow={`${c.category} · ${fmtDur(c.duration)}${c.required ? ' · Required' : ''}`} title={c.title} />
      <div className="drawer-stats">
        <Ring pct={cs.avg} label="avg watched" size="sm" />
        <div className="stat-list">
          <div className="stat"><span>Completed</span><strong className="tnum">{cs.done} / {data.users.length}</strong></div>
          <div className="stat"><span>Started</span><strong className="tnum">{cs.started} / {data.users.length}</strong></div>
        </div>
      </div>
      <h3>Share watched, per person</h3>
      <div className="people-bars">
        {started.length ? started.map(({ u, p }) => (
          <div className="people-bar" key={u.id}>
            <div className="employee"><Avatar user={u} /><span><strong>{u.name}</strong><small>{u.dept || '–'}</small></span></div>
            <Bar pct={p} /><span className="prog-val tnum">{p}%</span>
          </div>
        )) : <p className="muted">Nobody has started this course yet.</p>}
      </div>
      {notStarted.length > 0 && <div><h3>Not started ({notStarted.length})</h3><p className="not-started" style={{ marginTop: 6 }}>{notStarted.map(({ u }) => u.name).join(', ')}</p></div>}
    </>
  );
}
