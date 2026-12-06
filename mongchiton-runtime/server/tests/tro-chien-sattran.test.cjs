// Trợ Chiến Sát Trận start (docs/FEATURE-BACKLOG.md C1d): C50657 SatTranStart runs the server auto against
// players picked by the Thế, the priority and the sat-tran.cjs names (LOCAL rules, see tro-chien.cjs).
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { Writer } = require('../src/network/codec.cjs');
const troChien = require('../src/gameplay/tro-chien.cjs');

const startBody = (flags, radius, leader = '') => { const w = new Writer(); w.i32(flags).i16(radius).str(leader); return w.bytes(); };
const readStatus = b => { const n = b.readUInt16BE(7); return { running: b[0], mode: b[1], state: b[2], text: b.subarray(9, 9 + n).toString() }; };
const foe = (id, name, x, y, hp, maxHp = 100) => ({ id, x, y, hp, maxHp, player: { role: { id, name } } });

function harness(roleId = 1) {
  const sent = [], modes = [], t = { now: 1e6 };
  let foes = [];
  const send = (ws, id, fn) => { const w = new Writer(); fn(w); sent.push({ id, body: w.bytes() }); };
  const auto = { handle: ws => { ws.auto = { x: ws.role.x, y: ws.role.y }; }, stop: ws => { ws.auto = null; } };
  const peers = new Map();
  const mod = troChien({ send, save: () => {}, auto, warp: () => {}, spotTile: () => null, now: () => t.now,
    pvp: { candidates: () => foes, setMode: (ws, m) => { ws.role.pkMode = m; modes.push(m); } },
    peer: id => peers.get(id), peerByName: n => [...peers.values()].find(p => p.role.name === n) });
  const ws = { ready: true, role: { id: roleId, name: 'Me', level: 40, scene: 10, x: 10, y: 10, pkMode: 1, satTran: { names: [], kills: 4 } } };
  return { mod, ws, sent, modes, t, peers, setFoes: f => { foes = f; }, last: () => readStatus(sent.filter(s => s.id === 50614).at(-1).body) };
}

test('Trấn Thủ picks by priority and names inside the radius, sets PK Toàn and gives the old mode back', () => {
  const h = harness();
  h.mod.handle(h.ws, 50657, startBody(2 | (2 << 2), 8)); // Trấn Thủ, Kết liễu, radius 8
  assert.deepEqual(h.last(), { running: 1, mode: 12, state: 14, text: 'Trấn Thủ: đang canh giữ' });
  assert.equal(h.ws.auto.pvp, true);
  assert.deepEqual(h.modes, [3]);
  const A = foe(2, 'A', 12, 10, 50), B = foe(3, 'B', 15, 10, 20), C = foe(4, 'C', 30, 10, 1), D = foe(5, 'D', 11, 10, 5);
  h.setFoes([A, B, C, D]);
  h.ws.role.satTran.names = [{ id: 5, type: 0 }]; // D: BỎ QUA
  assert.deepEqual(h.mod.pvpTarget(h.ws), [B], 'least HP; C is outside the radius, D is skipped');
  h.ws.role.satTran.names.push({ id: 2, type: 1 }); // A: ƯU TIÊN
  assert.deepEqual(h.mod.pvpTarget(h.ws), [A]);
  h.t.now += 1000; h.mod.tick(h.ws);
  assert.equal(h.last().text, 'Trấn Thủ: đang giao chiến với A');
  h.ws.role.satTran.kills = 6; // pvp.cjs -> sat-tran.cjs counted two kills
  h.sent.length = 0;
  h.mod.handle(h.ws, 50615, Buffer.alloc(0));
  assert.equal(h.ws.auto, null);
  assert.deepEqual(h.modes, [3, 1]);
  const r = h.sent.find(s => s.id === 50644).body;
  assert.equal(r[2], 12);
  assert.ok(r.includes(Buffer.from('Sát Trận')));
});

test('Hộ Thân answers only who hit the role, then walks back to its spot', () => {
  const h = harness();
  h.mod.handle(h.ws, 50657, startBody(0, 10));
  const B = foe(3, 'B', 14, 10, 80);
  h.setFoes([B]);
  assert.deepEqual(h.mod.pvpTarget(h.ws), []);
  h.mod.hurt(h.ws, 3);
  assert.deepEqual(h.mod.pvpTarget(h.ws), [B]);
  h.t.now += 31000; // the hit is forgotten
  assert.deepEqual(h.mod.pvpTarget(h.ws), []);
  h.ws.role.x = 20; h.sent.length = 0;
  h.mod.tick(h.ws);
  assert.equal(h.sent.find(s => s.id === 1135).body.toString('hex'), '000a000a');
});

test('Hộ Giá follows a leader who is online; Lùng Sát is refused (no zone here); bad bodies are ignored', () => {
  const h = harness();
  h.mod.handle(h.ws, 50657, startBody(3, 10));
  assert.deepEqual(h.last(), { running: 0, mode: 0, state: 0, text: 'Lùng Sát chỉ ở kênh 2, Cổ Mộ Mật Thất, Tàng Long Đàm, lúc Đoạt cờ.' });
  h.mod.handle(h.ws, 50657, startBody(1, 10, 'Lead'));
  assert.equal(h.last().text, 'chủ soái không trực tuyến.');
  const lead = { ready: true, role: { id: 9, name: 'Lead', scene: 10, x: 40, y: 40 }, auto: { target: 7 } };
  h.peers.set(9, lead);
  h.mod.handle(h.ws, 50657, startBody(1, 6, 'Lead'));
  const near = foe(7, 'E', 42, 40, 90), far = foe(8, 'F', 11, 10, 90);
  h.setFoes([near, far]);
  h.mod.hurt(lead, 8);
  assert.deepEqual(h.mod.pvpTarget(h.ws), [near], "the leader's target, near the leader");
  h.t.now += 1000; h.mod.tick(h.ws);
  assert.deepEqual([h.ws.auto.x, h.ws.auto.y], [40, 40]);
  const n = h.sent.length;
  h.mod.handle(h.ws, 50657, Buffer.from([0, 0, 0, 2, 0, 5]));
  assert.equal(h.sent.length, n);
});
