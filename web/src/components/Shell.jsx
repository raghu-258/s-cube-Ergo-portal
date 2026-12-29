import { useEffect, useMemo, useRef, useState } from 'react';
import { NavLink, useLocation, useNavigate, useParams } from 'react-router-dom';
import { fmtRel } from '../lib/format.js';
import { fmtHoliday, officeLabel } from '../lib/info.js';
import { usePortal } from '../portal.jsx';
import { PolicyDrawer } from '../views/Policies.jsx';
import { AnnouncementDrawer } from './Announcements.jsx';
import { Icon } from './Icon.jsx';
import { Avatar, Brand, ModalHeader } from './ui.jsx';

const NAV = [
  [null, [['/', 'Dashboard', 'dashboard']]],
  ['HR & policies', [['/policies', 'HR policies', 'policy'], ['/holidays', 'Holidays', 'calendar']]],
  ['Learning', [['/library', 'Course library', 'cap'], ['/profile', 'My profile', 'user']]],
  ['About company', [['/about', 'About S Cube', 'building'], ['/locations', 'Locations', 'pin']]],
];
const ADMIN = ['Admin', [['/admin', 'Overview', 'gauge'], ['/admin/courses', 'Manage courses', 'sliders'], ['/admin/people', 'People & progress', 'people']]];

