/**
 * ChatPage: Communications (/chat)
 *
 * Real email (docs/adr/0012-communications-email.md), for every festival with the Communications module, as a
 * dashboard with two sections and no tabs:
 *   Templates  saved templates as tiles in one row; New template always last (comms:publish)
 *   Sent       every sent email, newest first (comms:view)
 * and two pages of their own, each with a back link to the dashboard:
 *   New email  (?view=new; ?template=<id> starts from a template) pick people, write, preview, test, send (comms:publish)
 *   An email   (?email=<id>) the message and each recipient's status; back returns with that row highlighted
 *              (?highlight=<id>)
 * Demo tabs, only for demo festivals (DEMO_PAGES_EVENT_IDS, ADR 0011 Amendment 2): Channels (team chat), Festival
 * Posts, Announcements, Email Templates and Selection Posts, next to an Email tab holding the dashboard. Their data is
 * core/data/demoComms.js (demo data for presentations; changes stay in memory for the session and nothing is ever
 * posted or emailed). Festivals with neither see "Coming soon". Everything is kept in the URL, so a refresh, the
 * browser's back button or a shared link lands on the same screen. Parts live in components/communications/.
 */

import React, { useCallback, useContext, useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { AuthContext } from '../context/AuthContext';
import { useFestivalConfig } from '../hooks/useFestivalConfig';
import { usePermissions } from '../hooks/usePermissions';
import { AddIcon, ArrowBackIcon, CheckCircleIcon, InboxIcon } from '../components/common/Icons';
import DemoPagesGate from '../components/common/DemoPagesGate';
import ComposeEmailTab from '../components/communications/ComposeEmailTab';
import SentEmailsTab, { SentEmailDetail } from '../components/communications/SentEmailsTab';
import TemplateTiles from '../components/communications/TemplateTiles';
import api from '../services/api';
import { PageHeader, Tabs } from '../components/common/PageParts';
import { getComms, saveComms, CHANNELS } from '../data/demoComms';
import ChannelsTab from '../components/communications/ChannelsTab';
import PostsTab from '../components/communications/PostsTab';
import AnnouncementsTab from '../components/communications/AnnouncementsTab';
import EmailTemplatesTab from '../components/communications/EmailTemplatesTab';
import SelectionPostsTab from '../components/communications/SelectionPostsTab';

const DEMO_TABS = [
  { id: 'channels', label: 'Channels' },
  { id: 'posts', label: 'Festival Posts' },
  { id: 'announcements', label: 'Announcements' },
  { id: 'templates', label: 'Email Templates' },
  { id: 'selection', label: 'Selection Posts' },
];
const NOTICE_MS = 6000;
const fmt = (n) => new Intl.NumberFormat('en-IN').format(n || 0);
const idParam = (v) => parseInt(v, 10) || null;

export default function ChatPage() {
  const auth = useContext(AuthContext); // null-safe: the page also renders outside the provider
  const me = { name: auth?.user?.name || auth?.user?.email || 'You', role: 'You' };
  const { demo, features, currentFestival, loading } = useFestivalConfig();
  const { can } = usePermissions();
  const [searchParams, setSearchParams] = useSearchParams();
  const [comms, setCommsState] = useState(getComms);
  const [notice, setNotice] = useState(null);
  const [reuse, setReuse] = useState(null); // { subject, html }: "Use again" from Sent, read once by New email
  const clearReuse = useCallback(() => setReuse(null), []);
  // Forget ?template= once New email has used it, so a refresh doesn't fill the template in again
  const templateUsed = useCallback(() => setSearchParams({ view: 'new' }, { replace: true }), [setSearchParams]);
  const [allowance, setAllowance] = useState(null); // { limit, left, per_email }: emails left in the next 24 hours

  // The comms module itself: isModuleEnabled('comms') also answers true for chat (alias), but /api/comms needs comms
  const commsOn = currentFestival?.saas_enabled !== 0 && (features || []).some((f) => (f.module_key === 'comms' || f.feature_key === 'comms') && (f.is_enabled === 1 || f.is_enabled === true));
  const emailOn = commsOn && (can('comms:view') || can('comms:publish'));
  const canSendEmail = emailOn && can('comms:publish');
  const canSeeSent = emailOn && can('comms:view');
  const tabs = [
    ...(emailOn ? [{ id: 'email', label: 'Email' }] : []),
    ...(demo?.pages ? DEMO_TABS : []),
  ];
  // Older links still land: ?tab=sent opens the dashboard and ?tab=sent&email=<id> that email
  const tabParam = searchParams.get('tab');
  const tab = tabs.some((t) => t.id === tabParam) ? tabParam : tabs[0]?.id;
  const openEmail = emailOn ? idParam(searchParams.get('email')) : null;
  const composing = canSendEmail && !openEmail && searchParams.get('view') === 'new';
  const startTemplate = composing ? idParam(searchParams.get('template')) : null;
  const highlight = idParam(searchParams.get('highlight'));
  const view = openEmail ? 'email' : composing ? 'new' : 'dashboard';

  // The page header's "N of M emails left today" (rolling 24 hours, ADR 0012 Amendment 2); refreshed on each screen
  useEffect(() => {
    if (!canSeeSent) return;
    api.get('/comms/allowance').then((r) => setAllowance(r.data)).catch(() => setAllowance(null));
  }, [canSeeSent, view]);

  const update = (patch) => {
    const next = { ...comms, ...patch };
    saveComms(next);
    setCommsState(next);
  };

  useEffect(() => {
    if (!notice) return undefined;
    const t = setTimeout(() => setNotice(null), NOTICE_MS);
    return () => clearTimeout(t);
  }, [notice]);

  if (loading) return null;
  // Neither real email nor the demo: "Coming soon"
  if (!tabs.length) return <DemoPagesGate title="Communications" icon={<InboxIcon size={26} />} />;

  // Screens are pushed to the browser history, so its back button returns to the dashboard
  const show = (params, replace = false) => {
    setSearchParams(params, { replace });
    setNotice(null);
  };
  const goTab = (id) => show(id === tabs[0].id ? {} : { tab: id }, true);
  const dashboard = (extra = {}) => show(extra);
  const newEmail = (templateId) => show(templateId ? { view: 'new', template: String(templateId) } : { view: 'new' });
  const openSent = (id, replace = false) => show({ email: String(id) }, replace);

  // Sent › Use again: open New email with that email's subject and message (plain-text emails become paragraphs)
  const reuseEmail = (m) => {
    const esc = (v) => String(v).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
    const html = m.body_html || String(m.body || '').split(/\n{2,}/).map((p) => p.trim()).filter(Boolean)
      .map((p) => `<p>${esc(p).replace(/\n/g, '<br>')}</p>`).join('');
    setReuse({ subject: m.subject || '', html });
    newEmail();
  };

  const counts = {
    channels: CHANNELS.length,
    posts: comms.posts.length,
    announcements: comms.announcements.length,
    templates: comms.templates.length,
  };
  const left = allowance?.limit ? `${fmt(allowance.left)} of ${fmt(allowance.limit)} emails left today` : '';
  const meta = [
    demo?.pages && tab !== 'email'
      ? `Email people linked to the festival · ${CHANNELS.length} team channels · ${comms.posts.length} festival posts (demo)`
      : 'Email delegates, filmmakers, jury, team and anyone else, each with their own copy',
    tab === 'email' ? left : '',
  ].filter(Boolean).join('. ');
  const noticeBox = notice && (
    <div className="fc-sched-notice" role="status"><CheckCircleIcon size={16} /><span>{notice}</span></div>
  );

  if (view === 'email') {
    return (
      <div className="fc-comms-page">
        <SentEmailDetail id={openEmail} onBack={() => dashboard({ highlight: String(openEmail) })} onUseAgain={canSendEmail ? reuseEmail : undefined} />
      </div>
    );
  }

  if (view === 'new') {
    return (
      <div className="fc-comms-page fc-comms-new-page">
        <button type="button" className="fc-sched-link fc-comms-back" onClick={() => dashboard()}><ArrowBackIcon size={14} /> Communications</button>
        <PageHeader
          title="New email"
          meta={[left, allowance?.per_email ? `up to ${fmt(allowance.per_email)} people per email` : ''].filter(Boolean).join(' · ')}
        />
        {noticeBox}
        <ComposeEmailTab
          onSent={(id) => openSent(id, true)}
          initialDraft={reuse}
          onDraftUsed={clearReuse}
          startTemplateId={startTemplate}
          onTemplateUsed={templateUsed}
        />
      </div>
    );
  }

  return (
    <div className="fc-comms-page">
      <PageHeader
        title="Communications"
        meta={meta}
        actions={tab === 'email' && canSendEmail && (
          <button type="button" className="fc-btn-primary fc-comms-new-btn" onClick={() => newEmail()}><AddIcon size={18} /> New email</button>
        )}
      />

      {tabs.length > 1 && (
        <Tabs
          label="Communications"
          value={tab}
          onChange={goTab}
          items={tabs.map((t) => ({ id: t.id, label: t.label, count: counts[t.id] }))}
        />
      )}

      {noticeBox}

      <div className="fc-comms-body">
        {tab === 'email' && (
          <div className="fc-comms-dashboard">
            {canSendEmail && <TemplateTiles onUse={(t) => newEmail(t.id)} onNew={() => newEmail()} />}
            {canSeeSent && <SentEmailsTab highlightId={highlight} onOpen={(id) => openSent(id)} />}
          </div>
        )}
        {tab === 'channels' && (
          <ChannelsTab
            messages={comms.messages}
            me={me}
            onSend={(channelId, msg) => update({ messages: { ...comms.messages, [channelId]: [...(comms.messages[channelId] || []), msg] } })}
          />
        )}
        {tab === 'posts' && <PostsTab posts={comms.posts} onChange={(posts) => update({ posts })} notify={setNotice} />}
        {tab === 'announcements' && <AnnouncementsTab announcements={comms.announcements} onChange={(announcements) => update({ announcements })} notify={setNotice} />}
        {tab === 'templates' && <EmailTemplatesTab templates={comms.templates} onChange={(templates) => update({ templates })} notify={setNotice} />}
        {tab === 'selection' && <SelectionPostsTab notify={setNotice} />}
      </div>
    </div>
  );
}
