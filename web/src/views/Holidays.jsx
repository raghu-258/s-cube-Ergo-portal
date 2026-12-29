import { useState } from 'react';
import { Icon } from '../components/Icon.jsx';
import { ModalHeader } from '../components/ui.jsx';
import { ALL_OFFICES, daysFromToday, downloadHolidayTemplate, fmtHoliday, officeLabel, readHolidayFile, weekday } from '../lib/info.js';
import { usePortal } from '../portal.jsx';

const officesOf = (data) => [...new Set([
  ...data.content.locations.map((l) => (l.city || '').trim()).filter(Boolean),
  ...data.content.holidays.map((h) => h.location).filter((l) => l !== ALL_OFFICES),
])];

export function Holidays() {
  const { data, me, openModal } = usePortal();
  const admin = me.role === 'admin';
  const all = data.content.holidays;
  const thisYear = new Date().getFullYear();
  const years = [...new Set([thisYear, ...all.map((h) => Number(h.day.slice(0, 4)))])].sort();
  const [year, setYear] = useState(years.includes(thisYear + 1) && new Date().getMonth() === 11 ? thisYear + 1 : thisYear);
  const [office, setOffice] = useState(ALL_OFFICES);
  const offices = officesOf(data);
  const list = all.filter((h) => h.day.startsWith(`${year}-`) && (office === ALL_OFFICES || h.location === ALL_OFFICES || h.location === office));
  const next = list.find((h) => daysFromToday(h.day) >= 0);

  return (
    <>
      <div className="page-heading">
        <div>
          <div className="eyebrow">HR &amp; policies</div><h1>Holidays {year}</h1>
          <p className="heading-copy">Company holidays for every S Cube office. Holidays marked “All offices” apply everywhere.</p>
        </div>
        {admin && (
          <div className="heading-actions">
            <button className="ghost-button" onClick={() => openModal(<HolidayForm />)}><Icon name="plus" size={15} /> Add a holiday</button>
            <button className="primary-button" onClick={() => openModal(<HolidayImport />, 'modal wide')}><Icon name="upload" size={16} /> Upload Excel</button>
          </div>
        )}
      </div>
      <div className="toolbar">
        <div className="chip-row" role="group" aria-label="Filter by office">
          {[ALL_OFFICES, ...offices].map((o) => (
            <button key={o} className="filter-chip" aria-pressed={o === office} onClick={() => setOffice(o)}>{officeLabel(o)}</button>
          ))}
        </div>
        <select className="select" value={year} onChange={(e) => setYear(Number(e.target.value))} aria-label="Year">
          {years.map((y) => <option key={y} value={y}>{y}</option>)}
        </select>
      </div>
      <section className="panel">
        {list.length ? (
          <div className="table-wrap"><table className="holiday-table">
            <thead><tr><th>Date</th><th>Day</th><th>Holiday</th><th>Office</th>{admin && <th />}</tr></thead>
            <tbody>
              {list.map((h) => {
                const d = daysFromToday(h.day);
                return (
                  <tr key={h.id} className={d < 0 ? 'past' : h === next ? 'next' : undefined}>
                    <td className="tnum"><b>{fmtHoliday(h.day)}</b></td>
                    <td>{weekday(h.day)}</td>
                    <td>{h.name}{h === next && <span className="tag tag-new">{d === 0 ? 'Today' : d === 1 ? 'Tomorrow' : `In ${d} days`}</span>}</td>
                    <td><span className={`tag${h.location === ALL_OFFICES ? ' tag-all' : ''}`}>{officeLabel(h.location)}</span></td>
                    {admin && <td><RemoveHoliday h={h} /></td>}
                  </tr>
                );
              })}
            </tbody>
          </table></div>
        ) : (
          <div className="empty-panel">
            <Icon name="calendar" size={28} />
            <p>{admin ? `No holidays for ${year} yet. Upload your holiday list as an Excel file, or add holidays one by one.` : `The ${year} holiday list hasn’t been added yet.`}</p>
          </div>
        )}
      </section>
    </>
  );
}

function RemoveHoliday({ h }) {
  const { saveContent, toast } = usePortal();
  const [armed, setArmed] = useState(false);
  const click = () => {
    if (!armed) { setArmed(true); setTimeout(() => setArmed(false), 3500); return; }
    saveContent('DELETE', `/holidays/${h.id}`).then(() => toast(`Removed ${h.name}`), (e) => toast(e.message));
  };
  return <div className="row-actions"><button className={`row-link danger${armed ? ' armed' : ''}`} onClick={click}>{armed ? 'Confirm' : 'Remove'}</button></div>;
}

function HolidayForm() {
  const { data, saveContent, closeModal, toast } = usePortal();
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
              {[ALL_OFFICES, ...officesOf(data)].map((o) => <option key={o} value={o}>{officeLabel(o)}</option>)}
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
function HolidayImport() {
  const { saveContent, closeModal, toast } = usePortal();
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
  const years = parsed ? [...new Set(parsed.holidays.map((h) => h.day.slice(0, 4)))].sort() : [];

  const submit = async () => {
    setBusy(true);
    setError('');
    try {
      const r = await saveContent('POST', '/holidays/import', { rows: parsed.holidays, replace });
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
      <p className="muted">Use an Excel (.xlsx) or CSV file with three columns: <b>Date</b>, <b>Holiday</b> and <b>Location</b>. Write “All” or leave the location empty for holidays at every office.</p>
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
              <tbody>{parsed.holidays.slice(0, 50).map((h, i) => <tr key={i}><td className="tnum">{fmtHoliday(h.day)}</td><td>{h.name}</td><td>{officeLabel(h.location)}</td></tr>)}</tbody>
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
            <label className="check"><input type="checkbox" checked={replace} onChange={(e) => setReplace(e.target.checked)} /> Replace the holidays already saved for {years.join(', ')}</label>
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
