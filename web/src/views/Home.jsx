import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { AllAnnouncements, AnnouncementDrawer, AnnouncementForm, sortedAnnouncements } from '../components/Announcements.jsx';
import { CelebrationBanner, TestMailModal } from '../components/Celebrations.jsx';
import { Icon } from '../components/Icon.jsx';
import { Avatar, Bar, CourseCard, ModalHeader, Ring, StatusChip } from '../components/ui.jsx';
import { fmtDay, isoDate, startOfToday, upcomingCelebrations, whenLabel } from '../lib/celebrations.js';
import { COMPLETE_AT, byNewest, firstName, fmtDur, greeting, toneOf } from '../lib/format.js';
import { WEEKDAYS, dayDate, fmtHoliday, monthItems, safeLink, upcomingDays } from '../lib/info.js';
import { continueCourse, pctOf, resumeLecture, userStats } from '../lib/progress.js';
import { usePortal } from '../portal.jsx';

export function Home() {
  const { me } = usePortal();
  return (
    <>
      <CelebrationBanner />
      <div className="dash-heading">
        <h1>{greeting()}, {firstName(me.name)}<span className="accent-dot">.</span></h1>
        <p>{new Date().toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long' })}</p>
      </div>
      <section className="dash-row top">
        <AnnouncementsCard />
        <LeadershipCard />
      </section>
      <section className="dash-row three">
        <CelebrationsCard />
        <CalendarCard />
        <QuickLinksCard />
      </section>
      <LearningStrip />
      <YourCourses />
    </>
  );
}

// The course grid from the earlier dashboard: in-progress first, then not started, then completed.
function YourCourses() {
  const { data, me } = usePortal();
  const navigate = useNavigate();
  const { progress, courses } = data;
  if (!courses.length) return null;
  const rank = (c) => { const p = pctOf(progress, me.id, c); return p > 0 && p < COMPLETE_AT ? 0 : p === 0 ? 1 : 2; };
  const order = [...courses].sort((a, b) => rank(a) - rank(b) || byNewest(a, b)).slice(0, 6);
  return (
    <section>
      <div className="section-head"><h2>Your courses</h2><button className="text-button" onClick={() => navigate('/library')}>See all {courses.length} <span>↗</span></button></div>
      <div className="course-grid">{order.map((c) => <CourseCard key={c.id} course={c} />)}</div>
    </section>
  );
}

const CardHead = ({ icon, title, children }) => (
  <div className="card-head"><h2>{icon && <Icon name={icon} size={20} />}{title}</h2>{children}</div>
);

function AnnouncementsCard() {
  const { data, me, openModal } = usePortal();
  const list = sortedAnnouncements(data.content.announcements).slice(0, 3);
  return (
    <article className="dash-card ann-card">
      <div className="ann-visual" aria-hidden="true">
        <img src="/company-photos/office.jpg" alt="" />
        <small>Company news</small>
      </div>
      <div className="ann-body">
        <CardHead title="Latest announcements">
          {data.content.announcements.length > 0
            ? <button className="text-button" onClick={() => openModal(<AllAnnouncements />, 'drawer')}>All <span>→</span></button>
            : me.role === 'admin' && <button className="text-button" onClick={() => openModal(<AnnouncementForm />)}>＋ Post</button>}
        </CardHead>
        {list.length ? (
          <ul className="ann-items">
            {list.map((a) => (
              <li key={a.id}>
                <button className={a.pinned ? 'pinned' : undefined} onClick={() => openModal(<AnnouncementDrawer id={a.id} />, 'drawer')}>
                  <Icon name="chevron" size={16} /><span>{a.title}</span>
                </button>
              </li>
            ))}
          </ul>
        ) : <p className="muted">{me.role === 'admin' ? 'Post the first announcement for everyone to see here.' : 'No announcements right now.'}</p>}
      </div>
    </article>
  );
}

function LeadershipCard() {
  const { data, me, openModal } = usePortal();
  const l = data.content.leadership;
  const admin = me.role === 'admin';
  return (
    <article className="dash-card lead-card">
      <div className="lead-copy">
        <CardHead title="Message from leadership">
          {admin && <button className="icon-button" onClick={() => openModal(<LeadershipForm />)} aria-label="Edit the leadership message"><Icon name="edit" size={16} /></button>}
        </CardHead>
        {l.message ? (
          <>
            <blockquote>“{l.message}”</blockquote>
            {(l.name || l.title) && <p className="lead-by">– {[l.name, l.title].filter(Boolean).join(', ')}</p>}
          </>
        ) : <p className="muted">{admin ? 'Add a short message from leadership for everyone at S Cube.' : 'A message from leadership will appear here.'}</p>}
      </div>
      <span className="lead-art" aria-hidden="true"><Icon name="megaphone" size={72} /></span>
    </article>
  );
}

function LeadershipForm() {
  const { data, saveContent, closeModal, toast } = usePortal();
  const [form, setForm] = useState(data.content.leadership);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }));
  const submit = async (e) => {
    e.preventDefault();
    setBusy(true);
    try {
      await saveContent('PUT', '/site/leadership', { value: form });
      toast('Leadership message saved');
      closeModal();
    } catch (err) {
      setError(err.message);
      setBusy(false);
    }
  };
  return (
    <>
      <ModalHeader eyebrow="Dashboard" title="Message from leadership" />
      <form className="stack-form" onSubmit={submit} noValidate>
        <div className="field"><label htmlFor="ld-msg">Message</label><textarea id="ld-msg" rows={5} maxLength={1500} value={form.message} onChange={set('message')} /></div>
        <div className="form-grid">
          <div className="field"><label htmlFor="ld-name">Name</label><input id="ld-name" maxLength={80} value={form.name} onChange={set('name')} /></div>
          <div className="field"><label htmlFor="ld-title">Title</label><input id="ld-title" maxLength={80} value={form.title} onChange={set('title')} placeholder="Managing Director" /></div>
        </div>
        <p className="fine">Clear the message to hide it.</p>
        {error && <p className="field-error">{error}</p>}
        <div className="modal-actions">
          <button type="button" className="ghost-button" onClick={closeModal}>Cancel</button>
          <button type="submit" className="primary-button" disabled={busy}>{busy ? 'Saving…' : 'Save'}</button>
        </div>
      </form>
    </>
  );
}

