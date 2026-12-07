/**
 * ChatPage: Communications (/chat)
 *
 * Five tabs: Channels (team chat), Festival Posts, Announcements, Email Templates and Selection Posts.
 * The open tab is kept in the URL (?tab=), so a refresh or a shared link lands on it.
 *
 * Data: core/data/demoComms.js (demo data for presentations, not from the database; changes stay in memory for
 * the session and nothing is ever posted or emailed). Tabs live in components/communications/.
 */

import React, { useContext, useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { AuthContext } from '../context/AuthContext';
import { CheckCircleIcon } from '../components/common/Icons';
import { PageHeader, Tabs } from '../components/common/PageParts';
import { getComms, saveComms, CHANNELS } from '../data/demoComms';
import ChannelsTab from '../components/communications/ChannelsTab';
import PostsTab from '../components/communications/PostsTab';
import AnnouncementsTab from '../components/communications/AnnouncementsTab';
import EmailTemplatesTab from '../components/communications/EmailTemplatesTab';
import SelectionPostsTab from '../components/communications/SelectionPostsTab';

const TABS = [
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
  const [searchParams, setSearchParams] = useSearchParams();
  const tab = TABS.some((t) => t.id === searchParams.get('tab')) ? searchParams.get('tab') : TABS[0].id;
  const [comms, setCommsState] = useState(getComms);
  const [notice, setNotice] = useState(null);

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

  const counts = {
    channels: CHANNELS.length,
    posts: comms.posts.length,
    announcements: comms.announcements.length,
    templates: comms.templates.length,
  };

  return (
    <div className="fc-comms-page">
      <PageHeader title="Communications" meta={`${CHANNELS.length} team channels · ${comms.posts.length} festival posts · ${comms.announcements.length} announcements`} />

      <Tabs
        label="Communications"
        value={tab}
        onChange={(id) => { setSearchParams(id === TABS[0].id ? {} : { tab: id }, { replace: true }); setNotice(null); }}
        items={TABS.map((t) => ({ id: t.id, label: t.label, count: counts[t.id] }))}
      />

      {notice && (
        <div className="fc-sched-notice" role="status"><CheckCircleIcon size={16} /><span>{notice}</span></div>
      )}

      <div className="fc-comms-body">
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
