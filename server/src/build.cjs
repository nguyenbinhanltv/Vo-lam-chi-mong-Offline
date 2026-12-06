// Which client build the server speaks (docs/BUILD-c4e0fb041d42.md).
//   MIRROR 7c1bebf98598  the mirrored client the server was written against (default)
//   LIVE   c4e0fb041d42  the original's current build; its mirror is complete under client/cdn-.../h5/v/
// CLIENT_BUILD selects one. Packet ids are the same in both; a module whose body changed between the two
// asks `isLive(build)` and writes the matching layout. Most changes are optional trailing fields that the
// older reader never takes, so the mirror build keeps its exact bytes.
const MIRROR = '7c1bebf98598';
const LIVE = 'c4e0fb041d42';
const KNOWN = new Set([MIRROR, LIVE]);

function pick(value) {
  const b = String(value || '').trim().toLowerCase();
  if (!b) return MIRROR;
  if (!KNOWN.has(b)) throw new Error(`CLIENT_BUILD must be one of ${[...KNOWN].join(', ')} (got ${b})`);
  return b;
}

const BUILD = pick(process.env.CLIENT_BUILD);
const isLive = (build = BUILD) => build === LIVE;

module.exports = { MIRROR, LIVE, BUILD, isLive, pick };