function CelebrationsCard() {
  const { data, me, openModal } = usePortal();
  const navigate = useNavigate();
  const list = upcomingCelebrations(data.celebrations);
  return (
    <article className="dash-card">
      <CardHead icon="party" title="Celebrations">
        {me.role === 'admin' && <button className="icon-button" onClick={() => openModal(<TestMailModal />)} aria-label="Send a test celebration email" data-tip="Send test email"><Icon name="mail" size={16} /></button>}
      </CardHead>
      {list.length ? (
        <div className="cele-list">
          {list.map((x) => {
            const person = data.users.find((u) => u.email === x.email) || { name: x.name, tone: toneOf(x.email) };
            return (
              <div className={`cele-row${x.days === 0 ? ' today' : ''}`} key={`${x.type}-${x.email}`}>
                <Avatar user={person} />
                <span className="cele-name"><strong>{x.name}{x.email === me.email ? ' (you)' : ''}</strong><small>{x.type === 'birthday' ? 'Birthday' : `${x.years}-year work anniversary`}</small></span>
                <span className="cele-when"><span aria-hidden="true">{x.type === 'birthday' ? '🎂' : '🎉'}</span>{x.days <= 1 ? whenLabel(x.days) : fmtDay(x.date).replace(/^\w+ /, '')}</span>
              </div>
            );
          })}
        </div>
      ) : <p className="muted">No birthdays or anniversaries coming up.</p>}
      <button className="text-button card-foot" onClick={() => navigate('/profile')}>Add your dates <span>↗</span></button>
    </article>
  );
}

const KIND_LABEL = { holiday: 'Holiday', festival: 'Festival', celebration: 'Celebration' };

