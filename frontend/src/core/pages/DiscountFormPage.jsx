/**
 * DiscountFormPage: create or edit a coupon (Discount & Waiver)
 *
 * Routes: /discounts/new and /discounts/:id/edit (discount:manage). Saves through /api/discounts
 * (discount.controller.js) and returns to the list (/discounts). After a coupon's first use only its label, note,
 * invite text, dates, maximum uses, assigned emails and status can change; the rest is shown read-only.
 */

import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import api from '../services/api';
import { confirmAction } from '../components/common/AppDialogs';
import { ArrowBackIcon, CloseIcon, WarningIcon } from '../components/common/Icons';
import { LOCKED_NOTE, errorOf, todayYmd, defaultInviteText } from '../utils/discountText';

// Form fields in page order: the first invalid one gets the focus. Keys match the API's `field` in 422 replies.
const FIELD_INPUT = {
  code: 'fc-disc-code', discount_type: 'fc-disc-type', discount_value: 'fc-disc-value', max_discount_amount: 'fc-disc-max',
  audience: 'fc-disc-audience', emails: 'fc-disc-emails', category_ids: 'fc-disc-scope-categories',
  milestone_ids: 'fc-disc-scope-deadlines', max_total_uses: 'fc-disc-uses', starts_on: 'fc-disc-start', ends_on: 'fc-disc-end',
  internal_note: 'fc-disc-note', invite_text: 'fc-disc-invite',
};
const FIELD_ORDER = Object.keys(FIELD_INPUT);

/** The same checks as the API (discount.controller.js validate), so mistakes show before saving. */
function validateDraft(d, locked) {
  const errors = {};
  if (!locked) {
    if (!/^[A-Z0-9]{3,20}$/.test(d.code)) errors.code = 'The code must be 3 to 20 letters and numbers.';
    const value = Number(d.discount_value);
    if (d.discount_value === '' || !Number.isFinite(value)) errors.discount_value = 'Enter the discount amount.';
    else if (d.discount_type === 'percentage' && (value < 1 || value > 100)) errors.discount_value = 'A percentage discount must be from 1 to 100.';
    else if (d.discount_type === 'fixed' && (value <= 0 || value > 999999)) errors.discount_value = 'A fixed discount must be above ₹0.';
    if (d.discount_type === 'percentage' && d.max_discount_amount !== '' && !(Number(d.max_discount_amount) > 0)) {
      errors.max_discount_amount = 'The maximum discount must be above ₹0, or left blank.';
    }
  }
  if (d.audience === 'assigned' && !d.emails.trim()) errors.emails = 'Add at least one email address, or let anyone with the code use it.';
  if (d.max_total_uses !== '' && !(Number.isInteger(Number(d.max_total_uses)) && Number(d.max_total_uses) >= 1)) {
    errors.max_total_uses = 'Maximum uses must be a whole number of 1 or more, or unlimited.';
  }
  if (!d.starts_on) errors.starts_on = 'Choose the start date.';
  if (!d.ends_on) errors.ends_on = 'Choose the end date.';
  else if (d.starts_on && d.ends_on < d.starts_on) errors.ends_on = 'The end date can\'t be before the start date.';
  if (d.invite_text.length > 3000) errors.invite_text = 'The invite text can be at most 3000 characters.';
  return errors;
}

const EMPTY = {
  code: '', label: '', discount_type: 'percentage', discount_value: '', max_discount_amount: '', audience: 'anyone',
  emails: '', category_ids: [], milestone_ids: [], applies_to_offer_price: true, one_use_per_submitter: false,
  max_total_uses: '', starts_on: todayYmd(), ends_on: '', internal_note: '', invite_text: '',
};

