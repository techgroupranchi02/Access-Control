/**
 * Communications › Templates on the dashboard (docs/adr/0012-communications-email.md, Amendment 3).
 *
 * The festival's saved templates as tiles in one row, most recently changed first. The row scrolls sideways when there
 * are more than fit. The New template tile always comes last: right after the templates while they fit, and at the
 * row's right end once the row scrolls. "Use template" opens New email with that template's subject and message;
 * templates are saved from New email (Save as template). Under the name a tile shows the subject, or the start of the
 * message when the subject is the same as the name (Save as template suggests the subject as the name).
 * API: GET /api/comms/templates, DELETE /api/comms/templates/:id (Publish Comms).
 */

import React, { useEffect, useState } from 'react';
import api from '../../services/api';
import { notify, confirmAction } from '../common/AppDialogs';
import { AddIcon, DeleteIcon, DescriptionIcon } from '../common/Icons';

const day = (v) => (v ? new Date(v).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' }) : '');
const byRecent = (a, b) => String(b.updated_at || '').localeCompare(String(a.updated_at || ''));
const same = (a, b) => String(a || '').trim().toLowerCase() === String(b || '').trim().toLowerCase();

/** The message as plain text, one line (DOMParser doesn't run scripts or load images). */
const messageText = (html) => {
  if (!html) return '';
  // A space after each paragraph, line break and list item, so lines don't run together
  const spaced = String(html).replace(/<br\s*\/?>|<\/(p|div|li|h[1-6]|blockquote)>/gi, '$& ');
  const doc = new DOMParser().parseFromString(spaced, 'text/html');
  return (doc.body.textContent || '').replace(/\s+/g, ' ').trim();
};

/** The tile's second line: the subject, unless it only repeats the name; then the start of the message. */
const tileLine = (t) => {
  if (t.subject && !same(t.subject, t.name)) return t.subject;
  return messageText(t.body_html) || 'No message';
};

export default function TemplateTiles({ onUse, onNew }) {
  const [templates, setTemplates] = useState(null);
  const [error, setError] = useState('');

  useEffect(() => {
    api.get('/comms/templates')
      .then((r) => setTemplates((r.data.templates || []).slice().sort(byRecent)))
      .catch((err) => setError(err?.response?.data?.error || 'Could not load the templates.'));
  }, []);

  const remove = async (t) => {
    if (!(await confirmAction(`Delete the template "${t.name}"? Emails already sent aren't affected.`, { title: 'Delete template', confirmLabel: 'Delete', danger: true }))) return;
    try {
      await api.delete(`/comms/templates/${t.id}`);
      setTemplates((cur) => cur.filter((x) => x.id !== t.id));
      notify(`Template "${t.name}" deleted.`);
    } catch (err) {
      notify(err?.response?.data?.error || 'Could not delete the template.', { tone: 'danger' });
    }
  };

  return (
    <section className="fc-comms-section" aria-labelledby="fc-comms-tpl-h">
      <div className="fc-comms-section-head">
        <h2 id="fc-comms-tpl-h" className="fc-comms-section-title">Templates {templates && <span>{templates.length} saved</span>}</h2>
        <p className="fc-comms-section-hint">Pick one to start a new email with its subject and message.</p>
      </div>
      {error && <p className="fc-comms-empty">{error}</p>}
      {!error && (
        <div className="fc-tpl-row">
          <ul className="fc-tpl-list" aria-label="Saved templates">
            {(templates || []).map((t) => (
              <li key={t.id} className="fc-tpl-tile">
                <div className="fc-tpl-tile-top">
                  <span className="fc-tpl-icon" aria-hidden="true"><DescriptionIcon size={17} /></span>
                  <button type="button" className="fc-mail-person-x fc-tpl-delete" onClick={() => remove(t)} aria-label={`Delete template ${t.name}`} title="Delete template">
                    <DeleteIcon size={15} />
                  </button>
                </div>
                <p className="fc-tpl-name" title={t.name}>{t.name}</p>
                <p className="fc-tpl-subject" title={tileLine(t)}>{tileLine(t)}</p>
                <p className="fc-tpl-date">Updated {day(t.updated_at)}</p>
                <button type="button" className="fc-sched-link fc-tpl-use" onClick={() => onUse(t)}>Use template</button>
              </li>
            ))}
            {templates?.length === 0 && <li className="fc-tpl-none">No saved templates yet.</li>}
          </ul>
          <button type="button" className="fc-tpl-tile fc-tpl-new" onClick={onNew}>
            <AddIcon size={22} />
            <span className="fc-tpl-name">New template</span>
            <span className="fc-tpl-date">Write an email, then choose Save as template</span>
          </button>
        </div>
      )}
    </section>
  );
}