function CalendarCard() {
  const { data } = usePortal();
  const navigate = useNavigate();
  const today = startOfToday();
  const [view, setView] = useState({ y: today.getFullYear(), m: today.getMonth() });
  const [picked, setPicked] = useState(null);
  const items = monthItems(data, view.y, view.m);
  const first = new Date(view.y, view.m, 1).getDay();
  const days = new Date(view.y, view.m + 1, 0).getDate();
  const cells = [...Array(first).fill(null), ...Array.from({ length: days }, (_, i) => i + 1)];
  const move = (n) => { setPicked(null); setView(({ y, m }) => { const d = new Date(y, m + n, 1); return { y: d.getFullYear(), m: d.getMonth() }; }); };
  const todayIso = isoDate(today);
  const pickedItems = picked ? (items[picked] || []).map((x) => ({ iso: picked, ...x })) : null;
  const shown = pickedItems || upcomingDays(data, 4);

  return (
    <article className="dash-card cal-card">
      <CardHead icon="calendar" title="Calendar">
        <div className="cal-nav">
          <button onClick={() => move(-1)} aria-label="Previous month"><Icon name="chevronLeft" size={16} /></button>
          <span className="tnum">{new Date(view.y, view.m, 1).toLocaleDateString('en-GB', { month: 'short', year: 'numeric' })}</span>
          <button onClick={() => move(1)} aria-label="Next month"><Icon name="chevron" size={16} /></button>
        </div>
      </CardHead>
      <div className="cal-grid" role="grid">
        {WEEKDAYS.map((w) => <span key={w} className="cal-wd">{w[0]}</span>)}
        {cells.map((d, i) => {
          if (!d) return <span key={`b${i}`} />;
          const iso = isoDate(new Date(view.y, view.m, d));
          const its = items[iso] || [];
          const kinds = new Set(its.map((x) => x.kind));
          const cls = ['cal-day', iso === todayIso && 'today', kinds.has('holiday') && 'holiday', !kinds.has('holiday') && kinds.has('festival') && 'festival',
            kinds.has('celebration') && 'celebration', picked === iso && 'picked'].filter(Boolean).join(' ');
          return (
            <button key={iso} className={cls} onClick={() => setPicked(picked === iso ? null : iso)} aria-pressed={picked === iso}
              aria-label={`${dayDate(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'long' })}${its.length ? `: ${its.map((x) => x.label).join(', ')}` : ''}`}
              data-tip={its.length ? its.map((x) => x.label).join(' · ') : undefined}>
              {d}
            </button>
          );
        })}
      </div>
      <div className="cal-legend"><span><i className="lg-holiday" />Holiday</span><span><i className="lg-festival" />Festival</span><span><i className="lg-celebration" />Celebration</span></div>
      <div className="cal-upcoming">
        <div className="cal-up-head">
          <strong>{picked ? fmtHoliday(picked, { weekday: 'short', day: 'numeric', month: 'short' }) : 'Upcoming'}</strong>
          {picked ? <button className="text-button" onClick={() => setPicked(null)}>Show upcoming</button> : <button className="text-button" onClick={() => navigate('/holidays')}>Holiday list <span>↗</span></button>}
        </div>
        {shown.length ? (
          <ul>
            {shown.map((x, n) => (
              <li key={n}><i className={`dot ${x.kind}`} /><span className="tnum">{fmtHoliday(x.iso, { day: 'numeric', month: 'short' })}</span><span className="cal-up-label">{x.label}</span><small>{x.kind === 'holiday' ? x.sub : KIND_LABEL[x.kind]}</small></li>
            ))}
          </ul>
        ) : <p className="muted">{picked ? 'Nothing on this day.' : 'No holidays added yet.'}</p>}
      </div>
    </article>
  );
}

const BUILT_IN_LINKS = [
  ['/policies', 'HR policies', 'policy'],
  ['/holidays', `Holiday list ${new Date().getFullYear()}`, 'calendar'],
  ['/library', 'Course library', 'cap'],
  ['/profile', 'My profile', 'user'],
  ['/about', 'About S Cube', 'building'],
  ['/locations', 'Office locations', 'pin'],
];

function QuickLinksCard() {
  const { data, me, openModal } = usePortal();
  const navigate = useNavigate();
  const extra = data.content.quicklinks;
  return (
    <article className="dash-card">
      <CardHead icon="link" title="Quick links">
        {me.role === 'admin' && <button className="icon-button" onClick={() => openModal(<QuickLinksForm />, 'modal wide')} aria-label="Edit quick links"><Icon name="edit" size={16} /></button>}
      </CardHead>
      <ul className="quick-list">
        {BUILT_IN_LINKS.map(([to, label, icon]) => (
          <li key={to}><button onClick={() => navigate(to)}><Icon name={icon} size={18} /><span>{label}</span><Icon name="chevron" size={16} className="ql-chev" /></button></li>
        ))}
        {extra.map((l) => safeLink(l.url) && (
          <li key={l.url}><a href={l.url} target="_blank" rel="noreferrer"><Icon name="external" size={18} /><span>{l.label}</span><Icon name="chevron" size={16} className="ql-chev" /></a></li>
        ))}
      </ul>
    </article>
  );
}

