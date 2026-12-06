// "Sự kiện" event-bar button (build c4e0fb041d42, main.js ZZ): S1196 page link + banner list, C1197 seen.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { Writer } = require('../src/network/codec.cjs');
const { MIRROR, LIVE } = require('../src/build.cjs');
const createEventPage = require('../src/gameplay/event-page.cjs');

function harness(build = LIVE, origin = 'http://127.0.0.1:3210') {
  const sent = []; let saves = 0;
  const m = createEventPage({ send: (ws, id, fn) => { const w = new Writer(); fn(w); sent.push({ id, b: w.bytes() }); },
    save: () => saves++, build });
  return { m, sent, ws: { origin, role: { id: 1 } }, saves: () => saves };
}
// The client's reader pvt: u8 flags, str page, u8 n x {str slug, str name, u8 kind}.
function read(b) {
  let o = 0;
  const u8 = () => b[o++], str = () => { const n = b.readUInt16BE(o); const t = b.toString('utf8', o + 2, o + 2 + n); o += 2 + n; return t; };
  const flags = u8(), page = str(), list = [];
  for (let n = u8(); n > 0; n--) list.push({ slug: str(), name: str(), kind: u8() });
  assert.equal(o, b.length, 'the reader takes the whole body');
  return { flags, page, list };
}

test('S1196 shows the button with a dot and the banner list until C1197 marks the list seen', () => {
  const h = harness();
  h.m.login(h.ws);
  const first = read(h.sent.at(-1).b);
  assert.equal(h.sent.at(-1).id, 1196);
  assert.equal(first.flags, 3);
  assert.equal(first.page, 'http://127.0.0.1:3210/su-kien/');
  assert.match(first.page, /^https?:\/\/[^\s?#]+$/, 'the client drops any page that fails its check');
  assert.ok(first.list.length >= 1);
  assert.ok(first.list.every(e => /^[a-z0-9-]+$/.test(e.slug) && e.name && e.kind !== 2));
  assert.equal(h.m.handle(h.ws, 1197, Buffer.alloc(0)), true);
  assert.equal(h.saves(), 1);
  h.m.handle(h.ws, 1197, Buffer.alloc(0));
  assert.equal(h.saves(), 1, 'seeing it again saves nothing');
  h.m.login(h.ws);
  assert.deepEqual(read(h.sent.at(-1).b), { flags: 1, page: first.page, list: [] });
  assert.throws(() => h.m.handle(h.ws, 1197, Buffer.from([0])), /length/);
});

test('dormant on the mirrored build and without a usable origin', () => {
  const mirror = harness(MIRROR);
  mirror.m.login(mirror.ws);
  assert.equal(mirror.sent.length, 0);
  assert.equal(mirror.m.handle(mirror.ws, 1197, Buffer.alloc(0)), false);
  const bare = harness(LIVE, '');
  bare.m.login(bare.ws);
  assert.equal(bare.sent.length, 0);
});

test('the /su-kien/ page lists every event, escapes text and marks the clicked one', () => {
  const { m } = harness();
  const html = m.render(m.list[0].slug);
  for (const e of m.list) assert.ok(html.includes(`id="${e.slug}"`));
  assert.ok(html.includes('class="is-focus"'));
  const odd = createEventPage({ send() {}, save() {}, build: LIVE, doubleExp: { windows: [] },
    giftEvents: { events: [{ id: 9, name: '<b>x</b>', desc: 'a & b', tiers: [] }] } });
  const out = odd.render('"><script>');
  assert.ok(out.includes('&lt;b&gt;x&lt;/b&gt;') && out.includes('a &amp; b'));
  assert.ok(!out.includes('<script>') && !out.includes('class="is-focus"'));
});
