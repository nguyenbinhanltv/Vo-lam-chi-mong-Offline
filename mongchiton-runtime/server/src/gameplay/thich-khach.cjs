// Thích Khách (the daily assassination order; docs/FEATURE-BACKLOG.md E9). main.js plugin "cisha" (enums and
// readers in chunk-BL6TMPPL, build 7c1bebf98598):
//   C 1944 Order u8 1 (refresh the target, 5 tpoint)   C 1945 Reward u8 kind (0 order reward, 1 avenge reward,
//   2 refresh avenge rewards for 1 tpoint, 3 the intro)   C 1946 Claim   C 1947 Avenge i32 choice
//   C 1948 Bank (Tiền Trang Ngầm)   C 1949 Exchange i32 row, i16 count   C 1950 Clue i32 npcId, u8 1
//   S 1962 State  u8 status, i32 left, u8 taken, u8 limit, u8 flags (1 reward, 2 avenge, 4 foe, 128 closed),
//                 i32 foeLeft, i32 target
//   S 1964 Reward u8 kind: 0 -> i32 amount; 3 -> intro (i32 silver item, i32 base, i32 step, u8 avenge
//                 choices, u16 min level, i32 min power, u8 closed from, u8 closed to, u16 minutes, u8 daily,
//                 u8 VIP daily, npc ref i32 id, str name, i32 scene, str scene name, i16 x, i16 y);
//                 else u8 n x (i32 id, i32 item, i32 count)
//   S 1965 Bank   i32 silver, u8 n x (i32 row, i32 item, i32 silver), u8 near (0 = away from the NPC)
//   S 1967 Marks  u8 full, u16 n x (u32 entity, u8 on)
// The HUD button "Nhiệm vụ Thích Khách" asks Reward 3 while no order is taken; the intro's "Tiền Trang Ngầm"
// button (and the NPC function of the same name) asks Bank.
// Recorded (resolved-data/thich-khach/capture.jsonl, the original, level-20/21 role, 2026-12-06): login S1962
// (idle, 0/1 taken today) and S1967 (full, none), S1967 again on scene loads; Reward 3 -> the intro (Bạc lẻ
// item 9708, 10 + 10 per 10 target levels, 5 avenge choices, level 20, power 20000, closed 0:00-8:00, 180
// minutes, 1 a day / 2 VIP, Lục Tiểu Phụng in Tương Dương 77,146); Bank -> 0 silver, 4 rows, away from the NPC.
// The order itself, its refresh and the exchange were not sent (they take the daily order, tpoint or silver).
// LOCAL: there is no assassination order on this server: login sends the recorded idle state, the intro and
// the bank answer as recorded (silver from role.thichKhach.silver, 0 here), and taking, refreshing, claiming,
// avenging, clues and exchanges answer with a notice (an exchange with too little silver gets the client's own
// "not enough" text).
const C_ORDER = 1944, C_REWARD = 1945, C_BANK = 1948, C_EXCHANGE = 1949, C_CLUE = 1950;
const S_STATE = 1962, S_REWARD = 1964, S_BANK = 1965, S_MARKS = 1967, S_NOTICE = 112;
const INTRO = { silverItem: 9708, base: 10, step: 10, choices: 5, minLevel: 20, minPower: 20000, closedFrom: 0, closedTo: 8,
  minutes: 180, daily: 1, vipDaily: 2, npc: { id: 1681, name: 'Lục Tiểu Phụng', scene: 20002, sceneName: 'Tương Dương', x: 77, y: 146 } };
const BANK = [[1, 1008, 10], [2, 1229, 10], [3, 1222, 5], [4, 2042, 6]]; // recorded rows: [row, item, silver]
const CLOSED = 'Thích Khách chưa mở trên máy chủ này.';
const SHORT = 'Không đủ Bạc lẻ';

module.exports = function createThichKhach({ send }) {
  const silver = r => r.thichKhach?.silver || 0;
  const notice = (ws, text) => send(ws, S_NOTICE, w => w.u8(1).str(text));
  function login(ws) {
    send(ws, S_STATE, w => w.u8(0).i32(0).u8(ws.role.thichKhach?.taken || 0).u8(INTRO.daily).u8(0).i32(0).i32(0));
    send(ws, S_MARKS, w => w.u8(1).u16(0));
  }
  function intro(ws) {
    const i = INTRO, n = i.npc;
    send(ws, S_REWARD, w => w.u8(3).i32(i.silverItem).i32(i.base).i32(i.step).u8(i.choices).u16(i.minLevel).i32(i.minPower)
      .u8(i.closedFrom).u8(i.closedTo).u16(i.minutes).u8(i.daily).u8(i.vipDaily)
      .i32(n.id).str(n.name).i32(n.scene).str(n.sceneName).i16(n.x).i16(n.y));
  }
  function bank(ws) {
    send(ws, S_BANK, w => { w.i32(silver(ws.role)).u8(BANK.length); for (const [row, item, cost] of BANK) w.i32(row).i32(item).i32(cost); w.u8(0); });
  }
  function exchange(ws, row, count) {
    const it = BANK.find(x => x[0] === row);
    if (!it || count < 1) return;
    if (silver(ws.role) < it[2] * count) return notice(ws, SHORT);
    notice(ws, CLOSED);
  }
  function handle(ws, id, b) {
    if (id < C_ORDER || id > C_CLUE) return false;
    if (!ws.role) return true;
    if (id === C_REWARD && b[0] === 3) intro(ws);
    else if (id === C_BANK) bank(ws);
    else if (id === C_EXCHANGE) exchange(ws, b.readInt32BE(0), b.readInt16BE(4));
    else notice(ws, CLOSED); // Order, the other Reward kinds, Claim, Avenge, Clue
    return true;
  }
  return { handle, login };
};
module.exports.SIZES = { [C_ORDER]: 1, [C_REWARD]: 1, 1946: 0, 1947: 4, [C_BANK]: 0, [C_EXCHANGE]: 6, [C_CLUE]: 5 };
module.exports.CLOSED = CLOSED;
