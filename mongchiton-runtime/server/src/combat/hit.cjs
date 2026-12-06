// S109 "Attack" (one landed hit) and S824 "Swing" (a monster's basic-attack wind-up).
//
// S109 body, as the client reads it (chunk-RULH24N7 `aL.Attack` -> landHit) and as the original
// server sends it (recorded 2026-12, docs/CAPTURE.md):
//   u32 attacker | u32 target | i32 skill | i32 damage | u8 flags | i32 hp left
// skill is 0 for a monster's basic attack and 50000 for a player's. Flag bits (chunk-IHQ6HGSG):
const CRIT = 0x01;   // "chí mạng" float
const MISS = 0x02;   // damage 0, "né" float, hp unchanged
const LETHAL = 0x04; // the client sets hp 0 and plays the death at once
const PURE = 0x10;   // "sát thương chuẩn" float
const DOT = 0x40;    // damage-over-time tick (landDot)

function writeHit(w, { attacker, target, skill = 0, damage, hp, flags = 0 }) {
  if (hp <= 0 && damage > 0) flags |= LETHAL;
  return w.u32(attacker).u32(target).i32(skill).i32(damage).u8(flags).i32(Math.max(0, hp));
}

// S824 body: u32 attacker | u32 target | u16 ms until the hit lands. The original sends it before
// every monster basic attack and the matching S109 follows that many ms later (1235-1310 recorded).
const SWING_MS = 1250;
const writeSwing = (w, attacker, target, ms = SWING_MS) => w.u32(attacker).u32(target).u16(ms);

module.exports = { writeHit, writeSwing, SWING_MS, CRIT, MISS, LETHAL, PURE, DOT };
