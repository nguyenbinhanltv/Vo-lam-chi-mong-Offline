// Quest-gated features are reported open (gameplay/unlocks.cjs, weapon.cjs) and the serve-time
// client patches (client-patches.cjs). See docs/FEATURE-UNLOCKS.md.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { spawn } = require('node:child_process');
const { once } = require('node:events');
const fs = require('node:fs/promises'), fsSync = require('node:fs'), os = require('node:os'), path = require('node:path');
const { WebSocket } = require('ws');
const { Writer } = require('../src/network/codec.cjs');
const Unlocks = require('../src/gameplay/unlocks.cjs');
const { MIRROR, LIVE } = require('../src/build.cjs');
const Weapon = require('../src/gameplay/weapon.cjs');
const { createPatcher, PATCHES, PATCHES_BY_BUILD, count } = require('../src/client-patches.cjs');

const CDN = path.join(__dirname, '../../client/cdn-mct.tepaylink.vn/h5');
const mirror = (file) => fsSync.readFileSync(path.join(CDN, file), 'utf8');

function readFeatures(body) {
  const ids = new Map();
  for (let i = 0, n = body.readUInt16BE(0), at = 2; i < n; i++, at += 9) ids.set(body.readInt32BE(at), { open: body[at + 4], request: body.readInt32BE(at + 5) });
  return ids;
}

function setup(level, build = MIRROR) {
  const sent = [];
  const send = (ws, id, fn) => { const w = new Writer(); fn(w); sent.push({ id, b: w.bytes() }); };
  const weapon = Weapon({ send, save() {}, inventory: { snapshot() {}, grant: () => true } });
  const unlocks = Unlocks({ send, weapon, build });
  const ws = { ready: true, role: { id: 1, name: 'Thử', level } };
  return { sent, weapon, unlocks, ws, last: (id) => sent.filter((p) => p.id === id).at(-1) };
}

test('login reports every quest-gated feature open in S1190', () => {
  const env = setup(1);
  env.unlocks.login(env.ws);
  const map = readFeatures(env.last(1190).b);
  assert.deepEqual([...map.keys()].sort(), [...Unlocks.OPEN].sort());
  for (const id of [2002, 2064, 2070, 2077, 2090, 2092]) assert.equal(map.get(id)?.open, 1, 'feature ' + id);
  // Operator switches with no server system behind them stay closed (absent from the list).
  // Feature 1 is open: it shows the event-bar "Nhận quà" button backed by gift.cjs.
  assert.equal(map.get(1)?.open, 1, 'feature 1');
  for (const id of [105, 107, 2099, 2221, 3004, 3005]) assert.equal(map.has(id), false, 'feature ' + id);
});

test('the live build also opens 990335 (buff cooldown row) and 9142 (Công bố tỷ lệ)', () => {
  const env = setup(1, LIVE);
  env.unlocks.login(env.ws);
  const map = readFeatures(env.last(1190).b);
  assert.deepEqual([...map.keys()].sort(), [...Unlocks.OPEN, 990335, 9142].sort());
  assert.equal(map.get(9142).open, 1);
  assert.equal(map.get(990335).open, 1);
});

// Build c4e0fb041d42 lists 17 Công pháp tabs (main.js `ao`), each shown only while its feature is open. This server has
// Dịch Cân Kinh, Độc Cô 9 Kiếm and GL 18 Chưởng; the others need a server-sent balance table (e.g. S735 JyTable) that
// was never recorded, so their features stay closed and the client never sends their packets.
test('the Công pháp tabs without a server side stay closed on the live build', () => {
  const env = setup(1, LIVE);
  env.unlocks.login(env.ws);
  const map = readFeatures(env.last(1190).b);
  for (const id of [2090, 2070, 2077]) assert.equal(map.get(id)?.open, 1, 'tab feature ' + id);
  for (const id of [2068, 2071, 2072, 2073, 2074, 2079, 2433, 2076, 2066, 2078, 2067, 2080, 2117, 2075])
    assert.equal(map.has(id), false, 'tab feature ' + id);
});

// 12 Con Giáp (feature 2060, con-giap.cjs) has no zodiac table here, so its character tab stays hidden.
test('the 12 Con Giáp tab stays closed on the live build', () => {
  const env = setup(99, LIVE);
  env.unlocks.login(env.ws);
  assert.equal(readFeatures(env.last(1190).b).has(2060), false);
});

