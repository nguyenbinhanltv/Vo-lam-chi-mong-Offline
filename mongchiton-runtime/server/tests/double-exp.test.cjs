const { test } = require('node:test'), assert = require('node:assert/strict');
const createDoubleExp = require('../src/gameplay/double-exp.cjs'), { Writer } = require('../src/network/codec.cjs');
const { phaseAt } = createDoubleExp;
const config = { multiplier: 2, announceBeforeMinutes: 60, windows: [{ from: 12, to: 13 }, { from: 20, to: 22 }] };
const at = (h, m = 0, s = 0) => new Date(2026, 11, 6, h, m, s).getTime();
function setup(clock) {
  const sent = [], ws = { ready: true, role: { id: 1 } };
  const x2 = createDoubleExp({ send: (peer, id, fn) => { const w = new Writer(); fn(w); sent.push({ id, b: w.bytes() }); }, now: () => clock.t, config });
  return { sent, ws, x2 };
}

test('the schedule file is a LOCAL rule', () => {
  const file = require('../data/double-exp.json');
  assert.match(file.source, /^LOCAL/);
  assert.ok(file.multiplier >= 1 && file.windows.every(w => w.from < w.to && w.to <= 24));
});

test('phaseAt reports running, upcoming and idle like the client notice expects', () => {
  assert.deepEqual(phaseAt(at(20, 30), config), { state: 1, secs: 5400, from: 20, to: 22 });
  assert.deepEqual(phaseAt(at(19, 15), config), { state: 2, secs: 2700, from: 20, to: 22 });
  assert.deepEqual(phaseAt(at(11, 59, 50), config), { state: 2, secs: 10, from: 12, to: 13 });
  assert.deepEqual(phaseAt(at(13), config), { state: 0, secs: 0, from: 0, to: 0 }, 'to is exclusive');
  assert.equal(phaseAt(at(8), config).state, 0);
});

test('login pushes S974, a window opening pushes the S972 banner, and the multiplier follows', () => {
  const clock = { t: at(19, 30) }, { sent, ws, x2 } = setup(clock);
  x2.login(ws);
  let b = sent.at(-1).b;
  assert.equal(sent.at(-1).id, 974);
  assert.deepEqual([b[0], b.readInt32BE(1), b[5], b[6], b.length], [2, 1800, 20, 22, 7]);
  assert.equal(x2.multiplier(), 1);
  x2.tick(ws); assert.equal(sent.length, 1, 'same phase, nothing new');
  clock.t = at(20, 0, 1); x2.tick(ws);
  assert.deepEqual(sent.slice(1).map(p => p.id), [974, 972]);
  b = sent.at(-1).b;
  assert.equal(b[0], 0, 'display-only banner kind');
  assert.equal(b.toString('utf8', 3), 'Giờ nhân đôi kinh nghiệm 20:00 - 22:00');
  assert.equal(x2.multiplier(), 2);
  clock.t = at(22, 0, 1); x2.tick(ws);
  assert.equal(sent.at(-1).id, 974); assert.equal(sent.at(-1).b[0], 0);
  assert.equal(x2.multiplier(), 1);
});

test('logging in during a window shows the notice but not the opening banner', () => {
  const { sent, ws, x2 } = setup({ t: at(12, 10) });
  x2.login(ws); x2.tick(ws);
  assert.deepEqual(sent.map(p => p.id), [974]);
  assert.equal(sent[0].b[0], 1);
});
