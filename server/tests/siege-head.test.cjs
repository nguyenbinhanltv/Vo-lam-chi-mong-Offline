// Công Thành head and tax (docs/FEATURE-BACKLOG.md C6) against resolved-data/siege-head/capture.jsonl.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { Writer } = require('../src/network/codec.cjs');
const createSiegeHead = require('../src/gameplay/siege-head.cjs');

const rows = fs.readFileSync(path.join(__dirname, '../../resolved-data/siege-head/capture.jsonl'), 'utf8')
  .split('\n').filter(Boolean).map(l => JSON.parse(l)).filter(r => r.id);

function harness(opts = {}) {
  const sent = [];
  const send = (ws, id, fn) => { const w = new Writer(); fn(w); sent.push({ ws, id, hex: w.bytes().toString('hex') }); };
  return { sent, siege: createSiegeHead({ send, ...opts }) };
}

test('login sends the recorded tax then the head, in the recorded order and layout', () => {
  const recorded = rows.filter(r => r.t === rows[0].t);
  const theirs = recorded.find(r => r.id === 1615).hex;
  // The recording's holder: guild 0x00c65e62, lord 0x00c6c1b2, an 8-byte name (blanked to "x").
  const { sent, siege } = harness({ holder: () => ({ guildId: 0xc65e62, lordId: 0xc6c1b2, guildName: 'xxxxxxxx' }) });
  siege.login({});
  assert.deepEqual(sent.map(p => [p.id, p.hex]), recorded.map(r => [r.id, r.hex]));
  assert.equal(sent[1].hex, theirs);
});

test('no holder locally; setHolder pushes the change to everyone online', () => {
  const a = { ready: true, role: {} }, b = { ready: false, role: {} };
  const { sent, siege } = harness({ clients: new Set([a, b]) });
  siege.login(a);
  assert.equal(sent[1].hex, '000000000000000000' + '00');
  siege.setHolder({ guildId: 7, lordId: 9, guildName: 'Bang' });
  assert.equal(sent.length, 3);
  assert.equal(sent[2].ws, a);
  assert.equal(sent[2].hex, '0000000700000009000442616e67');
  siege.setHolder(null);
  assert.deepEqual(siege.current(), { guildId: 0, lordId: 0, guildName: '' });
});
