// <Feature name, Vietnamese> (<pinyin / 中文 if known>) — one-paragraph summary of what the system does.
// Decoded from the original client, build 7c1bebf98598 (or "newer build 29ee050459b0" — then keep it dormant).
//
// Wire layout (opcode enum in chunk-XXXXXXXX `p`/`f`, store/body readers in chunk-YYYYYYYY).
// See docs/PROTOCOL-<FEATURE>.md.
//   C 1000 Open    i32 counter            -> request state
//   C 1001 Act     u8 op                   -> perform op
//   S 1010 State   i32 value
//   S 1011 Result  u8 op, u8 status
// Balance with no captured value is LOCAL, in server/data/<feature>-rules.json.
"use strict";

const C_OPEN = 1000; // p.Open
const C_ACT = 1001; // p.Act
const S_STATE = 1010; // f.State
const S_RESULT = 1011; // f.Result
const OP = { Do: 1 };
const STATUS = { Fail: 0, OK: 1, Refused: 2 };

// Pure role helpers: no socket, no send. Exported for tests.
function init(r) {
  r.feature ||= { value: 0 };
  return r.feature;
}

module.exports = function createFeature({
  send,
  save,
  onChange = () => {}, // e.g. sheet + inventory snapshot after a reward
  now = Date.now,
}) {
  const notice = (ws, text) => send(ws, 112, (w) => w.u8(1).str(text));

  function state(ws) {
    const f = init(ws.role);
    send(ws, S_STATE, (w) => w.i32(f.value));
  }
  function result(ws, op, status) {
    send(ws, S_RESULT, (w) => w.u8(op).u8(status));
  }

  function act(ws, op) {
    const f = init(ws.role);
    if (op !== OP.Do) {
      result(ws, op, STATUS.Refused);
      return;
    }
    if (f.value >= 10) {
      notice(ws, "Đã đạt giới hạn."); // player-facing text is Vietnamese
      result(ws, op, STATUS.Refused);
      return;
    }
    f.value += 1;
    save(); // mutate the role, then mark the checkpoint dirty
    result(ws, op, STATUS.OK);
    state(ws);
    onChange(ws);
  }

  function handle(ws, id, b) {
    if (id === C_OPEN) {
      if (b.length !== 4) throw Error("feature open length");
      if (!ws.ready) return true;
      state(ws);
      return true;
    }
    if (id === C_ACT) {
      if (b.length !== 1) throw Error("feature act length");
      if (!ws.ready) return true;
      act(ws, b[0]);
      return true;
    }
    return false; // not ours: let the dispatch chain continue
  }

  return {
    init,
    handle,
    state,
    // Request-driven: push nothing unasked so a role that never opens the panel stays dormant.
    login: (ws) => {
      if (ws.role && ws.role.feature) state(ws);
    },
  };
};
module.exports.init = init;
module.exports.packets = {
  C_OPEN,
  C_ACT,
  S_STATE,
  S_RESULT,
  OP,
  STATUS,
  // Exact body sizes of fixed-size inbound packets; spread into codec.cjs validate().
  sizes: { [C_OPEN]: 4, [C_ACT]: 1 },
};
