/**
 * Communications › Selection Posts: build a social post announcing the Official Selection, winners or a shortlist.
 * Pick a post type, a design and the films (from the schedule); the caption writes itself and can be edited.
 * The preview is the real image: Download PNG saves it, WhatsApp and X open a share with the caption.
 * "Notify filmmakers" is a demo: nothing is emailed.
 */

import React, { useEffect, useMemo, useRef, useState } from 'react';
import { FileDownloadIcon, ContentCopyIcon, MailIcon, CheckCircleIcon, OpenInNewIcon } from '../common/Icons';
import {
  DEMO_FESTIVAL, POSTER_TEMPLATES, POST_TYPES, POST_FORMATS, TEXT_SIZES, selectionFilms, autoCaption,
} from '../../data/demoComms';
import { drawPoster, downloadCanvas } from './posterCanvas';

const THUMB_FORMAT = { w: 1080, h: 1080 }; // drawn at full size, shown small
const DEFAULT_PICKS = 3;

export default function SelectionPostsTab({ notify }) {
  const films = useMemo(() => selectionFilms(), []);
  const [type, setType] = useState('selection');
  const [customHeading, setCustomHeading] = useState('Opening Night Line-up');
  const [templateId, setTemplateId] = useState(POSTER_TEMPLATES[0].id);
  const [picked, setPicked] = useState(() => new Set(films.slice(0, DEFAULT_PICKS).map((f) => f.id)));
  const [selectedOnly, setSelectedOnly] = useState(false);
  const [formatId, setFormatId] = useState('square');
  const [sizeId, setSizeId] = useState('medium');
  const [captionEdited, setCaptionEdited] = useState(null); // null = auto
  const [emailOn, setEmailOn] = useState(true);
  const [attachOn, setAttachOn] = useState(true);
  const previewRef = useRef(null);
  const thumbRefs = useRef({});

  const template = POSTER_TEMPLATES.find((t) => t.id === templateId);
  const format = POST_FORMATS.find((f) => f.id === formatId);
  const textScale = TEXT_SIZES.find((s) => s.id === sizeId).scale;
  const chosen = useMemo(() => films.filter((f) => picked.has(f.id)), [films, picked]);
  const heading = type === 'custom' ? customHeading.trim() : POST_TYPES.find((t) => t.id === type).heading;
  const auto = autoCaption(type, heading, chosen);
  const caption = captionEdited ?? auto;
  const shownFilms = selectedOnly ? chosen : films;

  // Draw the preview and the template thumbnails whenever something changes
  useEffect(() => {
    if (previewRef.current) drawPoster(previewRef.current, { template, format, textScale, type, heading, films: chosen });
  }, [template, format, textScale, type, heading, chosen]);
  useEffect(() => {
    POSTER_TEMPLATES.forEach((t) => {
      const c = thumbRefs.current[t.id];
      if (c) drawPoster(c, { template: t, format: THUMB_FORMAT, textScale: 1, type, heading, films: chosen.slice(0, 3) });
    });
  }, [type, heading, chosen]);

  const toggle = (id) => setPicked((prev) => { const next = new Set(prev); if (next.has(id)) next.delete(id); else next.add(id); return next; });
  const fileName = `${DEMO_FESTIVAL.short.toLowerCase()}-${DEMO_FESTIVAL.year}-${(heading || 'post').toLowerCase().replace(/[^a-z0-9]+/g, '-')}-${format.id}.png`;

  const download = () => { downloadCanvas(previewRef.current, fileName); notify(`Downloaded ${fileName}.`); };
  const copyCaption = async () => {
    try { await navigator.clipboard.writeText(caption); notify('Caption copied.'); } catch { notify('Could not copy: select the caption and copy it.'); }
  };
  const share = (where) => {
    const text = encodeURIComponent(caption);
    if (where === 'whatsapp') window.open(`https://wa.me/?text=${text}`, '_blank', 'noopener');
    if (where === 'x') window.open(`https://twitter.com/intent/tweet?text=${encodeURIComponent(caption.slice(0, 270))}`, '_blank', 'noopener');
    if (where === 'instagram') { download(); notify('Instagram has no web share: the image is downloaded and the caption is ready to copy. Post it from the Instagram app.'); }
  };
  const notifyFilmmakers = () => {
    notify(`${chosen.length} filmmaker${chosen.length === 1 ? '' : 's'} got the “${heading || 'post'}” email${attachOn ? ' with the image attached' : ''}.`);
  };

  return (
    <div className="fc-comms-sel">
      <div className="fc-comms-sel-main">
        <section className="fc-comms-sel-block">
          <h3 className="fc-comms-label">Post type</h3>
          <div className="fc-comms-chips" role="radiogroup" aria-label="Post type">
            {POST_TYPES.map((t) => (
              <button key={t.id} type="button" role="radio" aria-checked={type === t.id} className={`fc-comms-chip ${type === t.id ? 'is-active' : ''}`} onClick={() => { setType(t.id); setCaptionEdited(null); }}>{t.label}</button>
            ))}
          </div>
          {type === 'custom' && (
            <input className="fc-comms-title-input fc-comms-custom-heading" type="text" value={customHeading} onChange={(e) => { setCustomHeading(e.target.value); setCaptionEdited(null); }} placeholder="Heading on the image" aria-label="Custom heading" maxLength={40} />
          )}
        </section>

        <section className="fc-comms-sel-block">
          <h3 className="fc-comms-label">Design</h3>
          <div className="fc-comms-templates" role="radiogroup" aria-label="Design">
            {POSTER_TEMPLATES.map((t) => (
              <button key={t.id} type="button" role="radio" aria-checked={templateId === t.id} className={`fc-comms-template ${templateId === t.id ? 'is-active' : ''}`} onClick={() => setTemplateId(t.id)}>
                <canvas ref={(el) => { thumbRefs.current[t.id] = el; }} aria-hidden="true" />
                <span>{templateId === t.id && <CheckCircleIcon size={13} />}{t.name}</span>
              </button>
            ))}
          </div>
        </section>

        <section className="fc-comms-sel-block">
          <div className="fc-comms-label-row">
            <h3 className="fc-comms-label">Films to include <span>{chosen.length} of {films.length}</span></h3>
            <button type="button" className={`fc-board-stat-btn ${selectedOnly ? 'is-selected' : ''}`} onClick={() => setSelectedOnly((v) => !v)}>Selected only</button>
            <button type="button" className="fc-sched-link" onClick={() => setPicked(new Set(films.map((f) => f.id)))}>Select all</button>
            <button type="button" className="fc-sched-link" onClick={() => setPicked(new Set())}>Clear all</button>
          </div>
          <ul className="fc-comms-films">
            {shownFilms.map((f) => (
              <li key={f.id}>
                <label className={`fc-comms-film ${picked.has(f.id) ? 'is-picked' : ''}`}>
                  <input type="checkbox" checked={picked.has(f.id)} onChange={() => toggle(f.id)} />
                  <span>
                    <strong>{f.title}</strong>
                    <small>{[f.director, f.category].filter(Boolean).join(' · ')}</small>
                  </span>
                </label>
              </li>
            ))}
            {shownFilms.length === 0 && <li className="fc-comms-empty">No films selected yet.</li>}
          </ul>
        </section>

        <section className="fc-comms-sel-block">
          <div className="fc-comms-label-row">
            <h3 className="fc-comms-label">Caption</h3>
            {captionEdited == null
              ? <span className="fc-comms-auto">Written for you</span>
              : <button type="button" className="fc-sched-link" onClick={() => setCaptionEdited(null)}>Rewrite automatically</button>}
          </div>
          <textarea className="fc-comms-body-input" rows={6} value={caption} onChange={(e) => setCaptionEdited(e.target.value)} aria-label="Caption" placeholder="Pick films to write the caption" />
        </section>
      </div>

      <aside className="fc-comms-sel-side" aria-label="Post preview">
        <h3 className="fc-comms-label">Preview</h3>
        <div className={`fc-comms-preview-frame format-${format.id}`}>
          <canvas ref={previewRef} aria-label={`${heading} post preview`} role="img" />
        </div>

        <h3 className="fc-comms-label">Format</h3>
        <div className="fc-comms-chips">
          {POST_FORMATS.map((f) => (
            <button key={f.id} type="button" className={`fc-comms-chip ${formatId === f.id ? 'is-active' : ''}`} onClick={() => setFormatId(f.id)}>{f.label}</button>
          ))}
        </div>
        <h3 className="fc-comms-label">Text size</h3>
        <div className="fc-comms-chips">
          {TEXT_SIZES.map((s) => (
            <button key={s.id} type="button" className={`fc-comms-chip ${sizeId === s.id ? 'is-active' : ''}`} onClick={() => setSizeId(s.id)}>{s.label}</button>
          ))}
        </div>

        <button type="button" className="fc-btn-primary fc-comms-download" onClick={download}><FileDownloadIcon size={16} /> Download PNG <span>{format.w}×{format.h}</span></button>
        <div className="fc-comms-share">
          <button type="button" className="fc-sched-link" onClick={() => share('instagram')}>Instagram</button>
          <button type="button" className="fc-sched-link" onClick={() => share('whatsapp')}>WhatsApp <OpenInNewIcon size={12} /></button>
          <button type="button" className="fc-sched-link" onClick={() => share('x')}>X <OpenInNewIcon size={12} /></button>
          <button type="button" className="fc-sched-link" onClick={copyCaption}><ContentCopyIcon size={12} /> Copy caption</button>
        </div>

        <h3 className="fc-comms-label">Notify filmmakers</h3>
        <label className="fc-comms-toggle">
          <span>Email the filmmakers</span>
          <input type="checkbox" role="switch" checked={emailOn} onChange={(e) => setEmailOn(e.target.checked)} />
        </label>
        <label className={`fc-comms-toggle ${emailOn ? '' : 'is-off'}`}>
          <span>Attach the image</span>
          <input type="checkbox" role="switch" checked={attachOn} disabled={!emailOn} onChange={(e) => setAttachOn(e.target.checked)} />
        </label>
        <button type="button" className="fc-sched-quiet-btn fc-comms-notify" onClick={notifyFilmmakers} disabled={!emailOn || !chosen.length}>
          <MailIcon size={14} /> Notify {chosen.length} filmmaker{chosen.length === 1 ? '' : 's'}
        </button>
      </aside>
    </div>
  );
}
