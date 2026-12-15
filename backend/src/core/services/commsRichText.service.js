/**
 * Formatted (rich-text) Communications messages (docs/adr/0012-communications-email.md, Amendment 3).
 *
 * The editor in New email sends HTML. Nothing from the browser is trusted: every message is cleaned here against an
 * allow-list before it is saved, previewed or sent. Only headings, paragraphs, line breaks, bold, italic, underline,
 * strike-through, lists, quotes, rules, links (http, https, mailto) and images by web address (http, https) are
 * kept; every attribute except a link's href and an image's src / alt is dropped, so no scripts, styles or event
 * handlers survive. For the email itself the cleaned HTML gets inline styles (mail apps ignore <style>), and a
 * plain-text copy is made from it for mail apps that don't show HTML.
 */

const sanitizeHtml = require('sanitize-html');

const MAX_HTML = 200000; // characters of HTML accepted from the editor
const SANS = "-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif";

const esc = (v) => String(v ?? '')
  .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
  .replace(/"/g, '&quot;').replace(/'/g, '&#39;');

const ALLOWED = {
  allowedTags: ['p', 'br', 'h1', 'h2', 'h3', 'strong', 'b', 'em', 'i', 'u', 's', 'ul', 'ol', 'li', 'blockquote', 'hr', 'a', 'img'],
  allowedAttributes: { a: ['href'], img: ['src', 'alt'] },
  allowedSchemesByTag: { a: ['http', 'https', 'mailto'], img: ['http', 'https'] },
  allowProtocolRelative: false,
  disallowedTagsMode: 'discard',
  // Tags whose content goes too (not just the tag)
  nonTextTags: ['style', 'script', 'textarea', 'option', 'noscript', 'title', 'head'],
  transformTags: { b: 'strong', i: 'em' },
  exclusiveFilter: (frame) => frame.tag === 'img' && !frame.attribs.src,
};

/** The message, cleaned. Returns '' for anything that isn't a string. */
function cleanHtml(html) {
  if (typeof html !== 'string') return '';
  return sanitizeHtml(html.slice(0, MAX_HTML), ALLOWED)
    // The editor wraps each list item in a paragraph; in email that adds a paragraph's gap inside every item
    // (only an item's first paragraph is unwrapped, so items with more paragraphs or a nested list stay valid)
    .replace(/<li>\s*<p>((?:(?!<\/?p\b)[\s\S])*?)<\/p>/g, '<li>$1')
    .trim();
}

/** Plain text of cleaned HTML: paragraphs and headings separated by blank lines, list items as "- ", links as "text (url)". */
function htmlToText(clean) {
  const decode = (s) => s
    .replace(/&nbsp;/g, ' ').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"')
    .replace(/&#39;|&#x27;/g, "'").replace(/&amp;/g, '&');
  let t = String(clean || '')
    .replace(/<a\s+href="([^"]*)"[^>]*>([\s\S]*?)<\/a>/gi, (m, href, text) => {
      const label = text.replace(/<[^>]+>/g, '').trim();
      const url = decode(href);
      return !label || decode(label) === url ? url : `${label} (${url})`;
    })
    .replace(/<img\b[^>]*\balt="([^"]*)"[^>]*>/gi, (m, alt) => (alt ? `[${alt}]\n\n` : ''))
    .replace(/<img\b[^>]*>/gi, '')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<li[^>]*>/gi, '- ')
    .replace(/<\/(li)>/gi, '\n')
    .replace(/<hr\s*\/?>/gi, '\n----\n')
    .replace(/<\/(p|h[1-3]|blockquote|ul|ol)>/gi, '\n\n')
    .replace(/<[^>]+>/g, '');
  t = decode(t).replace(/[ \t]+\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim();
  return t;
}

/** True when the cleaned message has no words and no image. */
function isEmpty(clean) {
  return !htmlToText(clean) && !/<img\b/i.test(clean);
}

/** Fill in {{name}} and {{festival_name}} in cleaned HTML; the values are escaped. */
function mergeHtml(clean, { name, festivalName }) {
  return String(clean || '')
    .replace(/\{\{\s*name\s*\}\}/gi, esc(name || 'there'))
    .replace(/\{\{\s*festival_name\s*\}\}/gi, esc(festivalName || ''));
}

const STYLE = {
  p: 'margin: 0 0 16px;',
  h1: `margin: 0 0 16px; font-family: ${SANS}; font-size: 22px; line-height: 1.3; font-weight: 700; color: #18181b;`,
  h2: `margin: 0 0 14px; font-family: ${SANS}; font-size: 19px; line-height: 1.3; font-weight: 700; color: #18181b;`,
  h3: `margin: 0 0 12px; font-family: ${SANS}; font-size: 16px; line-height: 1.4; font-weight: 700; color: #18181b;`,
  ul: 'margin: 0 0 16px; padding-left: 24px;',
  ol: 'margin: 0 0 16px; padding-left: 24px;',
  li: 'margin: 0 0 6px;',
  blockquote: 'margin: 0 0 16px; padding: 4px 0 4px 14px; border-left: 3px solid #d4d4d8; color: #52525b;',
  hr: 'border: 0; border-top: 1px solid #e4e4e7; margin: 20px 0;',
  a: 'color: #2563eb; text-decoration: underline;',
  img: 'display: block; max-width: 100%; height: auto; border: 0; margin: 0 0 16px;',
};

/** Cleaned HTML with inline styles for mail apps; links open in a new window. */
function emailBodyHtml(clean) {
  return sanitizeHtml(clean, {
    ...ALLOWED,
    allowedAttributes: { '*': ['style'], a: ['href', 'style', 'target', 'rel'], img: ['src', 'alt', 'style'] },
    allowedStyles: undefined,
    parseStyleAttributes: false,
    transformTags: Object.fromEntries(Object.entries(STYLE).map(([tag, style]) => [tag, (tagName, attribs) => ({
      tagName,
      attribs: { ...attribs, style, ...(tagName === 'a' ? { target: '_blank', rel: 'noopener' } : {}) },
    })])),
  });
}

module.exports = { cleanHtml, htmlToText, isEmpty, mergeHtml, emailBodyHtml, MAX_HTML };
