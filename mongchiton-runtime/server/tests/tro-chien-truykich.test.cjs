// Trợ Chiến Truy kích mode (docs/FEATURE-BACKLOG.md C1d): C50635 TruyKichStart chases the role.pkPursue
// list (LOCAL rules, see tro-chien.cjs). Not recorded on the original (Premium; starting is not free).
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { Writer } = require('../src/network/codec.cjs');
const troChien = require('../src/gameplay/tro-chien.cjs');

const startBody = (priority, windows = []) => { const w = new Writer(); w.u8(priority).u8(windows.length); for (const [a, z] of windows) w.i16(a).i16(z); return w.bytes(); };
const readStatus = b => { const n = b.readUInt16BE(7); return { running: b[0], mode: b[1], state: b[2], text: b.subarray(9, 9 + n).toString() }; };

function harness() {
  const sent = [], warps = [], t = { now: new Date(2026, 11, 6, 9, 0).getTime() };
  const send = (ws, id, fn) => { const w = new Writer(); fn(w); sent.push({ id, body: w.bytes() }); };
  const peers = new Map();
  const mod = troChien({ send, save: () => {}, auto: { handle: () => {}, stop: () => {} }, spotTile: () => null,
    warp: (ws, scene, x, y) => { warps.push([scene, x, y]); Object.assign(ws.role, { scene, x, y }); },
    peer: id => peers.get(id), sceneName: id => `Map ${id}`, now: () => t.now });
  const ws = { ready: true, role: { id: 1, level: 30, scene: 10, x: 5, y: 5, pkPursue: [2, 3] } };
  return { mod, ws, sent, warps, t, peers, last: () => readStatus(sent.filter(s => s.id === 50614).at(-1).body) };
}
const tick = (h, ms) => { h.t.now += ms; h.mod.tick(h.ws); };

test('TruyKichStart waits for an online target, warps next to it, and ends with a report once avenged', () => {
  const h = harness();
  h.mod.handle(h.ws, 50635, startBody(3));
  assert.deepEqual(h.last(), { running: 1, mode: 4, state: 1, text: 'Chuẩn bị khởi hành' });
  tick(h, 1000);
  assert.equal(h.last().text, 'Chờ kẻ thù lên mạng (2 người trong danh sách)');
  h.peers.set(2, { role: { id: 2, name: 'B', level: 40, scene: 20, x: 50, y: 60 } });
  h.peers.set(3, { role: { id: 3, name: 'C', level: 20, scene: 30, x: 7, y: 8 } });
  tick(h, 1000);
  assert.equal(h.last().text, 'Đang truy kích C - Map 30', 'lowest level first');
  assert.deepEqual(h.warps, [[30, 7, 8]]);
  h.peers.get(3).role.x = 15; tick(h, 1000); // still within range: no warp
  h.peers.get(3).role.x = 40; tick(h, 1000); // out of range, but the 10 s cooldown holds
  assert.equal(h.warps.length, 1);
  tick(h, 10000);
  assert.deepEqual(h.warps.at(-1), [30, 40, 8]);
  h.ws.role.pkPursue = [2]; h.ws.role.pkAvenged = 1; // pvp.cjs revengeDone
  tick(h, 1000);
  assert.equal(h.last().text, 'Đang truy kích B - Map 20');
  h.ws.role.pkPursue = []; h.ws.role.pkAvenged = 2;
  h.sent.length = 0; tick(h, 1000);
  assert.equal(h.ws.troChien, null);
  assert.deepEqual(h.sent.map(s => s.id), [50614, 50644]);
  assert.match(readStatus(h.sent[0].body).text, /báo thù xong/);
  const r = h.sent[1].body;
  assert.equal(r[2], 4, 'report mode Truy kích');
  assert.ok(r.includes(Buffer.from('Truy kích')));
});

test('outside the windows it waits; an empty list, a bad body or a dungeon start are refused', () => {
  const h = harness();
  h.mod.handle(h.ws, 50635, startBody(0, [[600, 720]])); // 10:00-12:00, it is 09:00
  h.peers.set(2, { role: { id: 2, name: 'B', scene: 10, x: 6, y: 5 } });
  tick(h, 1000);
  assert.equal(h.last().text, 'Ngoài khung giờ truy kích, đang chờ');
  tick(h, 3600 * 1000);
  assert.equal(h.last().text, 'Đang truy kích B - Map 10');
  assert.equal(h.warps.length, 0, 'already beside the target');
  h.sent.length = 0;
  h.mod.handle(h.ws, 50635, Buffer.from([0, 1, 0]));
  h.mod.handle(h.ws, 50635, startBody(4));
  assert.equal(h.sent.length, 0);
  h.ws.role.pkPursue = [];
  h.mod.handle(h.ws, 50635, startBody(0));
  assert.equal(h.ws.troChien, null);
  assert.equal(h.last().text, 'danh sách truy kích trống.');
});

test('C50625 Save keeps only the known sections and bounded payloads', () => {
  const h = harness();
  h.mod.handle(h.ws, 50625, Buffer.from([0x04, 0x01, 0x00]));
  h.mod.handle(h.ws, 50625, Buffer.from([0x0e, 0x01]));
  h.mod.handle(h.ws, 50625, Buffer.concat([Buffer.from([0x07]), Buffer.alloc(257)]));
  h.mod.handle(h.ws, 50625, Buffer.from([0x0a]));
  assert.deepEqual(h.mod.state(h.ws.role).saved, { 4: '0100' });
});
