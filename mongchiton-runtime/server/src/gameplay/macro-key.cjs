// Anti-macro packet signing, build c4e0fb041d42 only (enums MacroKy / MacroKey in chunk-NRLTKW3R, handler in
// chunk-4QSWYF5Q `bindPackets`; the mirrored build 7c1bebf98598 has none of it).
//   S 10681 MacroKey 16 raw key bytes. The client keeps them as an HMAC key, resets its counter to 0 and answers:
//   C 10680 MacroKy  u8 1 (key accepted)
// From then on the client appends a 9-byte trailer to every Attack (6), Cast (200) and Walk (10061) body:
//   u32 seq (starts at 1, +1 per signed packet), u32 mac, u8 trust
// where mac = the first 4 bytes (big-endian) of HMAC-SHA256(key, i32 packet id | u32 seq | body | u8 trust) and trust
// is 1 for a real input event within 500 ms, 2 for a synthetic event, 3 when automation was detected (`Cr()`).
// The hash is the SHA-256 in chunk-MHXCYSWN (export `a`, the same one the resource cipher uses).
// Never recorded on the original. LOCAL: this server never sends S10681, so the client never signs and the
// fixed body sizes in codec.cjs validate() (6, 200, 10061) stay as they are. A stray C10680 is consumed. `sign` and
// `strip` document the trailer and are ready if an anti-bot check is ever wanted; turning it on would also need
// validate() to accept the 9 extra bytes on those three ids.
const crypto = require('node:crypto');
const { isLive } = require('../build.cjs');

const C_ACK = 10680, S_KEY = 10681;
const SIGNED = new Set([6, 200, 10061]);
const TRAILER = 9, KEY_BYTES = 16;
const TRUST = { USER: 1, SYNTHETIC: 2, AUTOMATION: 3 };

function mac(key, id, seq, body, trust) {
  const msg = Buffer.alloc(8 + body.length + 1);
  msg.writeInt32BE(id, 0);
  msg.writeUInt32BE(seq >>> 0, 4);
  Buffer.from(body).copy(msg, 8);
  msg[8 + body.length] = trust;
  return crypto.createHmac('sha256', key).update(msg).digest().readUInt32BE(0);
}

// The trailer the client would append to `body` (for tests and a future check).
function sign(key, id, seq, body, trust = TRUST.USER) {
  const t = Buffer.alloc(TRAILER);
  t.writeUInt32BE(seq >>> 0, 0);
  t.writeUInt32BE(mac(key, id, seq, body, trust), 4);
  t[8] = trust;
  return Buffer.concat([Buffer.from(body), t]);
}

// Splits a signed body: { body, seq, trust, ok } where ok says the mac matches and seq is after `last`.
function strip(key, id, signed, last = 0) {
  if (!SIGNED.has(id) || signed.length < TRAILER) return null;
  const body = signed.subarray(0, signed.length - TRAILER), t = signed.subarray(signed.length - TRAILER);
  const seq = t.readUInt32BE(0), trust = t[8];
  const ok = seq > last && t.readUInt32BE(4) === mac(key, id, seq, body, trust);
  return { body, seq, trust, ok };
}

module.exports = function createMacroKey({ build } = {}) {
  const live = isLive(build);
  function handle(ws, id, b) {
    if (!live || id !== C_ACK) return false;
    if (b.length !== 1) throw Error('macro key ack length');
    return true; // nothing to do: S10681 is never sent here
  }
  return { handle };
};
Object.assign(module.exports, { sign, strip, mac, SIGNED, TRAILER, KEY_BYTES, TRUST, C_ACK, S_KEY });
