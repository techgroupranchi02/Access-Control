/**
 * Draws a selection / winners post onto a canvas at full export size (1080×1080, 1080×1920 or 1920×1080).
 * The same drawing is the on-screen preview (scaled by CSS) and the downloaded PNG, so they always match.
 * Colours come from the poster template (artwork palette in demoComms.js), not from the UI theme.
 */

import { DEMO_FESTIVAL, POST_TYPES } from '../../data/demoComms';

const fontFamily = () => {
  try { return getComputedStyle(document.body).fontFamily || 'sans-serif'; } catch { return 'sans-serif'; }
};

/** Shrinks `size` until `text` fits `maxWidth`. */
function fitFont(ctx, text, weight, size, maxWidth, family) {
  let s = size;
  ctx.font = `${weight} ${s}px ${family}`;
  while (s > 10 && ctx.measureText(text).width > maxWidth) {
    s -= 2;
    ctx.font = `${weight} ${s}px ${family}`;
  }
  return s;
}

/**
 * @param {HTMLCanvasElement} canvas
 * @param {{ template, format, textScale, type, heading, films }} opts
 *   films: [{ title, director }]; type: POST_TYPES id
 */
export function drawPoster(canvas, { template, format, textScale = 1, type, heading, films }) {
  const W = format.w;
  const H = format.h;
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');
  const family = fontFamily();
  // Portrait formats have room to spare, so text is larger there
  const base = (Math.min(W, H) / 1080) * (H > W ? 1.3 : 1);
  const left = template.align === 'left';
  const marginX = W * 0.1;
  const maxW = W - marginX * 2;
  const x = left ? marginX : W / 2;
  const f = DEMO_FESTIVAL;
  const awards = POST_TYPES.find((t) => t.id === 'winners').awards;

  // Background and decoration
  ctx.fillStyle = template.bg;
  ctx.fillRect(0, 0, W, H);
  if (template.ring) {
    ctx.strokeStyle = template.accent;
    ctx.globalAlpha = 0.85;
    ctx.lineWidth = 3 * base;
    ctx.beginPath();
    ctx.arc(W / 2, H * 0.17, 46 * base, 0, Math.PI * 2);
    ctx.stroke();
    ctx.globalAlpha = 0.35;
    ctx.beginPath();
    ctx.arc(W / 2, H * 0.17, 60 * base, 0, Math.PI * 2);
    ctx.stroke();
    ctx.globalAlpha = 1;
  }
  if (template.rules) {
    ctx.fillStyle = template.accent;
    ctx.fillRect(marginX, H * 0.12, maxW, 4 * base);
    ctx.fillRect(marginX, H * 0.12 + 14 * base, maxW, 2 * base);
  }

  ctx.textAlign = left ? 'left' : 'center';
  ctx.textBaseline = 'alphabetic';

  // Content block: measure, then fit between header and footer
  const titleText = heading || 'Official Selection';
  const list = films.length ? films : [{ title: 'Pick films to include', director: null, placeholder: true }];
  const top = H * (template.ring ? 0.27 : 0.2);
  const bottom = H * 0.86;

  let scale = textScale;
  const layout = (s) => {
    const fs = {
      kicker: 26 * base * s,
      meta: 24 * base * s,
      heading: 70 * base * s,
      award: 22 * base * s,
      film: 44 * base * s,
      director: 24 * base * s,
    };
    const filmBlock = list.reduce((h, film) => h + fs.film * 1.15 + (type === 'winners' ? fs.award * 1.6 : 0) + (film.director ? fs.director * 1.5 : 0) + fs.film * 0.45, 0);
    const total = fs.kicker * 1.8 + fs.meta * 2 + fs.heading * 1.5 + 30 * base + filmBlock;
    return { fs, total };
  };
  let { fs, total } = layout(scale);
  while (total > bottom - top && scale > 0.4) {
    scale -= 0.05;
    ({ fs, total } = layout(scale));
  }

  let y = top + Math.max((bottom - top - total) / 2, 0);

  // Festival name and edition
  ctx.fillStyle = template.muted;
  ctx.letterSpacing = `${Math.round(5 * base)}px`;
  const kicker = f.name.toUpperCase();
  fitFont(ctx, kicker, 600, fs.kicker, maxW, family);
  y += fs.kicker;
  ctx.fillText(kicker, x, y);
  ctx.letterSpacing = '0px';
  y += fs.meta * 1.6;
  ctx.font = `400 ${fs.meta}px ${family}`;
  ctx.fillText(`Edition ${f.edition} · ${f.year}`, x, y);

  // Heading
  y += fs.heading * 1.35;
  ctx.fillStyle = template.accent;
  fitFont(ctx, titleText, 800, fs.heading, maxW, family);
  ctx.fillText(titleText, x, y);
  y += 22 * base;
  ctx.fillRect(left ? x : x - 40 * base, y, 80 * base, 4 * base);
  y += 18 * base;

  // Films
  list.forEach((film, i) => {
    y += fs.film * 0.45;
    if (type === 'winners' && !film.placeholder) {
      y += fs.award * 1.2;
      ctx.fillStyle = template.accent;
      ctx.letterSpacing = `${Math.round(3 * base)}px`;
      ctx.font = `700 ${fs.award}px ${family}`;
      ctx.fillText(awards[i % awards.length].toUpperCase(), x, y);
      ctx.letterSpacing = '0px';
      y += fs.award * 0.4;
    }
    y += fs.film;
    ctx.fillStyle = film.placeholder ? template.muted : template.ink;
    const label = template.align === 'left' && !film.placeholder ? `${String(i + 1).padStart(2, '0')}  ${film.title}` : film.title;
    fitFont(ctx, label, 700, fs.film, maxW, family);
    ctx.fillText(label, x, y);
    y += fs.film * 0.15;
    if (film.director) {
      y += fs.director * 1.3;
      ctx.fillStyle = template.muted;
      ctx.font = `400 ${fs.director}px ${family}`;
      ctx.fillText(film.director, x, y);
    }
  });

  // Footer
  ctx.fillStyle = template.muted;
  ctx.font = `500 ${24 * base * textScale}px ${family}`;
  ctx.textAlign = left ? 'left' : 'center';
  ctx.fillText(`${f.city} · from ${f.opening}`, x, H * 0.93);
}

/** Saves the canvas as a PNG download. */
export function downloadCanvas(canvas, filename) {
  canvas.toBlob((blob) => {
    if (!blob) return;
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }, 'image/png');
}
