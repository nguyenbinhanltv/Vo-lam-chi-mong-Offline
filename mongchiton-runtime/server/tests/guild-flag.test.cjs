// Cờ bang / Đoạt cờ (docs/FEATURE-BACKLOG.md E8d): C1050 -> S1070 + S1071, C1051 put, C1052 rename, C1053 image,
// S1074 flag hour, S1072 tags (layouts from the client readers un / gn / Tn; texts from the reference notice table).
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { Writer, validate } = require('../src/network/codec.cjs');
const guildFlag = require('../src/gameplay/guild-flag.cjs');

const body = fn => { const w = new Writer(); fn(w); return w.bytes(); };
function reader(b) {
  let o = 0;
  const r = {
    u8: () => b[o++], i16: () => { const v = b.readInt16BE(o); o += 2; return v; }, u16: () => { const v = b.readUInt16BE(o); o += 2; return v; },
    i32: () => { const v = b.readInt32BE(o); o += 4; return v; }, u32: () => { const v = b.readUInt32BE(o); o += 4; return v; },
    f64: () => { const v = b.readDoubleBE(o); o += 8; return v; },
    str: () => { const n = b.readUInt16BE(o); o += 2; const s = b.subarray(o, o + n).toString(); o += n; return s; },
    end: () => assert.equal(o, b.length),
  };
  return r;
}
function readList(b) {
  const r = reader(b), out = { open: r.u8(), seconds: r.i32(), points: [] };
  for (let n = r.u16(); n > 0; n--) {
    const p = { point: r.i32(), scene: r.i32(), sceneName: r.str(), x: r.i16(), y: r.i16(), taken: r.u8() };
    if (p.taken) Object.assign(p, { level: r.u8(), name: r.str(), image: r.u8(), guild: r.str(), hp: r.i32(), maxHp: r.i32(), own: r.u8() });
    out.points.push(p);
  }
  out.mine = r.i32();
  out.top = [[r.str(), r.i32()], [r.str(), r.i32()]];
  r.end();
  return out;
}
function readInfo(b) {
  const r = reader(b), out = { level: r.u8(), name: r.str(), image: r.u8(), put: r.f64(), rename: r.f64(), image$: r.f64(), leader: r.u8() };
  r.end();
  return out;
}

const MONDAY_1930 = new Date(2026, 11, 7, 19, 30).getTime(); // a flag hour (Mon/Wed/Fri 19-20)
const SUNDAY_1930 = new Date(2026, 11, 6, 19, 30).getTime();

function harness(t = MONDAY_1930) {
  const sent = [], notes = [], newsLines = [];
  const clock = { t };
  const a = { id: 1, name: 'Bang A', copper: 60000000, flagImg: 1, members: [{ id: 1, rank: 1 }, { id: 2, rank: 0 }] };
  const b = { id: 2, name: 'Bang B', copper: 60000000, members: [{ id: 3, rank: 1 }] };
  const all = [a, b];
  const ws = id => ({ role: { id, scene: guildFlag.SPOTS[0].scene } });
  const lead = ws(1), member = ws(2), rival = ws(3), loner = ws(9);
  const send = (s, id, fn) => sent.push({ to: s.role.id, id, body: body(fn) });
  const mod = guildFlag({ send, save: () => {}, notice: (s, text) => notes.push([s.role.id, text]),
    guildOf: r => { for (const g of all) { const m = g.members.find(x => x.id === r.id); if (m) return { g, m }; } return null; },
    guilds: () => all, peers: () => [lead, member, rival, loner], spotTile: () => ({ x: 40, y: 50 }),
    news: text => newsLines.push(text), now: () => clock.t });
  const last = (id, to) => sent.filter(s => s.id === id && (to === undefined || s.to === to)).at(-1)?.body;
  const note = to => notes.filter(n => n[0] === to).at(-1)?.[1];
  return { mod, a, b, sent, notes, newsLines, clock, lead, member, rival, loner, last, note };
}

test('the flag window lists the 16 points, the costs, and plants a flag in the flag hour', () => {
  const h = harness();
  h.mod.handle(h.lead, 1050, Buffer.alloc(0));
  let list = readList(h.last(1070));
  assert.equal(list.open, 1);
  assert.equal(list.seconds, 1800);
  assert.equal(list.points.length, 16);
  assert.deepEqual(list.points.map(p => p.point), [...Array(16)].map((_, i) => i + 1));
  assert.ok(list.points.every(p => !p.taken && p.x === 40 && p.y === 50 && p.sceneName));
  assert.equal(list.mine, 0);
  assert.deepEqual(readInfo(h.last(1071)), { level: 1, name: '', image: 11, put: 5000000, rename: 10000000, image$: 20000000, leader: 1 });

  h.mod.handle(h.lead, 1051, body(w => w.i32(3)));
  assert.deepEqual([...h.last(1069)], [6, 1]);
  assert.equal(h.a.copper, 55000000);
  assert.match(h.newsLines[0], /^Bang Bang A đã cắm cờ bang mới trên bản đồ /);
  list = readList(h.last(1070));
  const p3 = list.points[2];
  assert.equal(p3.taken, 1);
  assert.deepEqual([p3.level, p3.image, p3.guild, p3.hp, p3.maxHp, p3.own], [1, 11, 'Bang A', 100000, 100000, 1]);
  assert.equal(list.mine, 1);
  assert.deepEqual(list.top, [['Bang A', 1], ['', 0]]);

  h.mod.handle(h.rival, 1051, body(w => w.i32(3)));
  assert.deepEqual([...h.last(1069, 3)], [6, 0]);
  assert.equal(h.note(3), 'Vị trí này đã cắm cờ bang, hãy chọn chỗ khác');
  h.mod.handle(h.rival, 1051, body(w => w.i32(4)));
  h.mod.handle(h.rival, 1050, Buffer.alloc(0));
  list = readList(h.last(1070, 3));
  assert.equal(list.points[2].own, 0, 'another guild\'s flag');
  assert.equal(list.mine, 1);
});

