// Hòm quà / Sóc Báu (gift wheels; docs/FEATURE-BACKLOG.md E9q). main.js plugin "twitchgift" (senders and
// handlers in main.js, readers and box lists in chunk-I7TJOWW2, the 16-slot wheel in chunk-7DWQ5OMX, the
// squirrel and friendship windows in chunk-2STCAOLI, build 7c1bebf98598; texts in data/twitchgift.json).
// NPC function 18 (Sóc Báu, Tương Dương) opens the squirrel window on the client alone; it then asks Friend.
// "Hiện báu vật" sends Open for the pine nut held (3300 Thông lam, 3200 Thông lục, 3100 Thông tím, the first one
// in the bag), "Bắt đầu" sends Roll, the wheel spins to the slot the server names, "Nhận" sends Receive.
// The other wheels (7004 Túi thành tựu, 9180 Mật tàng vô lượng, 9221 Rương Tím, 9222 Rương Kim Cương) use the
// same Open/Roll/Receive with their box id; the gold nuts (3011-3015) open their own window.
//   C 1108 Open i32 box     C 1109 Roll i32 box     C 1110 Receive i32 box, u8 0     C 1111 Missed i32 box
//   C 1112 Check            C 1113 Friend           C 1114 Claim (gold nuts)         C 1115 Take i32, i16
//   C 1116 Hammer open i32  C 1117 Preview / C 1118 Forge i16 slot, i32 id, u8 op, i32 hammer
//   C 1119 Choose i32, i16, u8
//   S 1300 Wheel  u8 panel, u8 mode (1 unclaimed, 2 resume), u8 n x award, award hit, i32 box
//                 award = i32 id, i32 pos, u8 quality, i16 count, u8 hot, u8 stars, u8 n x (u8, i32), u8 bind
//   S 1301 Roll   u8 effect (0 = refused), i32 box, i32 pos    S 1302 Clear i32 box    S 1303 Next i32 box
//   S 1304 Friend i32 points (of 1500), u8 n x i16 gold nuts claimable (5 kinds)
//   S 1306 Reminder i32 box (an unclaimed prize: "Bạn chưa nhận phần thưởng cuối cùng")
//   S 1307 Pack, S 1308 Use i32 (opens the squirrel / hammer window), S 1310-1312 hammer forge, S 1313 Choose
// Not recorded on the original yet (Sóc Báu stands in Tương Dương). Built from the decoded client.
// LOCAL: the original prize tables are unknown and the pine nuts are not in this server's item catalog, so
// the wheel runs only on a `pools` table ({ box: [{ id, count, quality }] }, empty by default) and a nut held in
// the bag. Roll spends one nut, picks a prize at random and adds 10 friendship (LOCAL); Receive grants it.
// Friendship and claimable gold nuts are reported (300 points each); Claim, Take, Choose and the hammer forge
// answer a notice, and the forge window gets status 0 (closed).
const C_OPEN = 1108, C_ROLL = 1109, C_RECEIVE = 1110, C_MISSED = 1111, C_CHECK = 1112, C_FRIEND = 1113,
  C_CLAIM = 1114, C_TAKE = 1115, C_HAMMER = 1116, C_PREVIEW = 1117, C_FORGE = 1118, C_CHOOSE = 1119;
const S_WHEEL = 1300, S_ROLL = 1301, S_CLEAR = 1302, S_NEXT = 1303, S_FRIEND = 1304, S_REMIND = 1306,
  S_HAMMER_STATUS = 1310, S_NOTICE = 112;
const NUTS = [3300, 3200, 3100];
const NUT_NAMES = { 3300: 'Thông lam', 3200: 'Thông lục', 3100: 'Thông tím' };
const FRIEND_MAX = 1500, FRIEND_STEP = 300, FRIEND_PER_NUT = 10, GOLD_KINDS = 5, BAG_FIRST = 100;
const CLOSED = 'Chức năng này chưa mở.';

