// Trợ Chiến Alert (docs/FEATURE-BACKLOG.md C1d): S50692 toasts fired by pvp.cjs, read with the client's
// reader (chunk-5CCUKVRP fe). Not recorded on the original (needs another player to attack).
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { Writer } = require('../src/network/codec.cjs');
const createPvp = require('../src/gameplay/pvp.cjs');
const troChien = require('../src/gameplay/tro-chien.cjs');
const createAnOan = require('../src/gameplay/an-oan.cjs');

function readAlert(b) {
  let o = 0;
  const str = () => { const n = b.readUInt16BE(o); o += 2 + n; return b.subarray(o - n, o).toString(); };
  const a = { type: b[o++], id: (o += 4, b.readInt32BE(o - 4)), name: str(), map: str(), count: (o += 4, b.readInt32BE(o - 4)) };
  assert.equal(o, b.length);
  return a;
}

function setup() {
  const sent = [], t = { now: 0 };
  const send = (to, id, fn) => { const w = new Writer(); fn(w); sent.push({ to: to.role.id, id, b: w.bytes() }); };
  const tc = troChien({ send, save: () => {}, auto: {}, warp: () => {}, spotTile: () => null, sceneName: id => (id === 20003 ? 'Bãi PK' : '') });
  const peer = (id, name) => {
    const ws = { ready: true, role: { id, name, level: 40, scene: 20003, x: 10, y: 10, combat: { hp: 1000 } } };
    ws.entity = { id, scene: 20003, x: 10, y: 10, peer: ws };
    return ws;
  };
  const a = peer(1, 'A'), b = peer(2, 'B');
  const clients = new Set([a, b]);
  // pvp -> an-oan.cjs (book, flags; Trợ Chiến counted as running here) -> tro-chien.cjs S50692.
  const ao = createAnOan({ send, save: () => {}, roles: () => [a.role, b.role], running: () => true, toast: (...x) => tc.alert(...x) });
  const pvp = createPvp({ send, clients, roles: () => [a.role, b.role], save: () => {}, notice: () => {}, now: () => t.now,
    scenes: new Map([[20003, { id: 20003, permitPvp: true }]]), world: { observers: () => [...clients] },
    hp: r => r.combat.hp, maxHp: () => 1000, def: () => 0, died: ws => { ws.role.combat.hp = 0; }, refresh: () => {},
    alert: (...x) => ao.event(...x) });
  const alerts = to => sent.filter(s => s.id === 50692 && s.to === to).map(s => readAlert(s.b));
  return { pvp, a, b, t, alerts };
}

test('a PK hit toasts the victim once per 20 s; a kill counts per killer; a revenge toasts the avenger', () => {
  const { pvp, a, b, t, alerts } = setup();
  pvp.hit(a, b, 100, 0);
  pvp.hit(a, b, 100, 0);
  assert.deepEqual(alerts(2), [{ type: 1, id: 1, name: 'A', map: 'Bãi PK', count: 0 }]);
  t.now = 20000; pvp.hit(a, b, 100, 0);
  assert.equal(alerts(2).length, 2);
  pvp.hit(a, b, 5000, 0); // the kill
  assert.deepEqual(alerts(2).at(-1), { type: 2, id: 1, name: 'A', map: 'Bãi PK', count: 1 });
  b.role.combat.hp = 1000; pvp.hit(a, b, 5000, 0);
  assert.equal(alerts(2).at(-1).count, 2);
  assert.equal(alerts(1).length, 0);
  // B pursues A (Truy kích) and kills him: the revenge toast goes to B, A gets the death toast.
  b.role.pkPursue = [1];
  pvp.hit(b, a, 5000, 0);
  assert.deepEqual(alerts(2).at(-1), { type: 3, id: 1, name: 'A', map: 'Bãi PK', count: 1 });
  assert.deepEqual(alerts(1), [{ type: 2, id: 2, name: 'B', map: 'Bãi PK', count: 1 }]);
});
