/**
 * Communications › New email (docs/adr/0012-communications-email.md).
 *
 * Pick recipients (search the festival's contacts, add whole groups, or type / paste any address), write a subject
 * and a plain-text message, preview it, send a test to yourself, then send. Each person gets their own copy; the
 * server sends them in the background (Sent tab shows progress).
 * API: /api/comms (contacts, groups, contacts/lookup, messages/preview, messages/test, messages).
 */

import React, { useEffect, useMemo, useRef, useState } from 'react';
import api from '../../services/api';
import { notify, confirmAction } from '../common/AppDialogs';
import { CloseIcon, MailIcon, SearchIcon, VisibilityIcon, WarningIcon } from '../common/Icons';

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

function newToken() {
  if (window.crypto?.randomUUID) return window.crypto.randomUUID();
  return `${Date.now()}-${Math.random().toString(36).slice(2)}`;
}

export default function ComposeEmailTab({ onSent }) {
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
  const [subject, setSubject] = useState('');
  const [body, setBody] = useState('');
  const [preview, setPreview] = useState(null);
  const [busy, setBusy] = useState(''); // '', 'test', 'send', 'preview', 'paste'
  const [unlinkedCap, setUnlinkedCap] = useState(null); // { limit, remaining }: addresses not linked to the festival, per day
  const searchWrap = useRef(null);

  useEffect(() => {
    api.get('/comms/groups').then((r) => setGroups(r.data.groups || [])).catch((err) => notify(errorOf(err, 'Could not load the groups.'), { tone: 'danger' }));
  }, []);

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
  const canSend = hasRecipients && subject.trim() && body.trim() && !busy;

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

  const draft = () => ({ subject: subject.trim(), body: body.trim() });
  const firstName = people.find((p) => p.name)?.name || '';

  const showPreview = async () => {
    if (preview) { setPreview(null); return; }
    setBusy('preview');
    try {
      const r = await api.post('/comms/messages/preview', { ...draft(), name: firstName });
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
      api.post('/comms/messages/preview', { subject: subject.trim(), body: body.trim(), name: firstName }).then((r) => setPreview(r.data)).catch(() => {});
    }, 400);
    return () => clearTimeout(t);
  }, [subject, body, firstName, previewOpen]);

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
      const ok = await confirmAction(
        `"${payload.subject}" will go to ${fmt(count)} ${count === 1 ? 'person' : 'people'}, each getting their own copy.`
          + (off ? ` ${fmt(off)} ${off === 1 ? 'person has' : 'people have'} unsubscribed from this festival's emails and will be left out.` : '')
          + " This can't be undone.",
        { title: 'Send this email?', confirmLabel: `Send to ${fmt(count)}` }
      );
      if (!ok) return;
      const r = await api.post('/comms/messages', { ...payload, client_token: newToken() });
      notify(`Sending to ${fmt(r.data.recipient_count)} ${r.data.recipient_count === 1 ? 'person' : 'people'}. Progress is in Sent.`);
      setPickedGroups([]); setPeople([]); setSubject(''); setBody(''); setPreview(null); setInvalid([]);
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

        <input className="fc-comms-title-input" type="text" placeholder="Subject" value={subject} onChange={(e) => setSubject(e.target.value)} maxLength={200} aria-label="Subject" />
        <textarea className="fc-comms-body-input" rows={9} placeholder={'Hi {{name}},\n\nWrite your message…'} value={body} onChange={(e) => setBody(e.target.value)} aria-label="Message" />
        <p className="fc-mail-hint">{'{{name}}'} becomes each person's name ("there" when we don't have one); {'{{festival_name}}'} becomes the festival's name. Links become clickable. Replies go to the festival's support email.</p>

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
          <button type="button" className="fc-sched-quiet-btn" onClick={showPreview} disabled={!body.trim() || busy === 'preview'}>
            <VisibilityIcon size={15} /> {preview ? 'Hide preview' : 'Preview'}
          </button>
          <button type="button" className="fc-sched-quiet-btn" onClick={sendTest} disabled={!subject.trim() || !body.trim() || Boolean(busy)}>
            {busy === 'test' ? 'Sending test…' : 'Send a test to me'}
          </button>
          <button type="button" className="fc-btn-primary" onClick={send} disabled={!canSend}>
            {busy === 'send' ? 'Sending…' : 'Send'}
          </button>
        </div>
      </section>
    </div>
  );
}
