import { useState } from 'react';
import { Icon } from '../components/Icon.jsx';
import { ModalHeader } from '../components/ui.jsx';
import { ALL_OFFICES, HOLIDAY_LOCATIONS, daysFromToday, downloadHolidayTemplate, fmtHoliday, longWeekend, officeLabel, readHolidayFile, weekday } from '../lib/info.js';
import { usePortal } from '../portal.jsx';

const MONTHS = Array.from({ length: 12 }, (_, m) => new Date(2026, m, 1).toLocaleDateString('en-GB', { month: 'long' }));
const monthOf = (h) => h.day.slice(0, 7); // "2027-01"
// "January", or "January 2027" when it isn't this year.
const monthLabel = (ym) => {
  const [y, m] = ym.split('-').map(Number);
  return y === new Date().getFullYear() ? MONTHS[m - 1] : `${MONTHS[m - 1]} ${y}`;
};
const dayOf = (h) => Number(h.day.slice(8));
const countLabel = (n) => `${n} ${n === 1 ? 'holiday' : 'holidays'}`;
const whenText = (d) => (d === 0 ? 'Today' : d === 1 ? 'Tomorrow' : `In ${d} days`);
const rangeText = ({ from, to }) => {
  const long = (d) => d.toLocaleDateString('en-GB', { day: 'numeric', month: 'long' });
  return `${from.getMonth() === to.getMonth() ? from.getDate() : long(from)} to ${long(to)}`;
};

export function Holidays() {
  const { data, me, openModal } = usePortal();
  const admin = me.role === 'admin';
  const all = data.content.holidays;
  const thisYear = new Date().getFullYear();
  const [office, setOffice] = useState(HOLIDAY_LOCATIONS[0]); // Indiranagar; one location is always picked
  const here = all.filter((h) => h.location === ALL_OFFICES || h.location === office);
  const upcoming = here.filter((h) => daysFromToday(h.day) >= 0); // next year's too, once added
  const past = here.filter((h) => daysFromToday(h.day) < 0 && h.day.startsWith(`${thisYear}-`));
  const next = upcoming[0];

  return (
    <div className="holidays">
      <div className="page-heading">
        <div>
          <h1>Holidays</h1>
          <p className="heading-copy">Company holidays for every S Cube office.</p>
        </div>
        {admin && (
          <div className="heading-actions">
            <button className="ghost-button" onClick={() => openModal(<HolidayImport />, 'modal wide')}><Icon name="upload" size={16} /> Import list</button>
            <button className="primary-button" onClick={() => openModal(<HolidayForm />)}><Icon name="plus" size={16} /> Add holiday</button>
          </div>
        )}
      </div>

      {next && <NextHoliday same={here.filter((h) => h.day === next.day)} all={all} thisYear={thisYear} />}

      <div className="toolbar">
        <div className="chip-row" role="group" aria-label="Filter by office">
          {HOLIDAY_LOCATIONS.map((o) => (
            <button key={o} className="filter-chip" aria-pressed={o === office} onClick={() => setOffice(o)}>{o}</button>
          ))}
        </div>
      </div>

      {upcoming.length > 0 && <HolidayList title="Upcoming" list={upcoming} all={all} admin={admin} />}
      {past.length > 0 && <HolidayList title="Earlier this year" list={past} admin={admin} past />}
      {!upcoming.length && !past.length && (
        <section className="panel empty-panel">
          <Icon name="calendar" size={28} />
          <p>{admin ? 'No holidays here yet. Import your holiday list from an Excel file, or add holidays one by one.' : 'The holiday list hasn’t been added yet.'}</p>
        </section>
      )}
    </div>
  );
}

// The banner: the next holiday from today. `same` = every holiday on that day (offices can differ).
function NextHoliday({ same, all, thisYear }) {
  const h = same[0];
  const names = [...new Set(same.map((x) => x.name))].join(' / ');
  const places = same.some((x) => x.location === ALL_OFFICES) ? '' : ` ${same.map((x) => x.location).join(', ')} only.`;
  const run = longWeekend(h, all);
  const date = fmtHoliday(h.day, { weekday: 'long', day: 'numeric', month: 'long', ...(h.day.startsWith(`${thisYear}-`) ? {} : { year: 'numeric' }) }).replace(/^(\w+) /, '$1, ');
  return (
    <section className="hol-next" aria-label="Next holiday">
      <span className="hol-next-day tnum" aria-hidden="true">{dayOf(h)}</span>
      <div className="hol-next-copy"><h2>{names}</h2><p>{date}.{run ? ` Long weekend, ${rangeText(run)}.` : ''}{places}</p></div>
      <div className="hol-next-when"><span>Next holiday</span><strong>{whenText(daysFromToday(h.day))}</strong></div>
    </section>
  );
}

