// Guild "More" columns (docs/FEATURE-BACKLOG.md E4): S1821 after the member list, S1823 after the applications
// and S1824 after an invite, read with the client's readers (chunk-TXRBR47T Zt and nn).
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { Writer } = require('../src/network/codec.cjs');
const createGuild = require('../src/gameplay/guild.cjs');

const body = fn => { const w = new Writer(); fn?.(w); return w.bytes(); };
function reader(hex) {
  const b = Buffer.from(hex, 'hex'); let o = 0;
  return { u8: () => b[o++], u16: () => { o += 2; return b.readUInt16BE(o - 2); }, i32: () => { o += 4; return b.readInt32BE(o - 4); },
    f64: () => { o += 8; return b.readDoubleBE(o - 8); }, end: () => o === b.length };
}
function readMembersMore(hex) {
  const z = reader(hex), rows = [];
  for (let n = z.u16(); n > 0; n--) rows.push({ id: z.i32(), head: z.u8(), party: z.u8(), kungfu: z.f64(), jingmai: z.i32(), chengjiu: z.i32(), shengwang: z.i32(), boss: z.i32() });
  assert.ok(z.end());
  return rows;
}
function readMore(hex) {
  const z = reader(hex), out = { guildId: z.i32(), rows: [] };
  for (let n = z.u16(); n > 0; n--) out.rows.push({ id: z.i32(), head: z.u8(), party: z.u8() });
  assert.ok(z.end());
  return out;
}

function harness() {
  const sent = [];
  const a = { id: 1, name: 'P1', level: 30, head: 12, party: 3, achievements: { points: 40 }, prestige: { siege: 5, arena: 7 },
    inventory: { slots: [{ slot: 100, id: 1209, count: 1 }], pages: 1 } };
  const b = { id: 2, name: 'P2', level: 25, head: 20, party: 1 };
  const wa = { ready: true, role: a }, wb = { ready: true, role: b };
  const send = (ws, id, fn) => { const w = new Writer(); fn(w); sent.push([ws.role.id, id, w.bytes().toString('hex')]); };
  const guild = createGuild({ send, clients: new Set([wa, wb]), roles: () => [a, b], save: () => {}, power: r => r.level * 100 });
  guild.handle(wa, 1801, body(w => w.str('Bang A').str('Thông báo').str('Cờ A').u8(1)));
  return { guild, sent, wa, wb, a, b };
}

test('the member list is followed by S1821 with head, school, power, achievements and prestige', () => {
  const { guild, sent, wa } = harness();
  assert.ok(wa.role.guildData, 'the guild was founded');
  sent.length = 0;
  guild.handle(wa, 452, body(w => w.u32(0)));
  assert.deepEqual(sent.map(s => s[1]), [479, 1821]);
  assert.deepEqual(readMembersMore(sent[1][2]), [{ id: 1, head: 12, party: 3, kungfu: 3000, jingmai: 0, chengjiu: 40, shengwang: 12, boss: 0 }]);
});

test('applications are followed by S1823, and an invite by S1824 for the invited player', () => {
  const { guild, sent, wa, wb, a } = harness();
  guild.handle(wb, 451 + 0, body(w => w.i32(a.guildData.id))); // look at the guild first (Info)
  sent.length = 0;
  guild.handle(wa, 453, body());
  assert.deepEqual(sent.map(s => s[1]), [480]); // nobody has applied: no S1823
  a.guildData.applies.push({ id: 2, at: Date.now() });
  sent.length = 0;
  guild.handle(wa, 453, body());
  assert.deepEqual(sent.map(s => s[1]), [480, 1823]);
  assert.deepEqual(readMore(sent[1][2]), { guildId: a.guildData.id, rows: [{ id: 2, head: 20, party: 1 }] });
  a.guildData.applies.length = 0;
  sent.length = 0;
  guild.handle(wa, 458, body(w => w.str('P2')));
  const toB = sent.filter(s => s[0] === 2).map(s => s[1]);
  assert.deepEqual(toB, [482, 1824]);
  assert.deepEqual(readMore(sent.find(s => s[1] === 1824)[2]), { guildId: a.guildData.id, rows: [{ id: 1, head: 12, party: 3 }] });
});

// S478 Info, mine part (chunk-TXRBR47T Vt): stock (named), upgrade and expand lists, then own contribution.
function readExpand(hex) {
  const b = Buffer.from(hex, 'hex'); let o = 0;
  const u8 = () => b[o++], u16 = () => { o += 2; return b.readUInt16BE(o - 2); }, i32 = () => { o += 4; return b.readInt32BE(o - 4); };
  const f64 = () => { o += 8; return b.readDoubleBE(o - 8); }, str = () => { const n = u16(); o += n; return b.subarray(o - n, o).toString(); };
  i32(); if (!u8()) return null;
  str(); u8(); f64(); str(); const members = u16(), max = u16(); i32(); str(); u8();
  for (let n = u8(); n > 0; n--) { i32(); str(); u16(); u8(); str(); i32(); u8(); }
  if (!u8()) return { members, max };
  const list = named => { const out = []; for (let n = u8(); n > 0; n--) out.push([i32(), named ? str() : '', f64()]); return out; };
  const stock = list(true), upgrade = list(false), expand = list(false);
  i32(); f64();
  assert.equal(o, b.length);
  return { members, max, stock, upgrade, expand };
}

test('Charm spends the guild stock for 10 more member slots; S478 carries the price and the cap', () => {
  const { guild, sent, wa, wb, a } = harness();
  const g = a.guildData;
  sent.length = 0;
  guild.handle(wa, 451, body(w => w.i32(g.id)));
  let info = readExpand(sent.find(s => s[1] === 478)[2]);
  assert.deepEqual([info.members, info.max], [1, 50]);
  assert.deepEqual(info.expand.map(e => [e[0], e[2]]), [[1209, 1], [2031, 50], [2032, 50], [2033, 50], [2034, 50], [-1, 5000000]]);
  sent.length = 0;
  guild.handle(wa, 1807, body());
  assert.deepEqual(sent.filter(s => s[1] === 481).map(s => s[2]), ['1400']); // op 20 failed: empty stock
  g.copper = 6000000; g.tokens = { 1209: 2, 2031: 60, 2032: 50, 2033: 50, 2034: 50 };
  sent.length = 0;
  guild.handle(wb, 1807, body()); // not a member
  assert.equal(sent.find(s => s[1] === 481)[2], '1400');
  sent.length = 0;
  guild.handle(wa, 1807, body());
  assert.equal(sent.find(s => s[0] === 1 && s[1] === 481)[2], '1401');
  assert.deepEqual([g.max, g.copper, g.tokens[1209], g.tokens[2031], g.tokens[2034]], [60, 1000000, 1, 10, 0]);
  info = readExpand(sent.filter(s => s[1] === 478).at(-1)[2]);
  assert.equal(info.max, 60);
  guild.handle(wa, 1807, body()); // not enough left
  assert.equal(sent.filter(s => s[1] === 481).at(-1)[2], '1400');
  assert.equal(g.max, 60);
});
