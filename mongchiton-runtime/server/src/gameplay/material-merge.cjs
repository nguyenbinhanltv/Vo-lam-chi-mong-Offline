// Thần khí / nguyên liệu (docs/FEATURE-BACKLOG.md E5). main.js store with enums in chunk-72SAHSJT (build
// 7c1bebf98598):
//   C 2200 HoleInfo   i16 slot, i32 stone     -> S 2211 HoleInfo  i16 slot, u8 ok, u8 holes, i32 stone
//   C 2201 HoleDrill  i16 slot, i32 stone     -> S 2212 HoleResult i16 slot, u8 status, i32 stone
//   C 2202 MergeInfo  u8 op, i16 slot, i32 item -> S 2213 MergeInfo u8 op, i16 slot, i32 item, i32 price, i32 rate,
//                                                  u8 merge, u8 failed, i32 reward
//   C 2203 Merge      i16 slot, i32 item, u8 lucky    C 2204 ExpBox i16 slot -> S 2214 ExpBoxResult
//   C 2205 CardInfo   i16 slot, i32 item -> S 2215     C 2206 Card i16 slot, u8 -> S 2215
//   S 2210 Panel      i32 item (opens the hole panel)
// Merge ops: 6 MergeBook (bag item kind 9, "Ghép NL & bí kíp"), 17 MergeArrow (kind 28), 19 MergeExpBox
// ("Ghép hộp KN"); the live client shows the first two as tabs of the Lôi Đại Thiết "Hợp vật phẩm" window.
// Recorded (resolved-data/material-merge/, the original, 2026-12-06): an Đá Kim Cương (1001, kind 9) put on the
// "Ghép NL & bí kíp" tab sent C2202 op 6 and got only the S112 notice "Vật phẩm này không thể ghép" (type 1,
// trailing u8 2). No mergeable fragment was in the bag, so no S2213 is recorded.
// LOCAL: no merge recipe is known, so every merge asks gets the recorded refusal; the hole, exp box and card
// requests answer "Chức năng này chưa mở." and change nothing.
const C_HOLE_INFO = 2200, C_HOLE_DRILL = 2201, C_MERGE_INFO = 2202, C_MERGE = 2203, C_EXP_BOX = 2204, C_CARD_INFO = 2205, C_CARD = 2206;
const S_NOTICE = 112;
const CANNOT = 'Vật phẩm này không thể ghép';

module.exports = function createMaterialMerge({ send }) {
  const notice = (ws, text, tail) => send(ws, S_NOTICE, (w) => { w.u8(1).str(text); if (tail != null) w.u8(tail); });
  function handle(ws, id) {
    if (id < C_HOLE_INFO || id > C_CARD) return false;
    if (!ws.role) return true;
    if (id === C_MERGE_INFO || id === C_MERGE) notice(ws, CANNOT, 2);
    else notice(ws, 'Chức năng này chưa mở.');
    return true;
  }
  return { handle };
};
module.exports.SIZES = { [C_HOLE_INFO]: 6, [C_HOLE_DRILL]: 6, [C_MERGE_INFO]: 7, [C_MERGE]: 7, [C_EXP_BOX]: 2, [C_CARD_INFO]: 6, [C_CARD]: 3 };
module.exports.CANNOT = CANNOT;