test('the first ám khí and bow come with level 14 and 60, without any quest', () => {
  const env = setup(13);
  env.unlocks.login(env.ws);
  assert.equal(env.ws.role.weapon.hidden.id, 0, 'below 14 the level gate holds');
  assert.equal(env.last(781), undefined, 'nothing granted, nothing re-sent');
  env.ws.role.level = 14;
  env.unlocks.tick(env.ws);
  assert.equal(env.ws.role.weapon.hidden.id, 1);
  assert.equal(env.last(781).b[0], 1, 'S781 have = 1, so the client opens the Binh khí tab');
  assert.equal(env.ws.role.weapon.bow.id, 0);
  const before = env.sent.length;
  env.unlocks.tick(env.ws);
  assert.equal(env.sent.length, before, 'same level: no repeat');
  env.ws.role.level = 60;
  env.unlocks.tick(env.ws);
  assert.equal(env.ws.role.weapon.bow.id, 1);
  assert.equal(env.last(785).b.readInt32BE(0), 1, 'S785 bow id > 0 opens the Cung tab');
});

test('an owned weapon is never reset by the unlock', () => {
  const env = setup(80);
  env.weapon.grant(env.ws.role, 'hidden', 9);
  env.weapon.grant(env.ws.role, 'bow', 5);
  assert.equal(env.weapon.unlock(env.ws.role), false);
  assert.equal(env.ws.role.weapon.hidden.id, 9);
  assert.equal(env.ws.role.weapon.bow.id, 5);
});

test('every client patch matches its mirrored file exactly once', () => {
  assert.ok(PATCHES.length > 0);
  for (const p of PATCHES) {
    const text = mirror(p.file);
    assert.equal(count(text, p.find), 1, p.id + ' find');
    assert.equal(count(text, p.replace), 0, p.id + ' replace already present');
  }
  const patcher = createPatcher({ enabled: true, warn: () => assert.fail('no warning expected') });
  for (const file of patcher.files) {
    const own = PATCHES.filter((p) => p.file === file);
    const r = patcher.apply(file, mirror(file));
    assert.deepEqual(r.applied, own.map((p) => p.id));
    assert.match(r.etag, /^"vlcm-[0-9a-f]{20}"$/);
    for (const p of own) assert.equal(count(r.text, p.replace), 1, p.id);
    assert.equal(patcher.apply(file, mirror(file)), r, 'second call is served from the cache');
  }
});

test('the live build patches match its mirrored files exactly once and carry the same texts', () => {
  const live = PATCHES_BY_BUILD.c4e0fb041d42;
  const liveDir = path.join(__dirname, '../../client/cdn-mct.tepaylink.vn/h5/v/c4e0fb041d42');
  if (!fsSync.existsSync(liveDir)) return; // the live mirror is optional (fetch-assets --build=c4e0fb041d42)
  for (const p of live) {
    const text = mirror(p.file);
    assert.equal(count(text, p.find), 1, p.id + ' find');
  }
  const ids = new Set(live.map((p) => p.id));
  for (const p of PATCHES_BY_BUILD['7c1bebf98598']) assert.ok(ids.has(p.id), 'live build lacks ' + p.id);
  const patcher = createPatcher({ enabled: true, patches: live, warn: () => assert.fail('no warning expected') });
  for (const file of patcher.files) {
    const r = patcher.apply(file, mirror(file));
    assert.deepEqual(r.applied, live.filter((p) => p.file === file).map((p) => p.id));
  }
});