function HolidayList({ title, list, all, admin, past }) {
  const months = [...new Set(list.map(monthOf))];
  return (
    <section>
      <div className="hol-head"><h2>{title}</h2><span>{countLabel(list.length)}</span></div>
      <div className={`hol-card${past ? ' past' : ''}${admin ? ' admin' : ''}`}>
        {months.map((m) => (
          <div className="hol-month" key={m}>
            <h3>{monthLabel(m)}</h3>
            <ul>
              {list.filter((h) => monthOf(h) === m).map((h) => (
                <li key={h.id}>
                  <b className="tnum">{dayOf(h)}</b>
                  <span className="hol-weekday">{weekday(h.day)}</span>
                  <span className="hol-name">{h.name}</span>
                  <span className="hol-long">{!past && longWeekend(h, all) ? 'Long weekend' : ''}</span>
                  <span className="hol-office">{officeLabel(h.location)}</span>
                  {admin && <RemoveHoliday h={h} />}
                </li>
              ))}
            </ul>
          </div>
        ))}
      </div>
    </section>
  );
}

// The first click asks, the second removes.
function RemoveHoliday({ h }) {
  const { saveContent, toast } = usePortal();
  const [armed, setArmed] = useState(false);
  const click = () => {
    if (!armed) { setArmed(true); setTimeout(() => setArmed(false), 3500); return; }
    saveContent('DELETE', `/holidays/${h.id}`).then(() => toast(`Removed ${h.name}`), (e) => toast(e.message));
  };
  return (
    <button className={`hol-remove${armed ? ' armed' : ''}`} onClick={click} aria-label={armed ? `Confirm: remove ${h.name}` : `Remove ${h.name}`} data-tip={armed ? undefined : 'Remove'}>
      {armed ? 'Confirm' : <Icon name="trash" size={17} />}
    </button>
  );
}

function HolidayForm() {
  const { saveContent, closeModal, toast } = usePortal();
  const [form, setForm] = useState({ day: '', name: '', location: ALL_OFFICES });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }));
  const submit = async (e) => {
    e.preventDefault();
    if (!form.day) return setError('Pick the date.');
    if (!form.name.trim()) return setError('Add the holiday’s name.');
    setBusy(true);
    setError('');
    try {
      await saveContent('POST', '/holidays', form);
      toast(`Added ${form.name.trim()}`);
      closeModal();
    } catch (err) {
      setError(err.message);
      setBusy(false);
    }
  };
  return (
    <>
      <ModalHeader eyebrow="Holidays" title="Add a holiday" />
      <form className="stack-form" onSubmit={submit} noValidate>
        <div className="form-grid">
          <div className="field"><label htmlFor="hol-day">Date</label><input id="hol-day" type="date" value={form.day} onChange={set('day')} /></div>
          <div className="field">
            <label htmlFor="hol-loc">Office</label>
            <select id="hol-loc" value={form.location} onChange={set('location')}>
              {[ALL_OFFICES, ...HOLIDAY_LOCATIONS].map((o) => <option key={o} value={o}>{officeLabel(o)}</option>)}
            </select>
          </div>
          <div className="field full"><label htmlFor="hol-name">Holiday</label><input id="hol-name" value={form.name} maxLength={100} onChange={set('name')} placeholder="Republic Day" /></div>
        </div>
        {error && <p className="field-error">{error}</p>}
        <div className="modal-actions">
          <button type="button" className="ghost-button" onClick={closeModal}>Cancel</button>
          <button type="submit" className="primary-button" disabled={busy}>{busy ? 'Adding…' : 'Add holiday'}</button>
        </div>
      </form>
    </>
  );
}