module.exports = function createTwitchGift({ send, save = () => {}, take, grant, changed = () => {}, pools = {},
  random = Math.random, now = () => Date.now() }) {
  const notice = (ws, text) => send(ws, S_NOTICE, w => w.u8(1).str(text));
  const today = () => new Date(now()).toDateString();
  const state = r => {
    const s = r.twitchGift ||= {};
    if (s.day !== today()) { s.day = today(); s.points = 0; s.claimed = 0; }
    return s;
  };
  const held = (r, id) => (r.inventory?.slots || []).filter(it => it.id === id && it.slot >= BAG_FIRST);
  const count = (r, id) => held(r, id).reduce((a, it) => a + it.count, 0);

  function writeAward(w, a) {
    w.i32(a?.id || 0).i32(a?.pos || 0).u8(a?.quality || 0).i16(a?.count || 0).u8(0).u8(0).u8(0).u8(0);
  }
  function wheel(ws, s, mode = 0) {
    const hit = s.hit ? s.awards.find(a => a.pos === s.hit) : null;
    send(ws, S_WHEEL, w => {
      w.u8(0).u8(mode).u8(s.awards.length);
      for (const a of s.awards) writeAward(w, a);
      writeAward(w, hit);
      w.i32(s.box);
    });
  }

  function open(ws, box) {
    const s = state(ws.role);
    if (s.box && s.hit) return wheel(ws, s, s.box === box ? 2 : 1); // a prize still waits
    const pool = pools[box] || [];
    if (NUTS.includes(box) && !count(ws.role, box)) return notice(ws, `Không có ${NUT_NAMES[box]} để đổi quà.`);
    if (!pool.length) return notice(ws, 'Hòm quà này chưa có phần thưởng.');
    s.box = box;
    s.hit = 0;
    s.awards = pool.slice(0, 16).map((p, i) => ({ id: p.id, count: p.count || 1, quality: p.quality || 0, pos: i + 1 }));
    save();
    wheel(ws, s);
  }

  function roll(ws, box) {
    const r = ws.role, s = state(r);
    const refuse = () => send(ws, S_ROLL, w => w.u8(0).i32(box).i32(0));
    if (s.box !== box || s.hit || !s.awards?.length) return refuse();
    if (NUTS.includes(box)) {
      let left = 1;
      const picks = held(r, box).map(it => { const n = Math.min(left, it.count); left -= n; return { slot: it.slot, id: box, count: n }; })
        .filter(p => p.count > 0);
      if (left > 0 || !take(r, picks)) { refuse(); return notice(ws, `Không có ${NUT_NAMES[box]} để đổi quà.`); }
      s.points = Math.min(FRIEND_MAX, s.points + FRIEND_PER_NUT);
    }
    s.hit = s.awards[Math.floor(random() * s.awards.length)].pos;
    save();
    changed(ws);
    send(ws, S_ROLL, w => w.u8(1).i32(box).i32(s.hit));
  }

  function receive(ws, box) {
    const r = ws.role, s = state(r);
    if (s.box !== box || !s.hit) return;
    const prize = s.awards.find(a => a.pos === s.hit);
    if (prize && !grant(r, prize.id, prize.count)) return notice(ws, 'Túi đầy, hãy chừa trống ít nhất 1 ô.');
    delete s.box; delete s.hit; delete s.awards;
    save();
    changed(ws);
    send(ws, S_CLEAR, w => w.i32(box));
    const next = NUTS.find(id => count(r, id) > 0);
    if (NUTS.includes(box) && next) send(ws, S_NEXT, w => w.i32(next));
  }

  function friend(ws) {
    const s = state(ws.role), ready = Math.floor(s.points / FRIEND_STEP) - s.claimed;
    send(ws, S_FRIEND, w => {
      w.i32(s.points).u8(GOLD_KINDS);
      for (let i = 0; i < GOLD_KINDS; i++) w.i16(i < ready ? 1 : 0);
    });
  }

  function handle(ws, id, b) {
    if (id < C_OPEN || id > C_CHOOSE) return false;
    if (!ws.role) return true;
    const box = b.length >= 4 ? b.readInt32BE(0) : 0;
    switch (id) {
      case C_OPEN: if (b.length === 4) open(ws, box); break;
      case C_ROLL: if (b.length === 4) roll(ws, box); break;
      case C_RECEIVE: case C_MISSED: if (b.length >= 4) receive(ws, box); break;
      case C_CHECK: { const s = state(ws.role); if (s.box && s.hit) send(ws, S_REMIND, w => w.i32(s.box)); break; }
      case C_FRIEND: friend(ws); break;
      case C_HAMMER: send(ws, S_HAMMER_STATUS, w => w.u8(0)); notice(ws, CLOSED); break;
      default: notice(ws, CLOSED); // Claim, Take, Preview, Forge, Choose
    }
    return true;
  }
  return { handle };
};
module.exports.SIZES = { [C_OPEN]: 4, [C_ROLL]: 4, [C_RECEIVE]: 5, [C_MISSED]: 4, [C_CHECK]: 0, [C_FRIEND]: 0,
  [C_CLAIM]: 0, [C_TAKE]: 6, [C_HAMMER]: 4, [C_PREVIEW]: 11, [C_FORGE]: 11, [C_CHOOSE]: 7 };
module.exports.NUTS = NUTS;
