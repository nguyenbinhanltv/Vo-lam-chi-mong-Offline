const { test } = require('node:test');
const assert = require('node:assert/strict');
const { spawn } = require('node:child_process');
const { once } = require('node:events');
const fs = require('node:fs/promises'), os = require('node:os'), path = require('node:path');
const { WebSocket } = require('ws');
const { ACTIONS, AdminError } = require('../src/admin/actions.cjs');
const growth = require('../src/gameplay/mount-growth.cjs');

const TOKEN = 'admin-test-token-0123456789';
const delay = ms => new Promise(r => setTimeout(r, ms));

function role(extra = {}) {
  return {
    id: 1, name: 'A', account: 'a', party: 1, level: 10, exp: 0, free: 5, points: [10, 10, 10, 10], copper: 0,
    wallet: { gold: 0, locked: 0 }, zhenqi: { now: 0, max: 1000 }, known: {},
    inventory: { pages: 1, slots: [], cooldown: 0, originalCatalogVersion: 1 },
    mounts: { maxSlot: 2, rideId: 0, fightId: 0, nextId: 1, list: [] },
    ...extra,
  };
}
// Minimal stand-in for inventory.grant: one stack per call.
const grant = (r, id, count) => {
  for (let slot = 100; slot < 100 + r.inventory.pages * 30; slot++)
    if (!r.inventory.slots.some(it => it.slot === slot)) { r.inventory.slots.push({ slot, id, count }); return true; }
  return false;
};
const run = (name, r, body, ctx = {}) => ACTIONS[name].run(r, body, { roles: () => [r], grant, ...ctx });

test('admin basic: level recomputes potential points and validates every field', () => {
  const r = role();
  run('basic', r, { level: 20 });
  assert.equal(r.free, 10 + 5 * 19 - 40);
  assert.deepEqual(r.points, [10, 10, 10, 10]);
  run('basic', r, { level: 2 }); // 15 points cannot pay for the 40 spent
  assert.deepEqual(r.points, [0, 0, 0, 0]);
  assert.equal(r.free, 15);
  for (const body of [{ level: 0 }, { level: 201 }, { level: 1.5 }, { copper: -1 }, { gold: 1e13 }, { zhenqi: 1001 }, { name: '' }, { name: 'x'.repeat(25) }, {}])
    assert.throws(() => run('basic', role(), body), AdminError, JSON.stringify(body));
  const other = role({ id: 2, name: 'Taken' });
  assert.throws(() => ACTIONS.basic.run(role(), { name: 'taken' }, { roles: () => [other] }), /đã có nhân vật/);
  const ctx = { roles: () => [], grant };
  const renamed = role();
  ACTIONS.basic.run(renamed, { name: 'New Name' }, ctx);
  assert.equal(renamed.name, 'New Name');
  assert.equal(ctx.relogin, true);
});

test('admin basic: bag cannot shrink below occupied slots', () => {
  const r = role({ inventory: { pages: 3, slots: [{ slot: 165, id: 900001, count: 1 }] } });
  assert.throws(() => run('basic', r, { pages: 2 }), /thu nhỏ/);
  run('basic', r, { pages: 10 });
  assert.equal(r.inventory.pages, 10);
});

test('admin items: equip swaps the worn piece into the bag; non-gear cannot be worn', () => {
  const r = role();
  run('item-add', r, { itemId: 900101, equip: true });
  run('item-add', r, { itemId: 101999, equip: true });
  assert.deepEqual(r.inventory.slots.find(it => it.slot === 1), { slot: 1, id: 101999, count: 1 });
  assert.equal(r.inventory.slots.find(it => it.id === 900101).slot, 100);
  assert.throws(() => run('item-add', r, { itemId: 900001, equip: true }), /không mặc trực tiếp/);
  assert.throws(() => run('item-add', r, { itemId: 999999999 }), /danh mục/);
  assert.throws(() => run('item-add', r, { itemId: 900001, count: 10000 }), AdminError);
  run('item-add', r, { itemId: 900001, count: 5 });
  const potion = r.inventory.slots.find(it => it.id === 900001);
  run('item-remove', r, { slot: potion.slot, count: 2 });
  assert.equal(potion.count, 3);
  run('item-remove', r, { slot: potion.slot });
  assert.ok(!r.inventory.slots.some(it => it.id === 900001));
  assert.throws(() => run('item-remove', r, { slot: 150 }), /trống/);
});

test('admin items: a full bag refuses additions and equip swaps', () => {
  const r = role();
  for (let s = 100; s < 130; s++) r.inventory.slots.push({ slot: s, id: 900001, count: 99 });
  r.inventory.slots.push({ slot: 1, id: 900101, count: 1 });
  assert.throws(() => run('item-add', r, { itemId: 2011, equip: true }), /Túi đầy/);
  assert.throws(() => run('item-add', r, { itemId: 900002, count: 1 }), /không đủ chỗ/);
});

test('admin skills: whole sect, single skill, forget; other sects refused', () => {
  const r = role();
  run('skills', r, { level: 50 });
  const learned = Object.keys(r.known).length;
  assert.ok(learned > 10);
  assert.ok(Object.values(r.known).every(k => k.level === 50));
  const id = Number(Object.keys(r.known)[0]);
  run('skills', r, { skillId: id, level: 0 });
  assert.equal(r.known[id], undefined);
  const foreign = require('../data/skills.json').find(s => s.party === 2);
  assert.throws(() => run('skills', r, { skillId: foreign.id, level: 10 }), /không thuộc phái/);
});

test('admin skills: one group at a time, couple skills only on request', () => {
  const groups = require('../src/admin/vip.cjs').SKILL_GROUPS;
  const all = role(), each = role();
  run('skills', all, { level: 50 });
  for (const g of groups) run('skills', each, { group: g.key, level: 50 });
  // "Học tất cả" covers every group but phu thê, so the per-group runs add exactly those four.
  assert.equal(Object.keys(each.known).length, Object.keys(all.known).length + 4);
  assert.ok(Object.keys(each.known).includes('6003'));
  assert.ok(!Object.keys(all.known).includes('6003'));
  assert.ok(Object.values(each.known).every(k => k.level === 50));
  // Couple skills are editable one by one, foreign sects still are not.
  run('skills', all, { skillId: 6003, level: 7 });
  assert.equal(all.known[6003].level, 7);
  assert.throws(() => run('skills', all, { group: 'nope', level: 1 }), /Nhóm kỹ năng/);
});

test('admin gear: every set the catalog contains can be worn whole', () => {
  const { gearSets } = require('../src/admin/actions.cjs');
  assert.ok(gearSets.size >= 4, `only ${gearSets.size} sets`);
  for (const [key, set] of gearSets) {
    const r = role({ inventory: { pages: 10, slots: [], cooldown: 0, originalCatalogVersion: 2 } });
    assert.ok(set.rows.length, `${key} has no rows`);
    // One piece per slot, and every piece really is wearable character gear.
    const slots = set.rows.map(d => d.position);
    assert.equal(new Set(slots).size, slots.length, `${key} offers two pieces for one slot`);
    for (const d of set.rows) assert.equal(d.kind, 2, `${key}: ${d.name} is not gear`);
    const message = run('gear-set', r, { set: key });
    assert.match(message, new RegExp(`${set.rows.length} trang bị`));
    assert.equal(r.inventory.slots.filter(it => it.slot < 21).length, set.rows.length);
    assert.throws(() => run('gear-set', r, { set: key }), /đã mặc đủ bộ/);
  }
  assert.throws(() => run('gear-set', role(), { set: 'nope' }), /Không có bộ trang bị/);
});

