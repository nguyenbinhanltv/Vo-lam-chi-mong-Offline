// Anti-macro signing (build c4e0fb041d42, chunk-4QSWYF5Q): the server never hands out a key, consumes a stray ack,
// and its trailer helpers match the client's own HMAC construction.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const { MIRROR, LIVE } = require('../src/build.cjs');
const createMacroKey = require('../src/gameplay/macro-key.cjs');
const { sign, strip, TRAILER, TRUST } = createMacroKey;

// The client's `Yo` + `Lr`: inner pad key^0x36, outer pad key^0x5c (64 bytes), SHA-256 twice, first 4 bytes.
function clientMac(key, msg) {
  const ke = new Uint8Array(64), sn = new Uint8Array(64);
  for (let i = 0; i < 64; i++) { const k = i < key.length ? key[i] : 0; ke[i] = k ^ 0x36; sn[i] = k ^ 0x5c; }
  const sha = b => crypto.createHash('sha256').update(b).digest();
  const inner = sha(Buffer.concat([ke, msg]));
  return sha(Buffer.concat([sn, inner])).readUInt32BE(0);
}

test('sign builds the client trailer and strip checks it', () => {
  const key = Buffer.from('00112233445566778899aabbccddeeff', 'hex');
  const body = Buffer.from([0, 0, 0, 7, 0, 0, 0, 9]); // a cast body
  const signed = sign(key, 200, 1, body, TRUST.USER);
  assert.equal(signed.length, body.length + TRAILER);
  const msg = Buffer.concat([Buffer.from([0, 0, 0, 200, 0, 0, 0, 1]), body, Buffer.from([1])]);
  assert.equal(signed.readUInt32BE(body.length + 4), clientMac(key, msg));
  assert.deepEqual(strip(key, 200, signed), { body, seq: 1, trust: 1, ok: true });
  assert.equal(strip(key, 200, signed, 1).ok, false, 'a replayed seq fails');
  const bad = Buffer.from(signed); bad[0] ^= 1;
  assert.equal(strip(key, 200, bad).ok, false, 'a changed body fails');
  assert.equal(strip(key, 3, signed), null, 'only Attack, Cast and Walk are signed');
});

test('consumes a stray ack on the live build; dormant on the mirror', () => {
  assert.equal(createMacroKey({ build: LIVE }).handle({ role: {} }, 10680, Buffer.from([1])), true);
  assert.throws(() => createMacroKey({ build: LIVE }).handle({ role: {} }, 10680, Buffer.alloc(0)), /length/);
  assert.equal(createMacroKey({ build: MIRROR }).handle({ role: {} }, 10680, Buffer.from([1])), false);
  assert.equal('login' in createMacroKey({ build: LIVE }), false, 'S10681 is never pushed');
});
