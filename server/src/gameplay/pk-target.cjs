// "PK mục tiêu" (who auto-attack skips and who it picks first), build c4e0fb041d42 only (writer `P` / reader `j` /
// normaliser `a` in chunk-MNJTLVCH; the pk plugin in main.js keeps it as `pkMucTieu`). The mirrored build has none.
//   C 806 Save u16 flags (bit 0 đội, 1 bang, 2 bạn bè, 3 phu thê, 4 sư đồ, 5 cấp, 6 kẻ thù, 7 hd, 8 hoà bình,
//              9 bang địch), u8 capX (1..99), then twice (không đánh, ưu tiên): u8 n (<= 20) x (u32 id, str name
//              <= 64 bytes, u16 level)
//   S 819 Cfg  u8 1 + the same body, or u8 0 for "nothing saved"
// The client keeps a copy in localStorage ("vlcm_pkmt_<role id>"). S819 with a body replaces that copy; S819 0 makes
// the client load its own copy and send it up with C806, so a first login seeds the server. Never recorded on the
// original. LOCAL: the server stores the normalised body on the role (role.pkTarget) and sends S819 once per
// connection, at the first scene load. Nothing on the server reads the lists: auto-attack runs in the client.
const { isLive } = require('../build.cjs');

const C_SAVE = 806, S_CFG = 819;
const FLAGS = 10, LIST_MAX = 20, NAME_BYTES = 64, CAP_MIN = 1, CAP_MAX = 99;

// Parses a C806 body into { flags, capX, lists: [[{id, name, level}], [...]] }; throws on a malformed body.
function parse(b) {
  let o = 0;
  const need = n => { if (o + n > b.length) throw Error('pk target length'); };
  need(3);
  const flags = b.readUInt16BE(0) & ((1 << FLAGS) - 1), capX = Math.min(CAP_MAX, Math.max(CAP_MIN, b[2]));
  o = 3;
  const lists = [];
  for (let l = 0; l < 2; l++) {
    need(1);
    const n = b[o++];
    if (n > LIST_MAX) throw Error('pk target list');
    const rows = [], seen = new Set();
    for (let i = 0; i < n; i++) {
      need(6);
      const id = b.readUInt32BE(o), len = b.readUInt16BE(o + 4);
      o += 6; need(len + 2);
      if (len > NAME_BYTES) throw Error('pk target name');
      const name = b.toString('utf8', o, o + len);
      o += len;
      const level = b.readUInt16BE(o);
      o += 2;
      if (id > 0 && !seen.has(id)) { seen.add(id); rows.push({ id, name, level }); }
    }
    lists.push(rows);
  }
  if (o !== b.length) throw Error('pk target length');
  // An id sits in one list only, as the client's own `B` keeps it.
  const first = new Set(lists[0].map(r => r.id));
  lists[1] = lists[1].filter(r => !first.has(r.id));
  return { flags, capX, lists };
}

function write(w, cfg) {
  w.u16(cfg.flags).u8(cfg.capX);
  for (const rows of cfg.lists) { w.u8(rows.length); for (const r of rows) w.u32(r.id).str(r.name).u16(r.level); }
}

module.exports = function createPkTarget({ send, save = () => {}, build }) {
  const live = isLive(build);
  function login(ws) {
    if (!live || !ws?.role || ws.pkTargetSent) return;
    ws.pkTargetSent = true;
    const cfg = ws.role.pkTarget;
    send(ws, S_CFG, w => { if (cfg) write(w.u8(1), cfg); else w.u8(0); });
  }
  function handle(ws, id, b) {
    if (!live || id !== C_SAVE) return false;
    if (!ws.role) return true;
    ws.role.pkTarget = parse(b);
    save();
    return true;
  }
  return { handle, login };
};
Object.assign(module.exports, { parse, write, LIST_MAX });
