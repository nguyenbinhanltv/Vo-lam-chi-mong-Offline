// The bare-number packets of docs/FEATURE-BACKLOG.md C8 that this server serves: C630 BuffAsk -> S613 and
// C1192 -> S1191, against resolved-data/bare-ids/capture.jsonl.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { Writer, validate } = require('../src/network/codec.cjs');
const { Effects } = require('../src/combat/effects.cjs');
const createPlayerHead = require('../src/gameplay/player-head.cjs');

const rows = fs.readFileSync(path.join(__dirname, '../../resolved-data/bare-ids/capture.jsonl'), 'utf8')
  .split('\n').filter(Boolean).map(l => JSON.parse(l)).filter(r => r.id).map(r => ({ ...r, body: Buffer.from(r.hex, 'hex') }));

function texts(body) { // S613: u8 n x (i32 id, i32 icon, str name, str desc)
  const out = []; let o = 1;
  const str = () => { const n = body.readUInt16BE(o); const v = body.toString('utf8', o + 2, o + 2 + n); o += 2 + n; return v; };
  for (let k = 0; k < body[0]; k++) { const id = body.readInt32BE(o), icon = body.readInt32BE(o + 4); o += 8; out.push({ id, icon, name: str(), desc: str() }); }
  return out;
}

test('every recorded buff ask gets the recorded answer once the texts are known', () => {
  const asks = rows.filter(r => r.dir === 'C' && r.id === 630);
  assert.equal(asks.length, 3);
  for (const ask of asks) {
    validate(630, ask.body);
    const answer = rows.find(r => r.dir === 'S' && r.id === 613 && r.t >= ask.t);
    const sent = [];
    const fx = new Effects({ send: (ws, id, fn) => { const w = new Writer(); fn(w); sent.push({ id, body: w.bytes() }); }, world: {} });
    for (const t of texts(answer.body)) fx.texts.set(t.id, t);
    assert.equal(fx.answerAsk({}, ask.body), true);
    assert.equal(sent[0].id, 613);
    assert.equal(sent[0].body.toString('hex'), answer.body.toString('hex'));
  }
});

test('unknown buffs are left out; a malformed ask closes the socket', () => {
  const sent = [];
  const fx = new Effects({ send: (ws, id, fn) => { const w = new Writer(); fn(w); sent.push(w.bytes()); }, world: {} });
  fx.text({}, { id: 7, icon: 1, name: 'A', desc: 'B' });
  sent.length = 0;
  fx.answerAsk({}, Buffer.from('02000000070000000800', 'hex').subarray(0, 9));
  assert.equal(texts(sent[0]).map(t => t.id).join(), '7');
  fx.answerAsk({}, Buffer.from('0100000009', 'hex'));
  assert.equal(sent.length, 1, 'nothing for an unknown id');
  assert.throws(() => validate(630, Buffer.from('0200000007', 'hex')));
});

test('the head push at login matches the recording; asks answer for known roles', () => {
  const theirs = rows.find(r => r.id === 1191).body;
  const sent = [];
  const roles = [{ id: theirs.readUInt32BE(0), head: theirs[4] }, { id: 9, head: 3 }];
  const ph = createPlayerHead({ send: (ws, id, fn) => { const w = new Writer(); fn(w); sent.push({ id, hex: w.bytes().toString('hex') }); },
    findRole: id => roles.find(r => r.id === id) });
  ph.login({ role: roles[0] });
  assert.deepEqual(sent[0], { id: 1191, hex: theirs.toString('hex') });
  ph.handle({ role: roles[0] }, 1192, Buffer.from('00000009', 'hex'));
  ph.handle({ role: roles[0] }, 1192, Buffer.from('00000063', 'hex'));
  assert.deepEqual(sent.slice(1), [{ id: 1191, hex: '0000000903' }]);
});
