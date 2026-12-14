import { fileURLToPath } from 'node:url';
import { config } from './config.js';
import { esc } from './util.js';

// The one design every portal email uses. Built from tables and inline styles, which every email app
// (including Outlook) understands. It fills the full width of the window; only the text is kept to a
// readable width in the middle, unless the email asks for fullWidth.
//
// Artwork lives in server/assets/email as NAME-wide.jpg (2400 px wide) and NAME.jpg (1200 px wide, taller,
// for phones). It travels inside the email. The .svg files are the editable originals (lettering: Gabriola font).

const FONT = "font-family:Barlow,'Segoe UI',Helvetica,Arial,sans-serif";
const DARK = '#0b3f3d';

export const paragraph = (html) => `<p style="margin:0 0 14px">${html}</p>`;

// A small label, such as the person's department.
export const pill = (html) => `<p style="margin:0 0 16px"><span style="display:inline-block;background:#e6f4f3;color:#0c7570;border-radius:999px;padding:5px 16px;font-size:14px">${html}</span></p>`;

// A titled list of [icon, label, value] rows.
export const panel = ({ title, rows }, { wash = '#f1f8f6', accent = '#0c7570' } = {}) => `
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="${wash}" style="border-radius:12px;margin:8px 0 14px">
    <tr><td colspan="3" align="left" style="${FONT};padding:20px 22px 10px;color:${DARK};font-size:17px;font-weight:bold">${esc(title)}</td></tr>
    ${rows.map(([icon, label, value]) => `<tr>
      <td width="30" align="left" style="border-top:1px solid #d9e8e4;padding:12px 0 12px 22px;font-size:20px;line-height:1.3">${icon}</td>
      <td align="left" style="${FONT};border-top:1px solid #d9e8e4;padding:12px 10px;color:#4a5a58;font-size:15px;line-height:1.3">${esc(label)}</td>
      <td align="right" style="${FONT};border-top:1px solid #d9e8e4;padding:12px 22px 12px 0;color:${accent};font-size:15px;line-height:1.3;font-weight:bold">${esc(value)}</td>
    </tr>`).join('')}
  </table>`;

function artwork({ name, alt }) {
  const wide = `${name}-wide@scube`;
  const phone = `${name}-phone@scube`;
  const img = `display:block;width:100%;height:auto;border:0;${FONT};font-size:36px;font-weight:bold;color:${DARK};text-align:center`;
  const file = (filename, cid) => ({
    filename, path: fileURLToPath(new URL(`../assets/email/${filename}`, import.meta.url)), cid, contentDisposition: 'inline',
  });
  return {
    html: `<tr><td align="center" style="padding:0">
    <!--[if mso]><img src="cid:${wide}" width="1000" alt="${esc(alt)}"><![endif]-->
    <!--[if !mso]><!-->
    <div class="art-wide"><img src="cid:${wide}" width="100%" alt="${esc(alt)}" style="${img}"></div>
    <div class="art-phone" style="display:none;max-height:0;overflow:hidden"><img src="cid:${phone}" width="100%" alt="${esc(alt)}" style="${img}"></div>
    <!--<![endif]-->
  </td></tr>`,
    attachments: [file(`${name}-wide.jpg`, wide), file(`${name}.jpg`, phone)],
  };
}

// Returns { subject, html, attachments } for sendMail.
//   art      { name, alt } picture across the top; without it, the heading sits on a dark band instead
//   heading  plain text
//   body     HTML (escape anything people typed)
//   signOff  optional [line, name]
//   note     optional yellow strip at the top, used on test emails
//   fullWidth  let the text run the full width of the window too
//   signUp   footer line inviting people to add their dates in the portal (needs PORTAL_URL)
export function renderMail({ subject, preview = '', art, heading, body, signOff, note = '', fullWidth = false, signUp = true }) {
  const top = art ? artwork(art) : { html: '', attachments: [] };
  const html = `<!DOCTYPE html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(subject)}</title>
<style>
  body { margin: 0 !important; padding: 0 !important; }
  @media only screen and (max-width: 640px) {
    .art-wide { display: none !important; }
    .art-phone { display: block !important; max-height: none !important; overflow: visible !important; }
  }
</style></head>
<body style="margin:0;padding:0;background:#ffffff">
<div style="display:none;max-height:0;overflow:hidden;opacity:0;mso-hide:all">${esc(preview)}</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="#ffffff" style="width:100%">
  ${note ? `<tr><td align="center" style="${FONT};background:#fbf1d9;color:#7a5710;padding:10px 16px;font-size:13px;line-height:1.5">${esc(note)}</td></tr>` : ''}
  ${art ? top.html : `<tr><td align="center" bgcolor="${DARK}" style="${FONT};padding:34px 20px;color:#ffffff;font-size:30px;line-height:1.2;font-weight:bold">${esc(heading)}</td></tr>`}
  <tr><td align="center" style="padding:0 20px">
    <table role="presentation" width="${fullWidth ? '100%' : 640}" cellpadding="0" cellspacing="0" border="0" style="width:100%${fullWidth ? '' : ';max-width:640px'}">
      ${art ? `<tr><td align="center" style="${FONT};padding:12px 0 0;color:${DARK};font-size:32px;line-height:1.2;font-weight:bold">${esc(heading)}</td></tr>` : ''}
      <tr><td align="center" style="${FONT};padding:${art ? 16 : 30}px 0 ${signOff ? 0 : 22}px;color:#33413f;font-size:${fullWidth ? 18 : 17}px;line-height:1.6">${body}</td></tr>
      ${signOff ? `<tr><td align="center" style="${FONT};padding:14px 0 30px;color:#33413f;font-size:16px;line-height:1.5">${esc(signOff[0])}<br><b style="color:${DARK};font-size:20px">${esc(signOff[1])}</b></td></tr>` : ''}
    </table>
  </td></tr>
  <tr><td align="center" bgcolor="${DARK}" style="${FONT};padding:18px 20px;color:#d6ebe7;font-size:13px;line-height:1.5">S&nbsp;Cube Ergonomics Pvt&nbsp;Ltd${signUp && config.portalUrl ? `<br><span style="font-size:12px">Please sign up for your greetings through <a href="${esc(config.portalUrl)}" style="color:#ffffff;white-space:nowrap">${esc(config.portalUrl.replace(/^https?:\/\/|\/+$/g, ''))}</a></span>` : ''}</td></tr>
</table>
</body></html>`;
  return { subject, html, attachments: top.attachments };
}
