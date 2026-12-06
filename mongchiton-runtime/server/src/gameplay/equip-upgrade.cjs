// Rèn trang bị — the equipment-upgrade systems the mirrored client (build 7c1bebf98598) drives:
//   • Cường hóa  (strengthen,  op 1,  C701)  → the instance `stars` array
//   • Tẩy luyện  (reroll opts, op 3,  C703 + Agree C708)
//   • Khảm ngọc  (gem inlay/remove, C710/C711) → the instance `gems` array
//   • Thiên sinh (innate,      op 15, C704)  → the instance `innate` byte
//   • Thăng cấp  (ascend,      op 17, C717)  → the instance `ascend` byte
//
// All of these share the equip packet family that chunk-XO7GRDPU.js defines and that the Đồ Đằng
// engrave (tuteng.cjs, op 14) already uses. The mirror panels that send them are m-cuong-hoa
// (strengthen/reroll/innate/ascend), m-da-quy (gems). Packet ids, op numbers, material ids and the
// wire bodies are decoded in docs/PROTOCOL-REN-TRANG-BI.md; the item instance record (`I` reader,
// chunk-LTSCT4IL) carries stars/opts/gems/innate/ascend as variable-length blocks that
// inventory.cjs `writeInstanceTail` now emits. Balance lives in server/data/equip-upgrade.json and
// is LOCAL (the original formulas are server-side and were not captured).
const cfg = require("../../data/equip-upgrade.json");
const defsList = require("./inventory.cjs").itemDefinitions;
const defsById = new Map(defsList.map((d) => [d.id, d]));

// Equip packet family (chunk-XO7GRDPU `e`), shared with tuteng.cjs (engrave op 14).
const C_INFO = 700;       // u8 op · i16 slot · i32 extra
const C_STRENGTHEN = 701; // i16 slot · i32 material · u8 extra(lucky count)
const C_REROLL = 703;     // i16 slot · i32 material · u8 extra
const C_INNATE = 704;     // i16 slot · i32 material · u8 extra
const C_AGREE = 708;      // u8 op · i16 slot · u8 yes
const C_GEM_INLAY = 710;  // i16 equip slot · i32 equip id · i16 gem bag slot · i32 gem id (12 bytes, main.js gemInlay)
const C_GEM_REMOVE = 711; // i16 slot · i32 equipId · u8 socket
const C_ASCEND = 717;     // i32 item id · i16 slot · i32 material (10 bytes, main.js ascend)
const S_INFO = 720;       // u8 op · i16 slot · i32 itemId · i32 rate · i32 cost · i32 material · i32 count · i32 reward · i32 extra
const S_RESULT = 722;     // u8 op · u8 ok · i16 slot
const S_CONFIRM = 723;    // u8 op · i16 slot · old · fresh (each: u8 n · n×(u8 type, i32 val, i32 max))

// op numbers (chunk-XO7GRDPU `r`).
const OP_STRENGTHEN = cfg.strengthen.op;   // 1
const OP_REROLL = cfg.reroll.op;           // 3
const OP_INNATE = cfg.innate.op;           // 15
const OP_ASCEND = cfg.ascend.op;           // 17
const OP_GEM_INLAY = 11;                   // chunk-XO7GRDPU r.GemInlay
const OP_RESTAR = 2, OP_ROWS = 12, OP_VALUES = 13; // r.Restar / r.Rows / r.Values: Info only (see FORGE_VIEW)
// Recorded on the original (resolved-data/forge-info/, Phạm Xảo Tượng "Cường Hóa", Tương Dương, 2026-12-06,
// an unenhanced Lục Thiết Khuyên with no extra lines): the Info of the panels this server does not run yet.
// Restar (reset the enhancement, material Đá Tẩy Luyện 1002) showed all zeros for an item with no levels;
// Rows (add/drop a line) and Values (re-roll the line values) both showed 80%, 2500 đồng, 1 Đá Huyền Tinh
// (9109). Their starts (C702, C705, C706) answer with a notice.
const FORGE_VIEW = {
  [OP_RESTAR]: (it) => (starLevel(it) ? { rate: 100, cost: 2500, material: 1002, count: 1 } : { rate: 0, cost: 0, material: 1002, count: 0 }), // levelled values LOCAL
  [OP_ROWS]: () => ({ rate: 80, cost: 2500, material: 9109, count: 1 }),
  [OP_VALUES]: () => ({ rate: 80, cost: 2500, material: 9109, count: 1 }),
};
const C_RESTAR = 702, C_ROWS = 705, C_VALUES = 706;
// Hợp vật phẩm, "Thăng cấp trang bị" (main.js panel `dk`, className "eq-synth"; NPC function 5, Lôi Đại Thiết
// "Ghép", Tương Dương): put a bag item, C700 op 5 -> S720 (reward = the next item); C713 Synth i16 slot, i32 item
// id, u8 Tinh Phù, u8 Hồn Phù -> S722 Result (the client re-asks the Info after a failure, empties the slot after
// a success). Recorded (resolved-data/synth/, 2026-12-06, an unenhanced Lục Thiết Khuyên 101131): 60%, 10000 đồng,
// 1 x 1004 Đá Thăng Cấp, reward 101231 (Ánh Hà Hoàn, the same position and school one tier up), extra 0.
// The panel text: a failure takes the materials; Tinh Phù (1005) keeps the enhancement level, Hồn Phù (1006)
// keeps the extra lines. LOCAL: every tier costs the recorded level; the next item is id + 100 when it has the
// same position and school; without a Tinh Phù the stars are lost, without a Hồn Phù the extra lines are; no
// S721 progress bar is sent.
const OP_SYNTH = 5, C_SYNTH = 713;
const SYNTH = { rate: 60, cost: 10000, material: 1004, count: 1, star: 1005, soul: 1006 };

