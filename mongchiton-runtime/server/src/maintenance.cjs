// Maintenance mode with an IP allow-list (docs/FEATURE-BACKLOG.md B2).
// The client side (build 7c1bebf98598): S1912 MaintIP is u8 on; on 1 the minimap shows
// "Bảo trì · IP được vào" (maintenance, your IP may enter); every login clears it. The login portal
// (chunk-NP2TEURA `J`) treats an HTTP >= 500 answer, or an error that mentions "bảo trì", as a passing
// outage rather than a bad login. The original was not in maintenance while recorded, so when it sends
// S1912 and how it refuses others are LOCAL: tickets and sockets from other IPs are refused with
// MESSAGE, and allowed players get S1912 1 once they are in the game.
//   MAINTENANCE=1                 turn it on
//   MAINTENANCE_IPS=1.2.3.4,::1   addresses that may still enter (exact match; ::ffff: is ignored)
const MESSAGE = 'Máy chủ đang bảo trì, vui lòng quay lại sau.';
const norm = ip => String(ip || '').trim().replace(/^::ffff:/, '');

function createMaintenance(env = process.env) {
  const on = env.MAINTENANCE === '1';
  const ips = new Set(String(env.MAINTENANCE_IPS || '').split(',').map(norm).filter(Boolean));
  return {
    on,
    message: MESSAGE,
    // May this address use the game? Always yes outside maintenance.
    allowed: ip => !on || ips.has(norm(ip)),
  };
}
module.exports = { createMaintenance, MESSAGE };
