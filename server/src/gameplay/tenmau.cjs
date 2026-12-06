// Thẻ Sắc Danh (coloured chat name; docs/FEATURE-BACKLOG.md E9u). main.js plugin "tenmau" (build 7c1bebf98598).
// The card is item 991402 "Thẻ Sắc Danh" (icon 5591, sold in the mall as "Thẻ Sắc Danh (7 ngày)"). The panel
// lists 8 colours (1 Kim Hoàng, 2 Hồng Liên, 3 Thanh Lam, 4 Lục Bích, 5 Tử Điện, 6 Chu Sa, 7 Băng Tuyết,
// 8 Cầu Vồng), "Còn hạn", "Thẻ trong túi" and "Dùng thẻ: trừ 1 thẻ, thêm 7 ngày. Còn hạn thì đổi màu không tốn
// thẻ."; while active the buff bar shows the card and the client tints the role's own chat name.
//   S 2770 State u8 open (1 = open the panel), u8 colour, u32 seconds left, i32 icon, u32 cards in the bag
//   C 2771 Set   u8 colour (1-8), u8 use a card (1 "Dùng thẻ (+7 ngày)", 0 "Đổi màu")
// Recorded (resolved-data/tenmau/capture.jsonl, the original, 2026-12-06): S2770 0,0,0,5591,0 at login and
// again on scene loads (no card, nothing active). The panel and C2771 were not used (they need a card).
// LOCAL: using the card from the bag opens the panel (S2770 open 1); Set with a card spends one and adds
// 7 days (from now, or from the current end while active); Set without one only recolours an active card.
// Other players do not see the colour here (the client only tints its own chat name).
const S_STATE = 2770, C_SET = 2771, S_NOTICE = 112;
const CARD = 991402, ICON = 5591, COLOURS = 8, WEEK = 7 * 86400000, BAG_FIRST = 100;

module.exports = function createTenMau({ send, save = () => {}, take, changed = () => {}, now = () => Date.now() }) {
  const notice = (ws, text) => send(ws, S_NOTICE, w => w.u8(1).str(text));
  const cards = r => (r.inventory?.slots || []).filter(it => it.id === CARD && it.slot >= BAG_FIRST);
  const left = r => Math.max(0, Math.ceil(((r.tenmau?.until || 0) - now()) / 1000));
  function state(ws, open = false) {
    const r = ws.role, l = left(r);
    send(ws, S_STATE, w => w.u8(open ? 1 : 0).u8(l > 0 ? r.tenmau.color : 0).u32(l).i32(ICON)
      .u32(cards(r).reduce((a, it) => a + it.count, 0)));
  }
  function set(ws, colour, useCard) {
    const r = ws.role;
    if (colour < 1 || colour > COLOURS) return;
    if (useCard) {
      const stack = cards(r)[0];
      if (!stack || !take(r, [{ slot: stack.slot, id: CARD, count: 1 }])) return notice(ws, 'Không có Thẻ Sắc Danh trong túi.');
      r.tenmau = { color: colour, until: Math.max(now(), r.tenmau?.until || 0) + WEEK };
      changed(ws);
    } else {
      if (!left(r)) return notice(ws, 'Thẻ Sắc Danh đã hết hạn, hãy dùng thẻ mới.');
      r.tenmau.color = colour;
    }
    save();
    state(ws);
  }
  function handle(ws, id, b) {
    if (id !== C_SET) return false;
    if (ws.role) set(ws, b[0], b[1] === 1);
    return true;
  }
  return {
    handle,
    login: ws => { if (ws.role) state(ws); },
    use(ws, item) { if (item?.id !== CARD) return false; state(ws, true); return true; },
  };
};
module.exports.SIZES = { [C_SET]: 2 };
module.exports.CARD = CARD;