// Ghép đá quý (the "Ghép đá quý" tab of the gem panel, className "eq-gem"): put a gem, C700 op 8 (or op 16 with
// "Đá ... cùng loại ở túi cũng được ghép" ticked) -> S720 (the panel takes only op 8 replies: rate, cost = Chân khí,
// count 3, reward = the next gem); C709 GemMerge i16 slot, i32 gem, u8 all -> S724 GemMerge u8 ok, i32 reward,
// i16 made, i32 gem, i16 back, i16 remain, i16 slot. The client texts (resolved-data/client-data/equip.json
// StoneMakeCanvas / UI_MainCharStoneMediator): 3 gems of a kind make 1 of the next grade; a failure loses 2 and
// gives 1 back; grade 6 is the top one merging reaches ("Đá loại 6 là đá cao cấp nhất"; 6 -> 7 is GemAdvance with
// Ngọc tỉ thuần, not served); it costs Chân khí; "Đá quý không đủ 3 viên". Gem ids are 6000 + grade x 100 + kind
// (publisher catalog 6101-6706). LOCAL: the rates and Chân khí per merge (GEM_MERGE), one roll per 3 gems (the
// stack, or every same-bind stack of that gem with "all"), a higher gem's stat = the grade-1 stat x grade, and no
// S721 progress bar.
const OP_GEM_MERGE = 8, OP_GEM_MERGE_ALL = 16, C_GEM_MERGE = 709, S_GEM_MERGE = 724;
const GEM_MERGE = { count: 3, top: 6, rate: [0, 90, 80, 70, 60, 50], qi: [0, 50, 100, 200, 400, 800] };
// Hợp thành bảo thạch cấp cao (the "TopStone" panel): using Ngọc Tỉ Thuần (9119, publisher catalog: "dung hợp với
// Đá Quý (loại 6) sẽ được Đá Quý (loại 7). Nhấp đôi Ngọc Tỉ mở giao diện Ghép") makes the server send S1370 Panel
// i32 item, which opens it (main.js forge plugin: Panel 9119 -> the gem advance window); putting a gem asks C700
// op 18 -> S720 (reward 0 = "Đặt vào bảo thạch cấp 6"; cost = Chân khí, rate, count = Ngọc Tỉ Thuần); C712
// GemAdvance i16 slot -> S722 Result op 18 (the window waits on an S721 bar or the result). The panel text: grade-7
// gems carry a +100 bonus, the grade-6 stat is dropped. LOCAL: 100%, 2000 Chân khí, 1 Ngọc Tỉ Thuần; a grade-7 gem's
// stat = the grade-6 stat + 100. Ids 6801+ are "Cấp 10" gems, not grade 8, so grades stop at 7 here.
const OP_GEM_ADVANCE = 18, C_GEM_ADVANCE = 712, S_PANEL = 1370, JADE = 9119;
const GEM_ADVANCE = { rate: 100, qi: 2000, count: 1 };
// Tăng tốc thăng cấp (quick ascend, main.js panel "eq-ascend"; the bag menu "Tiến giới" shows only for limitGrade-100
// gear): C716 AscendInfo i32 item, i16 slot -> S727 i32 item, i16 slot, u8 percent, i32 reward (the target item),
// i32 count; the panel then asks C1362 AscendTip i16 slot, u8 1 -> S1371 i16 slot, u8 1, item record of the target
// (shown only when its id = reward); C717 Ascend i32 item, i16 slot, i32 material -> S728 i32 item, i16 slot, u8
// status (2 = done: the panel closes; anything else asks AscendInfo again). Client texts (resolved-data/client-data/
// equip.json): level 100 -> 120 gear; each Thượng Cổ Huyền Thiết (9354) adds 25% progress and 100% makes the
// change; from 75% (the client constant) Thần Đoàn Huyền Thiết (9356) makes it at once; the checkboxes offer 9354
// below 75% and 9356 from 75%; under level 120 the client warns but still sends. The target is the same-slot,
// same-school item id + 100 at limitGrade 120 (publisher catalog, e.g. Phong Ma 101611 -> 101711). LOCAL: the
// progress is kept on the instance (ascendPct, not on the wire); the forge state carries over; count = the
// Thượng Cổ Huyền Thiết still needed; C717 with another material keeps the older ascend-level rule below.
const C_ASCEND_INFO = 716, C_ASCEND_TIP = 1362, S_ASCEND_INFO = 727, S_ASCEND_RESULT = 728, S_ASCEND_TIP = 1371;
const QUICK = { ancient: 9354, divine: 9356, step: 25, ready: 75, done: 2 };
// Trang bị cam (main.js panel "eq-orange", tabs "Chế tạo trang bị cam" / "Làm mới thuộc tính trang bị cam"): using
// Đá Chế Tạo-Trang Bị (9168) or Đá Tinh Luyện-TT (9169) makes the server send S1370 Panel with that item, which
// opens the panel; C1360 OrangeMake / C1361 OrangeReset i16 slot -> S722 Result op 27 / 28 (the panel unlocks on
// an S721 bar or the result). Client texts (resolved-data/client-data/equip.json ChengZhuang*): purple full-star
// gear from level 60 can be made orange, 100%, and gains one legend line; only orange gear can reset its legend
// line, 100%, for a new one; each costs 1 of the material. The legend line rides in the item record behind flag 8
// ({u8 type, i32 val}, inventory.cjs). Quality colours (chunk-JDZN5XQZ I): 4 purple, 5 gold, used here for orange.
// LOCAL: orange = quality 5, "full star" = the strengthen top level, the legend line is one of the reroll types at
// 2-3x its reroll range and counts in combat like an extra line.
const C_ORANGE_MAKE = 1360, C_ORANGE_RESET = 1361, OP_ORANGE_MAKE = 27, OP_ORANGE_RESET = 28;
const ORANGE = { make: 9168, reset: 9169, purple: 4, orange: 5, level: 60 };
// Thần Long Phù tẩy luyện (main.js panel "eq-wash"; bag menu "Tẩy luyện" = panel 0, "Tẩy luyện Truyền Thuyết" =
// panel 2; only the Thần Long Phù ids 113601 / 113701 / 113801 go in, chunk-XO7GRDPU A): C1842 WashInfo i16 slot,
// u8 panel -> S1852 u8 ok (0 closes the panel), [u8, i32 material, i16 count, i32 level], u8 panel; C1843 Wash
// i16 slot, u8 action (1 wash, 2 restore, 5 legend) -> S1853 u8 ok, [i16 slot, u8 result, i32 material], u8 panel
// (material > 0 shows "tăng tầng võ công" for result 1, "hồi phục tầng võ công" otherwise). The legend panel takes
// only 113601. Sourced from the publisher catalog and the panel text: Thần Long Phù gives all võ công +15 and
// washes up to +20; the panel floor is +10 and a wash moves one level up or down; Tịch Tà Kiếm Phổ (9609) washes;
// Võ Công Hoàn Nguyên Đơn (9610) brings a level of 15 or less back to 15; Đá Truyền Thuyết Thần Long Phù (40864)
// turns Thần Long Phù into Truyền Thuyết - Thần Long Phù (113701) at 100%, keeping its state. LOCAL: the even
// up/down odds, one material per action, the washed level kept on the instance (wushu) for the panel only.
const C_WASH_INFO = 1842, C_WASH = 1843, S_WASH_INFO = 1852, S_WASH_RESULT = 1853;
// Thần binh Hổ Dực (bag menu on any worn-kind item: Khai quang / Linh hóa / Tẩy luyện / Kích hoạt / Sử thi khai phong,
// main.js Xst; panels eq-huyi-<kind> and eq-legend in chunk-WPLZL73I): C1840 Info u8 op, i16 slot -> S1850 u8 op,
// i16 slot, u8 n x (i32 material, i16 count), i32 item, u8 kind, i32 value (kind 1 = attack, shown with value only
// by the legend panel; the expand panel draws only for item ids 119201 / 119401, chunk-XO7GRDPU R); C1841 Start
// u8 op, i16 slot -> S1851 u8 op, u8 status (1 closes the panel), i16 slot. Ops (chunk-XO7GRDPU s): Open 29,
// Spirit 30, Wash 31, Legend 32, Expand 33. Panel texts (chunk-WPLZL73I L) and the publisher catalog: Khai quang
// needs Hổ Dực (119201), 1 Búa khai quang (9247) and 100 Đá khai quang (9248), 100%, and adds attack 6500, HP
// 100000, all võ công +2 (Hổ Dực (khai quang) 119401); Linh hóa takes 100 Đá Linh Hóa (9304), 100%, and gives six
// attack lines starting at 1 (Hổ Dực (Linh hóa) 119501); Tẩy luyện on a spirited Hổ Dực takes Đá Tẩy Luyện-Linh
// Hóa (9306), 100%, each line +1..10 up to 600; Kích hoạt takes Đá Kích Hổ Dực (9580), attack +5000; Sử thi khai
// phong takes Đá TT - Hổ Dực (9657, chunk-XO7GRDPU S), attack +8888. LOCAL: the spirit stage is 119401 -> 119501,
// 1 wash stone and 1 expand / legend stone per use, wash and legend on any Hổ Dực, the expand on 119201 / 119401
// only (the client constant), the khai quang bonus kept with the spirited piece.
const C_SB_INFO = 1840, C_SB_START = 1841, S_SB_INFO = 1850, S_SB_RESULT = 1851;
const HUYI = { base: 119201, opened: 119401, spirit: 119501, lines: 6, lineMax: 600, washMax: 10,
  open: { atk: 6500, hp: 100000 }, expand: 5000, legend: 8888 };
