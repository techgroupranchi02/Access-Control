/**
 * Communications › Channels: team chat by channel (demo data from core/data/demoComms.js, kept in memory).
 * Messages are grouped by day; Enter sends. Authors are the demo team (demoTasks.js) or the signed-in user.
 */

import React, { useEffect, useMemo, useRef, useState } from 'react';
import { CHANNELS, whenLabel, nowAt, atKey, newId } from '../../data/demoComms';
import { memberById, initialsOf } from '../../data/demoTasks';
import { dateOfDay } from '../../data/demoSchedule';

const dayHeading = (day) => {
  if (day === 0) return 'Today';
  if (day === -1) return 'Yesterday';
  return dateOfDay(day).toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long' });
};

export default function ChannelsTab({ messages, onSend, me }) {
  const [channelId, setChannelId] = useState(CHANNELS[0].id);
  const [draft, setDraft] = useState('');
  const endRef = useRef(null);
  const channel = CHANNELS.find((c) => c.id === channelId);
  // Sorted, with a flag on the first message of each day (for the day separators)
  const list = useMemo(() => [...(messages[channelId] || [])]
    .sort((a, b) => atKey(a.at) - atKey(b.at))
    .map((m, i, all) => ({ ...m, firstOfDay: i === 0 || all[i - 1].at.day !== m.at.day })), [messages, channelId]);

  useEffect(() => { endRef.current?.scrollIntoView({ block: 'end' }); }, [list.length, channelId]);

  const author = (m) => {
    if (m.author === 'me') return { name: me.name, role: me.role };
    return memberById(m.author) || { name: m.author, role: '' };
  };

  const send = (e) => {
    e.preventDefault();
    const text = draft.trim();
    if (!text) return;
    onSend(channelId, { id: newId('m'), author: 'me', at: nowAt(), text });
    setDraft('');
  };

  return (
    <div className="fc-comms-chat">
      <nav className="fc-comms-channels" aria-label="Channels">
        <span className="fc-comms-side-h">Channels</span>
        {CHANNELS.map((c) => {
          const msgs = messages[c.id] || [];
          const last = msgs.reduce((a, b) => (atKey(b.at) > atKey(a?.at) ? b : a), null);
          const today = msgs.filter((m) => m.at.day === 0).length;
          return (
            <button key={c.id} type="button" className={`fc-comms-channel ${c.id === channelId ? 'is-active' : ''}`} onClick={() => setChannelId(c.id)}>
              <span className="fc-comms-channel-name"># {c.name}{today > 0 && c.id !== channelId && <em>{today}</em>}</span>
              {last && <span className="fc-comms-channel-last">{author(last).name.split(' ')[0]}: {last.text}</span>}
            </button>
          );
        })}
      </nav>

      <section className="fc-comms-thread" aria-label={`# ${channel.name}`}>
        <header className="fc-comms-thread-head">
          <h2># {channel.name}</h2>
          <span>{channel.purpose} · {channel.members} members</span>
        </header>

        <div className="fc-comms-messages">
          {list.length === 0 && <p className="fc-comms-empty">No messages yet. Send the first update.</p>}
          {list.map((m) => {
            const a = author(m);
            return (
              <React.Fragment key={m.id}>
                {m.firstOfDay && <div className="fc-comms-day"><span>{dayHeading(m.at.day)}</span></div>}
                <div className={`fc-comms-msg ${m.author === 'me' ? 'is-me' : ''}`}>
                  <span className="fc-board-avatar fc-comms-avatar" title={a.role ? `${a.name} · ${a.role}` : a.name}>{initialsOf(a.name)}</span>
                  <div className="fc-comms-msg-body">
                    <span className="fc-comms-msg-head">
                      <strong>{a.name}</strong>
                      {a.role && <span>{a.role}</span>}
                      <time>{whenLabel(m.at).replace(/^(Today|Yesterday) /, '')}</time>
                    </span>
                    <p>{m.text}</p>
                  </div>
                </div>
              </React.Fragment>
            );
          })}
          <div ref={endRef} />
        </div>

        <form className="fc-comms-composer" onSubmit={send}>
          <input type="text" value={draft} onChange={(e) => setDraft(e.target.value)} placeholder={`Message #${channel.name}`} aria-label={`Message #${channel.name}`} />
          <button type="submit" className="fc-btn-primary" disabled={!draft.trim()}>Send</button>
        </form>
      </section>
    </div>
  );
}
