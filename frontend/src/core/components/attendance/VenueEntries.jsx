/**
 * VenueEntries: delegates scanned in at a venue's door, without a show (docs/adr/0010-festease-data-import.md).
 * Today these are the retired festease app's gate check-ins (BISFF 2026). Shown on the Attendance page only
 * when the festival has entries.
 *
 * Data: GET /api/attendance/venue-entries (attendance:view): a paged, filtered list plus a summary of the
 * whole festival. Export CSV: GET /api/attendance/venue-entries/export (attendance:export).
 */

import React, { useEffect, useState } from 'react';
import api from '../../services/api';
import SearchInput from '../common/SearchInput';
import Pagination from '../common/Pagination';
import { PlaceIcon, FileDownloadIcon } from '../common/Icons';
import { usePermissions } from '../../hooks/usePermissions';

const PAGE_SIZES = [25, 50, 100];
const PAGE_SIZE_KEY = 'fc_venue_entries_page_size';

function readPageSize() {
  try {
    const n = Number(localStorage.getItem(PAGE_SIZE_KEY));
    return PAGE_SIZES.includes(n) ? n : 25;
  } catch {
    return 25;
  }
}

const count = (n) => Number(n || 0).toLocaleString('en-IN');
const hourLabel = (h) => `${((h + 11) % 12) + 1} ${h < 12 ? 'AM' : 'PM'}`;