const SB = { open: 29, spirit: 30, wash: 31, legend: 32, expand: 33 };
const SB_MATS = { [SB.open]: [[9247, 1], [9248, 100]], [SB.spirit]: [[9304, 100]], [SB.wash]: [[9306, 1]], [SB.expand]: [[9580, 1]], [SB.legend]: [[9657, 1]] };
const HUYI_IDS = [HUYI.base, HUYI.opened, HUYI.spirit];
const WASH = { ids: [113601, 113701, 113801], legendFrom: 113601, legendTo: 113701, wash: 9609, restore: 9610, legend: 40864,
  base: 15, min: 10, max: 20, act: { wash: 1, restore: 2, legend: 5 }, legendPanel: 2 };
const gemGrade = (id) => (id > 6100 && id < 6800 && id % 100 >= 1 && id % 100 <= 6 ? Math.floor((id - 6000) / 100) : 0);
function gemInfo(id) {
  const grade = gemGrade(id), base = grade && cfg.gems.catalog[6100 + (id % 100)];
  return base ? { type: base.type, val: grade === 7 ? base.val * 6 + 100 : base.val * grade, name: base.name, grade } : null;
}

const SIZES = {
  [C_ORANGE_MAKE]: 2, [C_ORANGE_RESET]: 2, [C_WASH_INFO]: 3, [C_WASH]: 3, [C_SB_INFO]: 3, [C_SB_START]: 3,
  [C_GEM_MERGE]: 7, [C_GEM_ADVANCE]: 2, [C_ASCEND_INFO]: 6, [C_ASCEND_TIP]: 3,
  [C_STRENGTHEN]: 7, [C_REROLL]: 7, [C_INNATE]: 7,
  [C_SYNTH]: 8, [C_GEM_INLAY]: 12, [C_GEM_REMOVE]: 7, [C_ASCEND]: 10, [C_RESTAR]: 7, [C_ROWS]: 7, [C_VALUES]: 7,
  // C_INFO (700) and C_AGREE (708) are already registered by the Đồ Đằng block in codec.cjs.
};

// opt / gem attribute type (1-7) -> the stat key this server adds in combat.
const TYPE_STAT = { 1: "atk", 2: "def", 3: "crit", 4: "dodge", 5: "hp", 6: "mp", 7: "pp" };

const clampInt = (n, lo, hi) => Math.max(lo, Math.min(hi, Math.floor(Number(n) || 0)));
const cum = (arr, n) => { let s = 0; for (let i = 0; i < n && i < arr.length; i++) s += arr[i] || 0; return s; };
// Enhancement level is encoded as an array of that many 1-bytes (LOCAL, see the data file comment):
// a client that counts stars and one that sums their values both read the same level.
const starLevel = (it) => (Array.isArray(it?.stars) ? it.stars.length : 0);
const setStarLevel = (it, level) => { if (level > 0) it.stars = Array(level).fill(1); else delete it.stars; };
const gradeOf = (d) => d?.limitGrade || d?.grade || 1;

function wearable(it) {
  const d = defsById.get(it?.id);
  return !!d && d.kind === 2 && d.position > 0 && d.position < 21;
}

// ---- Stat bonuses that reach combat (gameplay.cjs stats() folds these into gear/passive) --------
function starBonus(d, level) {
  const s = cfg.strengthen, out = { atk: 0, def: 0, hp: 0 };
  if (level <= 0) return out;
  out.hp = cum(s.hpInc, level);
  if ((d.attack || 0) > 0) out.atk = cum(s.atkInc, level);
  if ((d.defence || 0) > 0) out.def = cum(s.defInc, level);
  // Accessories with neither attack nor defence still gain the HP track.
  return out;
}
function innateBonus(level) {
  const n = cfg.innate;
  return { crit: cum(n.critInc, level), dodge: cum(n.dodgeInc, level), hp: cum(n.hpInc, level) };
}
function ascendBonus(level) {
  const a = cfg.ascend;
  return { atk: cum(a.atkInc, level), def: cum(a.defInc, level), hp: cum(a.hpInc, level) };
}
function bonuses(role) {
  const out = { atk: 0, def: 0, hp: 0, crit: 0, dodge: 0, mp: 0, pp: 0 };
  const add = (type, val) => { const k = TYPE_STAT[type]; if (k) out[k] += Math.max(0, val || 0); };
  for (const it of role?.inventory?.slots || []) {
    if (it.slot >= 100) continue; // worn gear only
    const d = defsById.get(it.id);
    if (!d || d.kind !== 2) continue;
    const lv = Math.min(starLevel(it), cfg.strengthen.maxLevel);
    if (lv > 0) { const g = starBonus(d, lv); out.atk += g.atk; out.def += g.def; out.hp += g.hp; }
    for (const o of it.opts || []) add(o.type, o.val);
    for (const g of it.gems || []) add(g.type, g.val);
    if (it.orange) add(it.orange.type, it.orange.val);
    if (it.id === HUYI.opened || it.id === HUYI.spirit) { out.atk += HUYI.open.atk; out.hp += HUYI.open.hp; }
    for (const v of it.huyi || []) out.atk += Math.max(0, v || 0);
    if (it.huyiExpand) out.atk += HUYI.expand;
    if (it.huyiLegend) out.atk += HUYI.legend;
    const inn = Math.min(it.innate || 0, cfg.innate.maxLevel);
    if (inn > 0) { const g = innateBonus(inn); out.crit += g.crit; out.dodge += g.dodge; out.hp += g.hp; }
    const asc = Math.min(it.ascend || 0, cfg.ascend.maxLevel);
    if (asc > 0) { const g = ascendBonus(asc); out.atk += g.atk; out.def += g.def; out.hp += g.hp; }
  }
  return out;
}

