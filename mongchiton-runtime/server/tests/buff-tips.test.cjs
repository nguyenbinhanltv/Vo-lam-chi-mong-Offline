// S617 BuffTip (build c4e0fb041d42, main.js plugin "buff"): harmful effects carry a tip with their category,
// effect and cure; it goes out with the buff text and on a C630 ask, and never on the mirrored build.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { Writer } = require('../src/network/codec.cjs');
const { MIRROR, LIVE } = require('../src/build.cjs');
const { Effects } = require('../src/combat/effects.cjs');
const { buildTips, tipsFor } = require('../src/combat/buff-tips.cjs');

function harness(build) {
  const sent = [], peer = { role: { combat: {} } }, entity = { id: 7, peer };
  const effects = new Effects({ send: (ws, id, fn) => { const w = new Writer(); fn(w); sent.push({ id, b: w.bytes() }); },
    world: { observers: () => [peer] }, tips: tipsFor(build), schedule: () => null, cancel: () => {} });
  return { sent, peer, entity, effects };
}
// The client reader: i32 id, u8 cat, str name, str effect, str cure, str from.
function readTip(b) {
  let o = 0;
  const str = () => { const n = b.readUInt16BE(o); const t = b.toString('utf8', o + 2, o + 2 + n); o += 2 + n; return t; };
  const id = b.readInt32BE(0); o = 4;
  const cat = b[o++];
  const t = { id, cat, name: str(), effect: str(), cure: str(), from: str() };
  assert.equal(o, b.length);
  return t;
}

test('the table covers the harmful effects only, with a category, an effect line and a cure', () => {
  const tips = buildTips();
  assert.equal(tips.get(53010).cat, 1);
  assert.equal(tips.get(58006).cat, 1);
  assert.equal(tips.get(52002).cat, 2);
  assert.match(tips.get(52002).effect, /^Khóa NL/);
  assert.match(tips.get(52003).cure, /Lưỡng Nghi Quyết[\s\S]*Dịch Cân Hoạt Huyết/);
  for (const id of [52008, 58001, 53001]) assert.equal(tips.has(id), false, `buff ${id} gets no tip`);
});

test('live: a debuff sends its text then its tip, and C630 asks get the tip again', () => {
  const h = harness(LIVE);
  h.effects.apply(h.entity, { id: 52002, icon: 1, name: 'Hóa Công Đại Pháp', desc: '', duration: 3000, status: 0 });
  assert.deepEqual(h.sent.map(s => s.id), [613, 617, 611]);
  const t = readTip(h.sent[1].b);
  assert.deepEqual([t.id, t.cat, t.name, t.from], [52002, 2, 'Hóa Công Đại Pháp', '']);
  h.sent.length = 0;
  h.effects.answerAsk(h.peer, Buffer.from([2, 0, 0, 0xcb, 0x22, 0, 0, 0, 1])); // 52002 and an unknown id
  assert.deepEqual(h.sent.map(s => s.id), [617, 613]);
});

test('mirror: no tips at all', () => {
  const h = harness(MIRROR);
  h.effects.apply(h.entity, { id: 52002, icon: 1, name: 'x', desc: '', duration: 3000, status: 0 });
  assert.deepEqual(h.sent.map(s => s.id), [613, 611]);
});
