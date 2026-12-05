// Pure module test: calls the module factory directly with a stub send — no server, no socket.
// Copy to server/tests/<feature>.test.cjs. Fast; write this one for every module.
// Real example of the pattern: server/tests/biguan.test.cjs.
"use strict";
const { test } = require("node:test");
const assert = require("node:assert/strict");
const { Writer } = require("../src/network/codec.cjs");
const create = require("../src/gameplay/<feature>.cjs");

const { C_OPEN, C_ACT, S_STATE, S_RESULT, OP, STATUS, sizes } = create.packets;

const T = 1_700_000_000_000; // fixed clock: inject `now`, never depend on Date.now()

// Build an inbound body exactly as the client writes it.
const body = (fn) => {
  const w = new Writer();
  fn(w);
  return w.bytes();
};

function harness(roleOverrides = {}) {
  const packets = [];
  let saves = 0;
  const role = { id: 42, name: "Thử Nghiệm", level: 50, exp: 0, copper: 0, ...roleOverrides };
  const ws = { ready: true, role };
  const m = create({
    send: (_ws, id, fn) => {
      const w = new Writer();
      fn(w);
      packets.push({ id, b: w.bytes() });
    },
    save: () => saves++,
    now: () => T,
  });
  return { m, ws, role, packets, saves: () => saves };
}

test("<feature>: declared sizes match what the client sends", () => {
  assert.equal(body((w) => w.i32(0)).length, sizes[C_OPEN]);
  assert.equal(body((w) => w.u8(OP.Do)).length, sizes[C_ACT]);
});

test("<feature>: ignores packets it does not own", () => {
  const { m, ws } = harness();
  assert.equal(m.handle(ws, 999999, Buffer.alloc(0)), false);
});

test("<feature>: open answers with state", () => {
  const { m, ws, packets } = harness();
  assert.equal(m.handle(ws, C_OPEN, body((w) => w.i32(0))), true);
  const s = packets.find((p) => p.id === S_STATE);
  assert.ok(s, "state pushed");
  // Decode with the same layout the client reader uses, field by field.
  assert.equal(s.b.readInt32BE(0), 0);
});

test("<feature>: action mutates the role, saves and reports OK", () => {
  const { m, ws, role, packets, saves } = harness();
  m.handle(ws, C_ACT, body((w) => w.u8(OP.Do)));
  const r = packets.find((p) => p.id === S_RESULT);
  assert.equal(r.b[1], STATUS.OK);
  assert.equal(role.feature.value, 1);
  assert.equal(saves(), 1);
});

test("<feature>: wrong body size throws (the socket would be closed)", () => {
  const { m, ws } = harness();
  assert.throws(() => m.handle(ws, C_ACT, Buffer.alloc(3)));
});