// ---- Pure helpers an admin edit (and these flows) write through ---------------------------------
function setStars(it, level) {
  if (!wearable(it)) return "Vật phẩm không phải trang bị nhân vật.";
  setStarLevel(it, clampInt(level, 0, cfg.strengthen.maxLevel));
  return null;
}
function setInnate(it, level) {
  if (!wearable(it)) return "Vật phẩm không phải trang bị nhân vật.";
  const v = clampInt(level, 0, cfg.innate.maxLevel);
  if (v > 0) it.innate = v; else delete it.innate;
  return null;
}
function setAscend(it, level) {
  if (!wearable(it)) return "Vật phẩm không phải trang bị nhân vật.";
  const v = clampInt(level, 0, cfg.ascend.maxLevel);
  if (v > 0) it.ascend = v; else delete it.ascend;
  return null;
}
function setOpts(it, lines) {
  if (!wearable(it)) return "Vật phẩm không phải trang bị nhân vật.";
  if (!Array.isArray(lines)) return "Danh sách thuộc tính không hợp lệ.";
  if (lines.length > 8) return "Tối đa 8 dòng thuộc tính.";
  const out = [];
  for (const l of lines) {
    const type = clampInt(l?.type, 1, 7);
    if (!TYPE_STAT[type]) return "Loại thuộc tính không hợp lệ (1-7).";
    out.push({ type, val: clampInt(l?.val, 0, 1_000_000) });
  }
  if (out.length) it.opts = out; else delete it.opts;
  return null;
}
function setGems(it, gems) {
  if (!wearable(it)) return "Vật phẩm không phải trang bị nhân vật.";
  if (!Array.isArray(gems)) return "Danh sách đá quý không hợp lệ.";
  if (gems.length > cfg.gems.maxSockets) return `Tối đa ${cfg.gems.maxSockets} đá quý.`;
  const out = [];
  for (const g of gems) {
    const id = clampInt(g?.id ?? g, 1, 2 ** 31 - 1);
    const info = gemInfo(id);
    if (!info) return `Không phải đá quý khảm được (ví dụ 6101-6106).`;
    out.push({ id, type: info.type, val: info.val });
  }
  if (out.length) it.gems = out; else delete it.gems;
  return null;
}

