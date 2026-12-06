// Player head portraits (docs/FEATURE-BACKLOG.md C8). main.js, build 7c1bebf98598, around the event bar:
//   C 1192 HeadAsk  u32 roleId          (bus "ui:player-head", asked once per id)
//   S 1191 Head     u32 roleId, u8 head (bus "player:head")
// Recorded (resolved-data/bare-ids/capture.jsonl): the original pushes S1191 for the role itself at login.
// The head is the portrait picked at role creation (role.head). LOCAL: an unknown id gets no answer.
const C_ASK = 1192, S_HEAD = 1191;
module.exports = function createPlayerHead({ send, findRole }) {
  const head = (ws, r) => send(ws, S_HEAD, w => w.u32(r.id).u8(r.head || 0));
  return {
    login: ws => head(ws, ws.role),
    handle(ws, id, b) {
      if (id !== C_ASK) return false;
      const r = ws.role && findRole(b.readUInt32BE(0));
      if (r) head(ws, r);
      return true;
    },
  };
};
module.exports.SIZES = { [C_ASK]: 4 };