test('admin gear: the Chí Tôn set fills every worn slot and can be stripped back', () => {
  const r = role();
  run('item-add', r, { itemId: 900101, equip: true });
  const message = run('gear-set', r, {});
  assert.match(message, /14 trang bị/);
  assert.equal(r.inventory.slots.filter(it => it.slot < 21).length, 14);
  assert.equal(r.inventory.slots.find(it => it.id === 900101).slot, 100);
  assert.throws(() => run('gear-set', r, {}), /đã mặc đủ bộ/);
  run('gear-set', r, { clear: true });
  assert.equal(r.inventory.slots.filter(it => it.slot < 21).length, 0);
  assert.throws(() => run('gear-set', r, { clear: true }), /chưa mặc trang bị/);
  // A bag with no room must not leave the swap half done.
  const full = role();
  for (let s = 100; s < 130; s++) full.inventory.slots.push({ slot: s, id: 900001, count: 99 });
  full.inventory.slots.push({ slot: 1, id: 900101, count: 1 });
  assert.throws(() => run('gear-set', full, {}), /ô trống/);
  assert.equal(full.inventory.slots.find(it => it.slot === 1).id, 900101);
});

test('admin mounts: max one or all, stable size, mount gear fitted and removed', () => {
  const r = role();
  run('mount-add', r, { horseId: 12662 });
  run('mount-add', r, { horseId: 12101 });
  const [first, second] = r.mounts.list;
  assert.equal(first.grade, 1);
  run('mount-max', r, { mountId: first.id });
  assert.equal(first.grade, growth.rules.maxGrade);
  assert.equal(first.quality, 3);
  run('mount-max', r, { all: true });
  assert.equal(second.grade, growth.rules.maxGrade);
  assert.throws(() => run('mount-max', r, { mountId: 999 }), /Không tìm thấy/);

  run('mount-slots', r, { slots: 10 });
  assert.equal(r.mounts.maxSlot, 10);
  assert.throws(() => run('mount-slots', r, { slots: 1 }), /không thu nhỏ/);
  assert.throws(() => run('mount-slots', r, { slots: 11 }), /Số ô chuồng thú/);

  run('mount-gear-add', r, { mountId: first.id, set: true });
  assert.deepEqual(first.gear.map(it => it.slot).sort((a, b) => a - b), [21, 22, 23, 24]);
  assert.throws(() => run('mount-gear-add', r, { mountId: first.id, set: true }), /đã mang đủ/);
  assert.throws(() => run('mount-gear-add', r, { mountId: first.id, itemId: 900001 }), /không phải trang bị thú/);
  run('mount-gear-add', r, { mountId: first.id, itemId: 900021 });
  assert.equal(first.gear.find(it => it.slot === 21).id, 900021);
  assert.equal(r.inventory.slots.find(it => it.id === 121999).slot, 100);
  run('mount-gear-remove', r, { mountId: first.id, slot: 21 });
  assert.ok(!first.gear.some(it => it.slot === 21));
  assert.throws(() => run('mount-gear-remove', r, { mountId: first.id, slot: 21 }), /không có trang bị/);
  run('mount-gear-remove', r, { mountId: first.id, all: true });
  assert.equal(first.gear.length, 0);
});

test('admin training: only the observed Dịch Cân Kinh stances are accepted', () => {
  const r = role();
  assert.throws(() => run('training', r, { stance: 5 }), /Thức Dịch Cân Kinh/);
  assert.throws(() => run('training', r, { stance: 13 }), /Thức Dịch Cân Kinh/);
  run('training', r, { stance: 12 });
  assert.equal(r.training.dichCanKinhStance, 12);
  run('training', r, { stance: 0 });
  assert.equal(r.training.dichCanKinhStance, undefined);
});

test('admin meridian: max then reset back to a fresh state', () => {
  const r = role();
  run('meridian', r, {});
  assert.equal(r.meridian.tier, 1);
  assert.ok(r.meridian.qihai.every(q => q.done));
  run('meridian', r, { reset: true });
  assert.equal(r.meridian.tier, 0);
  assert.ok(r.meridian.qihai.every(q => !q.done));
  assert.equal(r.meridian.hoThe, false);
});

test('admin points and appearance: allowance is enforced, head stays in the client range', () => {
  const r = role({ level: 10, points: [0, 0, 0, 0], free: 55 });
  run('points', r, { points: [20, 10, 5, 20] });
  assert.deepEqual(r.points, [20, 10, 5, 20]);
  assert.equal(r.free, 0);
  assert.throws(() => run('points', r, { points: [20, 10, 5, 21] }), /chỉ có 55 điểm/);
  assert.throws(() => run('points', r, { points: [1, 2, 3] }), /đủ 4 giá trị/);
  run('appearance', r, { head: 25, sex: 1 });
  assert.equal(r.head, 25);
  assert.equal(r.sex, 1);
  for (const head of [9, 40]) assert.throws(() => run('appearance', r, { head }), /Kiểu đầu/);
  assert.throws(() => run('appearance', r, {}), /Không có thay đổi/);
});

test('admin tasks: hand out, mark objectives done, complete and clear', () => {
  const { taskDefinitions } = require('../src/admin/actions.cjs');
  if (!taskDefinitions.length) return; // nothing captured yet; the action is still covered by its guards
  const d = taskDefinitions[0], r = role();
  run('task', r, { taskId: d.id, state: 'active' });
  assert.deepEqual(r.tasks.active[d.id].counts, d.objectives.map(() => 0));
  run('task', r, { taskId: d.id, state: 'ready' });
  assert.deepEqual(r.tasks.active[d.id].counts, d.objectives.map(v => v.need));
  run('task', r, { taskId: d.id, state: 'completed' });
  assert.equal(r.tasks.active[d.id], undefined);
  assert.ok(r.tasks.completed[d.id] > 0);
  run('task', r, { taskId: d.id, state: 'clear' });
  assert.equal(r.tasks.completed[d.id], undefined);
  assert.throws(() => run('task', r, { taskId: d.id, state: 'clear' }), /chưa nhận/);
  assert.throws(() => run('task', r, { taskId: 999999, state: 'active' }), /danh mục gốc/);
  assert.throws(() => run('task', r, { taskId: d.id, state: 'nope' }), /không hợp lệ/);
  assert.throws(() => run('task', r, { clearAll: true }), /chưa nhận nhiệm vụ nào/);
  run('task', r, { taskId: d.id, state: 'active' });
  run('task', r, { clearAll: true });
  assert.deepEqual(r.tasks, { active: {}, completed: {} });
});

test('admin guild: found, staff, fund and disband a guild across roles', () => {
  const leader = role({ id: 1, name: 'Leader' }), member = role({ id: 2, name: 'Member' });
  const ctx = { roles: () => [leader, member] };
  const g = (r, body) => ACTIONS.guild.run(r, body, { ...ctx, grant });

  assert.throws(() => g(leader, { mode: 'create', name: 'x' }), /Tên bang/);
  g(leader, { mode: 'create', name: 'Thiên', flagName: 'Cờ Bay' });
  assert.equal(leader.guildData.members[0].rank, 1);
  assert.throws(() => g(member, { mode: 'create', name: 'Thiên' }), /đã tồn tại/);
  assert.throws(() => g(leader, { mode: 'create', name: 'Khac' }), /đang ở bang/);

  g(member, { mode: 'join', guildId: leader.guildData.id });
  assert.equal(leader.guildData.members.length, 2);
  g(member, { mode: 'rank', rank: 2 });
  g(member, { mode: 'gong', gong: 5000 });
  g(member, { mode: 'title', title: 'Hộ Vệ' });
  const row = leader.guildData.members.find(m => m.id === member.id);
  assert.deepEqual([row.rank, row.gong, row.title], [2, 5000, 'Hộ Vệ']);
  // Promoting to leader must leave exactly one leader.
  g(member, { mode: 'rank', rank: 1 });
  assert.equal(leader.guildData.members.filter(m => m.rank === 1).length, 1);

  g(member, { mode: 'treasury', copper: 1_000_000 });
  assert.equal(leader.guildData.copper, 1_000_000);
  g(member, { mode: 'leave' });
  assert.equal(leader.guildData.members.length, 1);
  g(leader, { mode: 'disband' });
  assert.equal(leader.guildData, undefined);
  assert.throws(() => g(leader, { mode: 'rank', rank: 1 }), /chưa vào bang/);
});