function Breakdown({ title, column, rows, labelOf, activeKey, onPick }) {
  return (
    <div className="fc-ve-panel">
      <h3>{title}</h3>
      <div className="fc-ve-mini-scroll">
        <table className="fc-ve-mini">
          <thead>
            <tr><th scope="col">{column}</th><th scope="col" className="num">Scans</th><th scope="col" className="num">People</th></tr>
          </thead>
          <tbody>
            {rows.map((r) => {
              const key = r.key;
              const label = labelOf(r);
              return (
                <tr key={String(key)} className={activeKey !== undefined && String(activeKey) === String(key) ? 'is-active' : ''}>
                  <td>
                    {onPick ? (
                      <button type="button" className="fc-ve-pick" onClick={() => onPick(key)} title={`Show entries for ${label}`}>{label}</button>
                    ) : label}
                  </td>
                  <td className="num">{count(r.scans)}</td>
                  <td className="num">{count(r.people)}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}

export default function VenueEntries() {
  const { can } = usePermissions();
  const [summary, setSummary] = useState(null);
  const [entries, setEntries] = useState([]);
  const [total, setTotal] = useState(0);
  const [totalPages, setTotalPages] = useState(1);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(readPageSize);
  const [venueId, setVenueId] = useState('');
  const [day, setDay] = useState('');
  const [searchInput, setSearchInput] = useState('');
  const [search, setSearch] = useState('');
  const [timezone, setTimezone] = useState('');
  const [loadedKey, setLoadedKey] = useState(null);
  const [error, setError] = useState('');
  const [exporting, setExporting] = useState(false);

  // Search as you type, after a short pause
  useEffect(() => {
    const t = setTimeout(() => {
      setSearch(searchInput.trim());
      setPage(1);
    }, 300);
    return () => clearTimeout(t);
  }, [searchInput]);

  // The list request for the current page and filters; "loading" until its answer arrives
  const queryKey = JSON.stringify({ page, page_size: pageSize, venue_id: venueId || undefined, day: day || undefined, search: search || undefined });
  const loading = loadedKey !== queryKey;

  useEffect(() => {
    let cancelled = false;
    api.get('/attendance/venue-entries', { params: JSON.parse(queryKey) })
      .then((res) => {
        if (cancelled) return;
        setSummary(res.data.summary);
        setEntries(res.data.entries || []);
        setTotal(res.data.total || 0);
        setTotalPages(res.data.total_pages || 1);
        setTimezone(res.data.timezone || '');
        setError('');
      })
      .catch((err) => {
        if (!cancelled) setError(err?.response?.data?.error || 'Could not load venue entries.');
      })
      .finally(() => {
        if (!cancelled) setLoadedKey(queryKey);
      });
    return () => { cancelled = true; };
  }, [queryKey]);

  // Festivals without venue entries don't show this section at all
  if (!summary || summary.scans === 0) return null;

  const pickVenue = (id) => { setVenueId(String(id)); setPage(1); };
  const pickDay = (d) => { setDay(d); setPage(1); };
  const filtered = Boolean(venueId || day || search);
  const clearFilters = () => { setVenueId(''); setDay(''); setSearchInput(''); setSearch(''); setPage(1); };
  const changePageSize = (n) => {
    setPageSize(n);
    setPage(1);
    try { localStorage.setItem(PAGE_SIZE_KEY, String(n)); } catch { /* storage unavailable */ }
  };

  const exportCsv = async () => {
    setExporting(true);
    try {
      const res = await api.get('/attendance/venue-entries/export', {
        params: { venue_id: venueId || undefined, day: day || undefined, search: search || undefined },
        responseType: 'blob'
      });
      const name = /filename="([^"]+)"/.exec(res.headers?.['content-disposition'] || '')?.[1] || 'venue-entries.csv';
      const url = URL.createObjectURL(res.data);
      const a = document.createElement('a');
      a.href = url;
      a.download = name;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch {
      setError('Could not export the venue entries. Please try again.');
    } finally {
      setExporting(false);
    }
  };

  const maxHour = Math.max(1, ...summary.hours.map((h) => h.scans));
  const venueRows = summary.venues.map((v) => ({ ...v, key: v.venue_id }));
  const dayRows = summary.days.map((d) => ({ ...d, key: d.day }));
  const categoryRows = summary.categories.map((c) => ({ ...c, key: c.category }));
  const first = (page - 1) * pageSize + 1;

  return (
    <section className="fc-card fc-ve" aria-labelledby="fc-ve-title">
      <div className="fc-ve-head">
        <div>
          <h2 id="fc-ve-title"><PlaceIcon size={18} /> Venue entries</h2>
          <p>Delegates scanned in at venue doors, without a show.{timezone ? ` Times in ${timezone}.` : ''}</p>
        </div>
        {can('attendance:export') && (
          <button type="button" className="fc-btn fc-btn-outline fc-btn-sm" onClick={exportCsv} disabled={exporting}>
            <FileDownloadIcon size={16} /> {exporting ? 'Exporting…' : 'Export CSV'}
          </button>
        )}
      </div>

      <div className="fc-ve-stats">
        <div className="fc-ve-stat"><span>Scans</span><strong>{count(summary.scans)}</strong></div>
        <div className="fc-ve-stat"><span>People</span><strong>{count(summary.people)}</strong></div>
        <div className="fc-ve-stat"><span>Venues</span><strong>{count(summary.venues.length)}</strong></div>
        <div className="fc-ve-stat"><span>Days</span><strong>{count(summary.days.length)}</strong></div>
      </div>

      <div className="fc-ve-breakdowns">
        <Breakdown title="By venue" column="Venue" rows={venueRows} labelOf={(r) => r.name} activeKey={venueId || undefined} onPick={pickVenue} />
        <Breakdown title="By day" column="Day" rows={dayRows} labelOf={(r) => r.label} activeKey={day || undefined} onPick={pickDay} />
        <Breakdown title="By category" column="Category" rows={categoryRows} labelOf={(r) => r.category || 'No category'} />
        <div className="fc-ve-panel fc-ve-hours">
          <h3>By hour</h3>
          <ul>
            {summary.hours.map((h) => (
              <li key={h.hour} className="fc-ve-hour">
                <span>{hourLabel(h.hour)}</span>
                <span className="fc-ve-bar" aria-hidden="true"><span style={{ width: `${Math.round((h.scans / maxHour) * 100)}%` }} /></span>
                <span className="num">{count(h.scans)}</span>
              </li>
            ))}
          </ul>
        </div>
      </div>

      <div className="fc-ve-toolbar">
        <select className="fc-select" value={venueId} onChange={(e) => pickVenue(e.target.value)} aria-label="Venue">
          <option value="">All venues</option>
          {summary.venues.map((v) => <option key={v.venue_id} value={v.venue_id}>{v.name}</option>)}
        </select>
        <select className="fc-select" value={day} onChange={(e) => pickDay(e.target.value)} aria-label="Day">
          <option value="">All days</option>
          {summary.days.map((d) => <option key={d.day} value={d.day}>{d.label}</option>)}
        </select>
        <SearchInput
          value={searchInput}
          onChange={setSearchInput}
          loading={loading && Boolean(searchInput)}
          placeholder="Search name, phone, category or scanner"
          maxWidth="320px"
          style={{ flex: '1 1 220px' }}
        />
        {filtered && <button type="button" className="fc-btn fc-btn-subtle fc-btn-sm" onClick={clearFilters}>Clear filters</button>}
      </div>

      {error && <p className="fc-ve-error" role="alert">{error}</p>}

      {entries.length === 0 ? (
        <div className="fc-ve-empty">{loading ? 'Loading…' : 'No venue entries match these filters.'}</div>
      ) : (
        <div className="fc-ve-scroll">
          <table className="fc-ve-table">
            <thead>
              <tr>
                <th scope="col">Delegate</th>
                <th scope="col">Category</th>
                <th scope="col">Venue</th>
                <th scope="col">Date &amp; time</th>
                <th scope="col">Scanned by</th>
              </tr>
            </thead>
            <tbody>
              {entries.map((e) => (
                <tr key={e.id}>
                  <td data-label="Delegate" className="fc-ve-name">{e.attendee_name || 'No name'}</td>
                  <td data-label="Category">
                    {e.delegate_category
                      ? <span className="fc-ve-chip" style={{ background: e.badge_color || 'var(--fc-brand)' }}>{e.delegate_category}</span>
                      : <span className="fc-ve-meta">None</span>}
                  </td>
                  <td data-label="Venue">{e.venue_name}</td>
                  <td data-label="Date & time">{e.day_label}, {e.time_label}</td>
                  <td data-label="Scanned by" className="fc-ve-meta">{e.scanned_by_name || (e.scanned_by_role === 'admin' ? 'Admin' : 'Volunteer')}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {entries.length > 0 && (
        <div className="fc-pg-bar">
          <div className="fc-pg-bar-left">
            <span className="fc-pg-summary">
              Showing <strong>{count(first)}</strong>–<strong>{count(Math.min(page * pageSize, total))}</strong> of <strong>{count(total)}</strong>
            </span>
            <label className="fc-pg-size">
              Rows per page
              <select value={pageSize} onChange={(e) => changePageSize(Number(e.target.value))}>
                {PAGE_SIZES.map((n) => <option key={n} value={n}>{n}</option>)}
              </select>
            </label>
          </div>
          <Pagination page={page} totalPages={totalPages} onChange={setPage} />
        </div>
      )}
    </section>
  );
}
