// S2091 MountFightGo (docs/FEATURE-BACKLOG.md C9) against resolved-data/mount-fight/capture.jsonl.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { Writer } = require('../src/network/codec.cjs');
const createMountCombat = require('../src/gameplay/mount-combat.cjs');

const rows = fs.readFileSync(path.join(__dirname, '../../resolved-data/mount-fight/capture.jsonl'), 'utf8')
  .split('\n').filter(Boolean).map(l => JSON.parse(l)).filter(r => r.id);
const gos = rows.filter(r => r.id === 2091);

function harness(monsters) {
  const t = { now: 0 }, sent = [];
  const send = (peer, id, fn) => { const w = new Writer(); fn(w); sent.push({ peer, id, hex: w.bytes().toString('hex') }); };
  const mc = createMountCombat({ send, world: { observers: () => ['me', 'other'] }, targets: () => monsters, now: () => t.now });
  return { mc, sent, t };
}
const fields = hex => { const b = Buffer.from(hex, 'hex'); return { owner: b.readUInt32BE(0), target: b.readUInt32BE(4), x: b.readInt16BE(8), y: b.readInt16BE(10), speed: b.readUInt16BE(12) }; };

test('a Go to the owner\'s target is the recorded packet, to every observer', () => {
  const engaged = gos.filter(r => fields(r.hex).target);
  assert.ok(engaged.length > 20);
  for (const r of engaged) {
    const f = fields(r.hex), mob = { id: f.target, x: f.x, y: f.y, hp: 10 };
    const { mc, sent } = harness([mob]);
    mc.go({ role: { id: f.owner }, entity: {} }, { id: 1 }, mob);
    assert.deepEqual(sent.map(p => [p.peer, p.id, p.hex]), [['me', 2091, r.hex], ['other', 2091, r.hex]]);
  }
});

test('the same target is not repeated within 2 s; a new one goes at once; release follows death after 3 s', () => {
  const a = { id: 0x40002c2e, x: 121, y: 27, hp: 10 }, b = { id: 0x40002c2a, x: 123, y: 27, hp: 10 };
  const { mc, sent, t } = harness([a, b]);
  const ws = { role: { id: 0x00c6d1fd, x: 119, y: 24 }, entity: {} };
  mc.go(ws, { id: 1 }, a); t.now = 500; mc.go(ws, { id: 1 }, a);
  assert.equal(sent.length, 2);
  mc.go(ws, { id: 1 }, b);
  assert.equal(sent.length, 4);
  t.now = 2600; mc.go(ws, { id: 1 }, b);
  assert.equal(sent.length, 6);
  mc.release(ws); assert.equal(sent.length, 6, 'target alive');
  b.hp = 0; t.now = 3000; mc.release(ws); assert.equal(sent.length, 6, 'too soon');
  t.now = 5700; mc.release(ws);
  const back = sent.at(-1).hex;
  assert.deepEqual(fields(back), { owner: 0x00c6d1fd, target: 0, x: 119, y: 24, speed: 0 });
  assert.ok(gos.some(r => r.hex.slice(8, 16) === '00000000' && r.hex.endsWith('0000')), 'recorded Go 0 has speed 0');
  mc.release(ws); assert.equal(sent.length, 8, 'only once');
});