test('admin mount state: ride, fight and skins never conflict', () => {
  const r = role({ mounts: { maxSlot: 4, rideId: 0, fightId: 0, nextId: 1, list: [] } });
  run('mount-add', r, { horseId: 12662 });
  run('mount-add', r, { horseId: 12101 });
  const [a, b] = r.mounts.list;
  run('mount-state', r, { rideId: a.id });
  assert.equal(r.mounts.rideId, a.id);
  // The same mount cannot both carry and fight for its owner.
  run('mount-state', r, { fightId: a.id });
  assert.equal(r.mounts.rideId, 0);
  assert.equal(r.mounts.fightId, a.id);
  run('mount-state', r, { rideId: b.id });
  assert.equal(r.mounts.fightId, a.id);
  run('mount-state', r, { unlockSkins: true });
  assert.ok(Object.keys(r.mounts.skins).length > 50);
  run('mount-state', r, { rideSkin: 12662 });
  assert.equal(r.mounts.rideSkin, 12662);
  run('mount-state', r, { rideSkin: 0 });
  assert.equal(r.mounts.rideSkin, 0);
  assert.throws(() => run('mount-state', r, { fightSkin: 1 }), /ảo hóa/);
  assert.throws(() => run('mount-state', r, {}), /Không có thay đổi/);
});

test('admin buffs, seals and mall limits', () => {
  const itemBuffs = require('../src/gameplay/item-buffs.cjs');
  const r = role();
  assert.throws(() => run('buffs', r, { clear: true }), /không có buff/);
  assert.throws(() => run('buffs', r, { itemId: 900001 }), /không có hiệu ứng buff/);
  run('buffs', r, { all: true });
  for (const id of Object.keys(itemBuffs.rules)) assert.ok(itemBuffs.active(r, Number(id)), `buff ${id} not active`);
  run('buffs', r, { itemId: 2018, on: false });
  assert.equal(itemBuffs.active(r, 2018), false);
  run('buffs', r, { clear: true });
  assert.equal(Object.keys(r.combat.effects).length, 0);

  run('seals', r, { days: 3 });
  assert.ok(r.langbaSeals.footUntil > Date.now() && r.langbaSeals.mountUntil > Date.now());
  run('seals', r, { kind: 'foot', days: 0 });
  assert.equal(r.langbaSeals.footUntil, 0);
  assert.ok(r.langbaSeals.mountUntil > Date.now());

  assert.throws(() => run('mall-reset', r), /chưa mua gì/);
  r.mallPurchases = { day: '2026-01-01', rows: { 7: 3 } };
  run('mall-reset', r);
  assert.equal(r.mallPurchases, undefined);
});

test('admin titles: hand any title over, take it back, choose what shows above the head', () => {
  const { definitions, holders } = require('../src/gameplay/titles.cjs');
  const r = role({ level: 1, copper: 0 });
  // Eleven characters, all stronger, so r misses both Top 10 lists on merit.
  const roster = [r, ...Array.from({ length: 11 }, (_, i) => role({ id: 10 + i, name: 'B' + i, level: 200, copper: 1e9 }))];
  const ranked = definitions.find(d => d.value), flag = definitions.find(d => d.flag);

  run('title', r, { titleId: flag.id, owned: true });
  assert.equal(r.vipTitle, true);
  // A ranking title granted by hand is held outright, however the rankings fall.
  assert.equal(holders(ranked, roster).has(r.id), false);
  run('title', r, { titleId: ranked.id, owned: true });
  assert.deepEqual(r.titlesGranted, [ranked.id]);
  assert.equal(holders(ranked, roster).has(r.id), true);
  run('title', r, { titleId: ranked.id, owned: false });
  assert.deepEqual(r.titlesGranted, []);
  assert.equal(holders(ranked, roster).has(r.id), false);

  run('title', r, { titleId: flag.id, shown: false });
  assert.deepEqual(r.titles.hidden, [flag.id]);
  run('title', r, { titleId: flag.id, shown: true });
  assert.deepEqual(r.titles.hidden, []);
  run('title', r, { showAll: false });
  assert.equal(r.titles.showAll, false);
  run('title', r, { vip: false });
  assert.equal(r.vipTitle, false);
  assert.throws(() => run('title', r, { titleId: 99, owned: true }), /Không có danh hiệu/);
  assert.throws(() => run('title', r, {}), /Không có thay đổi/);
});

test('admin titles: every kind is grantable in bulk and earned ones unlock from role state', () => {
  const { definitions, holders } = require('../src/gameplay/titles.cjs');
  const r = role();
  assert.ok(definitions.length >= 14, `only ${definitions.length} titles`);
  // Three kinds, each represented.
  for (const kind of [d => d.value, d => d.earned, d => !d.value && !d.earned && !d.flag])
    assert.ok(definitions.some(kind), 'a title kind is missing');

  run('title', r, { all: true });
  assert.equal(r.vipTitle, true);
  assert.deepEqual(r.titlesGranted.sort((a, b) => a - b), definitions.filter(d => !d.flag).map(d => d.id));
  for (const d of definitions) assert.ok(holders(d, [r]).has(r.id), `${d.name} not held after granting all`);
  run('title', r, { all: false });
  assert.equal(r.vipTitle, false);
  assert.deepEqual(r.titlesGranted, []);

  // An earned title unlocks from the state it reads, with no hand-out at all.
  const bangChu = definitions.find(d => d.name === 'Bang Chủ');
  const leader = role({ id: 9, guildData: { id: 9, members: [{ id: 9, rank: 1 }] } });
  assert.ok(holders(bangChu, [leader]).has(leader.id));
  assert.ok(!holders(bangChu, [role({ id: 8 })]).has(8));

  // Predicates read optional state from modules that may not be wired, so a bare role is safe.
  for (const d of definitions) holders(d, [{ id: 1, level: 1, copper: 0 }]);
});

test('admin materials: every upgrade item the server consumes lands in the bag', () => {
  const { upgradeItems } = require('../src/admin/actions.cjs');
  const r = role({ inventory: { pages: 10, slots: [], cooldown: 0, originalCatalogVersion: 1 } });
  assert.ok(upgradeItems.length >= 20, `only ${upgradeItems.length} upgrade items`);
  // The ones gameplay reads by id must all be there, or hand-upgrading stalls.
  const rules = require('../data/mount-rules.json'), meridian = require('../data/meridian.json');
  for (const id of [...Object.values(rules.materials), rules.advanceCharm, rules.luckyItem, meridian.itemLuck, meridian.itemLongChau, meridian.itemHoThe])
    assert.ok(upgradeItems.some(d => d.id === id), `missing upgrade item ${id}`);
  run('material-pack', r, {});
  for (const d of upgradeItems) assert.ok(r.inventory.slots.some(it => it.id === d.id), `${d.name} not granted`);
  const small = role({ inventory: { pages: 10, slots: [], cooldown: 0, originalCatalogVersion: 1 } });
  run('material-pack', small, { count: 3 });
  assert.ok(small.inventory.slots.every(it => it.count === 3));
  assert.throws(() => run('material-pack', small, { count: 0 }), AdminError);
});

