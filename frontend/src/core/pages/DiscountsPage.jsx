/**
 * DiscountsPage: Discount & Waiver (/discounts)
 *
 * The festival's coupons for film submissions: list, pause, archive and delete them (create and edit are pages of
 * their own, DiscountFormPage.jsx at /discounts/new and /discounts/:id/edit), share them with
 * filmmakers (copy the invite text, or open it in the staff member's own email or WhatsApp; nothing is sent
 * from the server), and see who used them (per coupon, or every use on the Uses tab). Filmmakers use the codes
 * on the Freecomers cart and checkout pages; prices are worked out there.
 *
 * Data: /api/discounts (discount.controller.js). Rules follow the "Final spec" tab of the Discount Coupons doc:
 * after a coupon's first use only its label, note, invite text, dates, maximum uses, assigned emails and status
 * can change, and a used coupon can be archived but not deleted.
 */

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import api from '../services/api';
import { usePermissions } from '../hooks/usePermissions';
import { notify, confirmAction } from '../components/common/AppDialogs';
import {
  AddIcon, EditIcon, DeleteIcon, CloseIcon, FileDownloadIcon, VisibilityIcon, StopIcon, PlayArrowIcon,
  FolderIcon, LocalOfferIcon, MailIcon, ContentCopyIcon, SearchIcon, CheckCircleIcon,
} from '../components/common/Icons';
import { errorOf, money, dayLabel, dateLabel, discountLabel, defaultInviteText } from '../utils/discountText';

const STATUS_LABELS = { active: 'Active', paused: 'Paused', archived: 'Archived' };
const STATUS_BADGE = { active: 'fc-badge fc-badge-blue', paused: 'fc-badge fc-badge-amber', archived: 'fc-badge fc-badge-subtle' };
const MAILTO_MAX_RECIPIENTS = 50; // longer mailto: links are cut off by some mail apps

async function copyText(text) {
  try {
    await navigator.clipboard.writeText(text);
  } catch {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.setAttribute('readonly', '');
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.select();
    document.execCommand('copy');
    document.body.removeChild(ta);
  }
}

async function downloadCsv(url, params, filename) {
  try {
    const res = await api.get(url, { params: { ...params, format: 'csv' }, responseType: 'blob' });
    const href = window.URL.createObjectURL(new Blob([res.data], { type: 'text/csv' }));
    const a = document.createElement('a');
    a.href = href;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(() => window.URL.revokeObjectURL(href), 5000);
  } catch (err) {
    notify(errorOf(err, 'Failed to export the CSV.'));
  }
}