test('only the leader plants, inside the flag hour, with the guild copper; flags fall at the next hour', () => {
  const h = harness();
  h.mod.handle(h.member, 1051, body(w => w.i32(1)));
  assert.equal(h.note(2), 'Chỉ bang chủ mới có thể cắm cờ bang');
  h.mod.handle(h.lead, 1051, body(w => w.i32(17)));
  assert.equal(h.note(1), 'Cờ này không tồn tại');
  h.a.copper = 100;
  h.mod.handle(h.lead, 1051, body(w => w.i32(1)));
  assert.equal(h.note(1), 'Đồng trong bang không đủ để cắm cờ bang');
  h.mod.handle(h.loner, 1050, Buffer.alloc(0));
  assert.equal(h.note(9), 'Bạn vẫn chưa vào bang, không thể xem thông tin cờ bang');
  h.a.copper = 60000000;
  h.mod.handle(h.lead, 1051, body(w => w.i32(1)));
  assert.equal(h.mod.standing().size, 1);

  h.clock.t = new Date(2026, 11, 8, 10, 0).getTime(); // Tuesday morning: the flag still stands, the hour is shut
  assert.equal(h.mod.standing().size, 1);
  h.mod.handle(h.lead, 1051, body(w => w.i32(2)));
  assert.match(h.note(1), /^Xin lỗi, hiện tại không trong thời gian đoạt cờ \(19:00-20:00 thứ 2,4,6/);
  h.mod.handle(h.lead, 1050, Buffer.alloc(0));
  const list = readList(h.last(1070));
  assert.equal(list.open, 0);
  assert.equal(list.seconds, 33 * 3600, 'until Wednesday 19:00');
  h.clock.t = new Date(2026, 11, 9, 19, 0).getTime(); // Wednesday's hour opens
  assert.equal(h.mod.standing().size, 0);
});

test('rename and image cost guild copper; the image needs the flag level', () => {
  const h = harness();
  h.mod.handle(h.member, 1052, body(w => w.str('Rồng')));
  assert.deepEqual([...h.last(1069, 2)], [7, 0]);
  h.mod.handle(h.lead, 1052, body(w => w.str('R')));
  assert.equal(h.note(1), 'Tên cờ bang quá ngắn.');
  h.mod.handle(h.lead, 1052, body(w => w.str('Rồng Bay Lên')));
  assert.equal(h.note(1), 'Tên cờ bang quá dài.');
  h.mod.handle(h.lead, 1052, body(w => w.str('Rồng<>')));
  assert.equal(h.note(1), 'Tên cờ bang có ký tự không hợp lệ');
  h.mod.handle(h.lead, 1052, body(w => w.str('Rồng')));
  assert.deepEqual([...h.last(1069)], [7, 1]);
  assert.equal(h.a.copper, 50000000);
  assert.equal(h.note(2), 'Bang chủ thay đổi tên cờ bang, tên mới: Rồng');
  assert.equal(readInfo(h.last(1071)).name, 'Rồng');

  h.mod.handle(h.lead, 1053, Buffer.from([21]));
  assert.equal(h.note(1), 'Cấp cờ bang không đủ, không thể dùng cờ cấp 2.');
  h.mod.handle(h.lead, 1053, Buffer.from([15]));
  assert.equal(h.note(1), 'Hình cờ không hợp lệ.');
  h.mod.handle(h.lead, 1053, Buffer.from([13]));
  assert.deepEqual([...h.last(1069)], [8, 1]);
  assert.equal(h.a.copper, 30000000);
  assert.equal(readInfo(h.last(1071)).image, 13);
  h.a.flagLevel = 2;
  h.mod.handle(h.lead, 1053, Buffer.from([24]));
  assert.equal(readInfo(h.last(1071)).image, 24);
  h.mod.handle(h.lead, 1053, Buffer.from([11]));
  assert.equal(h.note(1), 'Đồng trong bang hội không đủ để đổi hình cờ');
});

test('S1074 follows the flag hour and S1072 tags the players of flag-holding guilds in the scene', () => {
  const h = harness(SUNDAY_1930);
  h.mod.login(h.lead);
  assert.deepEqual([...h.last(1074)], [0]);
  assert.equal(h.last(1072), undefined);
  h.clock.t = MONDAY_1930;
  h.mod.tick(h.lead);
  assert.deepEqual([...h.last(1074)], [1]);
  const before = h.sent.length;
  h.mod.tick(h.lead);
  assert.equal(h.sent.length, before, 'no repeat while unchanged');

  h.mod.handle(h.lead, 1051, body(w => w.i32(1))); // point 1 is in this scene
  h.mod.login(h.rival);
  const r = reader(h.last(1072, 3));
  const rows = [];
  for (let n = r.u16(); n > 0; n--) rows.push([r.u32(), r.str(), r.u8()]);
  r.end();
  assert.deepEqual(rows, [[1, 'Bang A', 1], [2, 'Bang A', 1]]);
});

test('the flag packets keep their sizes and broken bodies are ignored', () => {
  const h = harness();
  validate(1050, Buffer.alloc(0)); validate(1051, Buffer.alloc(4)); validate(1053, Buffer.alloc(1));
  assert.throws(() => validate(1051, Buffer.alloc(3)));
  assert.equal(h.mod.handle(h.lead, 1052, Buffer.from([0, 9, 0x41])), true);
  assert.equal(h.last(1069), undefined);
  assert.equal(h.mod.handle(h.lead, 1099, Buffer.alloc(0)), false);
});