// Upload a holiday list: read in the browser, previewed, then saved in one go.
// Rows with no location go to the office picked here.
function HolidayImport() {
  const { saveContent, closeModal, toast } = usePortal();
  const [office, setOffice] = useState(ALL_OFFICES);
  const [file, setFile] = useState(null);
  const [parsed, setParsed] = useState(null);
  const [replace, setReplace] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [over, setOver] = useState(false);

  const pick = async (f) => {
    setError('');
    setParsed(null);
    setFile(f || null);
    if (!f) return;
    try {
      setParsed(await readHolidayFile(f));
    } catch (e) {
      setError(e.message || 'Couldn’t read that file. Check that it’s an Excel (.xlsx) or CSV file.');
    }
  };
  const rows = parsed ? parsed.holidays.map((h) => ({ ...h, location: h.location || office })) : [];
  // A sheet for one office replaces only that office's holidays (the server does the same).
  const only = rows.length && rows[0].location !== ALL_OFFICES && rows.every((h) => h.location === rows[0].location) ? rows[0].location : '';
  const years = parsed ? [...new Set(parsed.holidays.map((h) => h.day.slice(0, 4)))].sort() : [];

  const submit = async () => {
    setBusy(true);
    setError('');
    try {
      const r = await saveContent('POST', '/holidays/import', { rows, replace });
      toast(`Added ${r.added} ${r.added === 1 ? 'holiday' : 'holidays'}${r.skipped ? `; ${r.skipped} already in the list` : ''}${r.removed ? `; replaced ${r.removed} old ones` : ''}`);
      closeModal();
    } catch (e) {
      setError(e.message);
      setBusy(false);
    }
  };

  return (
    <>
      <ModalHeader eyebrow="Holidays" title="Upload a holiday list" />
      <p className="muted">Use an Excel (.xlsx) or CSV file with three columns: <b>Date</b>, <b>Holiday</b> and <b>Location</b>. Locations: {HOLIDAY_LOCATIONS.join(', ')}, or “All” for every office.</p>
      <div className="field">
        <label htmlFor="imp-loc">Rows with no location are for</label>
        <select id="imp-loc" value={office} onChange={(e) => setOffice(e.target.value)}>
          {[ALL_OFFICES, ...HOLIDAY_LOCATIONS].map((o) => <option key={o} value={o}>{officeLabel(o)}</option>)}
        </select>
      </div>
      <button type="button" className="text-button align-start" onClick={downloadHolidayTemplate}><Icon name="download" size={14} /> Download a template</button>
      <label className={`drop${over ? ' over' : ''}`} onDragOver={(e) => { e.preventDefault(); setOver(true); }} onDragLeave={() => setOver(false)}
        onDrop={(e) => { e.preventDefault(); setOver(false); pick(e.dataTransfer.files[0]); }}>
        <span className="drop-icon"><Icon name="upload" size={22} /></span>
        <strong>{file ? file.name : 'Choose a file or drop it here'}</strong>
        <span>Excel .xlsx or .csv</span>
        <input type="file" accept=".xlsx,.csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,text/csv" onChange={(e) => pick(e.target.files[0])} />
      </label>
      {parsed && (
        <div className="import-preview">
          <p><b>{parsed.holidays.length}</b> {parsed.holidays.length === 1 ? 'holiday' : 'holidays'} found{years.length ? ` for ${years.join(', ')}` : ''}.</p>
          {parsed.holidays.length > 0 && (
            <div className="table-wrap preview-table"><table>
              <thead><tr><th>Date</th><th>Holiday</th><th>Office</th></tr></thead>
              <tbody>{rows.slice(0, 50).map((h, i) => <tr key={i}><td className="tnum">{fmtHoliday(h.day)}</td><td>{h.name}</td><td>{officeLabel(h.location)}</td></tr>)}</tbody>
            </table></div>
          )}
          {parsed.holidays.length > 50 && <p className="fine">Showing the first 50.</p>}
          {parsed.problems.length > 0 && (
            <div className="import-problems">
              <strong>{parsed.problems.length} {parsed.problems.length === 1 ? 'row' : 'rows'} will be skipped:</strong>
              <ul>{parsed.problems.slice(0, 8).map((p) => <li key={p}>{p}</li>)}</ul>
            </div>
          )}
          {parsed.holidays.length > 0 && (
            <label className="check"><input type="checkbox" checked={replace} onChange={(e) => setReplace(e.target.checked)} /> Replace {only ? `${only}’s holidays` : 'the holidays for every office'} already saved for {years.join(', ')}</label>
          )}
        </div>
      )}
      {error && <p className="field-error">{error}</p>}
      <div className="modal-actions">
        <button type="button" className="ghost-button" onClick={closeModal}>Cancel</button>
        <button type="button" className="primary-button" disabled={busy || !parsed || !parsed.holidays.length} onClick={submit}>
          {busy ? 'Saving…' : parsed && parsed.holidays.length ? `Add ${parsed.holidays.length} ${parsed.holidays.length === 1 ? 'holiday' : 'holidays'}` : 'Add holidays'}
        </button>
      </div>
    </>
  );
}