module.exports = function createEquipUpgrade({
  send, save, inventory, self, sheet, resources, random = Math.random,
}) {
  const notice = (ws, s) => send(ws, 112, (w) => w.u8(1).str(s));
  const bag = (r) => r.inventory?.slots || [];
  const itemAt = (r, slot) => bag(r).find((it) => it.slot === slot);
  const bagCount = (r, id) => bag(r).filter((it) => it.slot >= 100 && it.id === id).reduce((n, it) => n + (it.count || 0), 0);
  function spend(r, id, count) {
    let left = count;
    for (const it of bag(r)) { if (it.slot < 100 || it.id !== id || left <= 0) continue; const n = Math.min(it.count, left); it.count -= n; left -= n; }
    r.inventory.slots = bag(r).filter((it) => it.count > 0);
    return left === 0;
  }
  const refresh = (ws) => { inventory?.snapshot?.(ws); inventory?.body?.(ws); self?.(ws); sheet?.(ws); resources?.(ws); };
  const result = (ws, op, ok, slot) => send(ws, S_RESULT, (w) => w.u8(op).u8(ok ? 1 : 0).i16(slot));

  // ---- S720 Info: what the panel shows for the loaded item -------------------------------------
  function infoFor(it, op) {
    const d = it && defsById.get(it.id);
    if (op === OP_STRENGTHEN) {
      const s = cfg.strengthen, lv = Math.min(starLevel(it), s.maxLevel);
      const max = lv >= s.maxLevel;
      return { rate: max ? 0 : s.rate[lv], cost: max ? 0 : s.copper[lv], material: s.material, count: max ? 0 : s.materialCount[lv], extra: 0 };
    }
    if (op === OP_REROLL) {
      return { rate: cfg.reroll.rate, cost: cfg.reroll.copper, material: cfg.reroll.material, count: cfg.reroll.materialCount, extra: 0 };
    }
    if (op === OP_INNATE) {
      const n = cfg.innate, lv = Math.min(it?.innate || 0, n.maxLevel), max = lv >= n.maxLevel;
      return { rate: max ? 0 : n.rate[lv], cost: max ? 0 : n.copper[lv], material: n.material, count: max ? 0 : n.materialCount[lv], extra: n.boost };
    }
    if (op === OP_ASCEND) {
      const a = cfg.ascend, lv = Math.min(it?.ascend || 0, a.maxLevel), max = lv >= a.maxLevel;
      return { rate: max ? 0 : a.rate[lv], cost: max ? 0 : a.copper[lv], material: a.material, count: max ? 0 : a.materialCount[lv], extra: lv };
    }
    if (op === OP_GEM_INLAY) {
      // Recorded (resolved-data/gem-inlay/): the bag menu's "Khảm đá" on an item with no gems got rate, cost,
      // material and count 0 and extra 5; the client keeps extra as its socket count and refuses to inlay
      // while it is below 0. Whether extra is the total or the free sockets is not recorded: LOCAL total.
      return { rate: 0, cost: 0, material: 0, count: 0, extra: cfg.gems.maxSockets, percent: true };
    }
    if (op === OP_SYNTH) {
      const next = synthTarget(it);
      return next ? { rate: SYNTH.rate, cost: SYNTH.cost, material: SYNTH.material, count: SYNTH.count, reward: next.id, extra: 0, percent: true }
        : { rate: 0, cost: 0, material: SYNTH.material, count: 0, reward: 0, extra: 0, percent: true };
    }
    if (op === OP_GEM_ADVANCE) {
      return gemGrade(it?.id) === 6 ? { rate: GEM_ADVANCE.rate, cost: GEM_ADVANCE.qi, material: JADE, count: GEM_ADVANCE.count, reward: it.id + 100, extra: 0, percent: true }
        : { rate: 0, cost: 0, material: JADE, count: 0, reward: 0, extra: 0, percent: true };
    }
    if (op === OP_GEM_MERGE) {
      const grade = gemGrade(it?.id);
      if (!grade || grade >= GEM_MERGE.top) return { rate: 0, cost: 0, material: 0, count: GEM_MERGE.count, reward: 0, extra: 0, percent: true };
      return { rate: GEM_MERGE.rate[grade], cost: GEM_MERGE.qi[grade], material: 0, count: GEM_MERGE.count, reward: it.id + 100, extra: 0, percent: true };
    }
    if (FORGE_VIEW[op]) return { ...FORGE_VIEW[op](it || {}), extra: 0, percent: true };
    void d; return null;
  }
  function sendInfo(ws, slot, op) {
    const it = itemAt(ws.role, slot), info = infoFor(it, op);
    if (!info) return;
    send(ws, S_INFO, (w) => w.u8(op).i16(slot).i32(it && (wearable(it) || ((op === OP_GEM_MERGE || op === OP_GEM_ADVANCE) && gemGrade(it.id))) ? it.id : 0)
      // The client prints the rate as a whole percent (capped at 100); the tables here are per ten-thousand.
      .i32(info.percent ? info.rate : Math.round(info.rate / 100)).i32(info.cost).i32(info.material).i32(info.count).i32(info.reward || 0).i32(info.extra));
  }

  // ---- A levelled upgrade (strengthen / innate / ascend) --------------------------------------
  function levelled(ws, slot, op, spec, luckyCount) {
    const r = ws.role, it = itemAt(r, slot);
    if (!it || !wearable(it)) { notice(ws, cfg._putText || "Hãy bỏ trang bị vào ô."); return false; }
    const cur = op === OP_STRENGTHEN ? starLevel(it) : op === OP_INNATE ? (it.innate || 0) : (it.ascend || 0);
    if (cur >= spec.maxLevel) { notice(ws, "Trang bị đã đạt cấp tối đa."); return false; }
    const need = spec.materialCount[cur], copper = spec.copper[cur];
    if (bagCount(r, spec.material) < need) { notice(ws, `Không đủ ${spec.materialName} (cần ${need}).`); return false; }
    if ((r.copper || 0) < copper) { notice(ws, `Không đủ đồng (cần ${copper.toLocaleString("vi-VN")}).`); return false; }
    // Đá May Mắn (strengthen only) raises the success rate.
    let lucky = 0, rate = spec.rate[cur];
    if (op === OP_STRENGTHEN && luckyCount > 0) {
      lucky = Math.min(luckyCount, cfg.strengthen.luckyMax, bagCount(r, cfg.strengthen.luckyItem));
      rate = Math.min(10000, rate + lucky * cfg.strengthen.luckyBoost);
    }
    r.copper -= copper;
    spend(r, spec.material, need);
    if (lucky > 0) spend(r, cfg.strengthen.luckyItem, lucky);
    const ok = Math.floor(random() * 10000) < rate;
    if (ok) {
      if (op === OP_STRENGTHEN) setStarLevel(it, cur + 1);
      else if (op === OP_INNATE) it.innate = cur + 1;
      else it.ascend = cur + 1;
      notice(ws, upgradeName(op) + " thành công: " + (cur + 1) + ".");
    } else if (op === OP_STRENGTHEN && cur >= cfg.strengthen.safeLevel) {
      // High-level failure: a Hồn Phù holds the level, otherwise it drops one.
      if (bagCount(r, cfg.strengthen.protectItem) > 0) { spend(r, cfg.strengthen.protectItem, 1); notice(ws, `${upgradeName(op)} thất bại; ${cfg.strengthen.protectName} giữ nguyên cấp ${cur}.`); }
      else { setStarLevel(it, cur - 1); notice(ws, `${upgradeName(op)} thất bại, tụt xuống cấp ${cur - 1}.`); }
    } else {
      notice(ws, upgradeName(op) + " thất bại, giữ nguyên cấp.");
    }
    save();
    refresh(ws);
    result(ws, op, ok, slot);
    sendInfo(ws, slot, op);
    return true;
  }
  const upgradeName = (op) => op === OP_STRENGTHEN ? "Cường hóa" : op === OP_INNATE ? "Thiên sinh" : op === OP_ASCEND ? "Thăng cấp" : "Nâng cấp";

  // ---- Hợp vật phẩm: one tier up -------------------------------------------------------------------
  function synthTarget(it) {
    const d = it && wearable(it) && defsById.get(it.id), next = d && defsById.get(it.id + 100);
    return next && next.kind === d.kind && next.position === d.position && (next.party || 0) === (d.party || 0) ? next : null;
  }
  function synth(ws, slot, itemId, useStar, useSoul) {
    const r = ws.role, it = itemAt(r, slot), next = it?.id === itemId ? synthTarget(it) : null;
    if (!next) { notice(ws, "Trang bị này không thể ghép lên cấp cao hơn."); result(ws, OP_SYNTH, 0, slot); return; }
    if ((r.copper || 0) < SYNTH.cost) { notice(ws, "Không đủ đồng."); result(ws, OP_SYNTH, 0, slot); return; }
    if (bagCount(r, SYNTH.material) < SYNTH.count) { notice(ws, `Không đủ Đá Thăng Cấp (cần ${SYNTH.count}).`); result(ws, OP_SYNTH, 0, slot); return; }
    const star = useStar && bagCount(r, SYNTH.star) > 0, soul = useSoul && bagCount(r, SYNTH.soul) > 0;
    r.copper -= SYNTH.cost;
    spend(r, SYNTH.material, SYNTH.count);
    if (star) spend(r, SYNTH.star, 1);
    if (soul) spend(r, SYNTH.soul, 1);
    const ok = Math.floor(random() * 100) < SYNTH.rate;
    if (ok) {
      it.id = next.id;
      if (!star) delete it.stars;
      if (!soul) delete it.opts;
      if (next.durability) { it.dur = next.durability; it.durMax = next.durability; }
      notice(ws, `Ghép thành công: ${next.name}.`);
    } else notice(ws, "Ghép thất bại, mất nguyên liệu.");
    save();
    refresh(ws);
    result(ws, OP_SYNTH, ok, slot);
  }

  // ---- Ghép đá quý: 3 gems -> 1 of the next grade ----------------------------------------------------
  function gemMerge(ws, slot, gemId, all) {
    const r = ws.role, it = itemAt(r, slot), grade = gemGrade(gemId);
    const done = (ok, made = 0, back = 0, remain = 0) => send(ws, S_GEM_MERGE, (w) => w.u8(ok ? 1 : 0).i32(ok ? gemId + 100 : 0).i16(made).i32(gemId).i16(back).i16(remain).i16(slot));
    if (!it || slot < 100 || it.id !== gemId || !grade) { notice(ws, "Hãy đặt đá quý vào"); return done(false); }
    if (grade >= GEM_MERGE.top) { notice(ws, "Đá loại 6 là đá cao cấp nhất"); return done(false); }
    const stacks = all ? bag(r).filter((x) => x.slot >= 100 && x.id === gemId && !!x.bind === !!it.bind) : [it];
    const total = stacks.reduce((n, x) => n + (x.count || 0), 0), groups = Math.floor(total / GEM_MERGE.count);
    if (groups < 1) { notice(ws, "Đá quý không đủ 3 viên"); return done(false); }
    const qi = r.zhenqi?.now || 0, cost = GEM_MERGE.qi[grade] * groups;
    if (qi < cost) { notice(ws, "Chân khí không đủ"); return done(false); }
    r.zhenqi.now = qi - cost;
    let made = 0, back = 0;
    for (let i = 0; i < groups; i++) { if (Math.floor(random() * 100) < GEM_MERGE.rate[grade]) made++; else back++; }
    let take = groups * GEM_MERGE.count - back; // a failure gives 1 of the 3 back, so it simply stays
    for (const x of stacks) { const n = Math.min(x.count, take); x.count -= n; take -= n; }
    r.inventory.slots = bag(r).filter((x) => x.count > 0);
    if (made) inventory?.grant?.(r, gemId + 100, made);
    save();
    refresh(ws);
    notice(ws, made ? `Ghép thành công ${made} viên đá loại ${grade + 1}${back ? `, thất bại ${back} lần` : ''}.` : "Ghép thất bại, mất 2 viên đá, trả lại 1 viên.");
    done(true, made, back, total - groups * GEM_MERGE.count);
  }

  // ---- Trang bị cam: make an orange piece, reset its legend line ----------------------------------
  function legendLine() {
    const rr = cfg.reroll, type = rr.types[Math.floor(random() * rr.types.length)], [lo, hi] = rr.valueByType[type] || [1, 1];
    return { type, val: Math.round((lo + random() * (hi - lo)) * 2 + hi) };
  }
  function orange(ws, slot, reset) {
    const r = ws.role, it = itemAt(r, slot), op = reset ? OP_ORANGE_RESET : OP_ORANGE_MAKE, mat = reset ? ORANGE.reset : ORANGE.make;
    const fail = (text) => { notice(ws, text); result(ws, op, 0, slot); };
    const d = it && wearable(it) && defsById.get(it.id);
    if (!d) return fail("Vật phẩm bạn bỏ vào không phải trang bị");
    const q = it.quality ?? d.quality ?? 0;
    if (reset && !it.orange) return fail("Chỉ trang bị cam mới có thể làm mới thuộc tính truyền thuyết.");
    if (!reset && it.orange) return fail("Trang bị này đã là trang bị cam.");
    if (!reset && (q !== ORANGE.purple || (d.limitGrade || 0) < ORANGE.level || starLevel(it) < cfg.strengthen.maxLevel)) return fail("Chỉ đồ tím đầy sao từ cấp 60 mới chế tạo được trang bị cam.");
    if (bagCount(r, mat) < 1) return fail(`Không có ${reset ? "Đá Tinh Luyện-TT" : "Đá Chế Tạo-Trang Bị"} trong túi.`);
    spend(r, mat, 1);
    it.orange = legendLine();
    if (!reset) it.quality = ORANGE.orange;
    save();
    refresh(ws);
    notice(ws, reset ? "Làm mới thuộc tính truyền thuyết thành công." : "Chế tạo trang bị cam thành công.");
    result(ws, op, 1, slot);
  }

  // ---- Thần binh Hổ Dực ---------------------------------------------------------------------------
  // Returns the refusal text, or null when the op can run on this item.
  function sbCheck(it, op) {
    if (!it || !HUYI_IDS.includes(it.id)) return "Cần có thần binh Hổ Dực.";
    if (op === SB.open && it.id !== HUYI.base) return "Hổ Dực đã khai quang.";
    if (op === SB.spirit && it.id !== HUYI.opened) return it.id === HUYI.base ? "Hổ Dực cần khai quang trước." : "Hổ Dực đã linh hóa.";
    if (op === SB.wash && it.id !== HUYI.spirit) return "Cần có Hổ Dực đã linh hóa.";
    if (op === SB.expand && it.id === HUYI.spirit) return "Hổ Dực này không thể kích hoạt.";
    if (op === SB.expand && it.huyiExpand) return "Hổ Dực đã kích hoạt.";
    if (op === SB.legend && it.huyiLegend) return "Hổ Dực đã khai phong.";
    if (!SB_MATS[op]) return "Thao tác không hợp lệ.";
    return null;
  }
  function shenbingInfo(ws, op, slot) {
    const it = itemAt(ws.role, slot), err = sbCheck(it, op);
    if (err) { notice(ws, err); return; }
    const mats = SB_MATS[op], legend = op === SB.legend;
    send(ws, S_SB_INFO, (w) => {
      w.u8(op).i16(slot).u8(mats.length);
      for (const [id, n] of mats) w.i32(id).i16(n);
      w.i32(it.id).u8(legend ? 1 : 0).i32(legend ? HUYI.legend : 0);
    });
  }
  function shenbingStart(ws, op, slot) {
    const r = ws.role, it = itemAt(r, slot), err = sbCheck(it, op);
    const status = (s) => send(ws, S_SB_RESULT, (w) => w.u8(op).u8(s).i16(slot));
    if (err) { notice(ws, err); return status(0); }
    const mats = SB_MATS[op], miss = mats.find(([id, n]) => bagCount(r, id) < n);
    if (miss) { notice(ws, `Không đủ ${defsById.get(miss[0])?.name || "nguyên liệu"} (cần ${miss[1]}).`); return status(0); }
    for (const [id, n] of mats) spend(r, id, n);
    if (op === SB.open) { it.id = HUYI.opened; notice(ws, "Khai quang thành công: Hổ Dực (khai quang)."); }
    else if (op === SB.spirit) { it.id = HUYI.spirit; it.huyi = Array(HUYI.lines).fill(1); notice(ws, "Linh hóa thành công: Hổ Dực (Linh hóa)."); }
    else if (op === SB.wash) {
      it.huyi = (it.huyi || Array(HUYI.lines).fill(1)).map((v) => Math.min(HUYI.lineMax, v + 1 + Math.floor(random() * HUYI.washMax)));
      notice(ws, `Tẩy luyện thành công: tấn công ${it.huyi.join(", ")}.`);
    } else if (op === SB.expand) { it.huyiExpand = true; notice(ws, "Kích hoạt thành công: tấn công +5000."); }
    else if (op === SB.legend) { it.huyiLegend = true; notice(ws, "Khai phong thành công: tấn công +8888."); }
    save(); refresh(ws); status(1);
  }

  // ---- Thần Long Phù tẩy luyện ------------------------------------------------------------------------
  const wushu = (it) => it.wushu ?? WASH.base;
  function washInfo(ws, slot, panel) {
    const it = itemAt(ws.role, slot), legend = panel === WASH.legendPanel;
    if (!it || !WASH.ids.includes(it.id)) { notice(ws, "Loại vật phẩm cho vào không phải Thần Long Phù"); send(ws, S_WASH_INFO, (w) => w.u8(0).u8(panel)); return; }
    send(ws, S_WASH_INFO, (w) => w.u8(1).u8(panel).i32(legend ? WASH.legend : WASH.wash).i16(1).i32(wushu(it)).u8(panel));
  }
  function wash(ws, slot, act) {
    const r = ws.role, it = itemAt(r, slot), panel = act === WASH.act.legend ? WASH.legendPanel : 0;
    const fail = (text) => { notice(ws, text); send(ws, S_WASH_RESULT, (w) => w.u8(0).u8(panel)); };
    const done = (result, material) => send(ws, S_WASH_RESULT, (w) => w.u8(1).i16(slot).u8(result).i32(material).u8(panel));
    if (!it || !WASH.ids.includes(it.id)) return fail("Loại vật phẩm cho vào không phải Thần Long Phù");
    const cur = wushu(it);
    if (act === WASH.act.wash) {
      if (bagCount(r, WASH.wash) < 1) return fail("Bỏ \"Tịch Tà Kiếm Phổ\" vào túi");
      spend(r, WASH.wash, 1);
      const up = cur <= WASH.min ? true : cur >= WASH.max ? false : random() < 0.5;
      it.wushu = cur + (up ? 1 : -1);
      notice(ws, `Tất cả số tầng võ công +${it.wushu} tầng`);
      save(); refresh(ws); return done(up ? WASH.act.wash : WASH.act.restore, up ? WASH.wash : 0);
    }
    if (act === WASH.act.restore) {
      if (cur >= WASH.base) return fail("Tầng võ công chưa dưới +15, không cần hoàn nguyên.");
      if (bagCount(r, WASH.restore) < 1) return fail("Cần Võ Công Hoàn Nguyên Đơn trong túi.");
      spend(r, WASH.restore, 1);
      it.wushu = WASH.base;
      save(); refresh(ws); return done(WASH.act.restore, WASH.restore);
    }
    if (act === WASH.act.legend) {
      if (it.id !== WASH.legendFrom) return fail("Chỉ Thần Long Phù mới tẩy luyện truyền thuyết được.");
      if (bagCount(r, WASH.legend) < 1) return fail("Cần Đá Truyền Thuyết Thần Long Phù trong túi.");
      spend(r, WASH.legend, 1);
      it.id = WASH.legendTo;
      notice(ws, "Tẩy luyện thành Truyền Thuyết - Thần Long Phù.");
      save(); refresh(ws); return done(WASH.act.legend, 0);
    }
    return fail("Thao tác không hợp lệ.");
  }

  // ---- Tăng tốc thăng cấp: level-100 gear -> its level-120 piece ----------------------------------
  function quickTarget(it) {
    const d = it && defsById.get(it.id), next = d?.limitGrade === 100 ? synthTarget(it) : null;
    return next?.limitGrade === 120 ? next : null;
  }
  function ascendInfo(ws, itemId, slot) {
    const it = itemAt(ws.role, slot), next = it?.id === itemId ? quickTarget(it) : null;
    if (!next) { notice(ws, "Trang bị này không thể thăng cấp nhanh."); return; }
    const pct = it.ascendPct || 0;
    send(ws, S_ASCEND_INFO, (w) => w.i32(itemId).i16(slot).u8(pct).i32(next.id).i32(Math.ceil((100 - pct) / QUICK.step)));
  }
  function ascendTip(ws, slot) {
    const it = itemAt(ws.role, slot), next = quickTarget(it);
    if (!next || !inventory?.writeItem) return;
    const preview = { ...it, id: next.id, count: 1 };
    if (next.durability) { preview.dur = next.durability; preview.durMax = next.durability; }
    delete preview.ascendPct;
    send(ws, S_ASCEND_TIP, (w) => { w.i16(slot).u8(1); inventory.writeItem(w, preview); });
  }
  function quickAscend(ws, itemId, slot, material) {
    const r = ws.role, it = itemAt(r, slot), next = it?.id === itemId ? quickTarget(it) : null;
    const status = (s) => send(ws, S_ASCEND_RESULT, (w) => w.i32(itemId).i16(slot).u8(s));
    if (!next) { notice(ws, "Trang bị này không thể thăng cấp nhanh."); return status(0); }
    const pct = it.ascendPct || 0;
    if (material === QUICK.divine && pct < QUICK.ready) { notice(ws, `Tiến độ thăng cấp đạt ${QUICK.ready}% mới dùng được Thần Đoàn Huyền Thiết.`); return status(0); }
    if (bagCount(r, material) < 1) { notice(ws, `Không có ${material === QUICK.divine ? "Thần Đoàn Huyền Thiết" : "Thượng Cổ Huyền Thiết"} trong túi.`); return status(0); }
    spend(r, material, 1);
    const reached = material === QUICK.divine ? 100 : Math.min(100, pct + QUICK.step);
    if (reached >= 100) {
      it.id = next.id;
      delete it.ascendPct;
      if (next.durability) { it.dur = next.durability; it.durMax = next.durability; }
      notice(ws, `Thăng cấp thành công: ${next.name}.`);
    } else { it.ascendPct = reached; notice(ws, `Tiến độ: ${reached}%`); }
    save();
    refresh(ws);
    status(reached >= 100 ? QUICK.done : 1);
  }

  // ---- Bảo thạch cấp 7: a grade-6 gem + Ngọc Tỉ Thuần --------------------------------------------
  function gemAdvance(ws, slot) {
    const r = ws.role, it = itemAt(r, slot), fail = (text) => { notice(ws, text); result(ws, OP_GEM_ADVANCE, 0, slot); };
    if (!it || slot < 100 || gemGrade(it.id) !== 6) return fail("Đặt vào bảo thạch cấp 6");
    if (bagCount(r, JADE) < GEM_ADVANCE.count) return fail("Cần Ngọc Tỉ Thuần trong túi.");
    const qi = r.zhenqi?.now || 0;
    if (qi < GEM_ADVANCE.qi) return fail("Chân khí không đủ");
    const id = it.id + 100;
    r.zhenqi.now = qi - GEM_ADVANCE.qi;
    spend(r, JADE, GEM_ADVANCE.count);
    it.count -= 1;
    r.inventory.slots = bag(r).filter((x) => x.count > 0);
    inventory?.grant?.(r, id, 1);
    save();
    refresh(ws);
    notice(ws, `Nâng cấp thành công: ${defsById.get(id)?.name || id}.`);
    result(ws, OP_GEM_ADVANCE, 1, slot);
  }

  // ---- Tẩy luyện (reroll opts): roll -> S723 Confirm -> C708 Agree ------------------------------
  function rollOpts(d) {
    const rr = cfg.reroll, grade = gradeOf(d), scale = 1 + grade * rr.gradeScale;
    const n = rr.lines.min + Math.floor(random() * (rr.lines.max - rr.lines.min + 1));
    const types = rr.types.slice(), out = [];
    for (let i = 0; i < n && types.length; i++) {
      const type = types.splice(Math.floor(random() * types.length), 1)[0];
      const [lo, hi] = rr.valueByType[type] || [1, 1];
      out.push({ type, val: Math.max(1, Math.round((lo + random() * (hi - lo)) * scale)) });
    }
    return out;
  }
  function optMax(type) {
    const rr = cfg.reroll, [, hi] = rr.valueByType[type] || [1, 1];
    return Math.round(hi * (1 + rr.gradeScale));
  }
  function confirm(ws, slot, oldOpts, newOpts) {
    const list = (w, opts) => { w.u8(opts.length); for (const o of opts) w.u8(o.type).i32(o.val).i32(optMax(o.type)); };
    send(ws, S_CONFIRM, (w) => { w.u8(OP_REROLL).i16(slot); list(w, oldOpts); list(w, newOpts); });
  }
  function reroll(ws, slot) {
    const r = ws.role, it = itemAt(r, slot);
    ws.equipReroll = null;
    if (!it || !wearable(it)) { notice(ws, "Hãy bỏ trang bị vào ô."); result(ws, OP_REROLL, 0, slot); return; }
    const rr = cfg.reroll;
    if (bagCount(r, rr.material) < rr.materialCount) { notice(ws, `Không đủ ${rr.materialName} (cần ${rr.materialCount}).`); result(ws, OP_REROLL, 0, slot); return; }
    if ((r.copper || 0) < rr.copper) { notice(ws, `Không đủ đồng (cần ${rr.copper.toLocaleString("vi-VN")}).`); result(ws, OP_REROLL, 0, slot); return; }
    r.copper -= rr.copper;
    spend(r, rr.material, rr.materialCount);
    if (Math.floor(random() * 10000) >= (rr.rate ?? 10000)) {
      save(); refresh(ws); notice(ws, "Tẩy luyện thất bại."); result(ws, OP_REROLL, 0, slot); sendInfo(ws, slot, OP_REROLL); return;
    }
    const fresh = rollOpts(defsById.get(it.id));
    ws.equipReroll = { slot, id: it.id, opts: fresh };
    save();
    confirm(ws, slot, it.opts || [], fresh);
  }
  function agree(ws, slot, yes) {
    const p = ws.equipReroll;
    ws.equipReroll = null;
    const it = itemAt(ws.role, slot);
    let applied = false;
    if (p && p.slot === slot && it && it.id === p.id && wearable(it)) {
      if (yes) { it.opts = p.opts; applied = true; notice(ws, "Tẩy luyện thành công, đã đổi thuộc tính mới."); }
      else notice(ws, "Giữ lại thuộc tính cũ.");
      save();
      refresh(ws);
    }
    result(ws, OP_REROLL, applied ? 1 : 0, slot);
    sendInfo(ws, slot, OP_REROLL);
  }

  // ---- Khảm ngọc (gem inlay / remove) ----------------------------------------------------------
  function gemInlay(ws, slot, equipId, gemSlot, gemId) {
    const r = ws.role, it = itemAt(r, slot);
    if (!it || !wearable(it) || it.id !== equipId) { notice(ws, "Hãy bỏ trang bị vào ô."); result(ws, OP_GEM_INLAY, 0, slot); return; }
    const info = gemInfo(gemId);
    if (!info) { notice(ws, "Vật phẩm này không phải đá quý khảm được."); result(ws, OP_GEM_INLAY, 0, slot); return; }
    if (itemAt(r, gemSlot)?.id !== gemId) { notice(ws, "Không có đá quý này trong túi."); result(ws, OP_GEM_INLAY, 0, slot); return; }
    it.gems ||= [];
    if (it.gems.length >= cfg.gems.maxSockets) { notice(ws, `Trang bị đã khảm đủ ${cfg.gems.maxSockets} ô.`); result(ws, OP_GEM_INLAY, 0, slot); return; }
    if (!spend(r, gemId, 1)) { notice(ws, "Không có đá quý này trong túi."); result(ws, OP_GEM_INLAY, 0, slot); return; }
    // The gem fills the next free socket (LOCAL); the client re-reads the record.
    it.gems.push({ id: gemId, type: info.type, val: info.val });
    save();
    refresh(ws);
    result(ws, OP_GEM_INLAY, 1, slot);
    notice(ws, `Đã khảm ${info.name}.`);
  }
  function gemRemove(ws, slot, equipId, socket) {
    const r = ws.role, it = itemAt(r, slot);
    if (!it || !wearable(it) || it.id !== equipId || !Array.isArray(it.gems) || socket < 0 || socket >= it.gems.length) { result(ws, OP_GEM_INLAY, 0, slot); return; }
    const [gem] = it.gems.splice(socket, 1);
    if (!it.gems.length) delete it.gems;
    // Removal returns the gem to the bag (LOCAL; the panel text says it costs nothing).
    inventory?.grant?.(r, gem.id, 1);
    save();
    refresh(ws);
    result(ws, OP_GEM_INLAY, 1, slot);
    notice(ws, "Đã tháo đá quý về túi.");
  }

  function handle(ws, id, b) {
    if (id === C_INFO) {
      if (b.length !== 7) throw Error("equip info length");
      const op = b[0];
      if (![OP_STRENGTHEN, OP_REROLL, OP_INNATE, OP_ASCEND, OP_GEM_INLAY, OP_RESTAR, OP_ROWS, OP_VALUES, OP_SYNTH, OP_GEM_MERGE, OP_GEM_MERGE_ALL, OP_GEM_ADVANCE].includes(op)) return false;
      if (ws.ready) sendInfo(ws, b.readInt16BE(1), op === OP_GEM_MERGE_ALL ? OP_GEM_MERGE : op);
      return true;
    }
    if (id === C_AGREE) {
      if (b.length !== 4) throw Error("equip agree length");
      if (b[0] !== OP_REROLL) return false; // op 14 belongs to tuteng; others unused here
      if (ws.ready) agree(ws, b.readInt16BE(1), b[3] !== 0);
      return true;
    }
    if (id === C_RESTAR || id === C_ROWS || id === C_VALUES) {
      if (b.length !== 7) throw Error("equip packet length");
      if (ws.ready) notice(ws, "Chức năng này chưa mở.");
      return true;
    }
    if (![C_STRENGTHEN, C_REROLL, C_INNATE, C_ASCEND, C_GEM_INLAY, C_GEM_REMOVE, C_SYNTH, C_GEM_MERGE, C_GEM_ADVANCE, C_ASCEND_INFO, C_ASCEND_TIP, C_ORANGE_MAKE, C_ORANGE_RESET, C_WASH_INFO, C_WASH, C_SB_INFO, C_SB_START].includes(id)) return false;
    if (b.length !== SIZES[id]) throw Error("equip packet length");
    if (!ws.ready) return true;
    if (id === C_GEM_ADVANCE) { gemAdvance(ws, b.readInt16BE(0)); return true; }
    if (id === C_GEM_MERGE) { gemMerge(ws, b.readInt16BE(0), b.readInt32BE(2), b[6] === 1); return true; }
    if (id === C_SYNTH) { synth(ws, b.readInt16BE(0), b.readInt32BE(2), b[6] === 1, b[7] === 1); return true; }
    if (id === C_GEM_INLAY) { gemInlay(ws, b.readInt16BE(0), b.readInt32BE(2), b.readInt16BE(6), b.readInt32BE(8)); return true; }
    if (id === C_SB_INFO) { shenbingInfo(ws, b[0], b.readInt16BE(1)); return true; }
    if (id === C_SB_START) { shenbingStart(ws, b[0], b.readInt16BE(1)); return true; }
    if (id === C_WASH_INFO) { washInfo(ws, b.readInt16BE(0), b[2]); return true; }
    if (id === C_WASH) { wash(ws, b.readInt16BE(0), b[2]); return true; }
    if (id === C_ORANGE_MAKE || id === C_ORANGE_RESET) { orange(ws, b.readInt16BE(0), id === C_ORANGE_RESET); return true; }
    if (id === C_ASCEND_INFO) { ascendInfo(ws, b.readInt32BE(0), b.readInt16BE(4)); return true; }
    if (id === C_ASCEND_TIP) { ascendTip(ws, b.readInt16BE(0)); return true; }
    if (id === C_ASCEND && [QUICK.ancient, QUICK.divine].includes(b.readInt32BE(6))) { quickAscend(ws, b.readInt32BE(0), b.readInt16BE(4), b.readInt32BE(6)); return true; }
    if (id === C_ASCEND) { if (itemAt(ws.role, b.readInt16BE(4))?.id === b.readInt32BE(0)) levelled(ws, b.readInt16BE(4), OP_ASCEND, cfg.ascend, 0); return true; }
    const slot = b.readInt16BE(0), extra4 = b.readInt32BE(2), extra1 = b[6];
    if (id === C_STRENGTHEN) levelled(ws, slot, OP_STRENGTHEN, cfg.strengthen, extra1);
    else if (id === C_INNATE) levelled(ws, slot, OP_INNATE, cfg.innate, 0);
    else if (id === C_REROLL) reroll(ws, slot);
    else if (id === C_GEM_REMOVE) gemRemove(ws, slot, extra4, extra1);
    return true;
  }

  return {
    handle,
    bonuses,
    // Ngọc Tỉ Thuần opens the gem advance window (S1370 Panel); the item stays until a gem is advanced.
    // Đá Chế Tạo-Trang Bị / Đá Tinh Luyện-TT open the orange panel the same way.
    use(ws, item) { if (![JADE, ORANGE.make, ORANGE.reset].includes(item?.id)) return false; send(ws, S_PANEL, (w) => w.i32(item.id)); return true; },
    login(ws) { void ws; }, // the panels are opened by the client; nothing to push at login
    // direct hooks for admin / tests
    setStars, setInnate, setAscend, setOpts, setGems, starLevel,
    costOf: (op, level) => infoFor({ stars: Array(level || 0).fill(1), innate: level || 0, ascend: level || 0 }, op),
  };
};

// Pure exports (admin, tests, codec, docs read the same numbers).
module.exports.bonuses = bonuses;
module.exports.setStars = setStars;
module.exports.setInnate = setInnate;
module.exports.setAscend = setAscend;
module.exports.setOpts = setOpts;
module.exports.setGems = setGems;
module.exports.starLevel = starLevel;
module.exports.starBonus = starBonus;
module.exports.innateBonus = innateBonus;
module.exports.ascendBonus = ascendBonus;
module.exports.TYPE_STAT = TYPE_STAT;
module.exports.wearable = wearable;
module.exports.cfg = cfg;
module.exports.gemInfo = gemInfo;
module.exports.GEM_MERGE = GEM_MERGE;
module.exports.packets = {
  C_INFO, C_STRENGTHEN, C_REROLL, C_INNATE, C_AGREE, C_GEM_INLAY, C_GEM_REMOVE, C_ASCEND,
  S_INFO, S_RESULT, S_CONFIRM,
  OP_STRENGTHEN, OP_REROLL, OP_INNATE, OP_ASCEND, OP_GEM_INLAY,
  sizes: SIZES,
};
