// Item links in chat (docs/FEATURE-BACKLOG.md E9). A shared item is written into a chat line as
// "ξgoods<roleId>,<slot>,<itemId>,#<colour>,<name>;" and shown as 【name】 (main.js pattern A9). Hovering a link
// to someone else's item (or to an own slot that no longer holds it) asks the server for that instance, at
// most once per 2 s and cached for 10 s (main.js I9 / M9); the reply fills the tooltip.
//   C 1661 Peek u32 roleId, i16 slot, i32 itemId   (chunk-QG56HPWB enum i; sent by chunk-LTSCT4IL peek())
//   S 1662 Peek u32 roleId, i16 slot, i32 itemId, u8 found; when found: str owner, the bag record (the reader I
//               in chunk-LTSCT4IL: i16 slot, i32 id, i32 count, u8 quality, u8 flags, i32 dur, u8 innate, stars,
//               opts, i32 durMax, gems, u8 cv, u8 cvVal, u8 ascend, ...), then u8 copied (1: the tooltip adds "Bản
//               lúc rao, món có thể đã thay đổi") and, when bytes remain, the couple tail (u16 n x ...)
// Recorded (resolved-data/peek/capture.jsonl, the original, 2026-12-06; role id and owner blanked): hovering
// another player's 【Mảnh Li Hợp Quyết】 in world chat sent Peek (role, slot 135, 53114) and got found 1, the
// owner, the record (count 1, quality 1, no forge state) and copied 1: the original answers from a copy taken
// when the line was sent.
// LOCAL: no copy is kept; the answer is the owner's item as it is now (online or saved), copied 0. When the
// owner is gone or the slot no longer holds that item, found is 0 and the client shows the plain definition.
const C_PEEK = 1661, S_PEEK = 1662;

module.exports = function createPeek({ send, roles, writeItem }) {
  function handle(ws, id, b) {
    if (id !== C_PEEK) return false;
    if (!ws.role || b.length !== 10) return true;
    const roleId = b.readUInt32BE(0), slot = b.readInt16BE(4), itemId = b.readInt32BE(6);
    const owner = roles().find(r => r && r.id === roleId);
    const item = owner?.inventory?.slots?.find(it => it.slot === slot && it.id === itemId);
    send(ws, S_PEEK, w => {
      w.u32(roleId).i16(slot).i32(itemId).u8(item ? 1 : 0);
      if (item) { w.str(owner.name || ''); writeItem(w, item); w.u8(0); }
    });
    return true;
  }
  return { handle };
};
module.exports.SIZES = { [C_PEEK]: 10 };
