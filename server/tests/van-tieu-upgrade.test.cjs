// Vận tiêu cart upgrade and rename (docs/FEATURE-BACKLOG.md E8c): C1047 -> S1067, C1049 Upgrade, C1048 Rename,
// Result ops 4 / 5; the guild stock pays (texts from the reference pack's notice table; LOCAL costs).
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { Writer, validate } = require('../src/network/codec.cjs');
const vanTieu = require('../src/gameplay/van-tieu.cjs');

const body = fn => { const w = new Writer(); fn(w); return w.bytes(); };
// S1067 reader (rn in chunk-NIOVY62M).
function readRows(b) {
  let o = 0; const u8 = () => b[o++], i32 = () => { const v = b.readInt32BE(o); o += 4; return v; }, f64 = () => { const v = b.readDoubleBE(o); o += 8; return v; };
  const str = () => { const n = b.readUInt16BE(o); o += 2; const s = b.subarray(o, o + n).toString(); o += n; return s; };
  const rows = [];
  for (let n = u8(); n > 0; n--) {
    const r = { enable: u8(), id: i32(), nick: str(), name: str(), hp: i32(), recover: i32(), speed: i32(), copper: f64(), items: [] };
    for (let k = u8(); k > 0; k--) r.items.push({ id: i32(), count: i32(), name: str(), icon: i32() });
    rows.push(r);
  }
  assert.equal(o, b.length);
  return rows;
}

function harness() {
  const sent = [], notes = [];
  const g = { id: 1, copper: 1500000, tokens: { 2031: 30, 2032: 30, 2033: 30, 2034: 5 }, members: [{ id: 1, rank: 1 }, { id: 2, rank: 0 }] };
  const send = (ws, id, fn) => sent.push({ to: ws.role.id, id, body: body(fn) });
  const mod = vanTieu({ send, save: () => {}, notice: (ws, s) => notes.push(s), inGuild: () => true,
    guildOf: r => { const m = g.members.find(x => x.id === r.id); return m ? { g, m } : null; }, item: id => ({ name: `L${id}`, icon: 1 }) });
  const lead = { role: { id: 1, level: 45 } }, other = { role: { id: 2, level: 45 } };
  const last = id => sent.filter(s => s.id === id).at(-1)?.body;
  return { mod, g, sent, notes, lead, other, last };
}

test('the leader sees the nine carts, upgrades from the guild stock and renames the current cart', () => {
  const h = harness();
  h.mod.handle(h.lead, 1047, Buffer.alloc(0));
  let rows = readRows(h.last(1067));
  assert.equal(rows.length, 9);
  assert.deepEqual(rows.map(r => r.enable), [1, 0, 0, 0, 0, 0, 0, 0, 0]);
  assert.deepEqual(rows.map(r => r.name), vanTieu.CART_NAMES);
  assert.equal(rows[1].copper, 1000000);
  assert.deepEqual(rows[1].items.map(x => [x.id, x.count]), [[2032, 10], [2031, 10], [2033, 10], [2034, 10]]);
  assert.deepEqual(rows[0].items, []);

  h.mod.handle(h.lead, 1049, Buffer.alloc(0));
  assert.deepEqual([...h.last(1069)], [4, 0]);
  assert.equal(h.notes.at(-1), 'Bang không đủ [L2034] để nâng cấp Tiêu Xa');
  h.g.tokens[2034] = 30;
  h.mod.handle(h.lead, 1049, Buffer.alloc(0));
  assert.deepEqual([...h.last(1069)], [4, 1]);
  assert.equal(h.notes.at(-1), 'Nâng cấp Tiêu Xa thành công');
  assert.equal(h.g.copper, 500000);
  assert.deepEqual(h.g.tokens, { 2031: 20, 2032: 20, 2033: 20, 2034: 20 });
  h.mod.handle(h.lead, 1049, Buffer.alloc(0));
  assert.equal(h.notes.at(-1), 'Bang không đủ đồng để nâng cấp Tiêu Xa');

  h.mod.handle(h.lead, 1048, body(w => w.i32(1).str('Cũ')));
  assert.deepEqual([...h.last(1069)], [5, 0], 'not the current cart');
  h.mod.handle(h.lead, 1048, body(w => w.i32(2).str('X')));
  assert.match(h.notes.at(-1), /không hợp lệ/);
  h.mod.handle(h.lead, 1048, body(w => w.i32(2).str('Ngựa Thần')));
  assert.deepEqual([...h.last(1069)], [5, 1]);
  h.mod.handle(h.lead, 1047, Buffer.alloc(0));
  rows = readRows(h.last(1067));
  assert.deepEqual(rows.map(r => r.enable).slice(0, 3), [1, 1, 0]);
  assert.equal(rows[1].nick, 'Ngựa Thần');
  h.mod.handle(h.lead, 1040, Buffer.from([2]));
  const carts = h.last(1060);
  assert.equal(carts[1], 1); assert.equal(carts.readInt32BE(3), 2);
  assert.ok(carts.includes(Buffer.from('Ngựa Thần')), 'the guild run uses the named cart');
});

test('a member cannot see or upgrade the carts; the top level stops; bodies are checked', () => {
  const h = harness();
  h.mod.handle(h.other, 1047, Buffer.alloc(0));
  h.mod.handle(h.other, 1049, Buffer.alloc(0));
  assert.equal(h.last(1067), undefined);
  assert.equal(h.notes[0], 'Bang chủ mới được xem và nâng cấp Tiêu Xa');
  h.g.vanTieuCart = { level: 9, nick: '' };
  h.mod.handle(h.lead, 1049, Buffer.alloc(0));
  assert.equal(h.notes.at(-1), 'Tiêu Xa đã nâng đến cấp tối đa.');
  h.mod.handle(h.lead, 1048, Buffer.from([0, 0, 0, 9, 0, 5, 0x41]));
  assert.deepEqual([...h.last(1069)], [4, 0], 'a broken rename body is ignored');
  validate(1047, Buffer.alloc(0)); validate(1049, Buffer.alloc(0));
  assert.throws(() => validate(1049, Buffer.alloc(1)));
});
