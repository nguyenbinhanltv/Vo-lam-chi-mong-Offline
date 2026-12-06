// Mở tính năng (feature unlocks). The original server opened several systems only after a quest;
// this server has one captured quest (4010), so every quest-gated feature is reported open for every
// character. Level gates stay: the client applies them itself. See docs/FEATURE-UNLOCKS.md.
//
// S 1190 FeatureList  u16 n × {i32 id, u8 open, i32 request}
//   Read by the `eventbar` plugin in main.js (build 7c1bebf98598), which stores it as the
//   `game.features` Map that every `features.get(id) === true` check in the client reads.
//   The client replaces the whole map on each packet, so the list must be complete every time.
//   `request` only matters for ids <= 100 (the "Nhận quà" gift event countdown).
const S_FEATURES = 1190;
const { isLive } = require('../build.cjs');

// The ids the client checks, from `Fc` (the guide), `Bi` (the Công pháp tabs) and `qd` (the event
// bar) in main.js. Only the quest-gated ones are opened.
const FEATURE = Object.freeze({
  gift: 1, // event-bar "Nhận quà" button (any id <= 100; `Fc.gift` in the guide), served by gift.cjs
  cisha: 2002, // Thích Khách Mật Lệnh (guide step only; the system has its own state packet)
  chienhon: 2064, // Chiến hồn (guide step)
  dugu: 2070, // Công pháp → Độc Cô 9 Kiếm tab (level 62 stays)
  gl18: 2077, // Công pháp → GL 18 Chưởng tab (level 70 stays)
  dck: 2090, // Công pháp → Dịch Cân Kinh tab (level 61 stays)
  dantian: 2092, // Đan điền guide step ("mở sau nhiệm vụ của Trưởng Lão ở Tương Dương")
});
const OPEN = Object.freeze(Object.values(FEATURE));
// Build c4e0fb041d42 only: 990335 (0xf1c7f) shows the buff cooldown row (chunk-4QSWYF5Q `Th` toggles the class
// "tn-dong-990335" while it is closed, and buff.css hides .buff-cdrow under it). The row is filled by S616 (buff-cd.cjs).
// 9142 (0x23b6) turns on the "Tỷ lệ" (Công bố tỷ lệ) button; its content is cong-bo.cjs.
const LIVE_OPEN = Object.freeze([...OPEN, 990335, 9142]);
// Left closed on purpose: they are operator switches, not quest locks, and open UI for systems this
// server does not implement (gift events 2..100, mount "Thần" buttons 105/107, rank 2099,
// Tiền Trang 2221, Đoạn Chiến Thương 3004, Điểm danh 3005).

module.exports = function ({ send, weapon, build }) {
  const open = isLive(build) ? LIVE_OPEN : OPEN;
  function features(ws) {
    send(ws, S_FEATURES, (w) => {
      w.u16(open.length);
      for (const id of open) w.i32(id).u8(1).i32(0);
    });
  }
  // Level-crossing grants that the original handed out through quests (first ám khí at 14, first
  // bow at 60). Checked per tick because levels rise from many places (kills, quests, dungeons,
  // admin edits); the client store only learns about the grant from a fresh S781/S785.
  function check(ws) {
    const level = ws.role.level || 1;
    if (ws.unlockLevel === level) return;
    ws.unlockLevel = level;
    if (weapon.unlock(ws.role)) weapon.state(ws);
  }
  return {
    features,
    login(ws) {
      features(ws);
      check(ws);
    },
    tick(ws) {
      if (ws.ready && ws.role) check(ws);
    },
  };
};
module.exports.S_FEATURES = S_FEATURES;
module.exports.FEATURE = FEATURE;
module.exports.OPEN = OPEN;
module.exports.LIVE_OPEN = LIVE_OPEN;
