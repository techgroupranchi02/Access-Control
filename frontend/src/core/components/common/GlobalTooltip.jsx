/**
 * App-wide tooltips in the theme's colours.
 *
 * The browser draws `title` tooltips itself, following the operating system's theme, so they show dark in light
 * mode and can't be styled. This component is mounted once (App.jsx). When the pointer enters any element with a
 * `title`, it takes the text over before the browser shows its own tooltip (moving it to `data-fc-title`), shows it
 * in an in-page tooltip (`.fc-global-tip`), and puts the `title` back when the pointer leaves, so the markup and
 * screen readers keep it. Keyboard focus shows the same tooltip. Nothing else in the app has to change: keep using
 * `title` as usual. An element can opt out with `data-native-title`.
 */

import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';

const SHOW_DELAY_MS = 350;
const GAP = 8;
const EDGE = 8;

/** The element whose title applies to this event target, or null. */
function titledElement(target) {
  if (!target || typeof target.closest !== 'function') return null;
  const el = target.closest('[title], [data-fc-title]');
  if (!el || el.closest('[data-native-title]') || el.tagName === 'IFRAME' || el === document.documentElement) return null;
  return el;
}

/** Move the title out of the browser's reach; returns the text. */
function takeTitle(el) {
  const own = el.getAttribute('title');
  if (own != null) {
    el.setAttribute('data-fc-title', own);
    el.removeAttribute('title');
    return own;
  }
  return el.getAttribute('data-fc-title') || '';
}

/** Put the title back (unless React already wrote a new one). */
function restoreTitle(el) {
  if (!el || !el.hasAttribute('data-fc-title')) return;
  if (!el.hasAttribute('title')) el.setAttribute('title', el.getAttribute('data-fc-title'));
  el.removeAttribute('data-fc-title');
}

export default function GlobalTooltip() {
  const [tip, setTip] = useState(null); // { text, rect }
  const [pos, setPos] = useState(null); // { top, left, place }
  const activeRef = useRef(null);
  const timerRef = useRef(null);
  const tipRef = useRef(null);

  useEffect(() => {
    const clear = () => {
      clearTimeout(timerRef.current);
      restoreTitle(activeRef.current);
      activeRef.current = null;
      setTip(null);
      setPos(null);
    };

    const start = (el) => {
      if (el === activeRef.current) return;
      clear();
      const text = takeTitle(el).trim();
      activeRef.current = el;
      if (!text) return;
      timerRef.current = setTimeout(() => {
        if (activeRef.current === el && el.isConnected) setTip({ text, rect: el.getBoundingClientRect() });
      }, SHOW_DELAY_MS);
    };

    const onOver = (e) => {
      const el = titledElement(e.target);
      if (el) start(el);
      else if (activeRef.current && !activeRef.current.contains(e.target)) clear();
    };
    const onOut = (e) => {
      const el = activeRef.current;
      if (el && !(e.relatedTarget && el.contains(e.relatedTarget))) clear();
    };
    const onFocusIn = (e) => {
      const el = titledElement(e.target);
      if (el && el === e.target && el.matches(':focus-visible')) start(el);
    };
    const onKey = (e) => { if (e.key === 'Escape') clear(); };

    document.addEventListener('mouseover', onOver, true);
    document.addEventListener('mouseout', onOut, true);
    document.addEventListener('focusin', onFocusIn, true);
    document.addEventListener('focusout', clear, true);
    document.addEventListener('mousedown', clear, true);
    document.addEventListener('keydown', onKey, true);
    window.addEventListener('scroll', clear, true);
    window.addEventListener('resize', clear);
    return () => {
      clear();
      document.removeEventListener('mouseover', onOver, true);
      document.removeEventListener('mouseout', onOut, true);
      document.removeEventListener('focusin', onFocusIn, true);
      document.removeEventListener('focusout', clear, true);
      document.removeEventListener('mousedown', clear, true);
      document.removeEventListener('keydown', onKey, true);
      window.removeEventListener('scroll', clear, true);
      window.removeEventListener('resize', clear);
    };
  }, []);

  // Place it once its size is known: below the element (above when there's no room), kept inside the window
  useEffect(() => {
    if (!tip || !tipRef.current) return;
    const { width, height } = tipRef.current.getBoundingClientRect();
    const r = tip.rect;
    const below = r.bottom + GAP + height <= window.innerHeight - EDGE || r.top - GAP - height < EDGE;
    const top = below ? r.bottom + GAP : r.top - GAP - height;
    const left = Math.min(Math.max(r.left + r.width / 2 - width / 2, EDGE), window.innerWidth - width - EDGE);
    setPos({ top, left, place: below ? 'below' : 'above' });
  }, [tip]);

  if (!tip) return null;
  return createPortal(
    <div
      ref={tipRef}
      className={`fc-global-tip${pos ? ` is-${pos.place} is-shown` : ''}`}
      role="tooltip"
      style={pos ? { top: pos.top, left: pos.left } : { top: 0, left: 0 }}
    >
      {tip.text}
    </div>,
    document.body,
  );
}
