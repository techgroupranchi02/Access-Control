/**
 * Communications email layout (docs/adr/0012-communications-email.md).
 *
 * The message is plain text as staff typed it. Merge fields are filled in per person ({{name}}, {{festival_name}}),
 * then the text is escaped and laid out: blank lines start a new paragraph, single line breaks are kept and web
 * links become clickable. Nothing staff type is treated as HTML. The footer carries the person's unsubscribe link
 * (commsUnsubscribe.service.js; ADR 0012 Amendment 1), and under the card a "Powered by Freecomers" line linking to
 * FREECOMERS_SITE_URL.
 */

const { query } = require('../../config/database');
const env = require('../../config/environment');
const rich = require('./commsRichText.service');

const esc = (v) => String(v ?? '')
  .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
  .replace(/"/g, '&quot;').replace(/'/g, '&#39;');

const SANS = "-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif";
const URL_RE = /\bhttps?:\/\/[^\s<>"']+[^\s<>"'.,;:!?)\]]/gi;
const MAX_SUBJECT = 200;
const MAX_BODY = 20000;

/** Fill in {{name}} and {{festival_name}} (any spacing, any case). A person without a name is greeted as "there". */
function mergeFields(text, { name, festivalName }) {
  return String(text || '')
    .replace(/\{\{\s*name\s*\}\}/gi, name || 'there')
    .replace(/\{\{\s*festival_name\s*\}\}/gi, festivalName || '');
}

/** Escaped HTML for one paragraph, with links made clickable. */
function paragraphHtml(text) {
  let out = '';
  let last = 0;
  for (const m of text.matchAll(URL_RE)) {
    out += esc(text.slice(last, m.index));
    out += `<a href="${esc(m[0])}" style="color: #2563eb; text-decoration: underline;">${esc(m[0])}</a>`;
    last = m.index + m[0].length;
  }
  out += esc(text.slice(last));
  return out.replace(/\n/g, '<br>');
}

/**
 * One person's copy of the email. bodyHtml (a formatted message, ADR 0012 Amendment 3) is cleaned again here and
 * wins over body; without it the plain-text body is laid out as before.
 * @returns {{ subject: string, text: string, html: string }}
 */
function renderEmail({ subject, body, bodyHtml, name, festivalName, unsubscribeUrl }) {
  const fields = { name, festivalName };
  const subj = mergeFields(subject, fields).replace(/[\r\n]+/g, ' ').trim();
  const clean = bodyHtml ? rich.cleanHtml(bodyHtml) : '';
  let text;
  let content;
  if (clean) {
    const merged = rich.mergeHtml(clean, fields);
    text = rich.htmlToText(merged);
    content = rich.emailBodyHtml(merged);
  } else {
    text = mergeFields(body, fields).replace(/\r\n?/g, '\n').trim();
    const paragraphs = text.split(/\n{2,}/).map((p) => p.trim()).filter(Boolean);
    content = paragraphs.map((p) => `<p style="margin: 0 0 16px;">${paragraphHtml(p)}</p>`).join('\n              ');
  }

  const html = `<!DOCTYPE html>
<html lang="en">
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${esc(subj)}</title></head>
<body style="margin: 0; padding: 0; background-color: #f4f4f5;">
  <table role="presentation" width="100%" border="0" cellspacing="0" cellpadding="0" style="background-color: #f4f4f5;">
    <tr>
      <td align="center" style="padding: 24px 12px;">
        <table role="presentation" width="100%" border="0" cellspacing="0" cellpadding="0" style="max-width: 600px; background-color: #ffffff; border-radius: 8px;">
          <tr>
            <td style="padding: 20px 28px; border-bottom: 1px solid #e4e4e7; font-family: ${SANS}; font-size: 15px; font-weight: 700; color: #18181b;">${esc(festivalName || '')}</td>
          </tr>
          <tr>
            <td style="padding: 24px 28px; font-family: ${SANS}; font-size: 15px; line-height: 1.6; color: #27272a;">
              ${content}
            </td>
          </tr>
          <tr>
            <td style="padding: 16px 28px; border-top: 1px solid #e4e4e7; font-family: ${SANS}; font-size: 12px; line-height: 1.5; color: #71717a;">
              Sent by ${esc(festivalName || 'the festival')}. Reply to this email to reach the festival.<br>
              Don't want these emails? <a href="${esc(unsubscribeUrl || '#')}" style="color: #71717a; text-decoration: underline;">Unsubscribe from ${esc(festivalName || 'this festival')}'s emails</a>.
            </td>
          </tr>
        </table>
        <p style="margin: 14px 0 0; font-family: ${SANS}; font-size: 12px; line-height: 1.5; color: #a1a1aa; text-align: center;">
          Powered by <a href="${esc(env.freecomersSiteUrl)}" style="color: #71717a; text-decoration: underline;">Freecomers</a>
        </p>
      </td>
    </tr>
  </table>
</body>
</html>`;

  const footer = `\n\n--\nSent by ${festivalName || 'the festival'}. Reply to this email to reach the festival.`
    + (unsubscribeUrl ? `\nUnsubscribe from ${festivalName || 'this festival'}'s emails: ${unsubscribeUrl}` : '')
    + `\nPowered by Freecomers: ${env.freecomersSiteUrl}`;
  return { subject: subj, text: text + footer, html };
}

const looksLikeEmail = (v) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v);

/**
 * The festival's name and its email address, for the sender name, Reply-To and test emails (ADR 0012 Amendment 6).
 * festivalEmail: the Help Desk Email in Settings › Audience › Step 4 › Confirmation email (venue_info.support_email) when
 * one is set, else the email of the account
 * that owns the festival (events.user_id). Empty when neither exists.
 */
async function festivalSender(eventId) {
  const [events, settings] = await Promise.all([
    query('SELECT e.name, u.email AS owner_email FROM events e LEFT JOIN users u ON u.id = e.user_id WHERE e.event_id = ? LIMIT 1', [eventId]),
    query('SELECT settings_json FROM audience_settings WHERE event_id = ? LIMIT 1', [eventId]),
  ]);
  let s = settings[0]?.settings_json || {};
  if (typeof s === 'string') { try { s = JSON.parse(s); } catch { s = {}; } }
  const support = String(s?.registration_form_schema?.venue_info?.support_email || '').trim().toLowerCase();
  const owner = String(events[0]?.owner_email || '').trim().toLowerCase();
  const festivalEmail = looksLikeEmail(support) ? support : (looksLikeEmail(owner) ? owner : '');
  return { festivalName: events[0]?.name || '', supportEmail: support, festivalEmail };
}

module.exports = { renderEmail, mergeFields, festivalSender, MAX_SUBJECT, MAX_BODY };
