// Trợ Chiến "Hành Trang" tab: clearing the bag while training (docs/FEATURE-BACKLOG.md C1d). Reader `pe` in
// chunk-5CCUKVRP (build 7c1bebf98598):
//   C 50693 Open (empty)            -> S 50694 HanhTrang
//   C 50695 Keep   u8 1, i32 item   -> S 50694 (the item type moves between "keep" and the equipment list)
//   C 50625 Save   u8 0x0b, i32 flags (shared with the other Trợ Chiến tabs; no reply)
//   S 50694 HanhTrang  u8 enabled, i32 flags, i16 free slots, i16 bag size,
//     u8 n x (i32 item, str name, u8 quality, i32 count, i32 price)   junk
//     u8 n x (i32 item, str name, u8 quality)                         kept
//     u8 n x (i32 item, str name, u8 quality)                         equipment that would be sold
//   flags: bit 0 on, bits 8-15 highest quality sold (1 Trắng, 2 Lục, 3 Lam), bits 16-23 the free-slot
//   threshold (1-20); the server's copy carries 0x40000000. Client defaults: off, Lục, 3 slots.
// The panel says: while training, when the free slots fall to the threshold, go to the shop, sell the
// unforged, ungemmed equipment up to that quality (bound items at half price), then come back.
// Recorded (resolved-data/tro-chien/hanh-trang.jsonl, a free-package role): the panel lists the two Lục bag
// equipments; a Keep moves one to the kept list and back; Save sends the threshold and quality.
// LOCAL: no trip to the shop, the sale happens in place with a notice; "unforged" = no gems and no stars
// beyond the item's preset ones; the price is half the definition's salePrice (0 for most gear here, as
// with the bag's own sell); the junk list stays empty (which non-gear items the original sells is unknown).
const { itemDefinitions, qualityOf } = require('./inventory.cjs');

const C_OPEN = 50693, C_KEEP = 50695, C_SAVE = 50625, S_PANEL = 50694, S_NOTICE = 112, KEY = 0x0b;
const DEFAULT_FLAGS = 0x00030200; // off, Lục, 3 free slots
const defs = new Map(itemDefinitions.map(d => [d.id, d]));

const parse = f => ({ on: f & 1, quality: (f >> 8) & 0xff, threshold: (f >> 16) & 0xff });

module.exports = function createHanhTrang({ send, save, training = () => false, onSold = () => {} }) {
  function state(r) {
    const s = (r.hanhTrang ||= { flags: DEFAULT_FLAGS, keep: [] });
    s.keep ||= [];
    return s;
  }
  const bagOf = r => (r.inventory?.slots || []).filter(it => it.slot >= 100).sort((a, b) => a.slot - b.slot);
  const space = r => { const size = (r.inventory?.pages || 1) * 30; return { size, free: size - bagOf(r).length }; };
  const plain = (it, d) => !(it.gems || []).some(g => g && g.id) && (it.stars || []).length <= (d.presetStars || []).length;
  // Bag equipment up to the chosen quality that is not kept: what a clear would sell.
  function lists(r) {
    const s = state(r), { quality } = parse(s.flags), sell = [];
    for (const it of bagOf(r)) {
      const d = defs.get(it.id);
      if (d && d.kind === 2 && !s.keep.includes(it.id) && qualityOf(it) <= quality && plain(it, d)) sell.push({ it, d });
    }
    return { sell };
  }
  function panel(ws) {
    const r = ws.role, s = state(r), bag = space(r), { sell } = lists(r), keep = s.keep.filter(id => defs.has(id));
    send(ws, S_PANEL, w => {
      w.u8(1).i32((s.flags | 0x40000000) >>> 0).i16(bag.free).i16(bag.size);
      w.u8(0); // junk: none locally
      // The kept list is the kept item ids, with the item type's quality (1 for the recorded Lục
      // Thiết Khuyên, whose bag copy says 2); the sale list carries each bag copy's quality.
      w.u8(keep.length);
      for (const id of keep) w.i32(id).str(defs.get(id).name).u8(Math.max(1, qualityOf({ id })));
      w.u8(sell.length);
      for (const { it, d } of sell) w.i32(it.id).str(d.name).u8(qualityOf(it));
    });
  }
  function keepToggle(ws, item) {
    const s = state(ws.role), i = s.keep.indexOf(item);
    if (i >= 0) s.keep.splice(i, 1); else if (defs.get(item)?.kind === 2 && s.keep.length < 64) s.keep.push(item);
    save();
    panel(ws);
  }
  // While training: once the free slots fall to the threshold, sell what the panel lists for sale.
  function tick(ws) {
    const r = ws.role;
    if (!r || !ws.ready || !training(ws)) return;
    const s = state(r), f = parse(s.flags);
    if (!f.on || space(r).free > f.threshold) return;
    const { sell } = lists(r);
    if (!sell.length) return;
    const gone = new Set(sell.map(x => x.it));
    let copper = 0;
    for (const { it, d } of sell) copper += Math.floor((d.salePrice || 0) * (it.count || 1) * 0.5);
    r.inventory.slots = r.inventory.slots.filter(it => !gone.has(it));
    r.copper = (r.copper || 0) + copper;
    save();
    send(ws, S_NOTICE, w => w.u8(1).str(`Dọn hành trang: đã bán ${sell.length} trang bị, nhận ${copper} đồng.`));
    onSold(ws);
  }
  function handle(ws, id, b) {
    if (!ws.role) return false;
    if (id === C_OPEN) { panel(ws); return true; }
    if (id === C_KEEP) { if (b[0] === 1) keepToggle(ws, b.readInt32BE(1)); return true; }
    if (id === C_SAVE && b.length === 5 && b[0] === KEY) {
      state(ws.role).flags = b.readInt32BE(1) & 0x00ffffff;
      save();
      return true;
    }
    return false;
  }
  return { handle, tick, panel, state };
};
module.exports.parse = parse;
module.exports.DEFAULT_FLAGS = DEFAULT_FLAGS;
module.exports.SIZES = { [C_OPEN]: 0, [C_KEEP]: 5 };
