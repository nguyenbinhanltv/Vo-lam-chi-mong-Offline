// "Sự kiện" event-bar button of build c4e0fb041d42 (main.js `ZZ`, ids zZ/XZ beside the `eventbar` plugin; the
// mirrored build 7c1bebf98598 has neither the button nor the ids):
//   S1196 Page  u8 flags (1 show the button, 2 red dot), str page, u8 n x {str slug, str name, u8 kind}
//               The client keeps `page` only if it matches ^https?://[^\s?#]+$; a click opens it in a new tab
//               (`page?e=<slug>` for a banner). With entries it slides in a banner for the first entry whose
//               kind is not 2 (2 = "đổi", drawn as changed; anything else as new) and "(+n)" for the rest.
//   C1197 Seen  empty, sent right after the page is opened; the client clears the dot itself.
// Never recorded on the original. The original page is the publisher's web page; this server serves its own
// /su-kien/ page (app.cjs) built from its local event tables. Which events are listed, the slugs and when the
// dot shows are LOCAL rules: the dot and the banner show while the role has not opened the current list.
const crypto = require('node:crypto');
const { isLive } = require('../build.cjs');

const S_PAGE = 1196, C_SEEN = 1197, SHOW = 1, DOT = 2, NEW = 1;
const PATH = '/su-kien/';
const URL_OK = /^https?:\/\/[^\s?#]+$/;

module.exports = function createEventPage({ send, save, build, doubleExp = require('../../data/double-exp.json'),
  giftEvents = require('../../data/gift-events.json') }) {
  const live = isLive(build);
  // The listed events, in page order. slug: [a-z0-9-] so the client's ?e= needs no escaping.
  const list = [
    ...(doubleExp.windows || []).length ? [{ slug: 'nhan-doi', name: 'Giờ nhân đôi kinh nghiệm', kind: NEW,
      lines: doubleExp.windows.map(w => `${w.from}:00 – ${w.to}:00 mỗi ngày: kinh nghiệm x${doubleExp.multiplier}`) }] : [],
    ...(giftEvents.events || []).map(e => ({ slug: 'qua-' + e.id, name: e.name, kind: NEW,
      lines: [e.desc, ...(e.tiers || []).map(t => `Cấp ${t.level}: ${t.rewards.length} phần quà`)].filter(Boolean) })),
  ];
  const version = crypto.createHash('sha1').update(JSON.stringify(list.map(e => [e.slug, e.name, e.lines]))).digest('hex').slice(0, 12);
  const pageUrl = origin => (origin && URL_OK.test(origin + PATH) ? origin + PATH : '');

  function login(ws) {
    if (!live) return;
    const page = pageUrl(ws.origin);
    if (!page || !list.length) return;
    const unseen = ws.role.eventPageSeen !== version;
    send(ws, S_PAGE, w => {
      w.u8(SHOW | (unseen ? DOT : 0)).str(page);
      const rows = unseen ? list : [];
      w.u8(rows.length);
      for (const e of rows) w.str(e.slug).str(e.name).u8(e.kind);
    });
  }
  function handle(ws, id, b) {
    if (id !== C_SEEN || !live) return false;
    if (b.length !== 0) throw Error('event page seen length');
    if (ws.role.eventPageSeen !== version) { ws.role.eventPageSeen = version; save(); }
    return true;
  }
  // The /su-kien/ page itself. `focus` is the ?e= slug of a banner click; unknown slugs are ignored.
  function render(focus = '') {
    const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
    const items = list.map(e => `<section id="${e.slug}"${e.slug === focus ? ' class="is-focus"' : ''}><h2>${esc(e.name)}</h2><ul>${
      e.lines.map(l => `<li>${esc(l)}</li>`).join('')}</ul></section>`).join('\n');
    return `<!DOCTYPE html>
<html lang="vi"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>Sự kiện · Võ Lâm Chân Mệnh</title>
<style>body{margin:0;padding:24px;background:#120a05;color:#ffe6b0;font:16px/1.5 Segoe UI,Roboto,Arial,sans-serif}
main{max-width:640px;margin:0 auto}h1{font-size:24px}section{margin:16px 0;padding:12px 16px;border:1px solid #6b4a24;border-radius:6px}
section.is-focus{border-color:#ffd23f;box-shadow:0 0 0 1px #ffd23f}h2{margin:0 0 6px;font-size:18px;color:#ffd23f}ul{margin:0;padding-left:20px}</style>
</head><body><main><h1>Sự kiện</h1>
${items || '<p>Hiện chưa có sự kiện.</p>'}
</main></body></html>
`;
  }
  return { login, handle, render, list, version, PATH };
};
