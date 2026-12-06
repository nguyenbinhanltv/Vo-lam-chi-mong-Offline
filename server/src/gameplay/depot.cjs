// Kho đồ (the Thủ Khố depot; docs/FEATURE-BACKLOG.md E1). main.js plugin "depot" (store `sy`, enums in
// chunk-E7EFUOWM, item reader `I` in chunk-LTSCT4IL = the bag record), build 7c1bebf98598:
//   C 1480 Open (empty)                 -> S 1470 State, S 1471 List
//   C 1481 Move  i16 from, u8 way, i16 to   way 3: bag -> depot, or depot -> depot (arrange); way 2: depot -> bag;
//                                          to 0 = the first free slot
//   C 1482 Sort (empty)    C 1483 Expand (empty)
//   C 1484 Copper  u8 1 save / 2 take, f64 amount
//   C 1485 Mount   i32 mount id, u8 3 save / 2 take    C 1486 MountExpand    C 1487 MountList -> S 1474
//   S 1470 State   u8 pages, u8 maxPages, f64 copper, i32 costItem, i32 costCount, u8 mountSlots, u8 mountMax,
//                  i32 mountCostItem, i32 mountCostCount
//   S 1471 List    u8 flags (1 = clear first), u16 n x bag record, [u16 n x (i16 slot, str, str, f64) couple tail]
//   S 1472 Update  u16 n x bag record (+ the same tail)     S 1473 Remove  u16 n x i16 slot
//   S 1474 Mounts  u8 n x mount (P), u8 n x (mount, u8 state)
//   Depot slots are 1000 + page x 30 + i (the client's pageStart), at most 1999.
// The client opens it from the Thủ Khố NPC's function 8 (Tương Dương 31,62 "Lý Thủ Tài" and 134,12) or the
// mobile HUD's "rương đồ" button, and sends Open once before showing it.
// Recorded (resolved-data/depot/capture.jsonl, the original at the Tương Dương Thủ Khố, 2026-12-06): Open gets
// S1470 (1 page of 20, copper 0, expand cost 5 x item 1013 "Bùa Mở Rương", 1 mount slot of 10, mount expand
// cost 2 x 1013), S1471 empty, S1474 empty. Store bag 103 -> way 3, to 0: S243 (bag) then S1472 with the item
// at 1000. Fetch 1000 -> way 2, to 0: S242 (back in bag slot 103) then S1473 1000. Save / take 1 đồng: S113
// (the role's copper) then S1470. The client's expand dialogs say each page needs 5 Bùa Mở Rương and adds 30.
// LOCAL: Expand takes the 5 Bùa from the bag (the dialog was not confirmed on the original); mount storage
// is not served (the state still shows the recorded slot counts; Mount / MountExpand answer with a notice);
// a move onto the same stackable item merges it, onto another item swaps.
const { itemDefinitions } = require('./inventory.cjs');

const S_STATE = 1470, S_LIST = 1471, S_UPDATE = 1472, S_REMOVE = 1473, S_MOUNTS = 1474;
const C_OPEN = 1480, C_MOVE = 1481, C_SORT = 1482, C_EXPAND = 1483, C_COPPER = 1484, C_MOUNT = 1485,
  C_MOUNT_EXPAND = 1486, C_MOUNT_LIST = 1487, S_NOTICE = 112;
const BASE = 1000, PAGE = 30, WAY_FETCH = 2, WAY_STORE = 3, PAGES = 1, MAX_PAGES = 20, MAX_COPPER = 2e9;
const COST = [1013, 5], MOUNT_SLOTS = 1, MOUNT_MAX = 10, MOUNT_COST = [1013, 2]; // recorded S1470
const defs = new Map(itemDefinitions.map(d => [d.id, d]));
const stackOf = id => defs.get(id)?.stack || 99;