test('admin mounts: add respects stable size, remove returns mount gear to the bag', () => {
  const r = role();
  run('mount-add', r, { horseId: 12662, max: true });
  run('mount-add', r, { horseId: 12101 });
  assert.equal(r.mounts.list[0].grade, growth.rules.maxGrade);
  assert.equal(r.mounts.list[1].grade, 1);
  assert.notEqual(r.mounts.list[0].id, r.mounts.list[1].id);
  assert.throws(() => run('mount-add', r, { horseId: 12101 }), /đầy/);
  assert.throws(() => run('mount-add', role(), { horseId: 1 }), /Không có thú/);
  r.mounts.list[0].gear = [{ slot: 21, id: 900021, count: 1 }];
  r.mounts.rideId = r.mounts.list[0].id;
  run('mount-remove', r, { mountId: r.mounts.list[0].id });
  assert.equal(r.mounts.list.length, 1);
  assert.equal(r.mounts.rideId, 0);
  assert.equal(r.inventory.slots.find(it => it.id === 900021).slot, 100);
});

async function startServer(port, env) {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'mct-admin-')), state = path.join(dir, 'state.json');
  const child = spawn(process.execPath, ['server/index.cjs'], {
    env: { ...process.env, OPEN_LOGIN: '1', MYSQL_URL: '', REDIS_URL: '', ADMIN_REMOTE: '', ADMIN_LOCAL: '', PORT: String(port), STATE_FILE: state, ...env },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  await once(child.stdout, 'data');
  const stop = async () => { if (child.exitCode === null) { const exit = once(child, 'exit'); child.kill(); await exit; } await fs.rm(dir, { recursive: true, force: true }); };
  return { child, state, stop };
}

test('admin panel is absent without ADMIN_TOKEN and with a short one', { timeout: 15000 }, async () => {
  for (const [port, token] of [[32191, ''], [32192, 'short']]) {
    const server = await startServer(port, { ADMIN_TOKEN: token });
    try {
      assert.equal((await fetch(`http://127.0.0.1:${port}/admin/`)).status, 404);
      assert.equal((await fetch(`http://127.0.0.1:${port}/admin-api/me`, { headers: { authorization: 'Bearer short' } })).status, 404);
    } finally { await server.stop(); }
  }
});

// Raw request, because fetch() does not let the caller choose the Host header.
function rawGet(port, route, headers) {
  return new Promise((resolve, reject) => {
    require('node:http').get({ host: '127.0.0.1', port, path: '/admin-api/' + route, headers }, res => {
      let data = ''; res.on('data', c => data += c); res.on('end', () => resolve({ status: res.statusCode, body: data ? JSON.parse(data) : null }));
    }).on('error', reject);
  });
}

test('ADMIN_LOCAL: no token on this machine, still guarded against other sites and remote clients', { timeout: 15000 }, async () => {
  const port = 32194, server = await startServer(port, { ADMIN_LOCAL: '1', ADMIN_TOKEN: '' });
  try {
    const ok = await rawGet(port, 'me', { host: `localhost:${port}`, 'x-vlcm-admin': '1' });
    assert.equal(ok.status, 200);
    assert.equal(ok.body.open, true);
    assert.equal((await rawGet(port, 'me', { host: `127.0.0.1:${port}`, 'x-vlcm-admin': '1' })).status, 200);
    assert.equal((await rawGet(port, 'me', { host: `localhost:${port}` })).status, 403); // no header: cross-site form/fetch
    assert.equal((await rawGet(port, 'me', { host: 'attacker.example', 'x-vlcm-admin': '1' })).status, 403); // DNS rebinding
    assert.equal((await rawGet(port, 'me', { host: `localhost:${port}`, 'x-vlcm-admin': '1', 'x-real-ip': '198.51.100.7' })).status, 403);

    const { token } = await (await fetch(`http://127.0.0.1:${port}/api/login`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ account: 'local' }) })).json();
    const { role } = await (await fetch(`http://127.0.0.1:${port}/api/role/create`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ token, name: 'Local', party: 1, head: 10 }) })).json();
    const res = await fetch(`http://127.0.0.1:${port}/admin-api/roles/${role.id}/basic`, { method: 'POST', headers: { 'x-vlcm-admin': '1', 'content-type': 'application/json' }, body: JSON.stringify({ level: 15 }) });
    assert.equal(res.status, 200);
    assert.equal((await res.json()).role.level, 15);
  } finally { await server.stop(); }
  // Never without a token when remote access is allowed.
  const remote = await startServer(32195, { ADMIN_LOCAL: '1', ADMIN_REMOTE: '1', ADMIN_TOKEN: '' });
  try { assert.equal((await fetch('http://127.0.0.1:32195/admin/')).status, 404); }
  finally { await remote.stop(); }
});

