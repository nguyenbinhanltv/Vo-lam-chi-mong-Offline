// Shared helpers for the traffic capture tools (capture-ws.cjs, capture-decode.cjs).
// See docs/CAPTURE.md.
//
// A capture file is JSON Lines. The first line is {"meta": {...}}; every other line is one
// WebSocket message: {"t": <ms since start>, "dir": "C"|"S", "ws": <socket url>, "b64": <payload>}.
// "C" is client -> server, "S" is server -> client. A message carries one or more game frames:
// u16 length (including the 6-byte header) | i32 packet id | body, big-endian (network/codec.cjs).
const fs = require('node:fs');
const path = require('node:path');

const HEADER = 6;

// Splits one WebSocket payload into frames. `rest` holds trailing bytes that do not form a whole
// frame (the game never splits a frame across messages, so a non-empty rest means "not game data").
function splitFrames(buf) {
  const frames = [];
  let o = 0;
  while (o + HEADER <= buf.length) {
    const len = buf.readUInt16BE(o);
    if (len < HEADER || o + len > buf.length) break;
    frames.push({ id: buf.readInt32BE(o + 2), body: buf.subarray(o + HEADER, o + len) });
    o += len;
  }
  return { frames, rest: buf.length - o };
}

// True when a payload is made only of whole game frames, i.e. it belongs to the game socket.
function isGamePayload(buf) {
  if (buf.length < HEADER) return false;
  const { frames, rest } = splitFrames(buf);
  return frames.length > 0 && rest === 0;
}

function readCapture(file) {
  const lines = fs.readFileSync(file, 'utf8').split('\n').filter(Boolean);
  let meta = {};
  const messages = [];
  for (const line of lines) {
    const row = JSON.parse(line);
    if (row.meta) meta = { ...meta, ...row.meta };
    else if (row.b64 !== undefined) messages.push({ ...row, buf: Buffer.from(row.b64, 'base64') });
  }
  return { meta, messages };
}

// Flattens a capture into packets: {t, dir, id, body, ws}.
function packetsOf(capture) {
  const out = [];
  for (const m of capture.messages) {
    for (const f of splitFrames(m.buf).frames) out.push({ t: m.t, dir: m.dir, ws: m.ws, id: f.id, body: f.body });
  }
  return out;
}

// Opcode names: id -> [{name, dir, enum, chunk}], from resolved-data/client-opcodes-<build>.json.
function loadOpcodes(build = '7c1bebf98598', root = path.join(__dirname, '../../..')) {
  const file = path.join(root, 'resolved-data', `client-opcodes-${build}.json`);
  const map = new Map();
  if (!fs.existsSync(file)) return { map, file, found: false };
  for (const r of JSON.parse(fs.readFileSync(file, 'utf8')).opcodes) {
    if (!map.has(r.id)) map.set(r.id, []);
    map.get(r.id).push(r);
  }
  return { map, file, found: true };
}

// The best name for a packet seen in direction `dir`: an enum entry of that direction first.
function nameOf(opcodes, id, dir) {
  const list = opcodes.map.get(id) || [];
  const pick = list.find((r) => r.dir.includes(dir)) || list.find((r) => r.dir === '?');
  if (!pick) return null;
  return { name: pick.name, enum: pick.enum, chunk: pick.chunk, sure: pick.dir.includes(dir) };
}

// Every plausible u16-length-prefixed UTF-8 string in a body: {at, len, text}. The protocol writes
// strings as u16 byte length + UTF-8 (codec.cjs Writer.str), so this finds them without knowing
// the layout. It is a heuristic: short binary runs can look like strings.
function stringsIn(body, min = 2) {
  const out = [];
  for (let o = 0; o + 2 <= body.length; o++) {
    const n = body.readUInt16BE(o);
    if (n < min || o + 2 + n > body.length) continue;
    const bytes = body.subarray(o + 2, o + 2 + n);
    const text = bytes.toString('utf8');
    if (Buffer.byteLength(text) !== n || text.includes('�')) continue;
    if (/[\u0000-\u001f\u007f]/.test(text)) continue;
    out.push({ at: o, len: n, text });
    o += 1 + n;
  }
  return out;
}

// Secrets that must never leave a raw capture: login tickets ("v1." + parts), long hex strings
// (32/64-hex session and remember tokens; the game hello also carries a 48-hex key), and any
// literal the caller adds (account name, own and other player names).
const SECRET_PATTERNS = [/^v1\.[\w.-]+$/, /^[0-9a-f]{24,}$/i];

// Returns a copy of `body` where every string matching a secret is overwritten with "x" bytes of
// the same length, so the packet layout (and every offset after it) is kept.
function redactBody(body, literals = []) {
  const out = Buffer.from(body);
  const lits = literals.filter(Boolean).map(String);
  let hits = 0;
  for (const s of stringsIn(out, 1)) {
    const secret = SECRET_PATTERNS.some((re) => re.test(s.text)) || lits.some((l) => s.text === l || s.text.includes(l));
    if (!secret) continue;
    out.fill(0x78, s.at + 2, s.at + 2 + s.len);
    hits++;
  }
  // A literal can also sit inside a longer field the string scan missed (fixed-width names).
  for (const l of lits) {
    const needle = Buffer.from(l);
    for (let i = out.indexOf(needle); needle.length && i >= 0; i = out.indexOf(needle, i + needle.length)) {
      out.fill(0x78, i, i + needle.length);
      hits++;
    }
  }
  return { body: out, hits };
}

// Parses "1240-1265,679,655" into a predicate over packet ids.
function idFilter(spec) {
  if (!spec) return () => true;
  const parts = String(spec).split(',').map((p) => p.trim()).filter(Boolean).map((p) => {
    const [a, b] = p.split('-').map(Number);
    return b === undefined ? [a, a] : [a, b];
  });
  return (id) => parts.some(([a, b]) => id >= a && id <= b);
}

const hex = (buf, max = 96) => buf.subarray(0, max).toString('hex').replace(/(..)/g, '$1 ').trim() + (buf.length > max ? ' …' : '');

module.exports = {
  HEADER, splitFrames, isGamePayload, readCapture, packetsOf, loadOpcodes, nameOf, stringsIn,
  SECRET_PATTERNS, redactBody, idFilter, hex,
};