export default function DiscountsPage() {
  const { canAny } = usePermissions();
  const canManage = canAny(['discount:manage', 'discount.manage']);

  const [coupons, setCoupons] = useState([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const navigate = useNavigate();
  const location = useLocation();
  const [flash, setFlash] = useState(location.state?.flash || '');
  const [usesFor, setUsesFor] = useState(null); // coupon
  const [shareFor, setShareFor] = useState(null); // coupon
  const [view, setView] = useState('coupons');    // 'coupons' | 'uses'

  // A "saved" message from the coupon form page; clear it from history so a reload doesn't show it again
  useEffect(() => {
    if (location.state?.flash) navigate(location.pathname, { replace: true, state: null });
  }, [location.state, location.pathname, navigate]);
  useEffect(() => {
    if (!flash) return undefined;
    const t = setTimeout(() => setFlash(''), 6000);
    return () => clearTimeout(t);
  }, [flash]);

  const [reloadKey, setReloadKey] = useState(0);
  const load = useCallback(() => setReloadKey((k) => k + 1), []);

  useEffect(() => {
    let active = true;
    api.get('/discounts')
      .then((res) => {
        if (!active) return;
        setCoupons(res.data?.coupons || []);
        setLoadError('');
      })
      .catch((err) => { if (active) setLoadError(errorOf(err, 'Failed to load coupons.')); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [reloadKey]);

  const shown = useMemo(
    () => (statusFilter === 'all' ? coupons : coupons.filter((c) => c.status === statusFilter)),
    [coupons, statusFilter]
  );

  const setStatus = async (coupon, status) => {
    if (status === 'archived' && !(await confirmAction(`Archive ${coupon.code}? Filmmakers can no longer use it, and carts that have it drop it.`, { title: 'Archive coupon', confirmLabel: 'Archive' }))) return;
    try {
      await api.post(`/discounts/${coupon.id}/status`, { status });
      load();
    } catch (err) {
      notify(errorOf(err, 'Failed to change the coupon\'s status.'));
    }
  };

  const remove = async (coupon) => {
    if (!(await confirmAction(`Delete ${coupon.code}? This can't be undone.`, { title: 'Delete coupon', confirmLabel: 'Delete', danger: true }))) return;
    try {
      await api.delete(`/discounts/${coupon.id}`);
      load();
    } catch (err) {
      notify(errorOf(err, 'Failed to delete the coupon.'));
    }
  };

  return (
    <div className="fc-disc-page">
      <div className="fc-page-header">
        <div>
          <h1 className="fc-page-title">Discount &amp; Waiver</h1>
          <p className="fc-disc-sub">Coupons filmmakers use on the Freecomers cart and checkout pages. A 100% coupon makes the entry fee free.</p>
        </div>
        <div className="fc-disc-head-actions">
          {view === 'coupons' && (
            <button type="button" className="fc-sched-quiet-btn fc-disc-inline" onClick={() => downloadCsv('/discounts', {}, 'coupons.csv')} disabled={!coupons.length}>
              <FileDownloadIcon size={15} /> Export CSV
            </button>
          )}
          {canManage && (
            <button type="button" className="fc-btn-primary fc-disc-inline" onClick={() => navigate('/discounts/new')}>
              <AddIcon size={16} /> New coupon
            </button>
          )}
        </div>
      </div>

      {flash && (
        <p className="fc-disc-flash" role="status"><CheckCircleIcon size={16} /> {flash}</p>
      )}

      <div className="fc-board-tabs fc-disc-views" role="tablist" aria-label="Discount & Waiver">
        {[['coupons', 'Coupons'], ['uses', 'Uses']].map(([id, label]) => (
          <button key={id} type="button" role="tab" aria-selected={view === id} className={`fc-board-tab ${view === id ? 'is-active' : ''}`} onClick={() => setView(id)}>
            {label}
          </button>
        ))}
      </div>

      {view === 'uses' ? <AllUses /> : (<>
      <div className="fc-disc-toolbar">
        <label htmlFor="fc-disc-filter">Show</label>
        <select id="fc-disc-filter" value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)}>
          <option value="all">All coupons</option>
          <option value="active">Active</option>
          <option value="paused">Paused</option>
          <option value="archived">Archived</option>
        </select>
      </div>

      {loading ? (
        <p className="fc-disc-empty">Loading coupons…</p>
      ) : loadError ? (
        <p className="fc-disc-empty fc-disc-error">{loadError}</p>
      ) : shown.length === 0 ? (
        <div className="fc-disc-empty">
          <LocalOfferIcon size={28} />
          <p>{coupons.length ? 'No coupons with this status.' : 'No coupons yet.'}</p>
          {canManage && !coupons.length && (
            <button type="button" className="fc-btn-primary fc-disc-inline" onClick={() => navigate('/discounts/new')}><AddIcon size={16} /> Create the first coupon</button>
          )}
        </div>
      ) : (
        <div className="fc-table-card fc-disc-stack-card">
          <table className="fc-table fc-disc-table fc-disc-stack">
            <thead>
              <tr>
                <th>Code</th>
                <th>Discount</th>
                <th>Who can use it</th>
                <th>Uses</th>
                <th>Valid</th>
                <th>Status</th>
                <th aria-label="Actions" />
              </tr>
            </thead>
            <tbody>
              {shown.map((c) => (
                <tr key={c.id}>
                  <td data-label="" className="fc-disc-cell-head">
                    <div className="fc-disc-code">{c.code}</div>
                    {c.label && <div className="fc-disc-muted">{c.label}</div>}
                  </td>
                  <td data-label="Discount">{discountLabel(c)}{c.one_use_per_submitter && <div className="fc-disc-muted">One per submitter</div>}</td>
                  <td data-label="Who can use it">{c.audience === 'assigned' ? 'Assigned emails' : 'Anyone with the code'}</td>
                  <td data-label="Uses">
                    {c.uses} / {c.max_total_uses ?? 'Unlimited'}
                    {c.discount_given > 0 && <div className="fc-disc-muted">{money(c.discount_given)} given</div>}
                  </td>
                  <td data-label="Valid" className="fc-disc-nowrap">{dayLabel(c.starts_on)} – {dayLabel(c.ends_on)}</td>
                  <td data-label="Status"><span className={STATUS_BADGE[c.status]}>{STATUS_LABELS[c.status]}</span></td>
                  <td data-label="" className="fc-disc-cell-actions">
                    <div className="fc-disc-actions">
                      <button type="button" className="fc-disc-icon-btn" title="View uses" onClick={() => setUsesFor(c)}><VisibilityIcon size={16} /></button>
                      <button type="button" className="fc-disc-icon-btn" title="Share: copy, email or WhatsApp" onClick={() => setShareFor(c)}><MailIcon size={16} /></button>
                      {canManage && (
                        <>
                          <button type="button" className="fc-disc-icon-btn" title="Edit" onClick={() => navigate(`/discounts/${c.id}/edit`)}><EditIcon size={16} /></button>
                          {c.status === 'active' && <button type="button" className="fc-disc-icon-btn" title="Pause" onClick={() => setStatus(c, 'paused')}><StopIcon size={16} /></button>}
                          {c.status !== 'active' && <button type="button" className="fc-disc-icon-btn" title="Activate" onClick={() => setStatus(c, 'active')}><PlayArrowIcon size={16} /></button>}
                          {c.status !== 'archived' && <button type="button" className="fc-disc-icon-btn" title="Archive" onClick={() => setStatus(c, 'archived')}><FolderIcon size={16} /></button>}
                          {c.uses === 0 && <button type="button" className="fc-disc-icon-btn is-danger" title="Delete" onClick={() => remove(c)}><DeleteIcon size={16} /></button>}
                        </>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      </>)}

      {usesFor && <UsesDialog coupon={usesFor} onClose={() => setUsesFor(null)} />}
      {shareFor && <ShareDialog coupon={shareFor} canSave={canManage} onClose={() => setShareFor(null)} onSaved={load} />}
    </div>
  );
}

function UsesDialog({ coupon, onClose }) {
  const [data, setData] = useState(null);
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;
    api.get(`/discounts/${coupon.id}/uses`)
      .then((res) => { if (active) setData(res.data); })
      .catch((err) => { if (active) setError(errorOf(err, 'Failed to load the coupon\'s uses.')); });
    return () => { active = false; };
  }, [coupon.id]);

  return (
    <div className="fc-modal-overlay" onClick={onClose}>
      <div className="fc-modal-card fc-disc-uses" role="dialog" aria-modal="true" aria-label={`Uses of ${coupon.code}`} onClick={(e) => e.stopPropagation()}>
        <div className="fc-modal-header">
          <h2>Uses of {coupon.code}</h2>
          <button type="button" className="fc-modal-close" onClick={onClose} aria-label="Close"><CloseIcon size={16} /></button>
        </div>
        <div className="fc-modal-body">
          {error ? (
            <p className="fc-sched-form-error">{error}</p>
          ) : !data ? (
            <p className="fc-sched-form-hint">Loading…</p>
          ) : (
            <>
              <p className="fc-disc-summary">
                {data.totals.entries} {data.totals.entries === 1 ? 'entry' : 'entries'} discounted · {money(data.totals.discount_given)} given
                {coupon.max_total_uses ? ` · ${coupon.uses} of ${coupon.max_total_uses} uses taken` : ''}
              </p>
              {data.uses.length === 0 ? (
                <p className="fc-disc-empty">Nobody has used this coupon yet.</p>
              ) : (
                <div className="fc-table-card fc-disc-uses-table fc-disc-stack-card">
                  <table className="fc-table fc-disc-stack">
                    <thead>
                      <tr><th>Filmmaker</th><th>Film</th><th>Category · deadline</th><th>Entry fee</th><th>Discount</th><th>Date</th></tr>
                    </thead>
                    <tbody>
                      {data.uses.map((u) => (
                        <tr key={u.id}>
                          <td data-label="Filmmaker">{u.filmmaker}<div className="fc-disc-muted">{u.email}</div></td>
                          <td data-label="Film">{u.film || '—'}</td>
                          <td data-label="Category · deadline">{[u.category, u.deadline].filter(Boolean).join(' · ') || '—'}</td>
                          <td data-label="Entry fee">{money(u.entry_fee)}</td>
                          <td data-label="Discount">{money(u.discount)}</td>
                          <td data-label="Date" className="fc-disc-nowrap">
                            {dateLabel(u.date)}
                            {u.status === 'in_payment' && <div className="fc-disc-muted">In payment</div>}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </>
          )}
        </div>
        <div className="fc-modal-footer fc-sched-form-footer">
          <span className="fc-sched-form-spacer" />
          <button type="button" className="fc-sched-quiet-btn fc-disc-inline" onClick={() => downloadCsv(`/discounts/${coupon.id}/uses`, {}, `coupon-${coupon.code}-uses.csv`)} disabled={!data?.uses?.length}>
            <FileDownloadIcon size={15} /> Export CSV
          </button>
          <button type="button" className="fc-btn-primary" onClick={onClose}>Close</button>
        </div>
      </div>
    </div>
  );
}

/** Share one coupon: editable invite text, then Copy, Open in email (staff's own mail app) or WhatsApp. */
function ShareDialog({ coupon, canSave, onClose, onSaved }) {
  const [full, setFull] = useState(null);     // coupon with emails and scope
  const [options, setOptions] = useState(null);
  const [text, setText] = useState('');
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    let active = true;
    Promise.all([api.get(`/discounts/${coupon.id}`), api.get('/discounts/options')])
      .then(([one, opt]) => {
        if (!active) return;
        const c = one.data.coupon;
        setFull(c);
        setOptions(opt.data);
        setText(c.invite_text || defaultInviteText(c, opt.data));
      })
      .catch((err) => { if (active) setError(errorOf(err, 'Failed to load the coupon.')); });
    return () => { active = false; };
  }, [coupon.id]);

  const festival = options?.festival?.name || 'the festival';
  const emails = full?.audience === 'assigned' ? full.emails || [] : [];
  const tooMany = emails.length > MAILTO_MAX_RECIPIENTS;
  const subject = `Your coupon for ${festival}`;
  const mailto = `mailto:?${!tooMany && emails.length ? `bcc=${encodeURIComponent(emails.join(','))}&` : ''}subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(text)}`;
  const whatsapp = `https://wa.me/?text=${encodeURIComponent(text)}`;
  // Offer to save only when the message differs from what this coupon would show next time.
  const changed = full && text.trim() !== (full.invite_text || defaultInviteText(full, options)).trim();

  const copy = async (value, what) => {
    await copyText(value);
    notify(`${what} copied.`);
  };

  const save = async () => {
    setSaving(true);
    try {
      const res = await api.put(`/discounts/${coupon.id}`, { invite_text: text });
      setFull((f) => ({ ...f, invite_text: res.data?.coupon?.invite_text || null }));
      notify('Invite text saved for this coupon.');
      onSaved();
    } catch (err) {
      notify(errorOf(err, 'Failed to save the invite text.'));
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fc-modal-overlay" onClick={onClose}>
      <div className="fc-modal-card fc-disc-share" role="dialog" aria-modal="true" aria-label={`Share ${coupon.code}`} onClick={(e) => e.stopPropagation()}>
        <div className="fc-modal-header">
          <h2>Share {coupon.code}</h2>
          <button type="button" className="fc-modal-close" onClick={onClose} aria-label="Close"><CloseIcon size={16} /></button>
        </div>
        <div className="fc-modal-body">
          {error ? (
            <p className="fc-sched-form-error">{error}</p>
          ) : !full ? (
            <p className="fc-sched-form-hint">Loading…</p>
          ) : (
            <>
              <p className="fc-disc-summary">
                Send this from your own email or WhatsApp. Freecomers doesn't send it for you.
                {coupon.status !== 'active' && <> This coupon is {STATUS_LABELS[coupon.status].toLowerCase()}, so filmmakers can't use it yet.</>}
              </p>
              <div className="fc-form-group">
                <label htmlFor="fc-disc-share-text">Message</label>
                <textarea id="fc-disc-share-text" rows={12} maxLength={3000} value={text} onChange={(e) => setText(e.target.value)} />
              </div>
              {emails.length > 0 && (
                <p className="fc-sched-form-hint fc-disc-hint-tight">
                  {tooMany
                    ? `Assigned to ${emails.length} email addresses, too many for one email link. Use "Copy emails" and paste them into Bcc.`
                    : `"Open in email" puts the ${emails.length} assigned ${emails.length === 1 ? 'address' : 'addresses'} in Bcc.`}
                </p>
              )}
              <div className="fc-disc-share-actions">
                <button type="button" className="fc-btn-primary fc-disc-inline" onClick={() => copy(text, 'Message')} disabled={!text.trim()}>
                  <ContentCopyIcon size={15} /> Copy message
                </button>
                <a className={`fc-sched-quiet-btn fc-disc-inline ${text.trim() ? '' : 'is-disabled'}`} href={text.trim() ? mailto : undefined}>
                  <MailIcon size={15} /> Open in email
                </a>
                <a className={`fc-sched-quiet-btn fc-disc-inline ${text.trim() ? '' : 'is-disabled'}`} href={text.trim() ? whatsapp : undefined} target="_blank" rel="noopener noreferrer">
                  WhatsApp
                </a>
                {emails.length > 0 && (
                  <button type="button" className="fc-sched-quiet-btn fc-disc-inline" onClick={() => copy(emails.join(', '), 'Email addresses')}>
                    <ContentCopyIcon size={15} /> Copy emails
                  </button>
                )}
              </div>
            </>
          )}
        </div>
        <div className="fc-modal-footer fc-sched-form-footer">
          {full && (
            <button type="button" className="fc-disc-link-btn" onClick={() => setText(defaultInviteText(full, options))}>Reset to the standard text</button>
          )}
          <span className="fc-sched-form-spacer" />
          {canSave && changed && (
            <button type="button" className="fc-sched-quiet-btn" onClick={save} disabled={saving}>{saving ? 'Saving…' : 'Save for this coupon'}</button>
          )}
          <button type="button" className="fc-btn-primary" onClick={onClose}>Close</button>
        </div>
      </div>
    </div>
  );
}

/** Uses tab: every use of every coupon (who, which film, when), with search and CSV. */
function AllUses() {
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [search, setSearch] = useState('');

  useEffect(() => {
    let active = true;
    api.get('/discounts/uses')
      .then((res) => { if (active) setData(res.data); })
      .catch((err) => { if (active) setError(errorOf(err, 'Failed to load the coupon uses.')); });
    return () => { active = false; };
  }, []);

  const shown = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = data?.uses || [];
    if (!q) return list;
    return list.filter((u) => [u.coupon_code, u.filmmaker, u.email, u.film, u.category, u.deadline].some((v) => String(v || '').toLowerCase().includes(q)));
  }, [data, search]);

  if (error) return <p className="fc-disc-empty fc-disc-error">{error}</p>;
  if (!data) return <p className="fc-disc-empty">Loading uses…</p>;

  return (
    <>
      <div className="fc-disc-toolbar fc-disc-uses-toolbar">
        <div className="fc-disc-search">
          <SearchIcon size={15} />
          <input type="search" value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search coupon, filmmaker, email or film" aria-label="Search uses" />
        </div>
        <span className="fc-disc-summary fc-disc-summary-inline">
          {data.totals.entries} {data.totals.entries === 1 ? 'entry' : 'entries'} discounted · {money(data.totals.discount_given)} given
        </span>
        <button type="button" className="fc-sched-quiet-btn fc-disc-inline" onClick={() => downloadCsv('/discounts/uses', {}, 'coupon-uses.csv')} disabled={!data.uses.length}>
          <FileDownloadIcon size={15} /> Export CSV
        </button>
      </div>
      {data.uses.length === 0 ? (
        <div className="fc-disc-empty"><LocalOfferIcon size={28} /><p>No coupon has been used yet.</p></div>
      ) : shown.length === 0 ? (
        <p className="fc-disc-empty">No uses match your search.</p>
      ) : (
        <div className="fc-table-card fc-disc-uses-table fc-disc-stack-card">
          <table className="fc-table fc-disc-table fc-disc-stack">
            <thead>
              <tr><th>Coupon</th><th>Filmmaker</th><th>Film</th><th>Category · deadline</th><th>Entry fee</th><th>Discount</th><th>Date</th></tr>
            </thead>
            <tbody>
              {shown.map((u) => (
                <tr key={u.id}>
                  <td data-label="" className="fc-disc-cell-head"><span className="fc-disc-code">{u.coupon_code}</span></td>
                  <td data-label="Filmmaker">{u.filmmaker}<div className="fc-disc-muted">{u.email}</div></td>
                  <td data-label="Film">{u.film || '—'}</td>
                  <td data-label="Category · deadline">{[u.category, u.deadline].filter(Boolean).join(' · ') || '—'}</td>
                  <td data-label="Entry fee">{money(u.entry_fee)}</td>
                  <td data-label="Discount">{money(u.discount)}</td>
                  <td data-label="Date" className="fc-disc-nowrap">
                    {dateLabel(u.date)}
                    {u.status === 'in_payment' && <div className="fc-disc-muted">In payment</div>}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}