export function Shell({ children }) {
  const { me, data, openModal } = usePortal();
  const { pathname } = useLocation();
  const watching = pathname.startsWith('/watch/');
  const groups = me.role === 'admin' ? [...NAV, ADMIN] : NAV;
  // The menu is closed by default: the ☰ button opens it; choosing a page, clicking outside or Escape closes it.
  const [menuOpen, setMenuOpen] = useState(false);
  useEffect(() => { setMenuOpen(false); }, [pathname]);
  useEffect(() => {
    if (!menuOpen) return undefined;
    const onKey = (e) => { if (e.key === 'Escape') setMenuOpen(false); };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [menuOpen]);

  return (
    <div className="app-shell">
      {menuOpen && <div className="menu-backdrop" onClick={() => setMenuOpen(false)} />}
      <aside className={`sidebar${menuOpen ? ' open' : ''}`} aria-label="Primary navigation" id="main-menu" inert={!menuOpen || undefined}>
        <div className="sidebar-top">
          <Brand light />
          <button className="menu-close" onClick={() => setMenuOpen(false)} aria-label="Close menu"><Icon name="close" size={20} /></button>
        </div>
        <nav className="nav">
          {groups.map(([label, items]) => (
            <div className="nav-group" key={label || 'main'}>
              {label && <div className="nav-label">{label}</div>}
              {items.map(([to, name, icon]) => (
                <NavLink
                  key={to} to={to} end={to === '/' || to === '/admin'} onClick={() => setMenuOpen(false)}
                  className={({ isActive }) => `nav-item${isActive || (watching && to === '/library') ? ' active' : ''}`}
                >
                  <Icon name={icon} size={18} className="nav-icon" />{name}
                  {to === '/library' && <span className="nav-badge">{data.courses.length}</span>}
                </NavLink>
              ))}
            </div>
          ))}
        </nav>
        <div className="sidebar-bottom">
          <button className="user-menu" onClick={() => { setMenuOpen(false); openModal(<AccountModal />); }}>
            <Avatar user={me} />
            <span className="user-details"><strong>{me.name}</strong><small>{me.role === 'admin' ? 'Administrator' : me.dept || 'S Cube'}</small></span>
            <Icon name="logout" size={17} className="more" />
          </button>
        </div>
      </aside>
      <main className="main-content">
        <header className="topbar">
          <button className="menu-button" onClick={() => setMenuOpen((o) => !o)} aria-label={menuOpen ? 'Close menu' : 'Open menu'}
            aria-expanded={menuOpen} aria-controls="main-menu">
            <Icon name="menu" size={22} />
          </button>
          <button className="top-brand" onClick={() => setMenuOpen(true)} aria-label="Open menu"><Brand caption={null} /></button>
          <GlobalSearch />
          <div className="top-actions">
            <Notifications />
            <button className="avatar-button" onClick={() => openModal(<AccountModal />)} aria-label="Account menu"><Avatar user={me} /></button>
          </div>
        </header>
        <section className="page-content" id="page">{children}</section>
      </main>
    </div>
  );
}

// Closes a dropdown when you click outside it or press Escape.
function useDismiss(open, setOpen, ref) {
  useEffect(() => {
    if (!open) return undefined;
    const onDown = (e) => { if (ref.current && !ref.current.contains(e.target)) setOpen(false); };
    const onKey = (e) => { if (e.key === 'Escape') setOpen(false); };
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    return () => { document.removeEventListener('mousedown', onDown); document.removeEventListener('keydown', onKey); };
  }, [open, setOpen, ref]);
}

// Searches courses, policies, holidays, announcements and (for admins) people, all already loaded.
function GlobalSearch() {
  const { data, me, openModal } = usePortal();
  const navigate = useNavigate();
  const [q, setQ] = useState('');
  const [open, setOpen] = useState(false);
  const [at, setAt] = useState(0);
  const ref = useRef(null);
  useDismiss(open, setOpen, ref);

  const results = useMemo(() => {
    const n = q.trim().toLowerCase();
    if (n.length < 2) return [];
    const has = (...parts) => parts.join(' ').toLowerCase().includes(n);
    const c = data.content;
    const groups = [
      ['Pages', [['/policies', 'HR policies'], ['/holidays', 'Holidays'], ['/library', 'Course library'], ['/profile', 'My profile'], ['/about', 'About S Cube'], ['/locations', 'Locations']]
        .filter(([, t]) => has(t)).map(([to, t]) => ({ title: t, sub: 'Page', go: () => navigate(to) }))],
      ['Policies', c.policies.filter((p) => has(p.title, p.category, p.summary, p.body))
        .map((p) => ({ title: p.title, sub: p.category, go: () => { navigate('/policies'); openModal(<PolicyDrawer id={p.id} />, 'drawer'); } }))],
      ['Courses', data.courses.filter((x) => has(x.title, x.category, x.desc))
        .map((x) => ({ title: x.title, sub: x.category, go: () => navigate(`/watch/${x.id}`) }))],
      ['Holidays', c.holidays.filter((h) => has(h.name, h.location))
        .map((h) => ({ title: h.name, sub: `${fmtHoliday(h.day)} · ${officeLabel(h.location)}`, go: () => navigate('/holidays') }))],
      ['Announcements', c.announcements.filter((a) => has(a.title, a.body))
        .map((a) => ({ title: a.title, sub: fmtRel(a.at), go: () => openModal(<AnnouncementDrawer id={a.id} />, 'drawer') }))],
      ...(me.role === 'admin' ? [['People', data.users.filter((u) => has(u.name, u.email, u.dept))
        .map((u) => ({ title: u.name, sub: u.dept || u.email, go: () => navigate('/admin/people') }))]] : []),
    ];
    return groups.map(([label, items]) => [label, items.slice(0, 5)]).filter(([, items]) => items.length);
  }, [q, data, me, navigate, openModal]);
  const flat = results.flatMap(([, items]) => items);

  const choose = (r) => { r.go(); setOpen(false); setQ(''); };
  const onKey = (e) => {
    if (e.key === 'ArrowDown') { e.preventDefault(); setAt((i) => Math.min(i + 1, flat.length - 1)); }
    if (e.key === 'ArrowUp') { e.preventDefault(); setAt((i) => Math.max(i - 1, 0)); }
    if (e.key === 'Enter' && flat[at]) { e.preventDefault(); choose(flat[at]); }
  };

  let i = -1;
  return (
    <div className="global-search" ref={ref}>
      <Icon name="search" size={18} className="gs-icon" />
      <input
        type="search" value={q} placeholder="Search policies, courses, holidays…" aria-label="Search the portal"
        onChange={(e) => { setQ(e.target.value); setOpen(true); setAt(0); }} onFocus={() => setOpen(true)} onKeyDown={onKey}
      />
      {open && q.trim().length >= 2 && (
        <div className="dropdown gs-results" role="listbox">
          {results.length ? results.map(([label, items]) => (
            <div key={label} className="gs-group">
              <div className="gs-label">{label}</div>
              {items.map((r) => {
                i += 1;
                const idx = i;
                return (
                  <button key={`${label}-${idx}`} role="option" aria-selected={idx === at} className={`gs-item${idx === at ? ' on' : ''}`}
                    onMouseEnter={() => setAt(idx)} onClick={() => choose(r)}>
                    <strong>{r.title}</strong><small>{r.sub}</small>
                  </button>
                );
              })}
            </div>
          )) : <p className="gs-empty">Nothing found for “{q.trim()}”.</p>}
        </div>
      )}
    </div>
  );
}

// New announcements, updated policies and new courses from the last 30 days. "Unread" means newer than
// the last time you opened the bell (remembered in this browser).
function Notifications() {
  const { data, me, openModal } = usePortal();
  const navigate = useNavigate();
  const key = `scube-seen-${me.id}`;
  const [seen, setSeen] = useState(() => Number(localStorage.getItem(key)) || 0);
  const [open, setOpen] = useState(false);
  const ref = useRef(null);
  useDismiss(open, setOpen, ref);

  const items = useMemo(() => {
    const since = Date.now() - 30 * 864e5;
    return [
      ...data.content.announcements.map((a) => ({ at: a.at, icon: 'megaphone', title: a.title, sub: 'Announcement', go: () => openModal(<AnnouncementDrawer id={a.id} />, 'drawer') })),
      ...data.content.policies.map((p) => ({ at: p.updatedAt, icon: 'policy', title: p.title, sub: 'HR policy updated', go: () => { navigate('/policies'); openModal(<PolicyDrawer id={p.id} />, 'drawer'); } })),
      ...data.courses.map((c) => ({ at: c.uploadedAt, icon: 'cap', title: c.title, sub: 'New course', go: () => navigate(`/watch/${c.id}`) })),
    ].filter((x) => x.at > since).sort((a, b) => b.at - a.at).slice(0, 10);
  }, [data, navigate, openModal]);
  const unread = items.filter((x) => x.at > seen).length;

  const toggle = () => {
    if (!open && unread) {
      const now = Date.now();
      localStorage.setItem(key, String(now));
      setTimeout(() => setSeen(now), 1500); // keep the "new" marks visible while the list opens
    }
    setOpen((o) => !o);
  };

  return (
    <div className="notif" ref={ref}>
      <button className="bell" onClick={toggle} aria-label={unread ? `${unread} new notifications` : 'Notifications'} aria-expanded={open}>
        <Icon name="bell" size={21} />
        {unread > 0 && <span className="bell-count">{unread > 9 ? '9+' : unread}</span>}
      </button>
      {open && (
        <div className="dropdown notif-list">
          <div className="notif-head">Notifications</div>
          {items.length ? items.map((x, n) => (
            <button key={n} className={`notif-item${x.at > seen ? ' unread' : ''}`} onClick={() => { x.go(); setOpen(false); }}>
              <span className="notif-icon"><Icon name={x.icon} size={16} /></span>
              <span className="notif-text"><strong>{x.title}</strong><small>{x.sub} · {fmtRel(x.at)}</small></span>
            </button>
          )) : <p className="gs-empty">You’re all caught up.</p>}
        </div>
      )}
    </div>
  );
}

function AccountModal() {
  const { me, closeModal, refresh, signOut, toast } = usePortal();
  const navigate = useNavigate();
  return (
    <>
      <ModalHeader>
        <div className="acct-card"><Avatar user={me} size="lg" /><div><strong>{me.name}</strong><small>{me.email} · {me.role === 'admin' ? 'Administrator' : 'Employee'}</small></div></div>
      </ModalHeader>
      <div className="menu-list">
        <button className="menu-item" onClick={() => { closeModal(); navigate('/profile'); }}>
          <strong>My profile</strong><span>Your details and course progress</span>
        </button>
        <button className="menu-item" onClick={async () => { closeModal(); await refresh(); toast('Up to date'); }}>
          <strong>Refresh</strong><span>Load the latest updates</span>
        </button>
        <button className="menu-item" onClick={() => signOut().then(() => toast('Signed out'))}>
          <strong>Sign out</strong><span>Return to the sign-in page</span>
        </button>
      </div>
    </>
  );
}

export function useCourseParam() {
  const { id } = useParams();
  const { data } = usePortal();
  return data.courses.find((c) => c.id === id) || null;
}
