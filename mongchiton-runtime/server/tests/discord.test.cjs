// Discord button (docs/FEATURE-BACKLOG.md E9r) against resolved-data/discord/capture.jsonl.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { Writer } = require('../src/network/codec.cjs');
const createDiscord = require('../src/gameplay/discord.cjs');

const rows = fs.readFileSync(path.join(__dirname, '../../resolved-data/discord/capture.jsonl'), 'utf8')
  .split('\n').filter(Boolean).map(l => JSON.parse(l)).filter(r => r.id);

// The client's reader (main.js event bar): str url, then a dot byte only when bytes remain.
function read(hex) {
  const b = Buffer.from(hex, 'hex'), n = b.readUInt16BE(0);
  return { url: b.subarray(2, 2 + n).toString(), dot: b.length > 2 + n ? b[2 + n] : -1 };
}

function harness(url) {
  const sent = [];
  const send = (ws, id, fn) => { const w = new Writer(); fn(w); sent.push([id, w.bytes().toString('hex')]); };
  return { dc: createDiscord({ send, url }), sent };
}

test('a configured link replays the recorded login push byte for byte', () => {
  const recorded = rows.find(r => r.id === 1193);
  const { url, dot } = read(recorded.hex);
  assert.equal(dot, 0);
  const { dc, sent } = harness(url);
  dc.login({ role: { id: 1 } });
  assert.deepEqual(sent, [[1193, recorded.hex]]);
});

test('with no link set the push carries an empty url, which hides the button', () => {
  const { dc, sent } = harness('');
  dc.login({ role: { id: 1 } });
  assert.deepEqual(read(sent[0][1]), { url: '', dot: 0 });
  dc.login({});
  assert.equal(sent.length, 1);
  assert.equal(dc.handle({}, 1193, Buffer.alloc(0)), false);
});
