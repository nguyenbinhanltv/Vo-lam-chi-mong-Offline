// Guild list and another guild's Info (docs/FEATURE-BACKLOG.md E4a) against resolved-data/guild-list/evidence.json.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { Writer } = require('../src/network/codec.cjs');
const create = require('../src/gameplay/guild.cjs');
const ev = require('../../resolved-data/guild-list/evidence.json');

const R = (b) => { let p = 0; return { u8: () => b[p++], u16: () => { const v = b.readUInt16BE(p); p += 2; return v; }, u32: () => { const v = b.readUInt32BE(p); p += 4; return v; }, i32: () => { const v = b.readInt32BE(p); p += 4; return v; }, f64: () => { const v = b.readDoubleBE(p); p += 8; return v; }, str: () => { const n = b.readUInt16BE(p); p += 2; const s = b.toString('utf8', p, p + n); p += n; return s; }, left: () => b.length - p }; };
const body = (fn) => { const w = new Writer(); fn?.(w); return w.bytes(); };

// A guild of six: the leader, four officers (ranks 2-5) and one plain member, plus an outsider who looks.
function fixture() {
  const roles = [1, 2, 3, 4, 5, 6, 7].map((id) => ({ id, name: 'P' + id, level: 80 + id, party: id === 1 ? 2 : 1, copper: 0, inventory: { slots: [] } }));
  roles[0].guildData = { id: 1, name: 'Bang A', notice: 'N', flagName: 'Cờ A', flagImg: 1, at: Date.now(), autoJoin: false, copper: 0, applies: [],
    members: [[1, 1], [6, 0], [2, 2], [5, 5], [3, 3], [4, 4]].map(([id, rank]) => ({ id, rank, title: '', gong: id * 10, copper: 0, at: 0 })) };
  const peers = roles.map((role) => ({ ready: true, role })), packets = [];
  const api = create({ send: (ws, id, fn) => { const w = new Writer(); fn(w); packets.push({ ws, id, b: w.bytes() }); }, clients: new Set(peers), roles: () => roles, save: () => {} });
  return { api, packets, outsider: peers[6] };
}

test('the list is followed by S1440 ListMore, one row per listed guild, as recorded', () => {
  const { api, packets, outsider } = fixture();
  api.handle(outsider, 1800, body((w) => w.u8(0).u16(10).u16(1)));
  assert.deepEqual(packets.map((p) => p.id), ev.sequence[0].includes('S1440') ? [477, 1440] : [477]);
  const r = R(packets[0].b); r.u8(); r.u16(); r.u16(); r.u16(); r.str();
  const n = r.u8(); assert.equal(n, 1);
  r.i32(); r.str(); r.i32(); r.str(); r.u8(); r.u16(); r.u16(); r.u32();
  assert.equal(r.u8(), 1, 'level byte (the recorded rows carry their guild level; local guilds are level 1)');
  r.u8(); r.u8(); assert.equal(r.left(), 0);
  const m = R(packets[1].b);
  assert.equal(m.u8(), 1);
  assert.deepEqual({ id: m.i32(), school: m.u8(), flag: m.str(), boss: m.i32() }, { id: 1, school: 2, flag: 'Cờ A', boss: 0 });
  assert.equal(m.left(), 0);
  assert.equal(Object.keys(ev.S1440[0]).join(), 'id,leaderSchool,flagName,bossWeek');
});

test("another guild's Info lists only the officers in rank order, then S1820, as recorded", () => {
  const { api, packets, outsider } = fixture();
  api.handle(outsider, 451, body((w) => w.i32(1)));
  assert.deepEqual(packets.map((p) => p.id), [478, 1820]);
  const r = R(packets[0].b);
  r.i32(); assert.equal(r.u8(), 1); r.str(); assert.equal(r.u8(), 1); r.f64(); r.str(); r.u16(); r.u16(); r.u32(); r.str(); r.u8();
  const n = r.u8(), ranks = [];
  for (let i = 0; i < n; i++) { r.i32(); r.str(); r.u16(); ranks.push(r.u8()); r.str(); r.i32(); r.u8(); }
  assert.deepEqual(ranks, ev.S478.officers.map((o) => o.rank), 'ranks 1-5, one each, like the recorded guild');
  assert.equal(r.u8(), ev.S478.mine);
  assert.equal(r.left(), 0);
  const im = R(packets[1].b); im.i32(); im.str();
  assert.equal(im.u8(), 11, 'flag image = level x 10 + image (recorded 31 for a level-3 guild)');
});