test('admin HTTP: create and delete characters, lock an account out of the portal', { timeout: 20000 }, async () => {
  const port = 32196, base = `http://127.0.0.1:${port}`;
  const server = await startServer(port, { ADMIN_TOKEN: TOKEN });
  const admin = async (route, body) => {
    const res = await fetch(`${base}/admin-api/${route}`, {
      method: body ? 'POST' : 'GET',
      headers: { authorization: 'Bearer ' + TOKEN, 'x-vlcm-admin': '1', 'content-type': 'application/json' },
      body: body && JSON.stringify(body),
    });
    return { status: res.status, body: await res.json() };
  };
  const portal = async (route, body) => {
    const res = await fetch(`${base}/lapi/${route}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
    return { status: res.status, body: await res.json() };
  };
  try {
    const account = 'lockme', password = 'correct-horse-battery';
    assert.equal((await portal('register', { account, password })).status, 200);

    // Create a character on that account straight from the panel.
    const created = await admin('role-create', { account, name: 'Tân Nhân', party: 2, head: 12, sex: 1 });
    assert.equal(created.status, 200, created.body.error);
    assert.equal(created.body.role.party, 2);
    assert.equal(created.body.role.head, 12);
    assert.equal((await admin('role-create', { account, name: 'Tân Nhân' })).status, 400); // name taken
    assert.equal((await admin('role-create', { account: 'nosuch', name: 'Ai Đó' })).status, 400);
    assert.equal((await admin('role-create', { account, name: '' })).status, 400);

    // The portal works until the account is locked, then stops on both paths.
    assert.equal((await portal('login', { account, password })).status, 200);
    assert.equal((await admin(`roles/${created.body.role.id}/account-lock`, { locked: true })).status, 200);
    assert.equal((await admin(`roles/${created.body.role.id}`)).body.role.accountLocked, true);
    const blocked = await portal('login', { account, password });
    assert.equal(blocked.status, 403);
    assert.match(blocked.body.error, /bị khóa/);
    assert.equal((await admin(`roles/${created.body.role.id}/account-lock`, { locked: false })).status, 200);
    assert.equal((await portal('login', { account, password })).status, 200);

    // Deleting needs the exact name and really removes the character.
    const id = created.body.role.id;
    assert.equal((await admin(`roles/${id}/delete`, { confirmName: 'wrong' })).status, 400);
    const gone = await admin(`roles/${id}/delete`, { confirmName: 'Tân Nhân' });
    assert.equal(gone.status, 200, gone.body.error);
    assert.equal(gone.body.deleted, true);
    assert.equal((await admin(`roles/${id}`)).status, 404);
    const saved = JSON.parse(await fs.readFile(server.state));
    assert.ok(!saved.roles.some(r => r.id === id));
    assert.ok(saved.accounts[account]);
  } finally { await server.stop(); }
});

test('admin HTTP: auth, loopback only, edits persist, online player refreshed or re-logged', { timeout: 20000 }, async () => {
  const port = 32193, base = `http://127.0.0.1:${port}`;
  const server = await startServer(port, { ADMIN_TOKEN: TOKEN });
  const sockets = [];
  const admin = async (route, body, headers = {}) => {
    const res = await fetch(`${base}/admin-api/${route}`, { method: body ? 'POST' : 'GET', headers: { authorization: 'Bearer ' + TOKEN, 'x-vlcm-admin': '1', 'content-type': 'application/json', ...headers }, body: body && JSON.stringify(body) });
    return { status: res.status, body: await res.json() };
  };
  const api = async (route, body) => (await fetch(`${base}/api/${route}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) })).json();
  try {
    const page = await fetch(`${base}/admin/`);
    assert.equal(page.status, 200);
    assert.match(page.headers.get('content-security-policy'), /frame-ancestors 'none'/);
    assert.equal((await admin('me', null, { authorization: 'Bearer wrong-token-wrong-token' })).status, 401);
    assert.equal((await admin('me', null, { 'x-real-ip': '203.0.113.9' })).status, 403);
    assert.equal((await admin('me', null, { 'x-vlcm-admin': '' })).status, 403); // CSRF guard
    assert.equal((await admin('me', null, { authorization: '' })).status, 401);
    // The page's own header, with an ingress basic-auth Authorization beside it.
    assert.equal((await admin('me', null, { authorization: 'Basic dXNlcjpwYXNz', 'x-vlcm-admin-token': TOKEN })).status, 200);
    assert.equal((await admin('me', null, { authorization: 'Basic dXNlcjpwYXNz', 'x-vlcm-admin-token': 'wrong-token-wrong-token' })).status, 401);
    // Raw paths a proxy would not match as /admin-api but URL parsing normalizes into it are refused.
    const raw = target => new Promise((resolve, reject) => {
      const s = require('node:net').connect(port, '127.0.0.1', () => s.end(`GET ${target} HTTP/1.1\r\nHost: 127.0.0.1\r\nX-VLCM-Admin: 1\r\nX-VLCM-Admin-Token: ${TOKEN}\r\nConnection: close\r\n\r\n`));
      let out = ''; s.on('data', d => { out += d; }); s.on('end', () => resolve(Number(out.split(' ')[1]))); s.on('error', reject);
    });
    assert.equal(await raw('/admin-api/me'), 200);
    for (const target of ['/x\\..\\admin-api/me', '/x/../admin-api/me', '/x/%2e%2e/admin-api/me', '/admin-api/./me', '/admin-api\\me']) assert.equal(await raw(target), 400, target);
    assert.equal((await admin('me')).body.open, false);
    const catalog = (await admin('catalog')).body;
    assert.ok(catalog.items.length > 50 && catalog.skills.length && catalog.mounts.length && catalog.scenes.length);

    const { token } = await api('login', { account: 'admintest' });
    const { role } = await api('role/create', { token, name: 'Admin Test', party: 1, head: 10 });
    assert.equal((await admin('roles?q=admin test')).body.roles[0].id, role.id);

    // Connect the player and enter the scene.
    const ws = new WebSocket(`ws://127.0.0.1:${port}/ws`); sockets.push(ws);
    await once(ws, 'open');
    const packets = []; ws.on('message', b => packets.push(b));
    const hello = Buffer.alloc(8 + token.length);
    hello.writeUInt16BE(3); hello.writeUInt16BE(token.length, 2); hello.write(token, 4); hello.writeInt32BE(role.id, 4 + token.length);
    const frame = (id, body) => { const b = Buffer.alloc(6 + body.length); b.writeUInt16BE(b.length); b.writeInt32BE(id, 2); body.copy(b, 6); return b; };
    ws.send(frame(1, hello));
    const until = async fn => { for (let i = 0; i < 200; i++) { if (fn()) return; await delay(10); } throw Error('timed out'); };
    await until(() => packets.some(p => p.readInt32BE(2) === 102));
    const ready = Buffer.alloc(4); ready.writeInt32BE(20001); ws.send(frame(2, ready));
    await until(() => packets.some(p => p.readInt32BE(2) === 103));
    assert.equal((await admin(`roles/${role.id}`)).body.role.online, true);

    // Live edit: the client receives its new level (S113) and bag (S241) without reconnecting.
    packets.length = 0;
    const level = await admin(`roles/${role.id}/basic`, { level: 42, copper: 5000 });
    assert.equal(level.status, 200, level.body.error);
    await until(() => packets.some(p => p.readInt32BE(2) === 113 && p.readUInt16BE(6) === 42));
    assert.equal((await admin(`roles/${role.id}/item-add`, { itemId: 900001, count: 7 })).status, 200);
    await until(() => packets.some(p => p.readInt32BE(2) === 241));
    assert.equal(ws.readyState, WebSocket.OPEN);

    // A structural edit now lands live too: refresh() re-pushes the skill list (211/1212) instead of
    // kicking, so the socket has to stay open.
    packets.length = 0;
    assert.equal((await admin(`roles/${role.id}/skills`, { level: 30 })).status, 200);
    await until(() => packets.some(p => p.readInt32BE(2) === 211));
    assert.equal(ws.readyState, WebSocket.OPEN, 'a skill edit must not disconnect the player');

    // A rename is the one case that still does, because the client caches entity names.
    const closed = once(ws, 'close');
    assert.equal((await admin(`roles/${role.id}/basic`, { name: 'Admin Renamed' })).status, 200);
    const [code] = await closed;
    assert.equal(code, 4000);

    // Invalid input and unknown targets.
    assert.equal((await admin(`roles/${role.id}/basic`, { level: 500 })).status, 400);
    assert.equal((await admin(`roles/${role.id}/nope`, {})).status, 400);
    assert.equal((await admin('roles/999999')).status, 404);

    // Everything was flushed to the state file before each response.
    const saved = JSON.parse(await fs.readFile(server.state)).roles.find(r => r.id === role.id);
    assert.equal(saved.level, 42);
    assert.equal(saved.copper, 5000);
    assert.ok(saved.inventory.slots.some(it => it.id === 900001 && it.count >= 7));
    assert.ok(Object.values(saved.known).every(k => k.level === 30));
  } finally {
    for (const ws of sockets) ws.terminate();
    await server.stop();
  }
});

// ---- new quick-admin actions: achievements and bulk quest completion -----------------------------
const achCatalog = require('../src/gameplay/achievements.cjs').loadCatalog().rows;
const allTasks = require('../data/tasks.json');

test('admin achievement: grant one by id awards points + reward title, and clears', () => {
  const r = role();
  const withTitle = achCatalog.find(a => a.title) || achCatalog[0];
  const msg = run('achievement', r, { id: withTitle.id });
  assert.match(msg, /Đã trao thành tựu/);
  assert.ok(r.achievements.completed.includes(withTitle.id), 'marked completed');
  assert.equal(r.achievements.points, withTitle.point || 0, 'points awarded');
  if (withTitle.title) assert.ok(r.achievements.titles.includes(withTitle.title), 'reward title recorded');
  assert.throws(() => run('achievement', r, { id: withTitle.id }), AdminError, 'granting twice is refused');
  run('achievement', r, { id: withTitle.id, state: 'clear' });
  assert.ok(!r.achievements.completed.includes(withTitle.id), 'cleared');
  assert.equal(r.achievements.points, 0, 'points rolled back');
});

test('admin achievement: unlockAll completes the whole catalog, clearAll wipes it', () => {
  const r = role();
  const msg = run('achievement', r, { unlockAll: true });
  assert.match(msg, /Đã mở khóa/);
  assert.equal(r.achievements.completed.length, achCatalog.length, 'every achievement completed');
  assert.equal(r.achievements.points, achCatalog.reduce((s, a) => s + (a.point || 0), 0), 'all points summed');
  run('achievement', r, { clearAll: true });
  assert.equal(r.achievements.completed.length, 0, 'progress wiped');
});

test('admin task: completeAll marks every quest done; completeChain walks the premise chain', () => {
  const r = role();
  run('task', r, { completeAll: true });
  assert.equal(Object.keys(r.tasks.completed).length, allTasks.length, 'all quests completed');
  assert.equal(Object.keys(r.tasks.active).length, 0, 'none left active');

  // Pick a quest that sits at the end of a premise chain and complete only up to it.
  const r2 = role();
  const chained = allTasks.find(d => d.premise && allTasks.some(p => p.id === d.premise));
  const msg = run('task', r2, { completeChain: true, taskId: chained.id });
  assert.match(msg, /Đã hoàn thành chuỗi/);
  assert.ok(r2.tasks.completed[chained.id], 'the target is completed');
  assert.ok(r2.tasks.completed[chained.premise], 'its premise is completed too');
});

// ---- audit log and the paged character list ------------------------------------------------------
const createAudit = require('../src/admin/audit.cjs');

test('admin audit: masks secrets, diffs snapshots, lists newest first with filters', async () => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'mct-audit-'));
  try {
    let t = Date.UTC(2026, 0, 1);
    const audit = createAudit({ file: path.join(dir, 'sub', 'audit.jsonl'), now: () => (t += 1000) });
    const before = createAudit.snapshot(role({ level: 10, copper: 5 }));
    const after = createAudit.snapshot(role({ level: 20, copper: 5 }));
    assert.deepEqual(createAudit.diff(before, after), { level: [10, 20] });
    audit.record({ action: 'basic', role: 1, name: 'An', ok: true, body: { level: 20, password: 'secret-value' }, changes: { level: [10, 20] } });
    audit.record({ action: 'delete', role: 2, name: 'Bình', ok: false, error: 'Tên xác nhận không khớp.', body: { confirmName: 'x' } });
    audit.record({ action: 'basic', role: 2, name: 'Bình', ok: true, body: { note: 'y'.repeat(5000) } });
    const all = audit.list();
    assert.equal(all.total, 3);
    assert.deepEqual(all.actions, ['basic', 'delete']);
    assert.equal(all.entries[0].role, 2);
    assert.ok(all.entries[0].body.truncated.length <= 2000);
    assert.equal(all.entries[2].body.password, '***');
    assert.ok(!(await fs.readFile(audit.file, 'utf8')).includes('secret-value'));
    assert.equal(audit.list({ ok: false }).entries[0].action, 'delete');
    assert.equal(audit.list({ role: 1 }).total, 1);
    assert.equal(audit.list({ q: 'bình' }).total, 2);
    assert.equal(audit.list({ limit: 1, offset: 1 }).entries[0].action, 'delete');
    assert.equal(createAudit({ file: '' }).record({ action: 'x' }), null);
  } finally { await fs.rm(dir, { recursive: true, force: true }); }
});

