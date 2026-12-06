// Trợ Chiến Thu Lộc (docs/FEATURE-BACKLOG.md C1d): C50647 claims through welfare.cjs and answers S50648,
// read with the client's reader (chunk-5CCUKVRP me). Not recorded (locked on the free package).
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { Writer, validate } = require('../src/network/codec.cjs');
const troChien = require('../src/gameplay/tro-chien.cjs');
const createWelfare = require('../src/gameplay/welfare.cjs');
const createHoPhap = require('../src/gameplay/ho-phap.cjs');

function readThuLoc(b) {
  let o = 0;
  const str = () => { const n = b.readUInt16BE(o); o += 2 + n; return b.subarray(o - n, o).toString(); };
  const i32 = () => { o += 4; return b.readInt32BE(o - 4); };
  const out = { manual: b[o++], flags: i32(), claimed: [], sources: [] };
  for (let n = b[o++]; n > 0; n--) out.claimed.push({ source: str(), item: i32(), name: str(), quality: b[o++], count: i32() });
  for (let n = b[o++]; n > 0; n--) out.sources.push({ flag: i32(), name: str(), state: b[o++], detail: str() });
  assert.equal(o, b.length);
  return out;
}

const T = new Date(2026, 11, 6, 10).getTime();
function harness({ capacity = 99 } = {}) {
  const sent = [];
  const send = (ws, id, fn) => { const w = new Writer(); fn(w); sent.push({ id, b: w.bytes() }); };
  const grant = (r, id, n) => { r.inventory ||= { items: [] }; if (r.inventory.items.length >= capacity) return false; r.inventory.items.push([id, n]); return true; };
  const itemDefs = [{ id: 900001, name: 'Thuốc A', quality: 1 }, { id: 900002, name: 'Thuốc B', quality: 2 }, { id: 900025, name: 'Rương', quality: 3 }];
  const config = { sign: { daily: [{ id: 900001, count: 5 }, { id: 900002, count: 5 }], tiers: [{ day: 1, rewards: [{ id: 900002, count: 1 }] }, { day: 3, rewards: [{ id: 900002, count: 2 }] }] },
    online: { tiers: [], logins: [{ day: 1, rewards: [{ id: 900025, count: 3 }] }] } };
  const welfare = createWelfare({ send, save: () => {}, grant, itemDefs, now: () => T, config, codes: {} });
  const hoPhap = createHoPhap({ send, save: () => {}, now: () => T });
  const tc = troChien({ send, save: () => {}, auto: {}, warp: () => {}, spotTile: () => null, hoPhap, welfare, itemDefs, now: () => T });
  const ws = { ready: true, role: { id: 1, level: 20 } };
  welfare.login(ws);
  return { tc, ws, sent, hoPhap };
}

test('Thu Lộc claims check-in, reached monthly tiers and login days, fills the Hộ Pháp task, then has nothing left', () => {
  const { tc, ws, sent, hoPhap } = harness();
  validate(50647, Buffer.alloc(0));
  sent.length = 0;
  assert.equal(tc.handle(ws, 50647, Buffer.alloc(0)), true);
  const p = readThuLoc(sent.find(s => s.id === 50648).b);
  assert.equal(p.flags, 0x13f);
  assert.deepEqual(p.claimed.map(c => [c.source, c.item, c.name, c.quality, c.count]), [
    ['Báo danh', 900001, 'Thuốc A', 1, 5], ['Báo danh', 900002, 'Thuốc B', 2, 5],
    ['Điểm danh tháng', 900002, 'Thuốc B', 2, 1], ['Quà đăng nhập tuần', 900025, 'Rương', 3, 3]]);
  assert.deepEqual(p.sources.map(s => [s.flag, s.state, s.detail]), [[1, 3, 'Vừa nhận'], [2, 3, 'Vừa nhận'], [4, 3, 'Vừa nhận'],
    [8, 3, 'Chưa mở'], [16, 3, 'Chưa mở'], [32, 3, 'Chưa mở']]);
  assert.equal(hoPhap.state(ws.role).progress[1], 1);
  sent.length = 0;
  tc.handle(ws, 50647, Buffer.alloc(0));
  const again = readThuLoc(sent.find(s => s.id === 50648).b);
  assert.deepEqual(again.claimed, []);
  assert.equal(again.sources[0].detail, 'Đã nhận hết');
});

test('Thu Lộc follows the saved sources (section 0x07) and reports a full bag as still waiting', () => {
  const { tc, ws, sent } = harness({ capacity: 0 });
  tc.handle(ws, 50625, Buffer.from('0700000105', 'hex')); // tự nhận + Báo danh + Quà đăng nhập tuần
  sent.length = 0;
  tc.handle(ws, 50647, Buffer.alloc(0));
  const p = readThuLoc(sent.find(s => s.id === 50648).b);
  assert.equal(p.flags, 0x105);
  assert.deepEqual(p.claimed, []);
  assert.deepEqual(p.sources.slice(0, 3).map(s => [s.state, s.detail]), [[0, 'Túi đầy, chưa nhận được'], [3, 'Không chọn'], [0, 'Túi đầy, chưa nhận được']]);
});
