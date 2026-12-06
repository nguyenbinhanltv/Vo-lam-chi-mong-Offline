// Vận tiêu bang hội (docs/FEATURE-BACKLOG.md E8b): the leader's C1041 kind 2, S1061 Invite, C1042 answer,
// S1062 Confirm / C1043 Switch for a busy member, S1064 Teleport and the shared run (LOCAL rules, see van-tieu.cjs).
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { Writer, validate } = require('../src/network/codec.cjs');
const vanTieu = require('../src/gameplay/van-tieu.cjs');

const scenes = new Map([[20002, { name: 'Tương Dương' }], [20005, { name: 'Tuyệt Tình Cốc' }], [20013, { name: 'Chung Nam Sơn 1' }], [20015, { name: 'Hoa Sơn' }]]);
const body = fn => { const w = new Writer(); fn(w); return w.bytes(); };
const state = b => ({ type: b[0], status: b[1], endNpc: b.readInt32BE(2), dest: b.readInt32BE(6), canSelf: b[14], canGuild: b[15], owner: b[21] });

function harness() {
  const sent = [], warps = [], exits = [], t = { now: new Date(2026, 11, 6, 9, 0).getTime() };
  const g = { id: 1, members: [{ id: 1, rank: 1, gong: 0 }, { id: 2, rank: 0, gong: 0 }, { id: 3, rank: 0, gong: 0 }, { id: 4, rank: 0, gong: 0 }] };
  const mk = (id, name, extra = {}) => ({ ready: true, id, role: { id, name, level: 45, copper: 100000, scene: 20002, x: 139, y: 78, ...extra } });
  const peers = new Map([[1, mk(1, 'Lead')], [2, mk(2, 'B', { scene: 20001, x: 5, y: 5 })], [3, mk(3, 'C')], [4, mk(4, 'D')]]);
  const send = (ws, id, fn) => sent.push({ to: ws.id, id, body: body(fn) });
  const mod = vanTieu({ send, save: () => {}, scenes, now: () => t.now, notice: (ws, s) => sent.push({ to: ws.id, id: 112, body: Buffer.from(s) }),
    inGuild: () => true, member: r => g.members.find(m => m.id === r.id),
    guildOf: r => { const m = g.members.find(x => x.id === r.id); return m ? { g, m } : null; },
    online: id => peers.get(id), inDungeon: ws => !!ws.place, exitDungeon: ws => { exits.push(ws.id); ws.place = null; },
    warp: (ws, scene, x, y) => { warps.push([ws.id, scene, x, y]); Object.assign(ws.role, { scene, x, y }); },
    item: id => ({ name: `L${id}` }), reward: (r, exp, c) => { r.copper += c; return 0; }, grant: () => true });
  const last = (to, id) => sent.filter(s => s.to === to && s.id === id).at(-1)?.body;
  return { mod, g, peers, sent, warps, exits, t, last, p: id => peers.get(id) };
}

