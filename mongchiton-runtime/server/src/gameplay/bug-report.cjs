// Bug report to the publisher (Gửi BUG / Ý kiến hay / Khiếu nại / Khác), docs/FEATURE-BACKLOG.md B3.
// Client (build 7c1bebf98598, settings window "set-page-bug", strings in chunk-XMDNI5A4):
//   C591 BugReport: u8 kind (0 Gửi BUG, 1 Ý kiến hay, 2 Khiếu nại, 3 Khác), str title, str content.
//        The form needs 6-40 characters of title and 6-120 of content and waits 1 s between sends.
//   S597 BugReportOk: empty. The client then shows "Kiến nghị của bạn đã gởi thành công, ..." itself;
//        without it the send button unlocks after 4 s.
// No report was sent to the original (it would reach the real publisher), so what the original does
// with a bad or too frequent report is LOCAL: it is dropped without S597. Reports are appended to a
// JSON-lines file (BUG_REPORT_FILE, default server/storage/bug-reports.jsonl) that the admin page reads.
const fs = require('node:fs');
const path = require('node:path');

const KINDS = ['Gửi BUG', 'Ý kiến hay', 'Khiếu nại', 'Khác'];
const TITLE = [6, 40], CONTENT = [6, 120];
const GAP_MS = 60 * 1000; // LOCAL: one report a minute per role
const length = s => [...s].length;

function readStr(b, o) {
  if (o + 2 > b.length) return null;
  const n = b.readUInt16BE(o);
  if (o + 2 + n > b.length) return null;
  return [b.toString('utf8', o + 2, o + 2 + n), o + 2 + n];
}
// C591 body -> { kind, title, content } or null when it is malformed or outside the client's limits.
function parse(b) {
  if (b.length < 5) return null;
  const kind = b[0];
  const t = readStr(b, 1); if (!t) return null;
  const c = readStr(b, t[1]); if (!c || c[1] !== b.length) return null;
  const title = t[0].trim(), content = c[0].trim();
  if (kind >= KINDS.length) return null;
  if (length(title) < TITLE[0] || length(title) > TITLE[1]) return null;
  if (length(content) < CONTENT[0] || length(content) > CONTENT[1]) return null;
  return { kind, title, content };
}

module.exports = function bugReport({ send, file = process.env.BUG_REPORT_FILE || path.join(__dirname, '../../storage/bug-reports.jsonl'), now = Date.now }) {
  const last = new Map();
  function handle(ws, id, b) {
    if (id !== 591) return false;
    const r = ws.role, report = parse(b);
    if (!r || !report) return true;
    const at = now();
    if (at - (last.get(r.id) || -Infinity) < GAP_MS) return true;
    last.set(r.id, at);
    const row = { at: new Date(at).toISOString(), role: r.id, name: r.name, account: r.account,
      level: r.level, scene: r.scene, x: r.x, y: r.y, kind: KINDS[report.kind], title: report.title, content: report.content };
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.appendFileSync(file, JSON.stringify(row) + '\n');
    send(ws, 597, () => {});
    return true;
  }
  // Newest first, for the admin page.
  function list(limit = 200) {
    let text = '';
    try { text = fs.readFileSync(file, 'utf8'); } catch { return []; }
    const rows = [];
    for (const line of text.split('\n')) { if (!line) continue; try { rows.push(JSON.parse(line)); } catch { /* a torn last line */ } }
    return rows.reverse().slice(0, limit);
  }
  return { handle, list };
};
module.exports.parse = parse;
module.exports.KINDS = KINDS;
