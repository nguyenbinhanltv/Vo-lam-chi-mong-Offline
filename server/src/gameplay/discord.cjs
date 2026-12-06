// Discord button (docs/FEATURE-BACKLOG.md E9r). main.js event bar ("Cộng đồng Discord", class ev-discord,
// build 7c1bebf98598): S1193 sets the link the button opens and shows it when the link is not empty; the
// optional byte turns its red dot on (1) or off (0). S1194 has an empty handler in this build.
//   S 1193 Link      str url, [u8 dot]
//   S 1194 Changelog str date, str JSON (date, maintenance, entries), u8 1 (ignored by this client)
// Recorded (resolved-data/discord/capture.jsonl, the original, 2026-12-06): S1193 at login with the
// publisher's invite (the code is blanked in the evidence) and dot 0; S1194 came in the same burst.
// LOCAL: the link is the DISCORD_URL setting, empty by default, so the button stays hidden unless the
// operator sets one. S1194 is not sent (the client does nothing with it).
const S_LINK = 1193;

module.exports = function createDiscord({ send, url = process.env.DISCORD_URL || '' }) {
  function login(ws) {
    if (!ws.role) return;
    send(ws, S_LINK, w => w.str(url).u8(0));
  }
  return { login, handle: () => false };
};
module.exports.SIZES = {};