test('admin HTTP: paged, sorted character list and the audit trail of edits and refusals', { timeout: 20000 }, async () => {
  const port = 32190, base = `http://127.0.0.1:${port}`;
  const server = await startServer(port, { ADMIN_TOKEN: TOKEN, ADMIN_AUDIT_FILE: '' });
  const admin = async (route, body) => {
    const res = await fetch(`${base}/admin-api/${route}`, { method: body ? 'POST' : 'GET', headers: { authorization: 'Bearer ' + TOKEN, 'x-vlcm-admin': '1', 'content-type': 'application/json' }, body: body && JSON.stringify(body) });
    return { status: res.status, body: await res.json() };
  };
  const api = async (route, body) => (await fetch(`${base}/api/${route}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) })).json();
  try {
    const ids = [];
    for (const [i, name] of ['Gia Cát', 'Âu Dương', 'Bạch Ngọc'].entries()) {
      const { token } = await api('login', { account: `pager${i}` });
      ids.push((await api('role/create', { token, name, party: 1, head: 10 })).role.id);
    }
    assert.equal((await admin(`roles/${ids[1]}/basic`, { level: 30 })).status, 200);
    assert.equal((await admin(`roles/${ids[2]}/basic`, { level: 500 })).status, 400);

    const page1 = (await admin('roles?size=2&sort=level&dir=desc')).body;
    assert.equal(page1.total, 3);
    assert.equal(page1.pages, 2);
    assert.equal(page1.roles.length, 2);
    assert.equal(page1.roles[0].id, ids[1]);
    assert.ok('lastLoginAt' in page1.roles[0] && 'sceneName' in page1.roles[0]);
    const page2 = (await admin('roles?size=2&page=9&sort=level&dir=desc')).body;
    assert.equal(page2.page, 2);
    assert.equal(page2.roles.length, 1);
    assert.equal((await admin('roles?online=1')).body.total, 0);
    assert.equal((await admin('roles?sort=bogus')).body.sort, 'id');

    // The default audit file sits beside STATE_FILE, on the storage volume.
    const trail = (await admin('audit')).body;
    assert.equal(trail.total, 2);
    const [refused, edit] = trail.entries;
    assert.equal(refused.ok, false);
    assert.equal(refused.role, ids[2]);
    assert.ok(refused.error);
    assert.equal(edit.ok, true);
    assert.deepEqual(edit.changes.level, [1, 30]);
    assert.equal((await admin('audit?ok=1')).body.total, 1);
    assert.equal((await admin(`audit?role=${ids[1]}`)).body.entries[0].action, 'basic');
    await fs.access(path.join(path.dirname(server.state), 'admin-audit.jsonl'));
  } finally { await server.stop(); }
});

const { UNDO, undoCapture, undoRecord } = require('../src/admin/actions.cjs');
const adminHttp = require('../src/admin/http.cjs');

test('admin undo: level, money and items go back; a later change blocks it; a rename is not undoable', () => {
  const r = role({ level: 10, copper: 50 });
  // The edit as http.cjs runs it: capture, act, record.
  const edit = (name, body) => { const before = undoCapture(r); run(name, r, body); return undoRecord(before, r); };
  const level = edit('basic', { level: 30, copper: 900 });
  assert.deepEqual(level.fields.level, [10, 30]);
  assert.deepEqual(level.fields.copper, [50, 900]);
  const add = edit('item-add', { itemId: 900001, count: 3 });
  assert.equal(add.slots.length, 1);
  assert.equal(add.slots[0][1], null);
  UNDO.run(r, { revert: add });
  assert.equal(r.inventory.slots.length, 0);
  UNDO.run(r, { revert: level });
  assert.equal(r.level, 10);
  assert.equal(r.copper, 50);
  assert.equal(r.free, 5);

  // Removing part of a stack and undoing it restores the exact record.
  r.inventory.slots.push({ slot: 100, id: 900001, count: 5, stars: 2 });
  const removed = edit('item-remove', { slot: 100, count: 2 });
  UNDO.run(r, { revert: removed });
  assert.deepEqual(r.inventory.slots, [{ slot: 100, id: 900001, count: 5, stars: 2 }]);
  const gone = edit('item-remove', { slot: 100 });
  r.inventory.slots.push({ slot: 100, id: 900002, count: 1 }); // the player filled the slot again
  assert.throws(() => UNDO.run(r, { revert: gone }), e => e instanceof AdminError && /ô túi 1 đã thay đổi/.test(e.message));

  const money = edit('basic', { copper: 10 });
  r.copper = 11; // spent in game afterwards
  assert.throws(() => UNDO.run(r, { revert: money }), /đồng đã thay đổi/);
  assert.equal(edit('basic', { name: 'Tên Mới' }), null);
  assert.throws(() => UNDO.run(r, { revert: { fields: { name: ['A', 'B'] }, slots: [] } }), /không hợp lệ/);
});

test('admin undo window and audit bookkeeping: once, within 10 minutes', async () => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'mct-undo-'));
  try {
    let t = Date.UTC(2026, 0, 1);
    const audit = createAudit({ file: path.join(dir, 'a.jsonl'), now: () => t });
    const e = audit.record({ action: 'basic', role: 1, name: 'A', ok: true, revert: { fields: { level: [1, 2] }, slots: [] } });
    assert.match(e.id, /^[0-9a-f]{16}$/);
    assert.equal(audit.find(e.id).undoable, true);
    assert.equal(audit.list().entries[0].undoable, true);
    assert.ok(!('revert' in audit.list().entries[0]));
    t += 10 * 60 * 1000;
    assert.equal(audit.find(e.id).undoable, false);
    assert.equal(audit.find(e.id).expired, true);
    t -= 60 * 1000;
    audit.record({ action: 'undo', role: 1, name: 'A', ok: true, undoOf: e.id });
    assert.equal(audit.find(e.id).undone, true);
    assert.notEqual(audit.list({ action: 'basic' }).entries[0].undoneBy, null);
    assert.equal(audit.countSince(60 * 1000), 1);
  } finally { await fs.rm(dir, { recursive: true, force: true }); }
});

test('admin tokens and CSV: named roles parsed strictly; CSV opens in Excel with Vietnamese intact', () => {
  const warnings = [];
  const list = adminHttp.parseTokens('an:admin:aaaaaaaaaaaaaaaa, hotro:support:bbbbbbbbbbbbbbbb:x, bad:root:cccccccccccccccc, short:gm:abc, an:gm:dddddddddddddddd', w => warnings.push(w));
  assert.deepEqual(list.map(t => [t.name, t.role]), [['an', 'admin'], ['hotro', 'support']]);
  assert.equal(warnings.length, 3);
  assert.deepEqual(adminHttp.ROLES.support.perms, ['read', 'support']);
  const text = adminHttp.csv(['Tên', 'Ghi chú'], [['Đoàn Dự', 'a,b'], ['=HYPERLINK("x")', 'dòng\nhai'], [-5, null]]);
  assert.equal(text.charCodeAt(0), 0xFEFF);
  assert.equal(text.slice(1), 'Tên,Ghi chú\r\nĐoàn Dự,"a,b"\r\n"\'=HYPERLINK(""x"")","dòng\nhai"\r\n-5,\r\n');
  assert.equal(adminHttp.csv(['a'], [['x;y']], ';').slice(1), 'a\r\n"x;y"\r\n');
});

test('admin roles: a support token reads, kicks and teleports but gets 403 on everything else', { timeout: 20000 }, async () => {
  const port = 32216, base = `http://127.0.0.1:${port}`;
  const SUPPORT = 'support-token-0123456789', GM = 'gm-token-0123456789abc';
  const server = await startServer(port, { ADMIN_TOKEN: TOKEN, ADMIN_TOKENS: `hotro:support:${SUPPORT},dieuhanh:gm:${GM}` });
  const as = token => async (route, body) => {
    const res = await fetch(`${base}/admin-api/${route}`, { method: body ? 'POST' : 'GET', headers: { 'x-vlcm-admin-token': token, 'x-vlcm-admin': '1', 'content-type': 'application/json' }, body: body && JSON.stringify(body) });
    return { status: res.status, body: res.headers.get('content-type')?.includes('json') ? await res.json() : await res.text() };
  };
  const support = as(SUPPORT), gm = as(GM), admin = as(TOKEN);
  try {
    const { token } = await (await fetch(`${base}/api/login`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ account: 'perm' }) })).json();
    const { role } = await (await fetch(`${base}/api/role/create`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ token, name: 'Quyền', party: 1, head: 10 }) })).json();
    const me = (await support('me')).body;
    assert.deepEqual([me.actor.name, me.actor.role, me.actor.label], ['hotro', 'support', 'Hỗ trợ']);
    assert.equal((await support('roles')).status, 200);
    assert.equal((await support(`roles/${role.id}`)).status, 200);
    assert.equal((await support('overview')).status, 200);
    assert.equal((await support(`roles/${role.id}/teleport`, { scene: role.scene })).status, 200);
    assert.equal((await support(`roles/${role.id}/kick`, {})).status, 400); // allowed, but the character is offline
    for (const [route, body] of [[`roles/${role.id}/basic`, { level: 50 }], [`roles/${role.id}/item-add`, { itemId: 900001 }], [`roles/${role.id}/password`, { password: 'xxxxxxxxxx' }],
      [`roles/${role.id}/delete`, { confirmName: 'Quyền' }], ['role-create', { account: 'perm', name: 'X' }], ['bulk', { action: 'kick', ids: [role.id] }],
      ['audit/0123456789abcdef/undo', {}], ['export?kind=roles', null]]) {
      const res = await support(route, body || undefined);
      assert.equal(res.status, 403, route);
      assert.match(res.body.error, /Hỗ trợ không được phép/);
    }
    // A gm edits and runs bulk, but cannot touch accounts.
    assert.equal((await gm(`roles/${role.id}/basic`, { level: 20 })).status, 200);
    assert.equal((await gm(`roles/${role.id}/account-lock`, { locked: true })).status, 403);
    assert.equal((await admin('roles/' + role.id)).body.role.level, 20);
    const trail = (await admin('audit?size=100')).body.entries;
    assert.deepEqual(trail.filter(e => e.ok).map(e => [e.action, e.actor]), [['basic', 'dieuhanh'], ['teleport', 'hotro']]);
    // Refusals are on record too: the offline kick and every 403 on the character.
    assert.deepEqual(trail.filter(e => !e.ok).map(e => [e.action, e.actor]).reverse(),
      [['kick', 'hotro'], ['basic', 'hotro'], ['item-add', 'hotro'], ['password', 'hotro'], ['delete', 'hotro'], ['account-lock', 'dieuhanh']]);
    assert.equal(trail.find(e => e.action === 'password').body.password, '***');
    assert.equal((await as('wrong-token-0123456789')('me')).status, 401);
  } finally { await server.stop(); }
});