function QuickLinksForm() {
  const { data, saveContent, closeModal, toast } = usePortal();
  const [list, setList] = useState(data.content.quicklinks.length ? data.content.quicklinks : [{ label: '', url: '' }]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const set = (i, k) => (e) => setList((ls) => ls.map((l, j) => (j === i ? { ...l, [k]: e.target.value } : l)));
  const submit = async (e) => {
    e.preventDefault();
    const bad = list.find((l) => l.url.trim() && !safeLink(l.url.trim()));
    if (bad) return setError(`The link for “${bad.label || 'a row'}” should start with https://`);
    setBusy(true);
    try {
      await saveContent('PUT', '/site/quicklinks', { value: list });
      toast('Quick links saved');
      closeModal();
    } catch (err) {
      setError(err.message);
      setBusy(false);
    }
    return undefined;
  };
  return (
    <>
      <ModalHeader eyebrow="Dashboard" title="Quick links" />
      <p className="muted">The portal’s own pages are always listed. Add links to other tools here, such as the expense claim form, brand guidelines or IT help desk.</p>
      <form className="stack-form" onSubmit={submit} noValidate>
        {list.map((l, i) => (
          <div key={i} className="ql-row">
            <input className="input" aria-label="Label" placeholder="Brand guidelines" maxLength={60} value={l.label} onChange={set(i, 'label')} />
            <input className="input" aria-label="Link" type="url" placeholder="https://…" maxLength={500} value={l.url} onChange={set(i, 'url')} />
            <button type="button" className="icon-button" aria-label="Remove link" onClick={() => setList((ls) => ls.filter((_, j) => j !== i))}><Icon name="close" size={16} /></button>
          </div>
        ))}
        {list.length < 12 && <button type="button" className="ghost-button align-start" onClick={() => setList((ls) => [...ls, { label: '', url: '' }])}><Icon name="plus" size={15} /> Add a link</button>}
        {error && <p className="field-error">{error}</p>}
        <div className="modal-actions">
          <button type="button" className="ghost-button" onClick={closeModal}>Cancel</button>
          <button type="submit" className="primary-button" disabled={busy}>{busy ? 'Saving…' : 'Save links'}</button>
        </div>
      </form>
    </>
  );
}

function LearningStrip() {
  const { data, me } = usePortal();
  const navigate = useNavigate();
  const { progress, courses } = data;
  const next = continueCourse(progress, courses, me.id);
  const req = courses.filter((c) => c.required);
  const reqDone = req.filter((c) => pctOf(progress, me.id, c) >= COMPLETE_AT).length;
  const at = next && next.p > 0 ? resumeLecture(progress, me.id, next.c) : null;
  const st = userStats(progress, courses, me.id);
  return (
    <section className="learn-strip">
      <div className="learn-main">
        {courses.length
          ? <button className="learn-ring" onClick={() => navigate('/profile')} data-tip={`${st.done} of ${courses.length} courses completed · ${fmtDur(st.watched)} watched`}><Ring pct={st.pct} label="watched" size="sm" /></button>
          : <span className="learn-icon" aria-hidden="true"><Icon name="library" size={30} /></span>}
        <div className="learn-copy">
          <div className="learn-title"><h2>Continue learning</h2>{courses.length > 0 && <small className="tnum">{st.done} of {courses.length} completed</small>}</div>
          {!courses.length ? <p>No courses have been published yet.</p>
            : !next ? <p>You have completed every course. New ones appear in the library as soon as they are published.</p>
              : (
                <>
                  <p className="learn-course" title={next.c.title}>{next.c.title}</p>
                  <p className="learn-sub" title={at ? at.title : undefined}>{at ? `Up next: ${at.title}` : fmtDur(next.c.duration)}</p>
                  <div className="learn-bar"><Bar pct={next.p} /><small className="tnum">{next.p}% watched</small></div>
                </>
              )}
        </div>
        {next ? <button className="primary-button" onClick={() => navigate(`/watch/${next.c.id}`)}><Icon name="play" size={14} /> {next.p > 0 ? 'Resume' : 'Start'}</button>
          : <button className="ghost-button" onClick={() => navigate('/library')}>Course library</button>}
      </div>
      <div className="learn-req">
        <div className="learn-req-head"><span>Required courses</span><b className="tnum">{reqDone}/{req.length}</b></div>
        {req.length ? (
          <>
            <Bar pct={Math.round((reqDone / req.length) * 100)} />
            <ul>
              {req.slice(0, 3).map((c) => (
                <li key={c.id}><button onClick={() => navigate(`/watch/${c.id}`)}><span title={c.title}>{c.title}</span><StatusChip pct={pctOf(progress, me.id, c)} /></button></li>
              ))}
            </ul>
          </>
        ) : <p className="muted">No required courses right now.</p>}
      </div>
    </section>
  );
}