module.exports = function createDepot({ send, save, record, onBag = () => {}, onCopper = () => {}, bagMounts = () => [], pay = () => false }) {
  function state(r) {
    const d = (r.depot ||= { pages: PAGES, copper: 0, slots: [] });
    d.slots ||= [];
    return d;
  }
  const notice = (ws, text) => send(ws, S_NOTICE, w => w.u8(1).str(text));
  const isDepot = (d, slot) => slot >= BASE && slot < BASE + d.pages * PAGE;
  const isBag = (r, slot) => slot >= 100 && slot < 100 + (r.inventory?.pages || 1) * 30;
  const freeDepot = d => { for (let s = BASE; s < BASE + d.pages * PAGE; s++) if (!d.slots.some(it => it.slot === s)) return s; return 0; };
  const freeBag = r => { const n = (r.inventory?.pages || 1) * 30; for (let s = 100; s < 100 + n; s++) if (!r.inventory.slots.some(it => it.slot === s)) return s; return 0; };

  function writeState(ws) {
    const r = ws.role, d = state(r);
    send(ws, S_STATE, w => w.u8(d.pages).u8(MAX_PAGES).f64(d.copper).i32(COST[0]).i32(COST[1])
      .u8(MOUNT_SLOTS).u8(MOUNT_MAX).i32(MOUNT_COST[0]).i32(MOUNT_COST[1]));
  }
  function writeList(ws) {
    const d = state(ws.role), items = [...d.slots].sort((a, b) => a.slot - b.slot);
    send(ws, S_LIST, w => { w.u8(1).u16(items.length); for (const it of items) w.raw(record(it)); });
  }
  const update = (ws, items) => items.length && send(ws, S_UPDATE, w => { w.u16(items.length); for (const it of items) w.raw(record(it)); });
  const remove = (ws, slots) => slots.length && send(ws, S_REMOVE, w => { w.u16(slots.length); for (const s of slots) w.i16(s); });

  // Put `it` (already taken out of its list) at `to` in `list`; returns what was displaced, if anything.
  function place(list, it, to) {
    const there = list.find(x => x.slot === to);
    if (there && there.id === it.id && there.count + it.count <= stackOf(it.id) && stackOf(it.id) > 1) { there.count += it.count; return { merged: there }; }
    if (there) list.splice(list.indexOf(there), 1);
    it.slot = to; list.push(it);
    return { displaced: there };
  }
  // What the client holds of the depot: slot -> record bytes.
  const view = d => new Map(d.slots.map(it => [it.slot, record(it)]));
  function sync(ws, before) {
    const now = view(state(ws.role));
    const changed = [...now].filter(([slot, rec]) => !before.get(slot)?.equals(rec)).map(([slot]) => state(ws.role).slots.find(it => it.slot === slot));
    remove(ws, [...before.keys()].filter(slot => !now.has(slot)));
    update(ws, changed);
  }
  function move(ws, from, way, to) {
    const r = ws.role, d = state(r), bag = r.inventory.slots, before = view(d);
    let src, dst;
    if (way === WAY_STORE) {
      src = isBag(r, from) ? bag : isDepot(d, from) ? d.slots : null; dst = d.slots;
      if (to === 0 && src === bag) to = freeDepot(d);
      if (src && !isDepot(d, to)) return notice(ws, 'Kho đã đầy.');
    } else if (way === WAY_FETCH) {
      src = isDepot(d, from) ? d.slots : null; dst = bag;
      if (to === 0) to = freeBag(r);
      if (src && !isBag(r, to)) return notice(ws, 'Túi đồ đã đầy.');
    }
    const it = src?.find(x => x.slot === from);
    if (!it || (src === dst && to === from)) return;
    src.splice(src.indexOf(it), 1);
    const { displaced } = place(dst, it, to);
    if (displaced) { displaced.slot = from; src.push(displaced); }
    save();
    if (src === bag || dst === bag) onBag(ws); // the original sends the bag change first
    sync(ws, before);
  }
  function sort(ws) {
    const d = state(ws.role), merged = [];
    for (const it of [...d.slots].sort((a, b) => a.id - b.id || a.slot - b.slot)) {
      const top = merged.findLast(x => x.id === it.id);
      const room = top && stackOf(it.id) > 1 && !it.stars?.length && !it.gems?.length ? stackOf(it.id) - top.count : 0;
      const n = Math.min(room, it.count);
      if (n) { top.count += n; it.count -= n; }
      if (it.count > 0) merged.push(it);
    }
    merged.forEach((it, i) => { it.slot = BASE + i; });
    d.slots = merged;
    save();
    writeList(ws);
  }
  function copper(ws, way, amount) {
    const r = ws.role, d = state(r);
    if (!Number.isSafeInteger(amount) || amount <= 0) return;
    if (way === 1) {
      if ((r.copper || 0) < amount) return notice(ws, 'Không đủ đồng.');
      if (d.copper + amount > MAX_COPPER) return notice(ws, 'Kho không chứa thêm được đồng.');
      r.copper -= amount; d.copper += amount;
    } else if (way === 2) {
      if (d.copper < amount) return notice(ws, 'Trong kho không đủ đồng.');
      r.copper = (r.copper || 0) + amount; d.copper -= amount;
    } else return;
    save(); onCopper(ws); writeState(ws);
  }
  function expand(ws) {
    const d = state(ws.role);
    if (d.pages >= MAX_PAGES) return notice(ws, 'Kho đã mở rộng tối đa.');
    if (!pay(ws.role, COST[0], COST[1])) return notice(ws, `Mở rộng kho cần ${COST[1]} Bùa Mở Rương.`);
    d.pages++;
    save(); onBag(ws); writeState(ws);
  }
  function mounts(ws) {
    const own = bagMounts(ws.role);
    send(ws, S_MOUNTS, w => { w.u8(0).u8(own.length); for (const m of own) { m.write(w); w.u8(m.state); } });
  }
  function handle(ws, id, b) {
    if (id < C_OPEN || id > C_MOUNT_LIST) return false;
    if (!ws.role) return true;
    switch (id) {
      case C_OPEN: writeState(ws); writeList(ws); mounts(ws); return true;
      case C_MOVE: move(ws, b.readInt16BE(0), b[2], b.readInt16BE(3)); return true;
      case C_SORT: sort(ws); return true;
      case C_EXPAND: expand(ws); return true;
      case C_COPPER: copper(ws, b[0], b.readDoubleBE(1)); return true;
      case C_MOUNT: case C_MOUNT_EXPAND: notice(ws, 'Kho thú cưỡi chưa mở.'); return true;
      case C_MOUNT_LIST: mounts(ws); return true;
    }
    return true;
  }
  return { handle, state };
};
module.exports.SIZES = { [C_OPEN]: 0, [C_MOVE]: 5, [C_SORT]: 0, [C_EXPAND]: 0, [C_COPPER]: 9, [C_MOUNT]: 5, [C_MOUNT_EXPAND]: 0, [C_MOUNT_LIST]: 0 };
module.exports.BASE = BASE;
