// Đả tọa pairs (docs/FEATURE-BACKLOG.md E9) with the client's readers (chunk-7CPKDRQF n / s) and look modes
// (chunk-RULH24N7 gf). Not recorded: the original needs a second player.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { Writer, validate } = require('../src/network/codec.cjs');
const createDazuo = require('../src/gameplay/dazuo.cjs');
const { entries } = require('../src/gameplay/appearance.cjs');

function reader(b) {
  let o = 0;
  return { u8: () => b[o++], i16: () => { const v = b.readInt16BE(o); o += 2; return v; }, u16: () => { const v = b.readUInt16BE(o); o += 2; return v; },
    u32: () => { const v = b.readUInt32BE(o); o += 4; return v; },
    str: () => { const n = b.readUInt16BE(o); const s = b.toString('utf8', o + 2, o + 2 + n); o += 2 + n; return s; }, get left() { return b.length - o; } };
}
function readList(b) { const q = reader(b); const d = { kind: q.u8(), page: q.i16(), rows: [] }; for (let n = q.u8(); n > 0; n--) d.rows.push({ id: q.u32(), name: q.str(), level: q.u16(), party: q.u8() }); d.rest = q.left; return d; }
function readInvite(b) { const q = reader(b); const d = { kind: q.u8(), id: q.u32(), name: q.str(), level: q.u16(), guild: q.str(), party: q.u8(), head: q.u8() }; d.rest = q.left; return d; }
// gf: the sit kind (7) must be set; kinds 20 / 21 / 22 give modes 2 / 3 / 4 with the partner id.
function mode(look) {
  let sit = 0, m = 0, partner = 0;
  for (const e of look) { if (e.kind === 7) sit = e.avatar; else if (e.kind >= 20 && e.kind <= 22) { m = e.kind - 18; partner = e.avatar; } }
  return sit <= 0 ? { mode: 0, partner: 0 } : { mode: m || 1, partner };
}

function setup() {
  const sent = [], mk = (id, name, x, hp) => ({ ready: true, entity: { scene: 4 }, role: { id, name, level: 20 + id, party: 2, head: 1, scene: 4, x, y: 10, hp } });
  const a = mk(1, 'An', 10, 100), b = mk(2, 'Bình', 12, 40), c = mk(3, 'Chi', 30, 100);
  const meditation = { allowed: () => true, start: ws => { ws.role.meditating = true; }, sync: ws => sent.push({ to: ws.role.id, id: 116 }) };
  const dz = createDazuo({ send: (ws, id, fn) => { const w = new Writer(); fn(w); sent.push({ to: ws.role.id, id, b: w.bytes() }); },
    clients: new Set([a, b, c]), meditation, hurt: p => p.role.hp < 100, guild: r => (r.id === 1 ? 'Bang' : '') });
  const stop = ws => { delete ws.role.meditating; dz.stopped(ws); };
  return { dz, sent, a, b, c, stop };
}
const ask = (kind, page, name) => new Writer().u8(kind).i16(page).str(name).bytes();
const pairOf = (kind, id) => { const b = new Writer().u8(kind).u32(id).bytes(); validate(1001, b); return b; };
const replyOf = (kind, id, ok) => new Writer().u8(kind).u32(id).u8(ok).bytes();

test('search lists sitting players for song tu and hurt ones for liệu thương', () => {
  const { dz, sent, a, b, c } = setup();
  c.role.meditating = true;
  dz.handle(a, 1000, ask(1, 1, ''));
  assert.deepEqual(readList(sent.at(-1).b), { kind: 1, page: 1, rows: [{ id: 3, name: 'Chi', level: 23, party: 2 }], rest: 0 });
  dz.handle(a, 1000, ask(2, 1, 'Bì'));
  assert.deepEqual(readList(sent.at(-1).b).rows.map(r => r.id), [2]);
  dz.handle(a, 1000, ask(2, 2, ''));
  assert.deepEqual(readList(sent.at(-1).b).rows, []);
});

test('a song tu request becomes a pair on acceptance and ends for both when one stands up', () => {
  const { dz, sent, a, b, stop } = setup();
  dz.handle(a, 1001, pairOf(1, 2));
  const inv = sent.find(p => p.to === 2 && p.id === 1011);
  assert.deepEqual(readInvite(inv.b), { kind: 1, id: 1, name: 'An', level: 21, guild: 'Bang', party: 2, head: 1, rest: 0 });
  dz.handle(b, 1002, replyOf(1, 1, 1));
  assert.deepEqual([mode(entries(a.role)), mode(entries(b.role))], [{ mode: 2, partner: 2 }, { mode: 2, partner: 1 }]);
  stop(b);
  assert.equal(a.role.dazuo, undefined);
  assert.deepEqual(mode(entries(a.role)), { mode: 1, partner: 0 }); // still sitting alone
  assert.ok(sent.some(p => p.to === 1 && p.id === 116));
});

test('liệu thương: the requester heals (21), the target is healed (22); refusals, range and stale replies', () => {
  const { dz, sent, a, b, c } = setup();
  dz.handle(a, 1001, pairOf(2, 2));
  dz.handle(b, 1002, replyOf(2, 1, 1));
  assert.deepEqual([mode(entries(a.role)), mode(entries(b.role))], [{ mode: 3, partner: 2 }, { mode: 4, partner: 1 }]);
  sent.length = 0;
  dz.handle(c, 1001, pairOf(1, 1));
  assert.match(sent.at(-1).b.toString(), /quá xa/);
  c.role.x = 11;
  dz.handle(c, 1001, pairOf(1, 1));
  assert.match(sent.at(-1).b.toString(), /đang song tu/);
  dz.handle(a, 1002, replyOf(1, 3, 1)); // no invitation: nothing happens
  assert.equal(c.role.dazuo, undefined);
  dz.handle(c, 1003, Buffer.alloc(0));
  assert.equal(sent.at(-1).id, 112);
  assert.equal(dz.handle(c, 1010, Buffer.alloc(0)), false);
  assert.throws(() => validate(1001, Buffer.alloc(4)));
});
