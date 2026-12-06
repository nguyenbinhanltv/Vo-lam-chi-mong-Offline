// Thẻ bài lật / Túi Như Ý card board (docs/FEATURE-BACKLOG.md E3). main.js plugin "tuinhuy", enums, texts and
// readers in chunk-J6NVVHPN (build 7c1bebf98598). Wire (all big-endian):
//   S 1314 Select    i32 goods                         -> the client asks "Thường hoặc Càn Khôn Nhất Trịch?"
//   C 1143 Start     i32 goods, u8 mode, u8 refresh    (mode 3 Thường, 4 Càn Khôn Nhất Trịch; refresh 1 = the
//                                                      "Làm mới miễn phí" button, 0 = start / "Chơi lại")
//   S 1315 Board     i32 goods, u8 mode, cards, u8 hunDun, str hot, u8 refresh, u8 started (1 resumes)
//   C 1144 Flip      i32 goods, u8 mode, u8 card
//   S 1316 Flip      i32 goods, u8 mode, u8 card, record, u8 hunDun, u8 flips, i16 next, u8 super
//                    (next > 0: the Càn Khôn cost of the next flip; next < 0 opens draw panel -next; super
//                    opens the super-prize draw)
//   C 1145 Rest      i32 goods, u8 mode                -> S 1317 Rest i32 goods, u8 mode, cards, u8 hunDun
//   C 1146 Draw      i32 goods, u8 kind (1, 2; 3 super)-> S 1318 Draw i32 goods, u8 kind, cards, record won
//   C 1147 Claim     i32 goods, u8 mode, u8 giveBack   -> S 1319 Claimed i32 goods, u8 mode, u8, i8 draw
//                    (mode 0 closes the panel; draw -1 / -2 opens that draw panel, -3 the super one)
//   S 1320 Unclaimed i32 goods, u8 mode, cards         (the "Lần trước chưa nhận" panel)
// cards = u8 n x record; record = i32 id, i16 count, u8 quality, u8 hot, i32, u8, u8 stars, u8 n x (u8, i32).
// Client texts: a Thường game costs 1 Đá Huyền Hoàng (9150), Càn Khôn Nhất Trịch 15; each game is 4 flips of
// the Bát Quái mirror, then a free prize draw; Càn Khôn can take its rewards or give them up for 5 Đá Huyền
// Hoàng back; "Lần thứ $1 quay Kính Bát Quái cần $2 Đá Huyền Hoàng" (later Càn Khôn flips cost stones); a full
// Hỗn Độn Khí may give the free super prize; starting needs the goods item (default 9256) and the stones.
// Not recorded: the role has neither item and starting costs. LOCAL: 9256 "Túi Như Ý" (named from the 9150
// text) opens the board and one is used per game; 8 cards from a pool of catalog materials (x3 in Càn Khôn);
// 3 free refreshes; Càn Khôn flips 2-4 cost 1 / 2 / 3 stones; Thường rewards go straight to the bag, Càn Khôn
// rewards wait for the claim; Hỗn Độn Khí +10 / +25 per game, at 100 the last flip gives the super draw.
const S_NOTICE = 112;
const C_START = 1143, C_FLIP = 1144, C_REST = 1145, C_DRAW = 1146, C_CLAIM = 1147;
const S_SELECT = 1314, S_BOARD = 1315, S_FLIP = 1316, S_REST = 1317, S_DRAW = 1318, S_CLAIMED = 1319, S_UNCLAIMED = 1320;
const GOODS = 9256, STONE = 9150, NORMAL = 3, QIANKUN = 4, SUPER = 3, BAG_FIRST = 100;
const RULES = { cards: 8, flips: 4, refresh: 3, cost: { [NORMAL]: 1, [QIANKUN]: 15 }, flipCost: [0, 1, 2, 3], giveBack: 5,
  hunDun: { [NORMAL]: 10, [QIANKUN]: 25 }, hunDunMax: 100, qiankunTimes: 3 };
