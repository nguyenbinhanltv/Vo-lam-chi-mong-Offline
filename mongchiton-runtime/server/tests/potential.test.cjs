// "Nguồn tiềm năng" S1216 (build c4e0fb041d42, chunk-JJMMCCKY 'Potential' 0x4c0).
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { Writer } = require('../src/network/codec.cjs');
const { MIRROR, LIVE } = require('../src/build.cjs');
const createPotential = require('../src/gameplay/potential.cjs');

function harness(build = LIVE, shoujiCap) {
  const sent = [];
  const m = createPotential({ send: (ws, id, fn) => { const w = new Writer(); fn(w); sent.push({ id, b: w.bytes() }); }, build,
    ...(shoujiCap === undefined ? {} : { shoujiCap }) });
  return { m, sent };
}
// The client's reader E: u8 present, then d(k, true) up to `old`; it returns as soon as the body ends.
function read(b) {
  let o = 0;
  const u8 = () => b[o++], i32 = () => { const v = b.readInt32BE(o); o += 4; return v; };
  if (u8() === 0) return null;
  const sources = [], items = [];
  for (let n = u8(); n > 0; n--) sources.push({ points: i32(), cap: i32() });
  for (let n = u8(); n > 0; n--) items.push([i32(), i32(), i32(), i32(), i32(), i32(), i32(), i32(), i32()]);
  const old = i32();
  assert.equal(o, b.length, 'nothing after old: the reader stops there and leaves hidden / sets / vpMon empty');
  return { sources, items, old };
}

test('S1216 carries the level and antique-set points in the CAP and DC sources', () => {
  const h = harness(LIVE, 400);
  h.m.push({ role: { level: 50, shoujiPoints: 20 } });
  assert.equal(h.sent.length, 1);
  assert.equal(h.sent[0].id, 1216);
  const pot = read(h.sent[0].b);
  assert.equal(pot.sources.length, 9);
  assert.deepEqual(pot.sources[6], { points: 255, cap: 1005 }, 'CAP: 10 + 5 per level, capped at level 200');
  assert.deepEqual(pot.sources[5], { points: 20, cap: 400 }, 'DC: shoujiPoints against every set reward');
  assert.ok(pot.sources.every((s, i) => i === 5 || i === 6 || (s.points === 0 && s.cap === 0)));
  assert.deepEqual(pot.items, []);
  assert.equal(pot.old, 0);
});

test('the DC cap defaults to the 40 antique sets and never sits below the points held', () => {
  const h = harness();
  assert.ok(h.m.sources({ level: 1 })[5][1] >= 400, 'at least 10 points for each of the 40 sets');
  assert.deepEqual(h.m.sources({ level: 1, shoujiPoints: 99999 })[5], [99999, 99999]);
  assert.deepEqual(h.m.sources({ level: 1 })[6][0], 10);
});

test('dormant on the mirrored build', () => {
  const h = harness(MIRROR);
  h.m.push({ role: { level: 10 } });
  h.m.login({ role: { level: 10 } });
  assert.equal(h.sent.length, 0);
});

// S1513 (look plugin, chunk-XP72R2DQ): u32 role id, then d(k, false) with no present byte.
test('S1513 shows another player\'s sources after the look, live build only', () => {
  const h = harness(LIVE, 400);
  h.m.lookAt({}, { id: 100002, level: 30, shoujiPoints: 20 });
  assert.equal(h.sent.length, 1);
  assert.equal(h.sent[0].id, 1513);
  const b = h.sent[0].b;
  assert.equal(b.readUInt32BE(0), 100002);
  const pot = read(Buffer.concat([Buffer.from([1]), b.subarray(4)]));
  assert.deepEqual(pot.sources[6], { points: 155, cap: 1005 });
  assert.deepEqual(pot.sources[5], { points: 20, cap: 400 });
  assert.deepEqual([pot.items, pot.old], [[], 0]);
  const m = harness(MIRROR);
  m.m.lookAt({}, { id: 1, level: 1 });
  assert.equal(m.sent.length, 0);
});
