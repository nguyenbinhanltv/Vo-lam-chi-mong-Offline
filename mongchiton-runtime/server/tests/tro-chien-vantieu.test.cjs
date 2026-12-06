// Trợ Chiến Vận tiêu (docs/FEATURE-BACKLOG.md C1d): C50623 VanTieuStart takes a cart at Hàn Nã Sơn and hands
// it in at the end NPC through the real van-tieu.cjs (LOCAL rules, see tro-chien.cjs). Not recorded (Premium).
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { Writer } = require('../src/network/codec.cjs');
const troChien = require('../src/gameplay/tro-chien.cjs');
const createVanTieu = require('../src/gameplay/van-tieu.cjs');

const startBody = (cart, dest, item) => { const w = new Writer(); w.i32(cart).i32(dest).i32(item); return w.bytes(); };
const readStatus = b => { const n = b.readUInt16BE(7); return { running: b[0], mode: b[1], state: b[2], text: b.subarray(9, 9 + n).toString() }; };
const scenes = new Map([[20002, { name: 'Tương Dương' }], [20005, { name: 'Tuyệt Tình Cốc' }], [20013, { name: 'Chung Nam Sơn 1' }], [20015, { name: 'Hoa Sơn' }]]);

function harness({ guild = true, level = 45 } = {}) {
  const sent = [], warps = [], granted = [], t = { now: new Date(2026, 11, 6, 9, 0).getTime() };
  const send = (ws, id, fn) => { const w = new Writer(); fn(w); sent.push({ id, body: w.bytes() }); };
  const vt = createVanTieu({ send, save: () => {}, scenes, now: () => t.now, inGuild: () => guild, member: () => null,
    notice: (ws, s) => sent.push({ id: 112, body: Buffer.from(s) }), item: id => ({ name: `L${id}` }),
    reward: (r, exp, c) => { r.copper += c; return 0; }, grant: (r, id, n) => { granted.push([id, n]); return true; } });
  const mod = troChien({ send, save: () => {}, auto: { handle: () => {}, stop: () => {} }, spotTile: () => null, now: () => t.now,
    escort: vt.escort, sceneName: id => scenes.get(id)?.name || '',
    warp: (ws, scene, x, y) => { warps.push([scene, x, y]); Object.assign(ws.role, { scene, x, y }); } });
  const ws = { ready: true, role: { id: 1, level, copper: 100000, scene: 20001, x: 5, y: 5 } };
  const step = ms => { t.now += ms; mod.tick(ws); vt.tick(ws); };
  return { mod, vt, ws, sent, warps, granted, t, step, statuses: () => sent.filter(s => s.id === 50614).map(s => readStatus(s.body)) };
}

test('Vận tiêu goes to Hàn Nã Sơn, takes the cart, is sent to the end NPC, hands it in and reports', () => {
  const h = harness();
  h.mod.handle(h.ws, 50623, startBody(2, 20015, 2033));
  assert.deepEqual(h.statuses().at(-1), { running: 1, mode: 3, state: 1, text: 'Chuẩn bị khởi hành' });
  h.step(1000);
  assert.deepEqual(h.warps, [[20002, 139, 77]]);
  assert.equal(h.statuses().at(-1).text, 'Đang tới Tiêu Cục gặp Hàn Nã Sơn');
  h.step(3000); // accepted, sent on (one warp every 3 s)
  assert.equal(h.ws.role.copper, 50000, 'deposit paid');
  assert.deepEqual(h.warps.at(-1), [20015, 23, 88]);
  assert.equal(h.statuses().at(-1).text, 'Đang áp tiêu tới Kim Mãn Sơn - Hoa Sơn');
  h.step(3000); // van-tieu.cjs counted the arrival last tick; handed in now
  assert.deepEqual(h.granted, [[2033, 1]]);
  assert.equal(h.ws.troChien, null);
  assert.equal(h.ws.role.copper, 50000 + 75000 + 50000);
  assert.match(h.statuses().at(-1).text, /giao tiêu xong/);
  const r = h.sent.filter(s => s.id === 50644).at(-1).body;
  assert.equal(r[2], 3, 'report mode Vận tiêu');
  assert.ok(r.includes(Buffer.from('Vận tiêu')));
  const at = 3 + 2 + Buffer.byteLength('Vận tiêu'), expAt = at + 2 + r.readUInt16BE(at) + 4;
  assert.equal(r.readDoubleBE(expAt), 50000, 'the prize exp');
  assert.equal(r.readInt32BE(expAt + 8), 75000, 'the prize copper');
});

test('a refused accept ends at once; a bad body, an unknown cart or a role without a guild starts nothing', () => {
  const h = harness();
  h.ws.role.copper = 100;
  h.mod.handle(h.ws, 50623, startBody(1, 20005, 2031));
  h.step(1000); h.step(1000);
  assert.equal(h.ws.troChien, null);
  assert.match(h.statuses().at(-1).text, /không nhận được tiêu/);
  assert.ok(h.sent.some(s => s.id === 112 && /bảo đảm/.test(s.body.toString())));
  const n = h.sent.length;
  h.mod.handle(h.ws, 50623, Buffer.alloc(8));
  h.mod.handle(h.ws, 50623, startBody(9, 20005, 2031));
  h.mod.handle(h.ws, 50623, startBody(1, 20005, 1));
  assert.equal(h.sent.length, n);
  const g = harness({ guild: false });
  g.mod.handle(g.ws, 50623, startBody(1, 20005, 2031));
  assert.equal(g.ws.troChien, undefined);
});

test('Nhật Trình runs one escort with the saved picks, and skips Vận tiêu without a guild', () => {
  const h = harness();
  const pick = startBody(1, 20013, 2034);
  h.mod.handle(h.ws, 50625, Buffer.concat([Buffer.from([3]), pick]));
  h.mod.handle(h.ws, 50651, (() => { const w = new Writer(); w.i32(4); return w.bytes(); })());
  assert.equal(h.statuses().at(-1).text, 'Nhật Trình - Chuẩn bị khởi hành');
  for (let i = 0; i < 4; i++) h.step(3000);
  assert.deepEqual(h.granted, [[2034, 1]]);
  assert.equal(h.ws.troChien, null);
  assert.match(h.statuses().at(-1).text, /đi xong Nhật Trình/);
  const g = harness({ guild: false });
  g.mod.handle(g.ws, 50651, (() => { const w = new Writer(); w.i32(4); return w.bytes(); })());
  assert.ok(g.sent.some(s => s.id === 112 && /bỏ qua Vận tiêu/.test(s.body.toString())));
});
