// Sổ Ân Oán (docs/FEATURE-BACKLOG.md C1d): S50690 read with the client's reader (chunk-5CCUKVRP de), the
// recorded empty book byte for byte, and the book filled by pvp.cjs kills.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { Writer, validate } = require('../src/network/codec.cjs');
const createAnOan = require('../src/gameplay/an-oan.cjs');
const createPvp = require('../src/gameplay/pvp.cjs');

const recorded = fs.readFileSync(path.join(__dirname, '../../resolved-data/tro-chien/panels.jsonl'), 'utf8')
  .split('\n').filter(Boolean).map(l => JSON.parse(l)).find(r => r.id === 50690).hex;

function readInfo(b) {
  let o = 0;
  const str = () => { const n = b.readUInt16BE(o); o += 2 + n; return b.subarray(o - n, o).toString(); };
  const i32 = () => { o += 4; return b.readInt32BE(o - 4); };
  const out = { enabled: b[o++], flags: i32(), max: b[o++], entries: [] };
  for (let n = b[o++]; n > 0; n--) out.entries.push({ id: i32(), name: str(), killed: i32(), revenge: i32(), last: str(), map: str(),
    online: b[o++], level: (o += 2, b.readInt16BE(o - 2)), pursued: b[o++] });
  assert.equal(o, b.length);
  return out;
}

function setup() {
  const sent = [], t = { now: new Date(2026, 11, 6, 9, 5).getTime() };
  const send = (to, id, fn) => { const w = new Writer(); fn(w); sent.push({ to: to.role.id, id, b: w.bytes() }); };
  const peer = (id, name) => {
    const ws = { ready: true, role: { id, name, level: 30 + id, scene: 20003, x: 10, y: 10, combat: { hp: 1000 } } };
    ws.entity = { id, scene: 20003, x: 10, y: 10, peer: ws };
    return ws;
  };
  const a = peer(1, 'A'), b = peer(2, 'B');
  const clients = new Set([a, b]);
  const roles = () => [a.role, b.role];
  const toasts = [];
  let pvp;
  const ao = createAnOan({ send, save: () => {}, roles, online: id => [...clients].find(p => p.role.id === id), now: () => t.now,
    sceneName: id => (id === 20003 ? 'Bãi PK' : ''), pursue: (ws, id) => pvp.avenge(ws, id), running: ws => !!ws.troChien,
    toast: (ws, type, other, count) => toasts.push([ws.role.id, type, other.id, count]) });
  pvp = createPvp({ send, clients, roles, save: () => {}, notice: () => {}, now: () => t.now,
    scenes: new Map([[20003, { id: 20003, permitPvp: true }]]), world: { observers: () => [...clients] },
    hp: r => r.combat.hp, maxHp: () => 1000, def: () => 0, died: ws => { ws.role.combat.hp = 0; }, refresh: () => {},
    alert: (...x) => ao.event(...x) });
  const info = ws => { sent.length = 0; ao.handle(ws, 50689, Buffer.alloc(0)); return readInfo(sent.find(s => s.id === 50690).b); };
  return { ao, pvp, a, b, t, sent, toasts, info };
}

test('an empty book matches the recording; the client-saved flags come back with the saved bit', () => {
  const { ao, a, sent, info } = setup();
  validate(50689, Buffer.alloc(0));
  ao.handle(a, 50689, Buffer.alloc(0));
  assert.equal(sent[0].b.toString('hex'), recorded);
  a.role.troChien = { saved: { 10: '00000005' } };
  assert.equal(info(a).flags, 0x40000005);
});

test('kills fill the book; Truy kích, removal and clearing; revenge counts; the attack toast needs the flag and Trợ Chiến', () => {
  const { ao, pvp, a, b, t, toasts, info } = setup();
  pvp.hit(a, b, 100, 0);
  assert.deepEqual(toasts, [], 'B is not running Trợ Chiến');
  b.troChien = { state: 14 };
  t.now += 20000; pvp.hit(a, b, 100, 0);
  assert.deepEqual(toasts, [[2, 1, 1, 0]]);
  pvp.hit(a, b, 5000, 0);
  b.role.combat.hp = 1000; t.now += 60000; pvp.hit(a, b, 5000, 0);
  assert.deepEqual(toasts.slice(1), [[2, 2, 1, 1], [2, 2, 1, 2]]);
  let book = info(b);
  assert.deepEqual(book.entries, [{ id: 1, name: 'A', killed: 2, revenge: 0, last: '09:06 06/12', map: 'Bãi PK', online: 1, level: 31, pursued: 0 }]);
  const act = (n, id) => { const x = Buffer.alloc(5); x[0] = n; x.writeInt32BE(id, 1); validate(50691, x); return x; };
  ao.handle(b, 50691, act(1, 1));
  assert.equal(info(b).entries[0].pursued, 1);
  b.role.combat.hp = 1000; a.role.combat.hp = 1000;
  pvp.hit(b, a, 5000, 0); // the revenge
  assert.deepEqual(toasts.at(-1), [2, 3, 1, 1]);
  book = info(b);
  assert.deepEqual([book.entries[0].revenge, book.entries[0].pursued], [1, 0]);
  assert.equal(info(a).entries[0].id, 2, 'A now has B in his book');
  ao.handle(b, 50691, act(2, 1));
  assert.deepEqual(info(b).entries, []);
  ao.handle(a, 50691, act(3, 0));
  assert.deepEqual(info(a).entries, []);
  // With "tự đưa vào Truy kích" (4) the killer is pursued at once.
  b.role.troChien = { saved: { 10: '0000000c' } };
  a.role.combat.hp = 1000; b.role.combat.hp = 1000; pvp.hit(a, b, 5000, 0);
  assert.deepEqual(b.role.pkPursue, [1]);
});
