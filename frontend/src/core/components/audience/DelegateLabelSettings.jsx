/**
 * DelegateLabelSettings: the festival's delegate label prefix (KB26 gives "KB26-0275"), shown on the roster,
 * passes, the desk and confirmation emails. Settings › Audience › Registration form.
 *
 * Empty = made from the festival's name and year (backend delegateLabel.service.js; the API sends it as
 * settings.delegate_label_prefix_default). Labels already given to delegates keep their prefix: they are
 * printed on passes. Saved with PUT /api/audience/settings (audience:manage_settings).
 */

import React, { useState } from 'react';
import api from '../../services/api';
import { CheckIcon } from '../common/Icons';

const clean = (v) => String(v || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 12);

export default function DelegateLabelSettings({ settings, onSaved }) {
  const saved = settings?.delegate_label_prefix || '';
  const fallback = settings?.delegate_label_prefix_default || '';
  const [value, setValue] = useState(saved);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState(null); // { tone: 'success' | 'error', text }

  const changed = clean(value) !== saved;
  const example = `${clean(value) || fallback || 'PREFIX'}-0275`;

  const save = async () => {
    setSaving(true);
    setMessage(null);
    try {
      const prefix = clean(value);
      await api.put('/audience/settings', { ...settings, delegate_label_prefix: prefix });
      onSaved({ ...settings, delegate_label_prefix: prefix || undefined });
      setMessage({ tone: 'success', text: prefix ? `New delegates get labels like ${prefix}-0275.` : `Using the festival's own prefix (${fallback}).` });
    } catch (err) {
      setMessage({ tone: 'error', text: err?.response?.data?.error || 'Could not save the prefix.' });
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fc-card fc-dl">
      <div className="fc-dl-text">
        <h3>Delegate labels</h3>
        <p>
          Each delegate gets a label made of this prefix and their number, shown on the roster, passes and at the desk.
          Leave it empty to use <strong>{fallback || 'the festival’s initials and year'}</strong>, made from the festival&rsquo;s name and year.
          Delegates who already have a label keep it.
        </p>
      </div>
      <div className="fc-dl-form">
        <label className="fc-dl-label" htmlFor="fc-dl-prefix">Prefix</label>
        <div className="fc-dl-row">
          <input
            id="fc-dl-prefix"
            className="fc-input fc-dl-input"
            value={value}
            onChange={(e) => setValue(clean(e.target.value))}
            placeholder={fallback}
            maxLength={12}
            autoComplete="off"
            spellCheck={false}
          />
          <button type="button" className="fc-btn fc-btn-outline fc-btn-sm" onClick={save} disabled={saving || !changed}>
            <CheckIcon size={16} /> {saving ? 'Saving…' : 'Save'}
          </button>
        </div>
        <div className="fc-dl-example">Example: <code>{example}</code></div>
        {message && <p className={`fc-dl-msg is-${message.tone}`} role={message.tone === 'error' ? 'alert' : 'status'}>{message.text}</p>}
      </div>
    </div>
  );
}