export default function DiscountFormPage() {
  const { id } = useParams();
  const mode = id ? 'edit' : 'add';
  const navigate = useNavigate();

  const [draft, setDraft] = useState(EMPTY);
  const [initial, setInitial] = useState(EMPTY);
  const [options, setOptions] = useState({ categories: [], milestones: [], festival: null });
  const [used, setUsed] = useState(false);
  const [ready, setReady] = useState(false);
  const [saving, setSaving] = useState(false);
  const [loadError, setLoadError] = useState('');
  const [fieldErrors, setFieldErrors] = useState({}); // { field: message }
  const [snack, setSnack] = useState(null);           // { id, message }
  const snackId = useRef(0);

  const showSnack = (message) => { snackId.current += 1; setSnack({ id: snackId.current, message }); };
  useEffect(() => {
    if (!snack) return undefined;
    const t = setTimeout(() => setSnack(null), 7000);
    return () => clearTimeout(t);
  }, [snack]);

  /** Highlight the fields, focus the first one and show the problem in the snackbar. */
  const reportErrors = (errors) => {
    setFieldErrors(errors);
    const fields = FIELD_ORDER.filter((f) => errors[f]);
    if (!fields.length) return;
    const more = fields.length - 1;
    showSnack(more ? `${errors[fields[0]]} (${more} more ${more === 1 ? 'field needs' : 'fields need'} attention)` : errors[fields[0]]);
    const el = document.getElementById(FIELD_INPUT[fields[0]]);
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'center' });
      const focusable = el.matches('input, select, textarea') ? el : el.querySelector('input:not([disabled])');
      if (focusable) focusable.focus({ preventScroll: true });
    }
  };
  const invalid = (field) => (fieldErrors[field] ? 'is-invalid' : undefined);
  const aria = (field) => (fieldErrors[field] ? { 'aria-invalid': true, 'aria-describedby': `${FIELD_INPUT[field]}-error` } : {});

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const [opt, one] = await Promise.all([
          api.get('/discounts/options'),
          mode === 'edit' ? api.get(`/discounts/${id}`) : Promise.resolve(null),
        ]);
        if (!active) return;
        setOptions({ categories: opt.data?.categories || [], milestones: opt.data?.milestones || [], festival: opt.data?.festival || null });
        if (one) {
          const c = one.data.coupon;
          const loaded = {
            code: c.code, label: c.label || '', discount_type: c.discount_type, discount_value: String(c.discount_value),
            max_discount_amount: c.max_discount_amount === null ? '' : String(c.max_discount_amount), audience: c.audience,
            emails: (c.emails || []).join('\n'), category_ids: c.category_ids || [], milestone_ids: c.milestone_ids || [],
            applies_to_offer_price: c.applies_to_offer_price, one_use_per_submitter: c.one_use_per_submitter,
            max_total_uses: c.max_total_uses === null ? '' : String(c.max_total_uses), starts_on: c.starts_on, ends_on: c.ends_on,
            internal_note: c.internal_note || '', invite_text: c.invite_text || '',
          };
          setUsed(Boolean(c.used));
          setDraft(loaded);
          setInitial(loaded);
        }
        setReady(true);
      } catch (err) {
        if (active) setLoadError(errorOf(err, mode === 'edit' ? 'Failed to load the coupon.' : 'Failed to load the festival\'s categories and deadlines.'));
      }
    })();
    return () => { active = false; };
  }, [mode, id]);

  const dirty = useMemo(() => JSON.stringify(draft) !== JSON.stringify(initial), [draft, initial]);

  // Warn before closing the tab or reloading with unsaved changes
  useEffect(() => {
    if (!dirty || saving) return undefined;
    const onBeforeUnload = (e) => { e.preventDefault(); e.returnValue = ''; };
    window.addEventListener('beforeunload', onBeforeUnload);
    return () => window.removeEventListener('beforeunload', onBeforeUnload);
  }, [dirty, saving]);

  const backToList = async () => {
    if (dirty && !(await confirmAction('Leave without saving? Your changes will be lost.', { title: 'Discard changes', confirmLabel: 'Discard' }))) return;
    navigate('/discounts');
  };

  // Editing a field clears its error (the discount type also clears the amount errors it affects)
  const clearError = (...keys) => setFieldErrors((errs) => {
    if (!keys.some((k) => errs[k])) return errs;
    const next = { ...errs };
    keys.forEach((k) => delete next[k]);
    return next;
  });
  const set = (key) => (e) => {
    const value = e.target.type === 'checkbox' ? e.target.checked : e.target.value;
    setDraft((d) => ({ ...d, [key]: key === 'code' ? value.toUpperCase().replace(/[^A-Z0-9]/g, '') : value }));
    if (key === 'discount_type') clearError('discount_type', 'discount_value', 'max_discount_amount');
    else if (key === 'audience') clearError('audience', 'emails');
    else if (key === 'starts_on') clearError('starts_on', 'ends_on');
    else clearError(key);
  };
  const toggleId = (key, value) => {
    clearError(key);
    setDraft((d) => ({
    ...d,
    [key]: d[key].includes(value) ? d[key].filter((x) => x !== value) : [...d[key], value],
    }));
  };

  const submit = async (e) => {
    e.preventDefault();
    const problems = validateDraft(draft, used);
    if (Object.keys(problems).length) {
      reportErrors(problems);
      return;
    }
    setSaving(true);
    setFieldErrors({});
    setSnack(null);
    const body = {
      label: draft.label,
      max_total_uses: draft.max_total_uses === '' ? null : Number(draft.max_total_uses),
      starts_on: draft.starts_on,
      ends_on: draft.ends_on,
      internal_note: draft.internal_note,
      invite_text: draft.invite_text,
      emails: draft.audience === 'assigned' ? draft.emails : [],
    };
    if (!used) {
      Object.assign(body, {
        code: draft.code,
        discount_type: draft.discount_type,
        discount_value: Number(draft.discount_value),
        max_discount_amount: draft.discount_type === 'percentage' && draft.max_discount_amount !== '' ? Number(draft.max_discount_amount) : null,
        audience: draft.audience,
        category_ids: draft.category_ids,
        milestone_ids: draft.milestone_ids,
        applies_to_offer_price: draft.applies_to_offer_price,
        one_use_per_submitter: draft.one_use_per_submitter,
      });
    }
    try {
      if (mode === 'add') await api.post('/discounts', body);
      else await api.put(`/discounts/${id}`, body);
      navigate('/discounts', { state: { flash: mode === 'add' ? `Coupon ${draft.code} created.` : `Changes to ${draft.code} saved.` } });
    } catch (err) {
      const message = errorOf(err, 'Failed to save the coupon.');
      const field = err?.response?.data?.field;
      if (field && FIELD_INPUT[field]) reportErrors({ [field]: message });
      else showSnack(message);
      setSaving(false);
    }
  };

  const locked = used;
  const title = mode === 'add' ? 'New coupon' : `Edit ${draft.code || 'coupon'}`;

  return (
    <div className="fc-disc-page fc-disc-form-page">
      <button type="button" className="fc-disc-back" onClick={backToList}>
        <ArrowBackIcon size={14} /> Discount &amp; Waiver
      </button>
      <div className="fc-page-header">
        <div>
          <h1 className="fc-page-title">{title}</h1>
          <p className="fc-disc-sub">
            {mode === 'add'
              ? 'Filmmakers enter the code on the Freecomers cart or checkout page. One use is one film.'
              : 'Changes apply to carts at their next price check. Orders already sent to payment keep their price.'}
          </p>
        </div>
      </div>

      {!ready ? (
        <p className={loadError ? 'fc-disc-empty fc-disc-error' : 'fc-disc-empty'}>{loadError || 'Loading…'}</p>
      ) : (
        <form onSubmit={submit} className="fc-disc-form-body" noValidate>
          {locked && <p className="fc-disc-locked">{LOCKED_NOTE}</p>}

          <section className="fc-disc-section" aria-labelledby="fc-disc-sec-code">
            <h2 id="fc-disc-sec-code">Code and discount</h2>
            <div className="fc-sched-form-row">
              <div className="fc-form-group">
                <label htmlFor="fc-disc-code">Code</label>
                <input id="fc-disc-code" className={invalid('code')} {...aria('code')} type="text" required autoFocus={mode === 'add'} maxLength={20} value={draft.code} onChange={set('code')} disabled={locked} placeholder="EARLYBIRD20" />
                <FieldError name="code" errors={fieldErrors} />
                <p className="fc-sched-form-hint fc-disc-hint-tight">3 to 20 letters and numbers. Filmmakers type it in any case.</p>
              </div>
              <div className="fc-form-group">
                <label htmlFor="fc-disc-label">Label (internal)</label>
                <input id="fc-disc-label" type="text" maxLength={120} value={draft.label} onChange={set('label')} placeholder="Film school partners" />
                <p className="fc-sched-form-hint fc-disc-hint-tight">For your team only; filmmakers don't see it.</p>
              </div>
            </div>

            <div className="fc-sched-form-row is-three">
              <div className="fc-form-group">
                <label htmlFor="fc-disc-type">Discount</label>
                <select id="fc-disc-type" className={invalid('discount_type')} {...aria('discount_type')} value={draft.discount_type} onChange={set('discount_type')} disabled={locked}>
                  <option value="percentage">Percentage (%)</option>
                  <option value="fixed">Fixed amount (₹)</option>
                </select>
                <FieldError name="discount_type" errors={fieldErrors} />
              </div>
              <div className="fc-form-group">
                <label htmlFor="fc-disc-value">{draft.discount_type === 'percentage' ? 'Percent off' : 'Amount off (₹)'}</label>
                <input id="fc-disc-value" className={invalid('discount_value')} {...aria('discount_value')} type="number" required min={draft.discount_type === 'percentage' ? 1 : 0.01} max={draft.discount_type === 'percentage' ? 100 : undefined} step="0.01" value={draft.discount_value} onChange={set('discount_value')} disabled={locked} />
                <FieldError name="discount_value" errors={fieldErrors} />
              </div>
              <div className="fc-form-group">
                <label htmlFor="fc-disc-max">Max discount (₹)</label>
                <input id="fc-disc-max" className={invalid('max_discount_amount')} {...aria('max_discount_amount')} type="number" min="0.01" step="0.01" value={draft.max_discount_amount} onChange={set('max_discount_amount')} disabled={locked || draft.discount_type !== 'percentage'} placeholder="Optional" />
                <FieldError name="max_discount_amount" errors={fieldErrors} />
              </div>
            </div>
            <p className="fc-sched-form-hint">The discount comes off the festival's entry fee (100% makes it free). The Freecomers platform fee still applies.</p>
          </section>

          <section className="fc-disc-section" aria-labelledby="fc-disc-sec-who">
            <h2 id="fc-disc-sec-who">Who can use it</h2>
            <div className="fc-form-group">
              <label htmlFor="fc-disc-audience">Audience</label>
              <select id="fc-disc-audience" className={invalid('audience')} {...aria('audience')} value={draft.audience} onChange={set('audience')} disabled={locked}>
                <option value="anyone">Anyone with the code</option>
                <option value="assigned">Only these email addresses</option>
              </select>
              <FieldError name="audience" errors={fieldErrors} />
            </div>
            {draft.audience === 'assigned' && (
              <div className="fc-form-group fc-disc-gap">
                <label htmlFor="fc-disc-emails">Email addresses</label>
                <textarea id="fc-disc-emails" className={invalid('emails')} {...aria('emails')} rows={5} value={draft.emails} onChange={set('emails')} placeholder="One per line, or paste a list" />
                <FieldError name="emails" errors={fieldErrors} />
                <p className="fc-sched-form-hint fc-disc-hint-tight">These filmmakers see the coupon on their cart. It works only for the Freecomers Filmmaker account with that email.</p>
              </div>
            )}
            <p className="fc-sched-form-hint fc-disc-hint-tight">Only Filmmaker accounts can use coupons; Film Organization accounts can't.</p>
          </section>

          <section className="fc-disc-section" aria-labelledby="fc-disc-sec-where">
            <h2 id="fc-disc-sec-where">Where it applies</h2>
            <div className="fc-sched-form-row">
              <ScopeList
                id={FIELD_INPUT.category_ids} error={fieldErrors.category_ids}
                label="Categories" emptyText="This festival has no categories yet." items={options.categories}
                selected={draft.category_ids} onToggle={(v) => toggleId('category_ids', v)} disabled={locked}
              />
              <ScopeList
                id={FIELD_INPUT.milestone_ids} error={fieldErrors.milestone_ids}
                label="Deadlines" emptyText="This festival has no deadlines yet." items={options.milestones}
                selected={draft.milestone_ids} onToggle={(v) => toggleId('milestone_ids', v)} disabled={locked}
              />
            </div>
            <p className="fc-sched-form-hint">Tick none to apply to all.</p>
            <div className="fc-disc-checks">
              <label><input type="checkbox" checked={draft.applies_to_offer_price} onChange={set('applies_to_offer_price')} disabled={locked} /> Allow on offer (early-bird) prices</label>
              <label><input type="checkbox" checked={draft.one_use_per_submitter} onChange={set('one_use_per_submitter')} disabled={locked} /> One use per submitter (one film each)</label>
            </div>
          </section>

          <section className="fc-disc-section" aria-labelledby="fc-disc-sec-limits">
            <h2 id="fc-disc-sec-limits">Limits and dates</h2>
            <div className="fc-sched-form-row is-three">
              <div className="fc-form-group">
                <label htmlFor="fc-disc-uses">Maximum uses</label>
                <input id="fc-disc-uses" className={invalid('max_total_uses')} {...aria('max_total_uses')} type="number" min="1" step="1" value={draft.max_total_uses} onChange={set('max_total_uses')} placeholder="Unlimited" />
                <FieldError name="max_total_uses" errors={fieldErrors} />
              </div>
              <div className="fc-form-group">
                <label htmlFor="fc-disc-start">Starts</label>
                <input id="fc-disc-start" className={invalid('starts_on')} {...aria('starts_on')} type="date" required value={draft.starts_on} onChange={set('starts_on')} />
                <FieldError name="starts_on" errors={fieldErrors} />
              </div>
              <div className="fc-form-group">
                <label htmlFor="fc-disc-end">Ends</label>
                <input id="fc-disc-end" className={invalid('ends_on')} {...aria('ends_on')} type="date" required min={draft.starts_on} value={draft.ends_on} onChange={set('ends_on')} />
                <FieldError name="ends_on" errors={fieldErrors} />
              </div>
            </div>
            <p className="fc-sched-form-hint">One use is one film, across all filmmakers. Dates are in India time; the end date runs to 23:59.</p>
          </section>

          <section className="fc-disc-section" aria-labelledby="fc-disc-sec-notes">
            <h2 id="fc-disc-sec-notes">Notes and invite text</h2>
            <div className="fc-form-group">
              <label htmlFor="fc-disc-note">Internal note</label>
              <textarea id="fc-disc-note" rows={2} maxLength={2000} value={draft.internal_note} onChange={set('internal_note')} />
            </div>
            <div className="fc-form-group fc-disc-gap">
              <label htmlFor="fc-disc-invite">Invite text (optional)</label>
              <textarea id="fc-disc-invite" className={invalid('invite_text')} {...aria('invite_text')} rows={8} maxLength={3000} value={draft.invite_text} onChange={set('invite_text')}
                placeholder="The message you copy, email or WhatsApp to filmmakers from Share." />
              <FieldError name="invite_text" errors={fieldErrors} />
              <p className="fc-sched-form-hint fc-disc-hint-tight">
                Leave empty to use the standard text.{' '}
                <button type="button" className="fc-disc-link-btn" disabled={!draft.code}
                  onClick={() => { clearError('invite_text'); setDraft((d) => ({ ...d, invite_text: defaultInviteText({ ...d, emails: [] }, options) })); }}>
                  Fill in the standard text
                </button>
              </p>
            </div>
          </section>

          <div className="fc-disc-form-actions">
            {/* Anchored to the action bar so it sits just above the buttons and never covers them */}
            {snack && (
              <div key={snack.id} className="fc-disc-snackbar" role="alert">
                <WarningIcon size={16} className="fc-disc-snackbar-icon" />
                <span>{snack.message}</span>
                <button type="button" className="fc-disc-snackbar-close" onClick={() => setSnack(null)} aria-label="Dismiss"><CloseIcon size={14} /></button>
              </div>
            )}
            <button type="button" className="fc-sched-quiet-btn" onClick={backToList}>Cancel</button>
            <button type="submit" className="fc-btn-primary" disabled={saving}>{saving ? 'Saving…' : mode === 'add' ? 'Create coupon' : 'Save changes'}</button>
          </div>
        </form>
      )}
    </div>
  );
}

function FieldError({ name, errors }) {
  return errors[name] ? <p id={`${FIELD_INPUT[name]}-error`} className="fc-disc-field-error">{errors[name]}</p> : null;
}

function ScopeList({ id, error, label, emptyText, items, selected, onToggle, disabled }) {
  return (
    <div className="fc-form-group">
      <label>{label}</label>
      <div id={id} className={`fc-disc-scope${error ? ' is-invalid' : ''}`} {...(error ? { 'aria-invalid': true, 'aria-describedby': `${id}-error` } : {})}>
        {items.length === 0 ? (
          <span className="fc-disc-muted">{emptyText}</span>
        ) : items.map((item) => (
          <label key={item.id} className="fc-disc-scope-item">
            <input type="checkbox" checked={selected.includes(item.id)} onChange={() => onToggle(item.id)} disabled={disabled} />
            {item.name}
          </label>
        ))}
      </div>
      {error && <p id={`${id}-error`} className="fc-disc-field-error">{error}</p>}
    </div>
  );
}
