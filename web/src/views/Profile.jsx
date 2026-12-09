import { useState } from 'react';
import { ProfileForm } from '../components/ProfileForm.jsx';
import { Avatar, ProgressRows, Ring } from '../components/ui.jsx';
import { MONTHS } from '../lib/celebrations.js';
import { COMPLETE_AT, fmtDur, fmtRel } from '../lib/format.js';
import { userStats } from '../lib/progress.js';
import { usePortal } from '../portal.jsx';

export function Profile() {
  const { data, me } = usePortal();
  const st = userStats(data.progress, data.courses, me.id);
  return (
    <>
      <section className="panel profile-head">
        <Avatar user={me} size="xl" />
        <div className="profile-id"><h1>{me.name}</h1><span>{me.email}{me.dept ? ` · ${me.dept}` : ''} · {me.role === 'admin' ? 'Administrator' : 'Employee'}</span></div>
        <span className="sso-chip">✓ Verified by Google Workspace</span>
      </section>
      <section className="profile-grid">
        <article className="metric-card ring-card">
          <Ring pct={st.pct} label="complete" size="lg" />
          <div>
            <div className="eyebrow">Profile completion</div>
            <h2 style={{ margin: '6px 0' }}>{st.pct}% of all course video watched</h2>
            <p className="metric-sub">Only the parts you actually watch count. A course is marked completed at {COMPLETE_AT}%.</p>
          </div>
        </article>
        <article className="metric-card">
          <div className="stat-list">
            <div className="stat"><span>Courses completed</span><strong className="tnum">{st.done} / {data.courses.length}</strong></div>
            <div className="stat"><span>In progress</span><strong className="tnum">{st.inProgress}</strong></div>
            <div className="stat"><span>Video watched</span><strong className="tnum">{fmtDur(st.watched)}</strong></div>
            <div className="stat"><span>Last active</span><strong>{fmtRel(st.last)}</strong></div>
          </div>
        </article>
      </section>
      {me.role !== 'admin' && <AboutYou />}
      {me.role === 'admin' && <PasswordPanel />}
      <section className="panel">
        <div className="panel-heading"><div><div className="eyebrow">Course by course</div><h2>Your progress</h2></div></div>
        <ProgressRows user={me} clickable />
      </section>
    </>
  );
}

// Admins can set a password, so they can sign in without waiting for an emailed code.
function PasswordPanel() {
  const { data, me, setPassword, toast } = usePortal();
  const has = !!data.profile.hasPassword;
  const [form, setForm] = useState({ current: '', next: '', again: '' });
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }));

  const submit = async (e) => {
    e.preventDefault();
    setError('');
    if (form.next.length < 10) return setError('Use at least 10 characters.');
    if (form.next !== form.again) return setError('The two new passwords don’t match.');
    setBusy(true);
    try {
      await setPassword(form.current, form.next);
      setForm({ current: '', next: '', again: '' });
      toast(has ? 'Password changed' : 'Password set. You can now sign in with it.');
    } catch (err) {
      setError(err.message);
    }
    setBusy(false);
  };

  return (
    <section className="panel">
      <div className="panel-heading">
        <div>
          <div className="eyebrow">Admin sign-in</div><h2>{has ? 'Change your password' : 'Set a password'}</h2>
          <p>{has
            ? `You can sign in as ${me.email} with your password, or with an emailed code.`
            : `Sign in as ${me.email} with a password instead of waiting for an emailed code. Codes keep working too.`}</p>
        </div>
        {has && <span className="chip chip-done">✓ Password set</span>}
      </div>
      <form className="form-grid" onSubmit={submit} noValidate style={{ maxWidth: 640 }}>
        <input type="email" autoComplete="username" value={me.email} readOnly hidden />
        {has && (
          <div className="field full"><label htmlFor="pw-cur">Current password</label>
            <input id="pw-cur" type="password" autoComplete="current-password" value={form.current} onChange={set('current')} /></div>
        )}
        <div className="field"><label htmlFor="pw-new">New password</label>
          <input id="pw-new" type="password" autoComplete="new-password" placeholder="At least 10 characters" value={form.next} onChange={set('next')} /></div>
        <div className="field"><label htmlFor="pw-again">New password again</label>
          <input id="pw-again" type="password" autoComplete="new-password" value={form.again} onChange={set('again')} /></div>
        {error && <p className="field-error full" role="alert">{error}</p>}
        <div className="full"><button className="primary-button" type="submit" disabled={busy}>{busy ? 'Saving…' : has ? 'Change password' : 'Set password'}</button></div>
      </form>
    </section>
  );
}

// Name, department, birthday and joining date. The dates drive the company-wide celebration emails.
function AboutYou() {
  const { data } = usePortal();
  const p = data.profile;
  return (
    <section className="panel">
      <div className="panel-heading">
        <div>
          <div className="eyebrow">About you</div><h2>Your details, birthday & work anniversary</h2>
          <p>On your birthday and work anniversary everyone at Scube gets an email wishing you well, and you show up in Upcoming celebrations. Only the day and month of your birthday are shared, never the year.</p>
        </div>
      </div>
      {p.locked ? <LockedDetails p={p} /> : <ProfileForm key={JSON.stringify(p)} />}
    </section>
  );
}

// Employees can't edit their details once saved; only an admin can change them.
function LockedDetails({ p }) {
  const joined = p.joined
    ? new Date(`${p.joined}T00:00:00`).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' })
    : 'Not shared';
  return (
    <>
      <div className="stat-list">
        <div className="stat"><span>Name</span><strong>{p.name}</strong></div>
        <div className="stat"><span>Department</span><strong>{p.dept || '—'}</strong></div>
        <div className="stat"><span>Birthday</span><strong>{p.birthday ? `${p.birthday.d} ${MONTHS[p.birthday.m - 1]}` : '—'}</strong></div>
        <div className="stat"><span>Joining date at S Cube</span><strong>{joined}</strong></div>
      </div>
      <p className="muted" style={{ marginTop: 12 }}>🔒 Your details are saved and locked. If anything needs to change, ask an admin to update it.</p>
    </>
  );
}