test('only the leader may take a guild cart; members are invited, join after the countdown and hand in', () => {
  const h = harness();
  h.mod.login(h.p(1)); h.mod.login(h.p(2));
  assert.equal(state(h.last(1, 1063)).canGuild, 1, 'the leader');
  assert.equal(state(h.last(2, 1063)).canGuild, 0);
  h.mod.handle(h.p(2), 1040, Buffer.from([2]));
  assert.deepEqual([...h.last(2, 1060)], [2, 0, 0, 0]);
  h.mod.handle(h.p(1), 1040, Buffer.from([2]));
  assert.equal(h.last(1, 1060)[1], 1, 'the guild cart at its level'); assert.equal(h.last(1, 1060).at(-2), 1, 'one guild run a day');
  h.mod.handle(h.p(2), 1041, body(w => w.u8(2).i32(1).i32(20005)));
  assert.deepEqual([...h.last(2, 1069)], [1, 0]);

  h.mod.handle(h.p(1), 1041, body(w => w.u8(2).i32(2).i32(20015)));
  assert.deepEqual([...h.last(1, 1069)], [1, 0], 'not the guild cart level');
  h.mod.handle(h.p(1), 1041, body(w => w.u8(2).i32(1).i32(20015)));
  assert.deepEqual([...h.last(1, 1069)], [1, 1]);
  assert.deepEqual(state(h.last(1, 1063)), { type: 2, status: 0, endNpc: 1480, dest: 20015, canSelf: 0, canGuild: 0, owner: 1 });
  const inv = h.last(2, 1061);
  assert.equal(inv.readUInt16BE(0), 4); assert.equal(inv.subarray(2, 6).toString(), 'Lead');
  assert.equal(inv.readInt32BE(6), 20015); assert.equal(inv.readUInt16BE(inv.length - 2), 60);
  assert.ok(h.last(3, 1061) && h.last(4, 1061) && !h.last(1, 1061));

  h.mod.handle(h.p(2), 1042, Buffer.from([1]));
  assert.deepEqual([...h.last(2, 1064)], [1, 5]);
  assert.deepEqual(state(h.last(2, 1063)), { type: 2, status: 0, endNpc: 1480, dest: 20015, canSelf: 0, canGuild: 0, owner: 0 });
  assert.ok(h.sent.some(s => s.to === 1 && s.id === 112 && /B đã nhận NV Vận tiêu BH/.test(s.body.toString())));
  h.mod.tick(h.p(2));
  assert.equal(h.warps.length, 0, 'the countdown runs first');
  h.t.now += 5000; h.mod.tick(h.p(2));
  assert.deepEqual(h.warps, [[2, 20002, 139, 78]], 'beside the leader');
  h.mod.handle(h.p(3), 1042, Buffer.from([0]));
  h.mod.handle(h.p(3), 1042, Buffer.from([1]));
  assert.equal(h.p(3).role.vanTieu?.run ?? null, null, 'a no closes the invite');

  for (const id of [1, 2]) { Object.assign(h.p(id).role, { scene: 20015, x: 23, y: 89 }); h.mod.tick(h.p(id)); }
  assert.equal(state(h.last(2, 1063)).status, 10);
  h.mod.handle(h.p(2), 1045, body(w => w.i32(2031)));
  assert.deepEqual([...h.last(2, 1069)], [2, 1]);
  assert.equal(h.p(2).role.copper, 100000 + 45000, 'no deposit back for a member');
  h.mod.handle(h.p(1), 1045, body(w => w.i32(2032)));
  assert.equal(h.p(1).role.copper, 82000 + 45000 + 18000);
  assert.equal(h.g.members[1].gong, 10);
  h.mod.login(h.p(1));
  assert.equal(state(h.last(1, 1063)).canGuild, 0, 'the guild run is used for today');
});

test('a busy member is asked first: a self run is given up, a dungeon is left; the leader cancelling drops the members', () => {
  const h = harness();
  h.p(3).role.vanTieu = { day: new Date(h.t.now).toDateString(), used: 1, run: { type: 1, cart: 1, dest: 20005, deposit: 18000, status: 0, until: h.t.now + 1e6 } };
  h.p(4).place = { run: 9 };
  h.mod.handle(h.p(1), 1041, body(w => w.u8(2).i32(1).i32(20013)));
  h.mod.handle(h.p(3), 1042, Buffer.from([1]));
  assert.deepEqual([...h.last(3, 1062)], [1]);
  h.mod.handle(h.p(4), 1042, Buffer.from([1]));
  assert.deepEqual([...h.last(4, 1062)], [2]);
  h.mod.handle(h.p(3), 1043, Buffer.from([1]));
  assert.equal(h.p(3).role.vanTieu.run.type, 2);
  assert.ok(h.sent.some(s => s.to === 3 && s.id === 1069 && s.body.equals(Buffer.from([3, 1]))), 'the self run is cancelled');
  h.mod.handle(h.p(4), 1043, Buffer.from([1]));
  assert.deepEqual(h.exits, [4]);
  assert.equal(h.p(4).role.vanTieu.run.type, 2);
  h.mod.handle(h.p(2), 1042, Buffer.from([1])); // B joins too (not busy)
  h.t.now += 61000;
  h.mod.handle(h.p(1), 1046, Buffer.alloc(0));
  for (const id of [2, 3, 4]) assert.equal(h.p(id).role.vanTieu.run, null, `member ${id}`);
  assert.ok(h.sent.some(s => s.to === 3 && s.id === 112 && /Bang chủ đã hủy/.test(s.body.toString())));
  validate(1042, Buffer.from([1])); validate(1043, Buffer.from([0]));
  assert.throws(() => validate(1042, Buffer.alloc(0)));
});

test('an invite expires after its 60 seconds', () => {
  const h = harness();
  h.mod.handle(h.p(1), 1041, body(w => w.u8(2).i32(1).i32(20005)));
  h.t.now += 61000;
  h.mod.handle(h.p(2), 1042, Buffer.from([1]));
  assert.equal(h.p(2).role.vanTieu?.run ?? null, null);
  assert.equal(h.last(2, 1064), undefined);
});
