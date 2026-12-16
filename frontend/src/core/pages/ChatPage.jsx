/**
 * ChatPage: Communications (/chat)
 *
 * Real email (docs/adr/0012-communications-email.md), for every festival with the Communications module:
 *   New email  pick people, write, preview, test, send (comms:publish)
 *   Sent       sent emails and each recipient's status (comms:view)
 * Demo tabs, only for demo festivals (DEMO_PAGES_EVENT_IDS, ADR 0011 Amendment 2): Channels (team chat), Festival
 * Posts, Announcements, Email Templates and Selection Posts. Their data is core/data/demoComms.js (demo data for
 * presentations; changes stay in memory for the session and nothing is ever posted or emailed).
 * Festivals with neither see "Coming soon". The open tab is kept in the URL (?tab=, and ?email= for an open sent
 * email), so a refresh or a shared link lands on it. Tabs live in components/communications/.
 */

import React, { useCallback, useContext, useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { AuthContext } from '../context/AuthContext';
import { useFestivalConfig } from '../hooks/useFestivalConfig';
import { usePermissions } from '../hooks/usePermissions';
import { CheckCircleIcon, InboxIcon } from '../components/common/Icons';
import DemoPagesGate from '../components/common/DemoPagesGate';
import ComposeEmailTab from '../components/communications/ComposeEmailTab';
import SentEmailsTab from '../components/communications/SentEmailsTab';
import { PageHeader, Tabs } from '../components/common/PageParts';
import { getComms, saveComms, CHANNELS } from '../data/demoComms';
import ChannelsTab from '../components/communications/ChannelsTab';
import PostsTab from '../components/communications/PostsTab';
import AnnouncementsTab from '../components/communications/AnnouncementsTab';
import EmailTemplatesTab from '../components/communications/EmailTemplatesTab';
import SelectionPostsTab from '../components/communications/SelectionPostsTab';

const EMAIL_TABS = [
  { id: 'email', label: 'New email', permission: 'comms:publish' },
  { id: 'sent', label: 'Sent', permission: 'comms:view' },
];
const DEMO_TABS = [
  { id: 'channels', label: 'Channels' },
  { id: 'posts', label: 'Festival Posts' },
  { id: 'announcements', label: 'Announcements' },
  { id: 'templates', label: 'Email Templates' },
  { id: 'selection', label: 'Selection Posts' },
];
const NOTICE_MS = 6000;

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

  // The comms module itself: isModuleEnabled('comms') also answers true for chat (alias), but /api/comms needs comms
  const commsOn = currentFestival?.saas_enabled !== 0 && (features || []).some((f) => (f.module_key === 'comms' || f.feature_key === 'comms') && (f.is_enabled === 1 || f.is_enabled === true));
  const emailOn = commsOn && (can('comms:view') || can('comms:publish'));
  const tabs = [
    ...(emailOn ? EMAIL_TABS.filter((t) => can(t.permission)) : []),
    ...(demo?.pages ? DEMO_TABS : []),
  ];
  const tab = tabs.some((t) => t.id === searchParams.get('tab')) ? searchParams.get('tab') : tabs[0]?.id;
  const openEmail = parseInt(searchParams.get('email'), 10) || null;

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

  const goTo = (id, extra = {}) => {
    setSearchParams(id === tabs[0].id && !Object.keys(extra).length ? {} : { tab: id, ...extra }, { replace: !extra.email });
    setNotice(null);
  };

  // Sent › Use again: open New email with that email's subject and message (plain-text emails become paragraphs)
  const canSendEmail = emailOn && can('comms:publish');
  const reuseEmail = (m) => {
    const esc = (v) => String(v).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
    const html = m.body_html || String(m.body || '').split(/\n{2,}/).map((p) => p.trim()).filter(Boolean)
      .map((p) => `<p>${esc(p).replace(/\n/g, '<br>')}</p>`).join('');
    setReuse({ subject: m.subject || '', html });
    goTo('email');
  };

  const counts = {
    channels: CHANNELS.length,
    posts: comms.posts.length,
    announcements: comms.announcements.length,
    templates: comms.templates.length,
  };
  const meta = demo?.pages
    ? `Email people linked to the festival · ${CHANNELS.length} team channels · ${comms.posts.length} festival posts (demo)`
    : 'Email delegates, filmmakers, jury, team and anyone else, each with their own copy';

  return (
    <div className="fc-comms-page">
      <PageHeader title="Communications" meta={meta} />

      <Tabs
        label="Communications"
        value={tab}
        onChange={(id) => goTo(id)}
        items={tabs.map((t) => ({ id: t.id, label: t.label, count: counts[t.id] }))}
      />

      {notice && (
        <div className="fc-sched-notice" role="status"><CheckCircleIcon size={16} /><span>{notice}</span></div>
      )}

      <div className="fc-comms-body">
        {tab === 'email' && <ComposeEmailTab onSent={(id) => goTo('sent', { email: String(id) })} initialDraft={reuse} onDraftUsed={clearReuse} />}
        {tab === 'sent' && <SentEmailsTab openId={openEmail} onOpen={(id) => goTo('sent', id ? { email: String(id) } : {})} onUseAgain={canSendEmail ? reuseEmail : undefined} />}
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