test('admin HTTP: overview matches /healthz; bulk to 100 characters; undo; export; ES modules served', { timeout: 60000 }, async () => {
  const port = 32217, base = `http://127.0.0.1:${port}`;
  const server = await startServer(port, { ADMIN_TOKEN: TOKEN });
  const admin = async (route, body) => {
    const res = await fetch(`${base}/admin-api/${route}`, { method: body ? 'POST' : 'GET', headers: { authorization: 'Bearer ' + TOKEN, 'x-vlcm-admin': '1', 'content-type': 'application/json' }, body: body && JSON.stringify(body) });
    return { status: res.status, headers: res.headers, raw: Buffer.from(await res.arrayBuffer()) };
  };
  const json = async (route, body) => { const r = await admin(route, body); return { status: r.status, body: JSON.parse(r.raw.toString('utf8')) }; };
  const api = async (route, body) => (await fetch(`${base}/api/${route}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) })).json();
  try {
    const ids = [];
    for (let i = 0; i < 101; i++) {
      const { token } = await api('login', { account: `bulk${i}` });
      ids.push((await api('role/create', { token, name: i ? `Đoàn Dự ${i}` : '=SUM(1)', party: 1, head: 10 })).role.id);
    }

    const hz = await (await fetch(`${base}/healthz`)).json();
    const ov = (await json('overview')).body;
    assert.equal(ov.characters, 101);
    assert.equal(ov.online, 0);
    assert.equal(ov.health.connections, hz.connections);
    assert.deepEqual(ov.health.storage, hz.storage);
    assert.equal(ov.health.instances, hz.instances);
    assert.deepEqual(Object.keys(ov.health).sort(), Object.keys(hz).sort());
    assert.ok(ov.samples.length >= 1);

    // Preview, then one item to 100 characters, each with its own audit row.
    const hundred = ids.slice(1);
    const preview = (await json('bulk', { action: 'item-add', ids: [...hundred, 999999], body: { itemId: 9150, count: 1 }, dryRun: true })).body.preview;
    assert.equal(preview.length, 101);
    assert.equal(preview.at(-1).missing, true);
    assert.equal((await json('audit')).body.total, 0); // a preview writes nothing
    const before = (await json(`roles/${hundred[0]}`)).body.role.bag.length;
    const run = (await json('bulk', { action: 'item-add', ids: [...hundred, 999999], body: { itemId: 9150, count: 1 } })).body;
    assert.equal(run.done, 100);
    assert.equal(run.failed, 1);
    assert.equal(run.results.at(-1).error, 'Không tìm thấy nhân vật.');
    assert.ok(run.results[0].undo.id);
    const trail = (await json('audit?action=item-add&size=200')).body;
    assert.equal(trail.total, 100);
    assert.deepEqual(new Set(trail.entries.map(e => e.role)), new Set(hundred));
    assert.ok(trail.entries.every(e => e.undoable && e.actor === 'admin'));
    assert.equal((await json(`roles/${hundred[0]}`)).body.role.bag.length, before + 1);
    assert.equal((await json('bulk', { action: 'basic', ids: [ids[1]], body: { name: 'X' } })).status, 400);
    assert.equal((await json('bulk', { action: 'delete', ids: [ids[1]] })).status, 400);
    assert.equal((await json('bulk', { action: 'kick', ids: Array.from({ length: 501 }, (_, i) => i + 1) })).status, 400);

    // Undo: once, from the audit id the edit returned.
    const edit = (await json(`roles/${ids[1]}/basic`, { level: 40, gold: 5 })).body;
    assert.ok(edit.undo.id);
    const undone = await json(`audit/${edit.undo.id}/undo`, {});
    assert.equal(undone.status, 200);
    assert.equal(undone.body.role.level, 1);
    assert.match(undone.body.message, /Đã hoàn tác/);
    assert.equal((await json(`audit/${edit.undo.id}/undo`, {})).status, 400);
    const item = run.results.find(r => r.id === ids[2]).undo.id;
    assert.equal((await json(`audit/${item}/undo`, {})).body.role.bag.some(it => it.id === 9150), false);
    assert.equal((await json('audit/0123456789abcdef/undo', {})).status, 400);
    const last = (await json('audit')).body.entries[0];
    assert.equal(last.action, 'undo');
    assert.ok(last.undoOf);

    // Export: CSV with BOM for Excel (formula text neutralised), JSON, filters applied, audit too.
    const csv = await admin('export?kind=roles&q=doan%20du%201&sort=id');
    assert.equal(csv.status, 200);
    assert.match(csv.headers.get('content-disposition'), /attachment; filename="nhan-vat-\d{4}-\d{2}-\d{2}\.csv"/);
    assert.deepEqual([...csv.raw.subarray(0, 3)], [0xEF, 0xBB, 0xBF]);
    const lines = csv.raw.toString('utf8').slice(1).split('\r\n');
    assert.equal(lines[0], 'ID,Tên nhân vật,Tài khoản,Cấp,Phái,Mã bản đồ,Bản đồ,Online,VIP,Tài khoản bị khóa,Đăng nhập cuối');
    assert.ok(lines[1].startsWith(`${ids[1]},Đoàn Dự 1,bulk1,`));
    assert.equal(lines.filter(Boolean).length - 1, 12); // 1, 10–19, 100
    const formula = (await admin('export?kind=roles&q=sum&sep=;')).raw.toString('utf8');
    assert.match(formula, /;'=SUM\(1\);/);
    const all = JSON.parse((await admin('export?kind=roles&format=json')).raw.toString('utf8'));
    assert.equal(all.total, 101);
    assert.equal(all.rows[1].name, 'Đoàn Dự 1');
    const auditCsv = (await admin('export?kind=audit')).raw.toString('utf8');
    assert.ok(auditCsv.split('\r\n')[0].endsWith('Thông báo,Thay đổi'));

    // The page loads its scripts as modules from /admin/js/, with no inline script allowed.
    const page = await fetch(`${base}/admin/`);
    assert.doesNotMatch(page.headers.get('content-security-policy'), /script-src[^;]*unsafe-inline/);
    const html = await page.text();
    assert.match(html, /<script type="module" src="\/admin\/js\/main\.js"><\/script>/);
    assert.equal((html.match(/<script/g) || []).length, 1);
    for (const name of ['main', 'dom', 'api', 'state', 'labels', 'overview', 'roles', 'role', 'reports', 'audit', 'palette']) {
      const res = await fetch(`${base}/admin/js/${name}.js`);
      assert.equal(res.status, 200, name);
      assert.match(res.headers.get('content-type'), /^text\/javascript/);
    }
    assert.equal((await fetch(`${base}/admin/js/missing.js`)).status, 404);
    assert.equal((await fetch(`${base}/admin/js/..%2Fadmin.html`)).status, 404);
    assert.equal((await fetch(`${base}/admin/js/Main.JS`)).status, 404);
  } finally { await server.stop(); }
});

test('admin test presets: level gate, bag room, the feature items, never a lower level; unknown preset refused', () => {
  const { TEST_PRESETS } = require('../src/admin/actions.cjs');
  for (const p of TEST_PRESETS) {
    const r = role({ level: 10, copper: 0 });
    const message = run('test-preset', r, { preset: p.key });
    assert.match(message, /^Gói test /, p.key);
    assert.equal(r.level, Math.max(10, p.level || 0), p.key);
    const ids = new Set(r.inventory.slots.filter(it => it.slot >= 100).map(it => it.id));
    for (const id of p.items()) assert.ok(ids.has(id), `${p.key} gives ${id}`);
    assert.ok(r.free >= 0);
  }
  const guild = role({ level: 50, copper: 5 });
  run('test-preset', guild, { preset: 'bang-hoi' });
  assert.equal(guild.level, 50); // never lowered
  assert.equal(guild.copper, 1_000_000);
  const mount = role();
  run('test-preset', mount, { preset: 'thu-cuoi' });
  assert.equal(mount.mounts.list.length, 1);
  const forge = role();
  run('test-preset', forge, { preset: 'ren-trang-bi' });
  assert.ok(forge.inventory.slots.some(it => it.slot < 21));
  assert.throws(() => run('test-preset', role(), { preset: 'nope' }), e => e instanceof AdminError && /Không có gói test/.test(e.message));
});