test('a patch that stops matching falls back to the unpatched file with one warning', () => {
  const warnings = [];
  const patches = [
    { id: 'ok', file: 'a.js', find: 'alpha', replace: 'ALPHA' },
    { id: 'gone', file: 'a.js', find: 'missing', replace: 'X' },
    { id: 'twice', file: 'b.js', find: 'x', replace: 'y' },
  ];
  const patcher = createPatcher({ enabled: true, patches, warn: (m) => warnings.push(m) });
  const a = patcher.apply('a.js', 'alpha beta');
  assert.deepEqual(a, { text: 'alpha beta', applied: [], etag: null }, 'all-or-nothing per file');
  patcher.apply('a.js', 'alpha beta');
  assert.equal(warnings.length, 1, 'warned once per file content');
  assert.match(warnings[0], /a\.js: gone \(khớp 0 lần/);
  assert.equal(patcher.apply('b.js', 'x x').text, 'x x');
  assert.match(warnings[1], /twice \(khớp 2 lần/);
  assert.equal(patcher.apply('c.js', 'alpha').text, 'alpha', 'files without patches pass through');
  // A literal `$&` in a replacement must not be expanded.
  const dollar = createPatcher({ enabled: true, patches: [{ id: 'd', file: 'd.js', find: 'q', replace: '$&$1' }] });
  assert.equal(dollar.apply('d.js', 'aqb').text, 'a$&$1b');
});

test('CLIENT_PATCHES=0 disables the layer', () => {
  const env = process.env.CLIENT_PATCHES;
  process.env.CLIENT_PATCHES = '0';
  try {
    const patcher = createPatcher();
    assert.equal(patcher.enabled, false);
    const file = PATCHES[0].file, text = mirror(file);
    assert.deepEqual(patcher.apply(file, text), { text, applied: [], etag: null });
  } finally {
    if (env === undefined) delete process.env.CLIENT_PATCHES; else process.env.CLIENT_PATCHES = env;
  }
});

// --- black box: a real server on 41711 (patched) and 41712 (CLIENT_PATCHES=0) --------------------
function frame(id, body) { const b = Buffer.alloc(6 + body.length); b.writeUInt16BE(b.length); b.writeInt32BE(id, 2); body.copy(b, 6); return b; }
const delay = (ms) => new Promise((r) => setTimeout(r, ms));
async function until(fn) { for (let i = 0; i < 300; i++) { const v = fn(); if (v) return v; await delay(10); } throw Error('timed out'); }

test('a real server reports the features at login and serves the mirror plus only the patches', { timeout: 60000 }, async () => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'mct-unlocks-'));
  const kids = [], sockets = [];
  const serve = async (port, extra) => {
    const child = spawn(process.execPath, ['server/index.cjs'], {
      cwd: path.join(__dirname, '../..'),
      env: { ...process.env, OPEN_LOGIN: '1', OFFLINE: '1', MYSQL_URL: '', REDIS_URL: '', PORT: String(port), STATE_FILE: path.join(dir, port + '.json'), SAVE_INTERVAL_MS: '60000', CLIENT_PATCHES: '', ...extra },
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    kids.push(child);
    await once(child.stdout, 'data');
  };
  try {
    await serve(41711, {});
    await serve(41712, { CLIENT_PATCHES: '0' });
    // Login: S1190 lists the opened features; a level-1 character does not own an ám khí yet.
    const api = async (route, body) => (await fetch(`http://127.0.0.1:41711/api/${route}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) })).json();
    const { token } = await api('login', { account: 'mo-khoa' });
    const { role } = await api('role/create', { token, name: 'MoKhoa', party: 1, head: 10 });
    const ws = new WebSocket('ws://127.0.0.1:41711/ws'); sockets.push(ws);
    await once(ws, 'open');
    const messages = []; ws.on('message', (b) => messages.push(b));
    const hello = Buffer.alloc(8 + Buffer.byteLength(token)); hello.writeUInt16BE(3); hello.writeUInt16BE(Buffer.byteLength(token), 2); hello.write(token, 4); hello.writeInt32BE(role.id, 4 + Buffer.byteLength(token));
    ws.send(frame(1, hello));
    await until(() => messages.some((b) => b.readInt32BE(2) === 102));
    const ready = Buffer.alloc(4); ready.writeInt32BE(role.scene || 20001); ws.send(frame(2, ready));
    const features = await until(() => messages.find((b) => b.readInt32BE(2) === 1190));
    const map = readFeatures(features.subarray(6));
    for (const id of Unlocks.OPEN) assert.equal(map.get(id)?.open, 1, 'feature ' + id);
    const s781 = await until(() => messages.find((b) => b.readInt32BE(2) === 781));
    assert.equal(s781[6], 0, 'level 1: the level-14 gate still holds');

    // Served files: patched ones differ from the unpatched serve only by the replacements.
    const get = (port, file, headers) => fetch(`http://127.0.0.1:${port}/cdn/${file}`, { headers });
    for (const file of new Set(PATCHES.map((p) => p.file))) {
      const patchedRes = await get(41711, file), plainRes = await get(41712, file);
      const patched = await patchedRes.text(), plain = await plainRes.text();
      const own = PATCHES.filter((p) => p.file === file);
      for (const p of own) { assert.equal(count(plain, p.find), 1, p.id); assert.equal(count(patched, p.replace), 1, p.id); }
      let reverted = patched;
      for (const p of own) reverted = reverted.replace(p.replace, () => p.find);
      assert.equal(reverted, plain, file + ' differs only by its patches');
      assert.equal(patchedRes.headers.get('cache-control'), 'no-cache');
      const etag = patchedRes.headers.get('etag');
      assert.match(etag, /^"vlcm-/);
      assert.equal((await get(41711, file, { 'If-None-Match': etag })).status, 304);
      assert.equal(plainRes.headers.get('etag'), null, 'CLIENT_PATCHES=0 serves the plain file');
    }
    // An unpatched file is identical on both servers.
    const other = 'v/7c1bebf98598/src/chunk-BL6TMPPL.js';
    assert.equal(await (await get(41711, other)).text(), await (await get(41712, other)).text());
  } finally {
    for (const s of sockets) s.terminate();
    for (const c of kids) if (c.exitCode === null) { const e = once(c, 'exit'); c.kill(); await e; }
    await fs.rm(dir, { recursive: true, force: true });
  }
});
