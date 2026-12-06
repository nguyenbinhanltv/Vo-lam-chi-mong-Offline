// "Xem tin" (docs/FEATURE-BACKLOG.md E9) against resolved-data/look/capture.jsonl.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { Writer, validate } = require('../src/network/codec.cjs');
const createLook = require('../src/gameplay/look.cjs');
const { writeInstanceTail } = require('../src/gameplay/inventory.cjs');

const rows = fs.readFileSync(path.join(__dirname, '../../resolved-data/look/capture.jsonl'), 'utf8')
  .split('\n').filter(Boolean).map(l => JSON.parse(l)).filter(r => r.id);

function reader(b) {
  let o = 0;
  const r = { get left() { return b.length - o; }, get at() { return o; },
    u8: () => b[o++], u16: () => { const v = b.readUInt16BE(o); o += 2; return v; },
    i16: () => { const v = b.readInt16BE(o); o += 2; return v; },
    i32: () => { const v = b.readInt32BE(o); o += 4; return v; }, u32: () => { const v = b.readUInt32BE(o); o += 4; return v; },
    f64: () => { const v = b.readDoubleBE(o); o += 8; return v; },
    str: () => { const n = r.u16(); const s = b.toString('utf8', o, o + n); o += n; return s; } };
  return r;
}
function item(q) {
  const it = { slot: q.i16(), id: q.i32(), count: q.i32(), quality: q.u8() }; const f = q.u8();
  it.flags = f; it.dur = q.i32(); it.innate = q.u8(); it.stars = []; it.opts = [];
  for (let n = q.u8(); n > 0; n--) it.stars.push(q.u8());
  for (let n = q.u8(); n > 0; n--) it.opts.push([q.u8(), q.i32()]);
  it.durMax = q.i32(); it.gems = [];
  for (let n = q.u8(); n > 0; n--) it.gems.push([q.i32(), q.u8(), q.i32()]);
  it.cv = q.u8(); it.cvVal = q.u8(); it.ascend = q.u8();
  if (f & 2) { it.amulet = [q.i32(), q.u8()]; for (let n = q.u8(); n > 0; n--) { q.i32(); q.i32(); q.u8(); } }
  if (f & 4) it.hammer = [q.u8(), q.u8(), q.u8(), q.u8()];
  if (f & 8) it.orange = [q.u8(), q.i32()];
  if (f & 16) { it.skillAppend = q.u8(); for (let n = q.u8(); n > 0; n--) { q.u8(); q.i32(); q.u8(); } }
  if (f & 32) it.holes = [q.u8(), q.u8()];
  if (f & 64) it.expire = q.f64();
  return it;
}
function readPlayer(hex) {
  const q = reader(Buffer.from(hex, 'hex'));
  const r = { id: q.i32(), name: q.str(), level: q.u16(), party: q.u8(), guild: q.str(), spouse: q.str(), exp: q.f64(),
    expNeed: q.f64(), qi: q.i32(), qiMax: q.i32(), hp: q.i32(), maxHp: q.i32(), mp: q.i32(), mpMax: q.i32(), pp: q.i32(),
    ppMax: q.i32(), atk: q.i32(), def: q.i32(), crit: q.i32(), dodge: q.i32(), attackSpeed: q.u16(), moveSpeed: q.u16(),
    kungfu: q.f64(), kungfuMax: q.f64(), meridian: q.u16(), meridianMax: q.u16(), achieve: q.i32(), achieveMax: q.i32(),
    prestige: q.i32(), body: q.i32(), look: [], items: [], sets: [] };
  for (let n = q.u8(); n > 0; n--) r.look.push([q.u8(), q.i32()]);
  for (let n = q.u8(); n > 0; n--) r.items.push(item(q));
  for (let n = q.u8(); n > 0; n--) r.sets.push(q.u8());
  r.pages = q.u32(); r.flag = q.u8(); r.away = q.u8(); r.seen = q.f64();
  if (q.left > 0) r.couple = [q.str(), q.str(), q.f64()];
  r.rest = q.left;
  return r;
}

