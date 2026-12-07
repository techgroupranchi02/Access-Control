/**
 * Communications › Festival Posts: write a post, save it as a draft or publish it; the list shows published posts
 * with views, likes and comments, scheduled posts and drafts (demo data, kept in memory; nothing is posted).
 */

import React, { useMemo, useState } from 'react';
import { EditIcon, DeleteIcon, CheckCircleIcon } from '../common/Icons';
import { StatRow, StatusChip, RowActions } from '../common/PageParts';
import { whenLabel, nowAt, atKey, newId } from '../../data/demoComms';

const STATUS_LABEL = { published: 'Published', scheduled: 'Scheduled', draft: 'Draft' };
const STATUS_TONE = { published: 'success', scheduled: 'info', draft: 'neutral' };
const fmt = (n) => new Intl.NumberFormat('en-IN').format(n || 0);

export default function PostsTab({ posts, onChange, notify }) {
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [editingId, setEditingId] = useState(null);
  const [confirmId, setConfirmId] = useState(null);

  const ordered = useMemo(() => [...posts].sort((a, b) => atKey(b.at) - atKey(a.at)), [posts]);
  const published = posts.filter((p) => p.status === 'published');
  const views = published.reduce((n, p) => n + (p.views || 0), 0);
  const reactions = published.reduce((n, p) => n + (p.likes || 0) + (p.comments || 0), 0);
  const engagement = views ? ((reactions / views) * 100).toFixed(1) : '0.0';

  const reset = () => { setTitle(''); setBody(''); setEditingId(null); };

  const save = (status) => {
    if (!body.trim()) return;
    const base = { title: title.trim(), body: body.trim(), status, at: nowAt() };
    if (editingId) {
      onChange(posts.map((p) => (p.id === editingId ? { ...p, ...base, ...(status === 'published' && p.status !== 'published' ? { views: 0, likes: 0, comments: 0 } : {}) } : p)));
    } else {
      onChange([{ id: newId('p'), ...base, ...(status === 'published' ? { views: 0, likes: 0, comments: 0 } : {}) }, ...posts]);
    }
    notify(status === 'published' ? 'Post published to the festival page.' : 'Draft saved.');
    reset();
  };

  const publish = (post) => {
    onChange(posts.map((p) => (p.id === post.id ? { ...p, status: 'published', at: nowAt(), views: 0, likes: 0, comments: 0 } : p)));
    notify('Post published to the festival page.');
  };

  const edit = (post) => {
    setEditingId(post.id);
    setTitle(post.title);
    setBody(post.body);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  return (
    <div className="fc-comms-posts">
      <section className="fc-comms-compose" aria-label={editingId ? 'Edit post' : 'Create post'}>
        <h2 className="fc-comms-h">{editingId ? 'Edit post' : 'Create post'}</h2>
        <input className="fc-comms-title-input" type="text" placeholder="Post title (optional)" value={title} onChange={(e) => setTitle(e.target.value)} aria-label="Post title" />
        <textarea className="fc-comms-body-input" rows={4} placeholder="Write your festival update…" value={body} onChange={(e) => setBody(e.target.value)} aria-label="Post text" />
        <div className="fc-comms-compose-actions">
          <span className="fc-comms-count">{body.length} characters</span>
          {editingId && <button type="button" className="fc-sched-link" onClick={reset}>Cancel editing</button>}
          <button type="button" className="fc-sched-quiet-btn" onClick={() => save('draft')} disabled={!body.trim()}>Save draft</button>
          <button type="button" className="fc-btn-primary" onClick={() => save('published')} disabled={!body.trim()}>Publish</button>
        </div>
      </section>

      <div className="fc-comms-stats">
        <StatRow
          items={[
            { label: 'Published', value: published.length, note: `${posts.length - published.length} scheduled or draft` },
            { label: 'Views', value: fmt(views), note: 'On published posts' },
            { label: 'Likes and comments', value: fmt(reactions) },
            { label: 'Engagement', value: `${engagement}%`, note: 'Reactions per view' },
          ]}
        />
      </div>

      <h2 className="fc-comms-h fc-comms-list-h">All posts <span>{posts.length}</span></h2>
      {ordered.length === 0 ? <p className="fc-comms-empty">No posts yet. Write the first update above.</p> : (
        <ul className="fc-comms-rows">
          {ordered.map((p) => (
            <li key={p.id} className="fc-comms-row fc-ui-row">
              <div className="fc-comms-row-main">
                <span className="fc-comms-row-top">
                  <StatusChip tone={STATUS_TONE[p.status]}>{STATUS_LABEL[p.status]}</StatusChip>
                  <span className="fc-comms-row-when">{p.status === 'scheduled' ? `Goes out ${whenLabel(p.at)}` : whenLabel(p.at)}</span>
                </span>
                <strong className="fc-comms-row-title">{p.title || 'Untitled draft'}</strong>
                <p className="fc-comms-row-text">{p.body}</p>
                {p.status === 'published' && (
                  <span className="fc-comms-row-meta">{fmt(p.views)} views · {fmt(p.likes)} likes · {fmt(p.comments)} comments</span>
                )}
              </div>
              <div className="fc-comms-row-tools">
                {confirmId === p.id ? (
                  <span className="fc-sched-form-confirm">Delete? <button type="button" className="fc-sched-danger-btn" onClick={() => { onChange(posts.filter((x) => x.id !== p.id)); setConfirmId(null); notify('Post deleted.'); }}>Delete</button> <button type="button" className="fc-sched-link" onClick={() => setConfirmId(null)}>Keep</button></span>
                ) : (
                  <RowActions
                    primary={p.status !== 'published' ? { label: 'Publish now', icon: <CheckCircleIcon size={14} />, onClick: () => publish(p) } : null}
                    more={[
                      { label: 'Edit post', icon: <EditIcon size={15} />, onClick: () => edit(p) },
                      { label: 'Delete post', icon: <DeleteIcon size={15} />, danger: true, onClick: () => setConfirmId(p.id) },
                    ]}
                  />
                )}
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
