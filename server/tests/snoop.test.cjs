// Thám thính (docs/FEATURE-BACKLOG.md E9) with the client's S809 reader (main.js J4). Not recorded.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { Writer, validate } = require('../src/network/codec.cjs');
const createSnoop = require('../src/gameplay/snoop.cjs');

function read(b) {
  const id = b.readUInt32BE(0), ok = b[4] === 1; let o = 5;
  const str = () => { const n = b.readUInt16BE(o); const s = b.toString('utf8', o + 2, o + 2 + n); o += 2 + n; return s; };
  if (!ok) return { id, ok, reason: str(), rest: b.length - o };
  const lv = b.readUInt16BE(o); o += 2; const map = str(); const x = b.readUInt16BE(o), y = b.readUInt16BE(o + 2); o += 4;
  return { id, ok, lv, map, x, y, rest: b.length - o };
}

function harness() {
  const sent = [], foe = { id: 7, level: 40, scene: 3, x: 120, y: 88 }, idle = { id: 8, level: 9, scene: 3, x: 1, y: 1 };
  const peers = new Set([7]);
  const snoop = createSnoop({ send: (ws, id, fn) => { const w = new Writer(); fn(w); sent.push([id, w.bytes()]); },
    findRole: id => [foe, idle].find(r => r.id === id), online: id => peers.has(id) ? { role: foe } : null,
    sceneName: id => (id === 3 ? 'Tương Dương' : '') });
  const ws = { role: { id: 1, pkEnemies: { 7: 2, 8: 1, 9: 1 } } };
  const ask = n => { const b = new Writer().u32(n).bytes(); validate(808, b); snoop.handle(ws, 808, b); return read(sent.at(-1)[1]); };
  return { snoop, sent, ws, ask, peers };
}

test('an online enemy answers with level, map and coordinates', () => {
  const { ask, sent } = harness();
  assert.deepEqual(ask(7), { id: 7, ok: true, lv: 40, map: 'Tương Dương', x: 120, y: 88, rest: 0 });
  assert.equal(sent[0][0], 809);
});

test('offline, unknown and non-enemy targets get the reason; bad sizes are refused', () => {
  const { ask, snoop, ws } = harness();
  assert.match(ask(8).reason, /không trực tuyến/);
  assert.match(ask(9).reason, /Không tìm thấy/);
  assert.match(ask(5).reason, /kẻ thù/);
  assert.equal(snoop.handle(ws, 809, Buffer.alloc(4)), false);
  assert.throws(() => validate(808, Buffer.alloc(3)));
});