function harness(list, online = []) {
  const sent = [];
  const send = (ws, id, fn) => { const w = new Writer(); fn(w); sent.push([id, w.bytes().toString('hex')]); };
  const look = createLook({ send, findRole: id => list.find(r => r.id === id),
    sheet: () => ({ hp: 900, hpNow: 800, mp: 300, pp: 100, atk: 50, def: 40, crit: 5, dodge: 6, expNeed: 1000, attackSpeed: 160, moveSpeed: 150 }),
    writeLook: (w, r) => { w.u8(1).u8(1).i32(r.body); },
    writeItem: (w, it) => { w.i16(it.slot).i32(it.id).i32(1).u8(1).u8(1); writeInstanceTail(w, it); },
    guild: () => 'Bang', spouse: () => '', sets: () => [2, 0, 0, 0, 0, 0], online: id => online.includes(id) });
  return { look, sent, ws: { role: { id: 1 } } };
}

test('the recorded answer parses to its last byte with the client reader D, then Fight and FightDetail', () => {
  const ask = rows.find(r => r.id === 1500);
  const after = rows.filter(r => r.dir === 'S' && r.t > ask.t && r.t < ask.t + 100).map(r => r.id);
  assert.deepEqual(after, [1510, 1213, 1512]);
  const p = readPlayer(rows.find(r => r.id === 1510).hex);
  assert.deepEqual([p.id, p.level, p.items.length, p.sets, p.pages.toString(16), p.away], [2, 72, 12, [11, 12, 0, 0, 0, 0], '2003ffe', 0]);
  assert.deepEqual(p.items.map(i => i.slot), [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]);
  assert.equal(rows.find(r => r.id === 1213).hex, '00000002' + '00'.repeat(32));
  assert.equal(rows.find(r => r.id === 1512).hex, '0000000200');
});

test('Player answers with the role as it is now, page mask 0, then the empty Fight and FightDetail', () => {
  const role = { id: 2, name: 'Bạn', level: 30, party: 3, exp: 12, body: 158, zhenqi: { now: 5, max: 9 },
    inventory: { slots: [{ slot: 1, id: 101411 }, { slot: 3, id: 103411 }, { slot: 120, id: 9 }] } };
  const { look, sent, ws } = harness([role]);
  const ask = Buffer.from(rows.find(r => r.id === 1500).hex, 'hex');
  assert.equal(look.handle(ws, 1500, ask), true);
  const recorded = rows.filter(r => r.dir === 'S' && r.id !== 1511);
  assert.deepEqual(sent.map(s => s[0]), [1510, 1213, 1512]);
  assert.deepEqual(sent.slice(1).map(s => s[1]), [recorded[1].hex, recorded[2].hex]);
  const p = readPlayer(sent[0][1]);
  assert.deepEqual([p.id, p.name, p.level, p.party, p.guild, p.exp, p.expNeed, p.qi, p.qiMax, p.hp, p.maxHp, p.atk, p.body],
    [2, 'Bạn', 30, 3, 'Bang', 12, 1000, 5, 9, 800, 900, 50, 158]);
  assert.deepEqual([p.items.map(i => i.id), p.sets, p.pages, p.away, p.rest], [[101411, 103411], [2, 0, 0, 0, 0, 0], 0, 1, 0]);
});

test('unknown roles, oneself and pages get a notice; the ranking byte is accepted', () => {
  const { look, sent, ws } = harness([{ id: 2, name: 'B', inventory: { slots: [] } }], [2]);
  const id = n => { const b = Buffer.alloc(4); b.writeInt32BE(n); return b; };
  look.handle(ws, 1500, id(7));
  look.handle(ws, 1500, id(1));
  assert.deepEqual(sent.map(s => s[0]), [112, 112]);
  sent.length = 0;
  look.handle(ws, 1500, Buffer.concat([id(2), Buffer.from([1])]));
  assert.equal(readPlayer(sent[0][1]).away, 0);
  for (const r of rows.filter(r => r.id === 1501)) {
    const body = Buffer.from(r.hex, 'hex');
    validate(1501, body);
    sent.length = 0;
    look.handle(ws, 1501, body);
    assert.deepEqual(sent.map(s => s[0]), [112]);
  }
  assert.equal(look.handle(ws, 1510, Buffer.alloc(0)), false);
  assert.throws(() => validate(1501, Buffer.alloc(4)));
});
