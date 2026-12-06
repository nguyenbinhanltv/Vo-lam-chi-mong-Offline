// Công Thành (Tương Dương siege) state every client keeps, docs/FEATURE-BACKLOG.md C6.
// main.js siege module (store class in chunk-CGC5VJEE, readers in chunk-7OQ5SQ62, build 7c1bebf98598):
//   S 1616 Tax   i32 rate in 1/10000 (store.setTax: taxRate = rate / 10000; emitted as "siege:tax")
//   S 1615 Head  i32 guildId, i32 lordId, str guildName (reader L -> store.setHead): the guild holding the
//                city and its lord. Names get the suffix "[Tương Dương Thành Chủ]" for the lord and
//                "[Tương Dương Thành]" for members of that guild; guildId 0 or '' means no holder.
// Recorded (resolved-data/siege-head/capture.jsonl): at login the original sends S1616 1000 (10%) then
// S1615 with the holding guild (its name blanked in the evidence), and S1615 again on later scene loads.
// Sourced: the packets, their order, the 10% rate. LOCAL: there is no siege war on this server, so the city
// has no holder unless `holder()` returns one ({ guildId, lordId, guildName }); setHolder() pushes a change
// to everyone online.
const S_HEAD = 1615, S_TAX = 1616, TAX_RATE = 1000;
const NONE = { guildId: 0, lordId: 0, guildName: '' };

module.exports = function createSiegeHead({ send, clients = new Set(), holder = () => null }) {
  let current = holder() || NONE, rate = TAX_RATE;
  const head = ws => send(ws, S_HEAD, w => w.i32(current.guildId).i32(current.lordId).str(current.guildName));
  return {
    login(ws) { send(ws, S_TAX, w => w.i32(rate)); head(ws); },
    taxRate: () => rate,
    setTax(r) { rate = r; for (const ws of clients) if (ws.ready && ws.role) send(ws, S_TAX, w => w.i32(rate)); },
    head,
    current: () => current,
    setHolder(h) {
      current = h && h.guildId ? { guildId: h.guildId | 0, lordId: h.lordId | 0, guildName: String(h.guildName || '') } : NONE;
      for (const ws of clients) if (ws.ready && ws.role) head(ws);
    },
  };
};
module.exports.TAX_RATE = TAX_RATE;
