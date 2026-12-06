// S815 (0x32f) ArrivalEffect: u32 character id. main.js (build 7c1bebf98598, the pk/revive module next to
// S813/S814) plays the one-shot effect eid2475 over that character when it is in view, at most 32 at once.
// Recorded (resolved-data/arrival/capture.jsonl, the auto page standing in Tương Dương 20002): 43 S815,
// each in the same tick as the S103 that brings another player into view, at the town's arrival spot
// (x 55-60, y 107-113). Players who walked in through a portal (142,17; 9,24) or came into view while
// moving got the S103 without it; the role never got one for itself.
// LOCAL: every scene arrival that is not a portal walk or the login entry (teleports, town revive, Trợ Chiến
// warps, dungeon exits, channel switches) sends S815 to the observers that see the arrival.
const S_ARRIVAL = 0x32f;

// kind: 'portal' | 'login' | undefined (anything else is a teleport-style arrival).
function arrived({ send, observers }, ws, kind) {
  if (kind === 'portal' || kind === 'login' || !ws.entity) return 0;
  let n = 0;
  for (const peer of observers(ws.entity)) {
    if (peer === ws) continue;
    send(peer, S_ARRIVAL, w => w.u32(ws.role.id));
    n++;
  }
  return n;
}
module.exports = { arrived, S_ARRIVAL };
