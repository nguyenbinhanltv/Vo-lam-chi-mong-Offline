// S616 BuffCd (build c4e0fb041d42, chunk-UZKAJLAG reader `E`): the passive proc cooldowns fill the row under the buff
// bar when a proc fires and at scene entry, live build only.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { Writer } = require('../src/network/codec.cjs');
const { MIRROR, LIVE } = require('../src/build.cjs');
const createBuffCd = require('../src/combat/buff-cd.cjs');
const { SkillRuntime } = require('../src/combat/skill-runtime.cjs');

function harness(build, t = 1000) {
  const sent = [];
  const cd = createBuffCd({ send: (ws, id, fn) => { const w = new Writer(); fn(w); sent.push({ id, b: w.bytes() }); }, build, now: () => t });
  return { cd, sent };
}
// The client reader: u8 n x (i32 id, u32 left, u32 span).
function read(b) {
  const out = []; let o = 1;
  for (let n = b[0]; n > 0; n--, o += 12) out.push([b.readInt32BE(o), b.readUInt32BE(o + 4), b.readUInt32BE(o + 8)]);
  assert.equal(o, b.length);
  return out;
}

test('live: the cooling procs are listed with time left and the full cooldown; finished ones are left out', () => {
  const h = harness(LIVE);
  h.cd.push({ role: { combat: { procs: { 58006: 31000, 58004: 61000, 999: 500 } } } });
  assert.equal(h.sent.length, 1);
  assert.equal(h.sent[0].id, 616);
  assert.deepEqual(read(h.sent[0].b), [[58004, 60000, 60000], [58006, 30000, 60000]]);
  h.sent.length = 0;
  h.cd.push({ role: { combat: { procs: { 58004: 500 } } } });
  h.cd.push({ role: {} });
  assert.equal(h.sent.length, 0, 'an empty row is never sent');
});

test('mirror: nothing is sent', () => {
  const h = harness(MIRROR);
  h.cd.push({ role: { combat: { procs: { 58004: 61000 } } } });
  assert.equal(h.sent.length, 0);
});

test('SkillRuntime reports a fired proc to onProc', () => {
  const fired = [];
  const rt = new SkillRuntime({ effects: { apply: () => {}, has: () => false }, definitions: new Map([[58004, { icon: 1, name: '', desc: '' }], [58006, { icon: 1, name: '', desc: '' }]]),
    now: () => 0, random: () => 0, onProc: (caster, id) => fired.push(id) });
  const caster = { party: 1, combat: {}, known: { 58004: { level: 1 }, 58006: { level: 1 } } };
  rt.onHit(caster, { peer: null }, { party: 2, showOrder: 1 });
  assert.deepEqual(fired, [58004, 58006]);
  assert.deepEqual(caster.combat.procs, { 58004: 60000, 58006: 60000 });
});
