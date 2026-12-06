// Đua top (docs/FEATURE-BACKLOG.md E9t), built from the decoded client (no recording).
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { Writer, validate } = require('../src/network/codec.cjs');
const createDuaTop = require('../src/gameplay/duatop.cjs');

// The client's reader (chunk-3VV4ULGO R).
function read(hex) {
  const b = Buffer.from(hex, 'hex'); let o = 0;
  const u8 = () => b[o++], u16 = () => { o += 2; return b.readUInt16BE(o - 2); }, u32 = () => { o += 4; return b.readUInt32BE(o - 4); };
  const str = () => { const n = u16(); o += n; return b.subarray(o - n, o).toString(); };
  const out = { board: u8(), state: u8(), days: u16(), start: u32(), end: u32(), page: u16(), pages: u16(), rows: [] };
  for (let n = u8(); n > 0; n--) out.rows.push({ rank: u16(), id: u32(), name: str(), value: (o += 8, b.readDoubleBE(o - 8)) });
  out.self = u16();
  assert.equal(o, b.length);
  return out;
}

const DAY = 86400000, OPENED = Date.UTC(2026, 11, 1, 3);
const roles = Array.from({ length: 23 }, (_, i) => ({ id: i + 1, name: `R${i + 1}`, level: 10 + (i % 5), achievements: { points: i * 3 }, jingjie: { level: i % 4 } }));
function harness() {
  const sent = [];
  const send = (ws, id, fn) => { const w = new Writer(); fn(w); sent.push([id, w.bytes().toString('hex')]); };
  const dt = createDuaTop({ send, roles: () => roles, power: r => r.id * 100, now: () => OPENED + 5 * DAY + 1000, openedAt: OPENED });
  return { dt, sent };
}
const ask = (board, page) => { const b = Buffer.alloc(3); b[0] = board; b.writeUInt16BE(page, 1); return b; };

test('the power board pages by ten with the own rank and the days open', () => {
  const { dt, sent } = harness();
  validate(2700, ask(1, 1));
  assert.equal(dt.handle({ role: roles[4] }, 2700, ask(1, 1)), true);
  const p = read(sent[0][1]);
  assert.deepEqual([p.board, p.state, p.days, p.page, p.pages, p.rows.length, p.self], [1, 1, 6, 1, 3, 10, 19]);
  assert.deepEqual(p.rows[0], { rank: 1, id: 23, name: 'R23', value: 2300 });
  assert.equal(p.end - p.start, 7 * 86400);
  dt.handle({ role: roles[4] }, 2700, ask(1, 9)); // past the end: the last page
  const last = read(sent[1][1]);
  assert.deepEqual([last.page, last.rows.length, last.rows[2].rank, last.rows[2].id], [3, 3, 23, 1]);
});

test('level, achievement and realm boards; ties keep id order; unknown boards are ignored', () => {
  const { dt, sent } = harness();
  dt.handle({ role: roles[0] }, 2700, ask(2, 1));
  assert.deepEqual(read(sent[0][1]).rows.slice(0, 3).map(r => [r.id, r.value]), [[5, 14], [10, 14], [15, 14]]);
  dt.handle({ role: roles[0] }, 2700, ask(3, 1));
  assert.equal(read(sent[1][1]).self, 23);
  dt.handle({ role: roles[0] }, 2700, ask(4, 1));
  assert.deepEqual(read(sent[2][1]).rows[0], { rank: 1, id: 4, name: 'R4', value: 3 });
  dt.handle({ role: roles[0] }, 2700, ask(5, 1));
  assert.equal(sent.length, 3);
  assert.equal(dt.handle({ role: roles[0] }, 2705, ask(1, 1)), false);
  assert.throws(() => validate(2700, Buffer.alloc(2)));
});
