/**
 * Communications › New email (docs/adr/0012-communications-email.md).
 *
 * Pick recipients (search the festival's contacts, add whole groups, or type / paste any address), write a subject
 * and a formatted message (RichTextEditor), attach files, preview it, send a test to yourself, then send. Each person
 * gets their own copy; the server sends them in the background (Sent tab shows progress). Saved templates fill in
 * the subject and message (ADR 0012 Amendment 3).
 * Attachments upload in pieces (the proxy refuses requests over 1 MB): POST /attachments, then /attachments/:id/chunk.
 * API: /api/comms (contacts, groups, contacts/lookup, messages/preview, messages/test, messages, templates, attachments).
 */

import React, { Suspense, lazy, useEffect, useMemo, useRef, useState } from 'react';
import api from '../../services/api';
import { notify, confirmAction, promptText } from '../common/AppDialogs';
import { CloseIcon, DeleteIcon, DescriptionIcon, ExpandMoreIcon, MailIcon, SaveIcon, SearchIcon, UploadFileIcon, VisibilityIcon, WarningIcon } from '../common/Icons';
// The editor (TipTap) loads only when New email opens, not with every page
const RichTextEditor = lazy(() => import('./RichTextEditor'));

const fmt = (n) => new Intl.NumberFormat('en-IN').format(n || 0);
const errorOf = (err, fallback) => err?.response?.data?.error || fallback;
const SPLIT_RE = /[\s,;]+/;
const SHOW_CHIPS = 40;

/** Pull email-looking pieces out of typed or pasted text ("Name <a@b.com>, c@d.com"). */
function splitAddresses(text) {
  return String(text || '')
    .replace(/[<>"']/g, ' ')
    .split(SPLIT_RE)
    .map((s) => s.trim())
    .filter((s) => s.includes('@'));
}

const sizeLabel = (bytes) => (bytes >= 1024 * 1024 ? `${(bytes / (1024 * 1024)).toFixed(1).replace(/\.0$/, '')} MB` : `${Math.max(Math.round(bytes / 1024), 1)} KB`);

/** One piece of a file as base64 (no data: prefix). */
function readPiece(blob) {
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(String(r.result).split(',')[1] || '');
    r.onerror = () => reject(r.error);
    r.readAsDataURL(blob);
  });
}

function newToken() {
  if (window.crypto?.randomUUID) return window.crypto.randomUUID();
  return `${Date.now()}-${Math.random().toString(36).slice(2)}`;
}