// [id, count, hot] — catalog materials (resolved-data/publisher/goods.json).
const POOL = [[1001, 1], [1001, 3], [1003, 1], [1004, 1], [1018, 2], [6101, 1], [6201, 1, 1], [9150, 1], [9119, 1, 1], [9609, 1, 1]];
const SUPER_POOL = [[9119, 2, 1], [6201, 3, 1], [9609, 2, 1], [9150, 10, 1], [1004, 5], [1001, 10], [6301, 1, 1]];

module.exports = function createCardBoard({ send, save = () => {}, take, grant, changed = () => {}, defs = new Map(), random = Math.random }) {
  const notice = (ws, text) => send(ws, S_NOTICE, (w) => w.u8(1).str(text));
  const stacks = (r, id) => (r.inventory?.slots || []).filter((it) => it.id === id && it.slot >= BAG_FIRST);
  const count = (r, id) => stacks(r, id).reduce((n, it) => n + it.count, 0);
  function spend(r, id, n) {
    if (count(r, id) < n) return false;
    for (const it of stacks(r, id)) { if (n <= 0) break; const k = Math.min(n, it.count); if (!take(r, [{ slot: it.slot, id, count: k }])) return false; n -= k; }
    return true;
  }
  const known = (pool) => pool.filter(([id]) => !defs.size || defs.has(id));
  const pick = (pool) => { const p = known(pool); return p[Math.floor(random() * p.length)]; };
  const card = ([id, n, hot], times = 1) => ({ id, count: n * times, hot: hot ? 1 : 0 });
  const deal = (mode) => Array.from({ length: RULES.cards }, () => card(pick(POOL), mode === QIANKUN ? RULES.qiankunTimes : 1));
  const hot = () => known(POOL).filter((p) => p[2]).map(([id]) => defs.get(id)?.name).filter(Boolean).join(", ");
  function record(w, c) {
    w.i32(c.id).i16(c.count).u8(defs.get(c.id)?.quality || 1).u8(c.hot ? 1 : 0).i32(0).u8(0).u8(0).u8(0);
  }
  const cards = (w, list) => { w.u8(list.length); for (const c of list) record(w, c); };
  const hunDun = (r) => r.cardHunDun || 0;
  const give = (r, list) => { for (const c of list) grant(r, c.id, c.count); };

  function board(ws, started) {
    const r = ws.role, b = r.cardBoard;
    send(ws, S_BOARD, (w) => { w.i32(b.goods).u8(b.mode); cards(w, b.cards); w.u8(hunDun(r)).str(hot()).u8(b.refresh).u8(started ? 1 : 0); });
  }
  function start(ws, goods, mode, refresh) {
    const r = ws.role, b = r.cardBoard;
    if (b?.held?.length && b.flipped.length >= RULES.flips) {
      return send(ws, S_UNCLAIMED, (w) => { w.i32(b.goods).u8(0); cards(w, b.held); });
    }
    if (refresh) {
      if (!b || b.flipped.length || b.refresh <= 0) return notice(ws, "Không thể làm mới lúc này.");
      b.cards = deal(b.mode); b.refresh--; save(); return board(ws, false);
    }
    if (b && b.flipped.length && b.flipped.length < RULES.flips) return board(ws, true);
    // Only Túi Như Ý opens a game: the goods id comes from the client and must not pick what gets spent.
    if ((mode !== NORMAL && mode !== QIANKUN) || goods !== GOODS) return;
    if (count(r, goods) < 1) return notice(ws, `Bạn không đủ số lượng ${defs.get(goods)?.name || "túi"}, không thể khởi động trò chơi.`);
    if (count(r, STONE) < RULES.cost[mode]) return notice(ws, `Cần ${RULES.cost[mode]} Đá Huyền Hoàng.`);
    if (!spend(r, goods, 1) || !spend(r, STONE, RULES.cost[mode])) return notice(ws, "Không thể bắt đầu trò chơi.");
    r.cardBoard = { goods, mode, cards: deal(mode), flipped: [], held: [], refresh: RULES.refresh };
    changed(ws); save(); board(ws, false);
  }
  function flip(ws, at) {
    const r = ws.role, b = r.cardBoard;
    if (!b || at >= b.cards.length || b.flipped.includes(at) || b.flipped.length >= RULES.flips) return;
    const cost = b.mode === QIANKUN ? RULES.flipCost[b.flipped.length] : 0;
    if (cost && !spend(r, STONE, cost)) return notice(ws, `Lần thứ ${b.flipped.length + 1} quay Kính Bát Quái cần ${cost} Đá Huyền Hoàng.`);
    const c = b.cards[at];
    b.flipped.push(at);
    if (b.mode === QIANKUN) b.held.push(c); else give(r, [c]);
    const flips = b.flipped.length;
    let next = b.mode === QIANKUN && flips < RULES.flips ? RULES.flipCost[flips] : 0, sup = 0;
    r.cardDraws = r.cardDraws || [];
    if (flips === RULES.flips) {
      r.cardHunDun = Math.min(RULES.hunDunMax, hunDun(r) + RULES.hunDun[b.mode]);
      if (b.mode === NORMAL) { next = -1; r.cardDraws.push(1); }
      if (r.cardHunDun >= RULES.hunDunMax) { sup = 1; r.cardHunDun = 0; r.cardDraws.push(SUPER); }
    }
    changed(ws); save();
    send(ws, S_FLIP, (w) => { w.i32(b.goods).u8(b.mode).u8(at); record(w, c); w.u8(hunDun(r)).u8(flips).i16(next).u8(sup); });
  }
  function rest(ws) {
    const r = ws.role, b = r.cardBoard;
    if (!b) return;
    send(ws, S_REST, (w) => { w.i32(b.goods).u8(b.mode); cards(w, b.cards); w.u8(hunDun(r)); });
  }
  function claim(ws, asked, giveBack) {
    const r = ws.role, b = r.cardBoard;
    if (!b || !b.held.length || b.flipped.length < RULES.flips) return;
    // mode 0 is the "Lần trước chưa nhận" panel (S1320 sends mode 0); the claim echoes it and closes the panel.
    const mode = asked === 0 ? 0 : b.mode;
    if (giveBack && mode === QIANKUN) grant(r, STONE, RULES.giveBack); else give(r, b.held);
    let draw = 0;
    if (mode === QIANKUN) { draw = -2; (r.cardDraws = r.cardDraws || []).push(2); }
    const goods = b.goods;
    delete r.cardBoard;
    changed(ws); save();
    send(ws, S_CLAIMED, (w) => w.i32(goods).u8(mode).u8(0).u8(draw & 0xff));
  }
  function draw(ws, goods, kind) {
    const r = ws.role, i = (r.cardDraws || []).indexOf(kind);
    if (i < 0) return notice(ws, "Không có lượt rút thưởng.");
    r.cardDraws.splice(i, 1);
    const list = kind === SUPER ? known(SUPER_POOL).map((p) => card(p)) : Array.from({ length: RULES.cards }, () => card(pick(POOL), kind));
    const won = list[Math.floor(random() * list.length)];
    give(r, [won]);
    changed(ws); save();
    send(ws, S_DRAW, (w) => { w.i32(goods).u8(kind); cards(w, list); record(w, won); });
  }
  function handle(ws, id, b) {
    if (id < C_START || id > C_CLAIM) return false;
    if (!ws.role) return true;
    if (id === C_START) start(ws, b.readInt32BE(0), b[4], b[5]);
    else if (id === C_FLIP) flip(ws, b[5]);
    else if (id === C_REST) rest(ws);
    else if (id === C_DRAW) draw(ws, b.readInt32BE(0), b[4]);
    else if (id === C_CLAIM) claim(ws, b[4], b[5] === 1);
    return true;
  }
  return {
    handle,
    // A role logging out mid-Càn Khôn keeps its held rewards; the next start shows them as unclaimed.
    use(ws, item) { if (item?.id !== GOODS) return false; send(ws, S_SELECT, (w) => w.i32(GOODS)); return true; },
  };
};
module.exports.SIZES = { [C_START]: 6, [C_FLIP]: 6, [C_REST]: 5, [C_DRAW]: 5, [C_CLAIM]: 6 };
module.exports.GOODS = GOODS;
module.exports.STONE = STONE;
