// "Tử trận" S839 (build c4e0fb041d42, chunk-XH76WUGV reader `k`): the hits on a player for the last 10 s, sent on death.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { Writer } = require('../src/network/codec.cjs');
const { MIRROR, LIVE } = require('../src/build.cjs');
const createDeathReport = require('../src/combat/death-report.cjs');

function harness(build = LIVE) {
  const sent = []; let t = 100000;
  const m = createDeathReport({ send: (ws, id, fn) => { const w = new Writer(); fn(w); sent.push({ id, b: w.bytes() }); }, build,
    now: () => t, place: () => 'Tương Dương', maxHp: () => 1000,
    skill: id => ({ 51011: { name: 'Vi Đà Côn Pháp', icon: 11 }, 53012: { name: 'Ngũ Độc Kỳ Kinh', icon: 12 } })[id],
    effects: r => Object.values(r.combat?.effects || {}), tipOf: id => id === 53010 ? { cat: 1 } : null });
  return { m, sent, at: v => { t = v; } };
}
// The client reader `k`, field for field.
function read(b) {
  let o = 0;
  const u8 = () => b[o++], u16 = () => { const v = b.readUInt16BE(o); o += 2; return v; };
  const u32 = () => { const v = b.readUInt32BE(o); o += 4; return v; }, i32 = () => { const v = b.readInt32BE(o); o += 4; return v; };
  const str = () => { const n = u16(); const s = b.toString('utf8', o, o + n); o += n; return s; };
  const y = { flags: u8(), canh: u8(), giay: u8(), place: str(), time: u32(), maxHP: i32(), people: [], hits: [], srcs: [], buffs: [] };
  for (let n = u8(); n > 0; n--) y.people.push({ kind: u8(), id: u32(), name: str(), party: u8(), level: u16(), f: u8() });
  y.fin = u8(); y.finHow = u8();
  for (let n = u8(); n > 0; n--) y.hits.push({ ago: u32(), who: u8(), how: u8(), skill: i32(), name: str(), icon: i32(), dmg: i32(), f: u8(), hp: i32() });
  for (let n = u8(); n > 0; n--) y.srcs.push([u8(), u32()]);
  Object.assign(y, { restN: u8(), restDmg: u32(), srcCount: u8(), total: u32(), over: u32() });
  for (let n = u8(); n > 0; n--) y.buffs.push({ id: i32(), icon: i32(), name: str(), who: u8(), skill: str(), left: u32(), f: u8() });
  assert.equal(u8(), y.hits.length + y.buffs.length);
  y.caps = [...y.hits, ...y.buffs].map(() => u16());
  assert.equal(o, b.length);
  return y;
}

test('a death reports the hits, the sources, the killer and the control effect', () => {
  const h = harness();
  const victim = { role: { id: 1, combat: { effects: { 53010: { id: 53010, icon: 5, name: 'Điểm Huyệt', status: 1, until: 103000 } } } } };
  const pk = { kind: 1, id: 7, name: 'Người A', party: 1, level: 40, known: { 51011: { level: 9 } } };
  h.at(89000); h.m.took(victim, { kind: 2, id: 900, name: 'Sói', level: 10 }, { dmg: 9, hp: 991 }); // older than 10 s at death
  h.at(95000); h.m.took(victim, { kind: 2, id: 900, name: 'Sói', level: 10 }, { dmg: 100, hp: 600 });
  h.at(98000); h.m.took(victim, pk, { skill: 51011, dmg: 400, hp: 200 });
  h.at(99500); h.m.took(victim, pk, { skill: 51011, dmg: 450, hp: 0 });
  h.at(100000); h.m.report(victim, { id: 7, name: 'Người A' });
  assert.equal(h.sent.length, 1);
  assert.equal(h.sent[0].id, 839);
  const y = read(h.sent[0].b);
  assert.deepEqual([y.flags, y.giay, y.place, y.time, y.maxHP], [7, 10, 'Tương Dương', 100, 1000]);
  assert.deepEqual(y.people.map(p => [p.kind, p.id, p.name, p.level]), [[2, 900, 'Sói', 10], [1, 7, 'Người A', 40]]);
  assert.equal(y.fin, 1);
  assert.deepEqual(y.hits.map(x => [x.ago, x.who, x.skill, x.name, x.dmg, x.hp]),
    [[5000, 0, 0, '', 100, 600], [2000, 1, 51011, 'Vi Đà Côn Pháp', 400, 200], [500, 1, 51011, 'Vi Đà Côn Pháp', 450, 0]]);
  assert.deepEqual(y.srcs, [[0, 100], [1, 850]]);
  assert.deepEqual([y.srcCount, y.total, y.over], [2, 950, 250]);
  assert.deepEqual(y.buffs.map(e => [e.id, e.name, e.left, e.f]), [[53010, 'Điểm Huyệt', 3000, 1]]);
  assert.deepEqual(y.caps, [0, 9, 9, 0]);
  h.sent.length = 0; h.m.report(victim, null);
  assert.deepEqual(read(h.sent[0].b).hits, [], 'the log is cleared after a report');
});

test('a poison death has no killer index from the last hit; mirror sends nothing', () => {
  const h = harness();
  const v = { role: { id: 1 } };
  h.m.took(v, { kind: 1, id: 7, name: 'A' }, { skill: 53012, dmg: 30, hp: 0, how: 1 });
  h.m.report(v, null);
  const y = read(h.sent[0].b);
  assert.deepEqual([y.fin, y.hits[0].how, y.hits[0].who], [0xff, 1, 0]);
  const m = harness(MIRROR);
  m.m.took(v, null, { dmg: 5 }); m.m.report(v, null);
  assert.equal(m.sent.length, 0);
});