export default function ComposeEmailTab({ onSent, initialDraft, onDraftUsed }) {
  const [groups, setGroups] = useState([]);
  const [pickedGroups, setPickedGroups] = useState([]);
  const [people, setPeople] = useState([]); // [{ email, name, roles, linked }]
  const [search, setSearch] = useState('');
  const [results, setResults] = useState([]);
  const [searching, setSearching] = useState(false);
  const [resultsOpen, setResultsOpen] = useState(false);
  const [paste, setPaste] = useState('');
  const [invalid, setInvalid] = useState([]);
  const [showAll, setShowAll] = useState(false);
  // "Use again" from Sent opens New email with that email's subject and message (recipients and files aren't copied)
  const [subject, setSubject] = useState(() => initialDraft?.subject || '');
  const [html, setHtml] = useState(() => initialDraft?.html || '');
  const [htmlEmpty, setHtmlEmpty] = useState(() => !initialDraft?.html);
  const [templates, setTemplates] = useState([]);
  const [tplOpen, setTplOpen] = useState(false);
  const [files, setFiles] = useState([]); // [{ key, id, name, size, sent (bytes), status: 'uploading' | 'done' | 'error', error }]
  const [limits, setLimits] = useState(null); // { max_files, max_bytes, chunk_bytes, types }
  const [preview, setPreview] = useState(null);
  const [busy, setBusy] = useState(''); // '', 'test', 'send', 'preview', 'paste'
  const [unlinkedCap, setUnlinkedCap] = useState(null); // { limit, remaining }: addresses not linked to the festival, per day
  const searchWrap = useRef(null);
  const tplWrap = useRef(null);
  const fileInput = useRef(null);
  const cancelled = useRef(new Set()); // keys of uploads removed while uploading

  useEffect(() => {
    api.get('/comms/groups').then((r) => setGroups(r.data.groups || [])).catch((err) => notify(errorOf(err, 'Could not load the groups.'), { tone: 'danger' }));
    api.get('/comms/templates').then((r) => setTemplates(r.data.templates || [])).catch(() => {});
    api.get('/comms/attachments/limits').then((r) => setLimits(r.data)).catch(() => {});
  }, []);

  // A copied email is used once; the page forgets it so the next visit to New email starts empty
  useEffect(() => {
    if (!initialDraft) return;
    notify('Subject and message copied from the sent email. Add the recipients; attachments need adding again.');
    onDraftUsed?.();
  }, [initialDraft, onDraftUsed]);

  // Close the templates menu when clicking elsewhere
  useEffect(() => {
    if (!tplOpen) return undefined;
    const onDoc = (e) => { if (tplWrap.current && !tplWrap.current.contains(e.target)) setTplOpen(false); };
    document.addEventListener('mousedown', onDoc);
    return () => document.removeEventListener('mousedown', onDoc);
  }, [tplOpen]);

  // Search as you type (debounced). Results show only for 2+ characters (see the list below).
  const onSearch = (value) => {
    setSearch(value);
    setSearching(value.trim().length >= 2);
  };
  useEffect(() => {
    const q = search.trim();
    if (q.length < 2) return undefined;
    const t = setTimeout(() => {
      api.get('/comms/contacts', { params: { q, limit: 12 } })
        .then((r) => { setResults(r.data.contacts || []); setResultsOpen(true); })
        .catch(() => setResults([]))
        .finally(() => setSearching(false));
    }, 250);
    return () => clearTimeout(t);
  }, [search]);

  // Close the results when clicking elsewhere
  useEffect(() => {
    if (!resultsOpen) return undefined;
    const onDoc = (e) => { if (searchWrap.current && !searchWrap.current.contains(e.target)) setResultsOpen(false); };
    document.addEventListener('mousedown', onDoc);
    return () => document.removeEventListener('mousedown', onDoc);
  }, [resultsOpen]);

  const pickedEmails = useMemo(() => new Set(people.map((p) => p.email)), [people]);
  const groupTotal = groups.filter((g) => pickedGroups.includes(g.key)).reduce((n, g) => n + g.count, 0);
  const hasRecipients = pickedGroups.length > 0 || people.length > 0;
  const uploading = files.some((f) => f.status === 'uploading');
  const hasMessage = !htmlEmpty;
  const canSend = hasRecipients && subject.trim() && hasMessage && !busy && !uploading;

  const toggleGroup = (key) => setPickedGroups((cur) => (cur.includes(key) ? cur.filter((k) => k !== key) : [...cur, key]));

  const addPerson = (c) => {
    if (!pickedEmails.has(c.email)) setPeople((cur) => [...cur, { email: c.email, name: c.name, roles: c.roles || [], linked: c.linked !== false, unsubscribed: Boolean(c.unsubscribed) }]);
    setSearch('');
    setResults([]);
    setResultsOpen(false);
  };

  const removePerson = (email) => setPeople((cur) => cur.filter((p) => p.email !== email));

  const addPasted = async (text) => {
    const list = splitAddresses(text);
    if (!list.length) { setInvalid(String(text || '').trim() ? [String(text).trim()] : []); return; }
    setBusy('paste');
    try {
      const r = await api.post('/comms/contacts/lookup', { emails: list });
      const res = r.data.results || [];
      if (r.data.unlinked_limit) setUnlinkedCap({ limit: r.data.unlinked_limit, remaining: r.data.unlinked_remaining ?? 0 });
      const good = res.filter((x) => x.valid);
      setInvalid(res.filter((x) => !x.valid).map((x) => x.email));
      setPeople((cur) => {
        const seen = new Set(cur.map((p) => p.email));
        const add = [];
        for (const x of good) {
          if (seen.has(x.email)) continue;
          seen.add(x.email);
          add.push({ email: x.email, name: x.name, roles: x.roles || [], linked: x.linked, unsubscribed: Boolean(x.unsubscribed) });
        }
        return [...cur, ...add];
      });
      setPaste('');
    } catch (err) {
      notify(errorOf(err, 'Could not check the addresses.'), { tone: 'danger' });
    } finally {
      setBusy('');
    }
  };

  const onPasteKey = (e) => {
    if (e.key === 'Enter' || e.key === ',') {
      e.preventDefault();
      if (paste.trim()) addPasted(paste);
    }
  };

  const doneIds = () => files.filter((f) => f.status === 'done' && f.id).map((f) => f.id);
  const draft = () => ({ subject: subject.trim(), body_html: html, attachment_ids: doneIds() });

  const onEditor = (value, empty) => {
    setHtml(value);
    setHtmlEmpty(empty);
    if (empty) setPreview(null); // nothing left to preview; an open preview would show the old message
  };

  // ── Templates ──
  const applyTemplate = async (t) => {
    setTplOpen(false);
    if ((subject.trim() || hasMessage) && !(await confirmAction(`Replace the subject and message with the template "${t.name}"?`, { title: 'Use template', confirmLabel: 'Replace' }))) return;
    setSubject(t.subject || '');
    setHtml(t.body_html || '');
    setHtmlEmpty(!t.body_html);
  };

  const saveTemplate = async () => {
    setTplOpen(false);
    const name = await promptText('Name for this template', subject.trim().slice(0, 100), { title: 'Save as template', confirmLabel: 'Save', multiline: false });
    const n = String(name || '').replace(/\s+/g, ' ').trim();
    if (!n) return;
    if (templates.some((t) => t.name.toLowerCase() === n.toLowerCase())
      && !(await confirmAction(`A template called "${n}" already exists. Replace it?`, { title: 'Replace template', confirmLabel: 'Replace' }))) return;
    try {
      const r = await api.post('/comms/templates', { name: n, subject: subject.trim(), body_html: html });
      setTemplates((cur) => [...cur.filter((t) => t.id !== r.data.template.id), r.data.template].sort((a, b) => a.name.localeCompare(b.name)));
      notify(r.data.replaced ? `Template "${n}" updated.` : `Template "${n}" saved.`);
    } catch (err) {
      notify(errorOf(err, 'Could not save the template.'), { tone: 'danger' });
    }
  };

  const deleteTemplate = async (t) => {
    if (!(await confirmAction(`Delete the template "${t.name}"? Emails already sent aren't affected.`, { title: 'Delete template', confirmLabel: 'Delete', danger: true }))) return;
    try {
      await api.delete(`/comms/templates/${t.id}`);
      setTemplates((cur) => cur.filter((x) => x.id !== t.id));
      notify(`Template "${t.name}" deleted.`);
    } catch (err) {
      notify(errorOf(err, 'Could not delete the template.'), { tone: 'danger' });
    }
  };

  // ── Attachments ──
  const patchFile = (key, patch) => setFiles((cur) => cur.map((f) => (f.key === key ? { ...f, ...patch } : f)));

  const uploadOne = async (file, key) => {
    try {
      const start = await api.post('/comms/attachments', { file_name: file.name, size: file.size });
      const { id, chunk_bytes: piece } = start.data;
      patchFile(key, { id });
      for (let off = 0; off < file.size; off += piece) {
        if (cancelled.current.has(key)) { api.delete(`/comms/attachments/${id}`).catch(() => {}); return; }
        const data = await readPiece(file.slice(off, off + piece));
        const r = await api.post(`/comms/attachments/${id}/chunk`, { offset: off, data });
        patchFile(key, { sent: r.data.received });
      }
      patchFile(key, { status: 'done', sent: file.size });
    } catch (err) {
      patchFile(key, { status: 'error', error: errorOf(err, 'Upload failed.') });
    }
  };

  const addFiles = (list) => {
    const picked = Array.from(list || []);
    if (fileInput.current) fileInput.current.value = '';
    if (!picked.length) return;
    const kept = files.filter((f) => f.status !== 'error');
    const maxFiles = limits?.max_files ?? 5;
    const maxBytes = limits?.max_bytes ?? 7 * 1024 * 1024;
    if (kept.length + picked.length > maxFiles) { notify(`Attach at most ${maxFiles} files to one email.`, { tone: 'danger' }); return; }
    const total = kept.reduce((n, f) => n + f.size, 0) + picked.reduce((n, f) => n + f.size, 0);
    if (total > maxBytes) { notify(`Attachments can be at most ${sizeLabel(maxBytes)} in total; these would make ${sizeLabel(total)}.`, { tone: 'danger' }); return; }
    const added = picked.map((f) => ({ key: newToken(), id: null, name: f.name, size: f.size, sent: 0, status: 'uploading', file: f }));
    setFiles([...kept, ...added]);
    added.forEach((a) => uploadOne(a.file, a.key));
  };

  const removeFile = (f) => {
    setFiles((cur) => cur.filter((x) => x.key !== f.key));
    if (f.status === 'uploading') cancelled.current.add(f.key);
    else if (f.id) api.delete(`/comms/attachments/${f.id}`).catch(() => {});
  };
  const firstName = people.find((p) => p.name)?.name || '';

  const showPreview = async () => {
    if (preview) { setPreview(null); return; }
    setBusy('preview');
    try {
      const r = await api.post('/comms/messages/preview', { subject: subject.trim(), body_html: html, name: firstName });
      setPreview(r.data);
    } catch (err) {
      notify(errorOf(err, 'Could not build the preview.'), { tone: 'danger' });
    } finally {
      setBusy('');
    }
  };

  // Keep an open preview in step with the text
  const previewOpen = Boolean(preview);
  useEffect(() => {
    if (!previewOpen) return undefined;
    const t = setTimeout(() => {
      api.post('/comms/messages/preview', { subject: subject.trim(), body_html: html, name: firstName }).then((r) => setPreview(r.data)).catch(() => {});
    }, 400);
    return () => clearTimeout(t);
  }, [subject, html, firstName, previewOpen]);

  const sendTest = async () => {
    setBusy('test');
    try {
      const r = await api.post('/comms/messages/test', draft());
      notify(r.data.redirected ? `Test sent to the test inbox (${r.data.to}).` : `Test sent to ${r.data.to}.`);
    } catch (err) {
      notify(errorOf(err, 'The test email was not sent.'), { tone: 'danger' });
    } finally {
      setBusy('');
    }
  };

  const send = async () => {
    const payload = { ...draft(), groups: pickedGroups, emails: people.map((p) => p.email) };
    setBusy('send');
    try {
      const dry = (await api.post('/comms/messages', { ...payload, dry_run: true })).data;
      const count = dry.recipient_count;
      const off = dry.unsubscribed_count || 0;
      const nFiles = payload.attachment_ids.length;
      const ok = await confirmAction(
        `"${payload.subject}" will go to ${fmt(count)} ${count === 1 ? 'person' : 'people'}, each getting their own copy`
          + (nFiles ? ` with ${nFiles} ${nFiles === 1 ? 'attachment' : 'attachments'}.` : '.')
          + (off ? ` ${fmt(off)} ${off === 1 ? 'person has' : 'people have'} unsubscribed from this festival's emails and will be left out.` : '')
          + " This can't be undone.",
        { title: 'Send this email?', confirmLabel: `Send to ${fmt(count)}` }
      );
      if (!ok) return;
      const r = await api.post('/comms/messages', { ...payload, client_token: newToken() });
      notify(`Sending to ${fmt(r.data.recipient_count)} ${r.data.recipient_count === 1 ? 'person' : 'people'}. Progress is in Sent.`);
      setPickedGroups([]); setPeople([]); setSubject(''); setHtml(''); setHtmlEmpty(true); setFiles([]); setPreview(null); setInvalid([]);
      onSent?.(r.data.id);
    } catch (err) {
      notify(errorOf(err, 'Could not send the email.'), { tone: 'danger' });
    } finally {
      setBusy('');
    }
  };

  const shownPeople = showAll ? people : people.slice(0, SHOW_CHIPS);
  const unlinkedCount = people.filter((p) => !p.linked && !p.unsubscribed).length;

  return (
    <div className="fc-comms-posts">
      <section className="fc-comms-compose fc-mail-compose" aria-label="New email">
        <h2 className="fc-comms-h">New email</h2>

        <p className="fc-comms-label">To</p>
        <div className="fc-comms-chips" role="group" aria-label="Add a group">
          {groups.map((g) => (
            <button
              key={g.key}
              type="button"
              aria-pressed={pickedGroups.includes(g.key)}
              className={`fc-comms-chip ${pickedGroups.includes(g.key) ? 'is-active' : ''}`}
              onClick={() => toggleGroup(g.key)}
              disabled={g.count === 0}
              title={g.count === 0 ? 'Nobody in this group has an email address' : `Add everyone in ${g.label.toLowerCase()}`}
            >
              {g.label} <span>{fmt(g.count)}</span>
            </button>
          ))}
        </div>

        <div className="fc-mail-search" ref={searchWrap}>
          <label className="fc-mail-search-box">
            <SearchIcon size={16} />
            <input
              type="search"
              value={search}
              onChange={(e) => onSearch(e.target.value)}
              onFocus={() => results.length && setResultsOpen(true)}
              placeholder="Search delegates, filmmakers, jury and team by name or email"
              aria-label="Search people linked to the festival"
            />
            {searching && <span className="fc-mail-hint">Searching…</span>}
          </label>
          {resultsOpen && search.trim().length >= 2 && (
            <ul className="fc-mail-results" role="listbox" aria-label="Matching people">
              {results.length === 0 && !searching && <li className="fc-mail-result-empty">Nobody linked to the festival matches. Add the address below instead.</li>}
              {results.map((c) => (
                <li key={c.email}>
                  <button type="button" role="option" aria-selected={pickedEmails.has(c.email)} className="fc-mail-result" onClick={() => addPerson(c)} disabled={pickedEmails.has(c.email)}>
                    <span className="fc-mail-result-name">{c.name || c.email}{pickedEmails.has(c.email) && <em> · added</em>}</span>
                    {c.name && <span className="fc-mail-result-email">{c.email}</span>}
                    <span className="fc-mail-result-roles">{c.roles.join(' · ') || 'Linked to the festival'}{c.unsubscribed && <em className="fc-mail-unsub-note"> · Unsubscribed, won't be emailed</em>}</span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>

        <div className="fc-mail-paste">
          <input
            type="text"
            value={paste}
            onChange={(e) => setPaste(e.target.value)}
            onKeyDown={onPasteKey}
            onPaste={(e) => { const t = e.clipboardData.getData('text'); if (splitAddresses(t).length > 1) { e.preventDefault(); addPasted(t); } }}
            placeholder="Or type or paste email addresses, separated by commas or new lines"
            aria-label="Add email addresses"
          />
          <button type="button" className="fc-sched-quiet-btn" onClick={() => addPasted(paste)} disabled={!paste.trim() || busy === 'paste'}>Add</button>
        </div>
        {invalid.length > 0 && (
          <p className="fc-mail-invalid" role="alert"><WarningIcon size={14} /> Not added, not a valid email address: {invalid.slice(0, 5).join(', ')}{invalid.length > 5 ? ` and ${invalid.length - 5} more` : ''}</p>
        )}

        {people.length > 0 && (
          <ul className="fc-mail-people" aria-label="People added">
            {shownPeople.map((p) => (
              <li key={p.email} className={`fc-mail-person ${p.unsubscribed ? 'is-unsubscribed' : p.linked ? '' : 'is-unlinked'}`} title={p.unsubscribed ? "Unsubscribed from this festival's emails; won't be emailed" : p.linked ? (p.roles.join(' · ') || p.email) : 'Not linked to this festival'}>
                <span className="fc-mail-person-name">{p.name || p.email}</span>
                <span className="fc-mail-person-role">{p.unsubscribed ? "Unsubscribed, won't be emailed" : p.linked ? (p.roles[0] || 'Linked') : 'Not linked to this festival'}</span>
                <button type="button" className="fc-mail-person-x" onClick={() => removePerson(p.email)} aria-label={`Remove ${p.name || p.email}`}><CloseIcon size={12} /></button>
              </li>
            ))}
            {people.length > SHOW_CHIPS && (
              <li><button type="button" className="fc-sched-link" onClick={() => setShowAll((v) => !v)}>{showAll ? 'Show fewer' : `Show all ${fmt(people.length)}`}</button></li>
            )}
          </ul>
        )}

        {unlinkedCap && unlinkedCount > 0 && (unlinkedCount > unlinkedCap.remaining
          ? <p className="fc-mail-invalid" role="alert"><WarningIcon size={14} /> {fmt(unlinkedCount)} {unlinkedCount === 1 ? "address isn't" : "addresses aren't"} linked to this festival, but only {fmt(unlinkedCap.remaining)} more can be emailed in the next 24 hours (at most {fmt(unlinkedCap.limit)} a day). Remove some, or send to them later.</p>
          : <p className="fc-mail-hint">{fmt(unlinkedCount)} not linked to this festival. Up to {fmt(unlinkedCap.limit)} such addresses can be emailed a day; {fmt(unlinkedCap.remaining)} left in the next 24 hours.</p>)}

        <p className="fc-comms-target">
          <MailIcon size={14} />
          {hasRecipients
            ? <span>Sending to <strong>{pickedGroups.length > 0 && `${groups.filter((g) => pickedGroups.includes(g.key)).map((g) => g.label.toLowerCase()).join(', ')} (${fmt(groupTotal)})`}{pickedGroups.length > 0 && people.length > 0 && ' and '}{people.length > 0 && `${fmt(people.length)} ${people.length === 1 ? 'person' : 'people'} added`}</strong>. Anyone listed twice gets one email.</span>
            : <span>Add a group, search for people or type addresses.</span>}
        </p>

        <div className="fc-mail-tpl-row">
          <div className="fc-mail-tpl" ref={tplWrap}>
            <button type="button" className="fc-sched-quiet-btn" aria-haspopup="menu" aria-expanded={tplOpen} onClick={() => setTplOpen((v) => !v)}>
              <DescriptionIcon size={15} /> Templates <ExpandMoreIcon size={15} />
            </button>
            {tplOpen && (
              <div className="fc-mail-tpl-menu" role="menu" aria-label="Templates">
                {templates.length === 0 && <p className="fc-mail-tpl-empty">No saved templates yet. Write an email and choose Save as template.</p>}
                {templates.map((t) => (
                  <div key={t.id} className="fc-mail-tpl-item">
                    <button type="button" role="menuitem" className="fc-mail-tpl-use" onClick={() => applyTemplate(t)} title={t.subject || t.name}>
                      <span className="fc-mail-tpl-name">{t.name}</span>
                      {t.subject && <span className="fc-mail-tpl-subject">{t.subject}</span>}
                    </button>
                    <button type="button" className="fc-mail-person-x" onClick={() => deleteTemplate(t)} aria-label={`Delete template ${t.name}`} title="Delete template"><DeleteIcon size={14} /></button>
                  </div>
                ))}
                <button type="button" role="menuitem" className="fc-mail-tpl-save" onClick={saveTemplate} disabled={!hasMessage}>
                  <SaveIcon size={15} /> Save as template
                </button>
              </div>
            )}
          </div>
        </div>

        <input className="fc-comms-title-input" type="text" placeholder="Subject" value={subject} onChange={(e) => setSubject(e.target.value)} maxLength={200} aria-label="Subject" />
        <Suspense fallback={<div className="fc-rte"><p className="fc-mail-hint fc-rte-loading">Loading the editor…</p></div>}>
          <RichTextEditor value={html} onChange={onEditor} placeholder="Hi {{name}}, write your message…" />
        </Suspense>
        <p className="fc-mail-hint">{'{{name}}'} becomes each person's name ("there" when we don't have one); {'{{festival_name}}'} becomes the festival's name. Images are added by web address. Replies go to the festival's support email.</p>

        <div className="fc-mail-files">
          <input ref={fileInput} type="file" multiple hidden accept=".pdf,.jpg,.jpeg,.png,.docx,.xlsx" onChange={(e) => addFiles(e.target.files)} />
          <button type="button" className="fc-sched-quiet-btn" onClick={() => fileInput.current?.click()} disabled={files.filter((f) => f.status !== 'error').length >= (limits?.max_files ?? 5)}>
            <UploadFileIcon size={15} /> Attach files
          </button>
          <span className="fc-mail-hint">{limits ? `${limits.types}; up to ${limits.max_files} files and ${sizeLabel(limits.max_bytes)} in total. Everyone gets the files.` : ''}</span>
          {files.length > 0 && (
            <ul className="fc-mail-file-list" aria-label="Attachments">
              {files.map((f) => (
                <li key={f.key} className={`fc-mail-file ${f.status === 'error' ? 'is-error' : ''}`}>
                  <DescriptionIcon size={15} />
                  <span className="fc-mail-file-name" title={f.name}>{f.name}</span>
                  <span className="fc-mail-file-size">
                    {f.status === 'uploading' ? `Uploading ${Math.round((f.sent / f.size) * 100)}%` : f.status === 'error' ? f.error : sizeLabel(f.size)}
                  </span>
                  <button type="button" className="fc-mail-person-x" onClick={() => removeFile(f)} aria-label={`Remove ${f.name}`}><CloseIcon size={12} /></button>
                </li>
              ))}
            </ul>
          )}
        </div>

        {preview && (
          <div className="fc-mail-preview" aria-label="Preview">
            <p className="fc-mail-preview-head">
              <span><strong>From</strong> {preview.from_name}</span>
              <span><strong>Subject</strong> {preview.subject || '(no subject)'}</span>
              {firstName && <span className="fc-mail-hint">Shown for {firstName}</span>}
            </p>
            <iframe title="Email preview" sandbox="" srcDoc={preview.html} className="fc-mail-preview-frame" />
          </div>
        )}

        <div className="fc-comms-compose-actions">
          <button type="button" className="fc-sched-quiet-btn" onClick={showPreview} disabled={!preview && (!hasMessage || busy === 'preview')}>
            <VisibilityIcon size={15} /> {preview ? 'Hide preview' : 'Preview'}
          </button>
          <button type="button" className="fc-sched-quiet-btn" onClick={sendTest} disabled={!subject.trim() || !hasMessage || Boolean(busy) || uploading}>
            {busy === 'test' ? 'Sending test…' : 'Send a test to me'}
          </button>
          <button type="button" className="fc-btn-primary" onClick={send} disabled={!canSend}>
            {busy === 'send' ? 'Sending…' : uploading ? 'Uploading files…' : 'Send'}
          </button>
        </div>
      </section>
    </div>
  );
}
