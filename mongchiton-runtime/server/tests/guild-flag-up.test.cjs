// Thăng cấp cờ bang (docs/FEATURE-BACKLOG.md E4 FlagUp): S478's upgrade list (chunk-TXRBR47T Vt / T) feeds the flag
// window's upgrade dialog (chunk-QKHER6VI Wt), which sends C1802 u8 image code; Result op 18; S1820 the new image.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { Writer } = require('../src/network/codec.cjs');
const createGuild = require('../src/gameplay/guild.cjs');

const body = fn => { const w = new Writer(); fn?.(w); return w.bytes(); };
function reader(b) {
  let o = 0;
  return { u8: () => b[o++], u16: () => { o += 2; return b.readUInt16BE(o - 2); }, u32: () => { o += 4; return b.readUInt32BE(o - 4); },
    i32: () => { o += 4; return b.readInt32BE(o - 4); }, f64: () => { o += 8; return b.readDoubleBE(o - 8); },
    str: () => { const n = b.readUInt16BE(o); o += 2; const s = b.subarray(o, o + n).toString(); o += n; return s; }, end: () => assert.equal(o, b.length) };
}
// S478 (Vt): the guild level and the mine part's three lists.
function readInfo(b) {
  const z = reader(b), out = { id: z.i32(), found: z.u8() };
  out.name = z.str(); out.level = z.u8(); z.f64(); z.str(); z.u16(); z.u16(); z.u32(); z.str(); z.u8();
  for (let n = z.u8(); n > 0; n--) { z.i32(); z.str(); z.u16(); z.u8(); z.str(); z.i32(); z.u8(); }
  out.mine = z.u8();
  const list = named => { const rows = []; for (let n = z.u8(); n > 0; n--) rows.push(named ? [z.i32(), z.str(), z.f64()] : [z.i32(), z.f64()]); return rows; };
  if (out.mine) { out.stock = list(true); out.upgrade = list(false); out.expand = list(false); z.i32(); z.f64(); }
  z.end();
  return out;
}
const readMore = b => { const z = reader(b); return { id: z.i32(), flagName: z.str(), flagImg: z.u8() }; };

function harness() {
  const sent = [];
  const a = { id: 1, name: 'P1', level: 30, inventory: { slots: [{ slot: 100, id: 1209, count: 1 }], pages: 1 } };
  const b = { id: 2, name: 'P2', level: 25 };
  const wa = { ready: true, role: a }, wb = { ready: true, role: b };
  const send = (ws, id, fn) => { const w = new Writer(); fn(w); sent.push({ to: ws.role.id, id, body: w.bytes() }); };
  const guild = createGuild({ send, clients: new Set([wa, wb]), roles: () => [a, b], save: () => {} });
  guild.handle(wa, 1801, body(w => w.str('Bang A').str('Thông báo').str('Cờ A').u8(2)));
  const g = a.guildData;
  g.members.push({ id: 2, rank: 0, title: '', gong: 0, copper: 0, at: Date.now() });
  const last = (id, to = 1) => sent.filter(s => s.id === id && s.to === to).at(-1)?.body;
  const notice = (to = 1) => { const x = last(112, to); return x && reader(x.subarray(1)).str(); };
  return { guild, sent, wa, wb, g, last, notice };
}

test('S478 offers the next flag level\'s cost and the leader levels the flag up to 3', () => {
  const h = harness();
  h.guild.handle(h.wa, 451, body(w => w.i32(0)));
  let info = readInfo(h.last(478));
  assert.equal(info.level, 1);
  assert.deepEqual(info.upgrade, [[-1, 10000000], [2031, 100], [2032, 100], [2033, 100], [2034, 100]]);
  assert.equal(readMore(h.last(1820)).flagImg, 12);

  h.guild.handle(h.wa, 1802, body(w => w.u8(23)));
  assert.deepEqual([...h.last(481)], [18, 0]);
  assert.equal(h.notice(), 'Không đủ đồng để thăng cấp cờ bang.');
  h.g.copper = 50000000;
  h.guild.handle(h.wa, 1802, body(w => w.u8(23)));
  assert.equal(h.notice(), 'Kho bang không đủ lệnh bài để thăng cấp cờ bang.');
  h.g.tokens = { 2031: 400, 2032: 400, 2033: 400, 2034: 400 };
  h.guild.handle(h.wa, 1802, body(w => w.u8(33)));
  assert.equal(h.notice(), 'Hình cờ không hợp lệ.', 'not the next level');
  h.guild.handle(h.wa, 1802, body(w => w.u8(23)));
  assert.deepEqual([...h.last(481)], [18, 1]);
  assert.equal(h.g.flagLevel, 2);
  assert.equal(h.g.copper, 40000000);
  assert.equal(h.g.tokens[2033], 300);
  assert.equal(h.notice(2), 'Bang chủ thăng cấp cờ bang.');
  info = readInfo(h.last(478));
  assert.equal(info.level, 2);
  assert.deepEqual(info.upgrade[0], [-1, 30000000]);
  assert.equal(readMore(h.last(1820)).flagImg, 23);

  h.guild.handle(h.wa, 1802, body(w => w.u8(23))); // "Nâng cấp cố định cờ": the current code keeps look 3
  assert.equal(h.g.flagLevel, 3);
  assert.equal(h.g.flagLook, 33);
  info = readInfo(h.last(478));
  assert.deepEqual(info.upgrade, [], 'the client then says the flag is at the top level');
  h.guild.handle(h.wa, 1802, body(w => w.u8(34)));
  assert.equal(h.notice(), 'Cờ bang đã đạt cấp tối đa');
  assert.equal(h.g.flagLook, 33);
});

test('only the leader may level the flag; the guild list shows the flag level', () => {
  const h = harness();
  h.g.copper = 50000000; h.g.tokens = { 2031: 400, 2032: 400, 2033: 400, 2034: 400 };
  h.guild.handle(h.wb, 1802, body(w => w.u8(21)));
  assert.deepEqual([...h.last(481, 2)], [18, 0]);
  assert.equal(h.notice(2), 'Chỉ bang chủ mới có quyền thăng cấp cờ bang');
  assert.equal(h.g.flagLevel, undefined);
  h.g.flagLevel = 2;
  h.guild.handle(h.wb, 1800, body(w => w.u8(0).u16(10).u16(1)));
  const z = reader(h.last(477, 2));
  z.u8(); z.u16(); z.u16(); z.u16(); z.str(); z.u8();
  z.i32(); z.str(); z.i32(); z.str(); z.u8(); z.u16(); z.u16(); z.u32();
  assert.equal(z.u8(), 2);
  assert.throws(() => h.guild.handle(h.wa, 1802, body()), 'a body without the code is refused');
});
