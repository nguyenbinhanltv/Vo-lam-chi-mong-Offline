// Black-box wire test: spawns the real server, logs in over HTTP, speaks the binary protocol over /ws.
// Copy to server/tests/<feature>.spawn.test.cjs and replace the EXAMPLE section.
// The example below is real: it opens the Bế Quan panel (C 740, system 4) and expects S 756.
"use strict";
const { test } = require("node:test");
const assert = require("node:assert/strict");
const { spawn } = require("node:child_process");
const { once } = require("node:events");
const fs = require("node:fs/promises");
const os = require("node:os");
const path = require("node:path");
const { WebSocket } = require("ws");

const PORT = 43700; // MUST be unique across server/tests — see the skill for the check command.

const delay = (ms) => new Promise((r) => setTimeout(r, ms));
// Frame: u16 length (incl. 6-byte header) | i32 packetId | body, big-endian.
function frame(id, body) {
  const b = Buffer.alloc(6 + body.length);
  b.writeUInt16BE(b.length);
  b.writeInt32BE(id, 2);
  body.copy(b, 6);
  return b;
}
const idOf = (msg) => msg.readInt32BE(2);
const bodyOf = (msg) => msg.subarray(6);
async function until(fn, what = "packet") {
  for (let i = 0; i < 200; i++) {
    const v = fn();
    if (v) return v;
    await delay(10);
  }
  throw Error(`Timed out waiting for ${what}`);
}

async function startServer(dir) {
  const child = spawn(process.execPath, ["server/index.cjs"], {
    env: {
      ...process.env,
      OPEN_LOGIN: "1", // name-only /api/login
      TRAINING_DUMMY: "1", // many fixtures rely on the dummy
      MYSQL_URL: "",
      REDIS_URL: "", // never touch real services
      PORT: String(PORT),
      STATE_FILE: path.join(dir, "state.json"),
      SAVE_INTERVAL_MS: "60000",
      CDN_MISS_LOG: path.join(dir, "miss.log"), // keep resolved-data/cdn-runtime-misses.json clean
      OFFLINE: "1",
    },
    stdio: ["ignore", "pipe", "pipe"],
  });
  await once(child.stdout, "data"); // first log line = listening
  return child;
}
async function api(route, body) {
  const res = await fetch(`http://127.0.0.1:${PORT}/api/${route}`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
  return res.json();
}
// Log in, create a role, open the socket, send hello (1) and scene-ready (2); resolves once in the world.
async function enter(account) {
  const { token } = await api("login", { account });
  const { role } = await api("role/create", { token, name: account, party: 1, head: 10 });
  const ws = new WebSocket(`ws://127.0.0.1:${PORT}/ws`);
  const messages = [];
  ws.on("message", (b) => messages.push(b));
  await once(ws, "open");
  const tok = Buffer.byteLength(token);
  const hello = Buffer.alloc(8 + tok);
  hello.writeUInt16BE(3);
  hello.writeUInt16BE(tok, 2);
  hello.write(token, 4);
  hello.writeInt32BE(role.id, 4 + tok);
  ws.send(frame(1, hello));
  const enterScene = await until(() => messages.find((m) => idOf(m) === 102), "S 102 enter scene");
  const ready = Buffer.alloc(4);
  ready.writeInt32BE(bodyOf(enterScene).readInt32BE(0)); // echo the scene id the server put us in
  ws.send(frame(2, ready));
  await until(() => messages.some((m) => idOf(m) === 103), "S 103 AOI enter");
  return { ws, messages, role };
}

// No SIGTERM is needed here, so this runs on Windows too. If a test checks the graceful shutdown
// flush, add: skip: process.platform === "win32" && "needs POSIX SIGTERM".
test("<feature>: request/response over the wire", { timeout: 20000 }, async () => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "mct-feature-"));
  let child;
  const sockets = [];
  try {
    child = await startServer(dir);
    const a = await enter("feat_a");
    sockets.push(a.ws);
    a.messages.length = 0;

    // ---- EXAMPLE: replace with the feature's packets ----
    const open = Buffer.alloc(5); // C 740 Open: u8 system (4 = Bế Quan), i32 counter
    open.writeUInt8(4, 0);
    a.ws.send(frame(740, open));
    const state = await until(() => a.messages.find((m) => idOf(m) === 756), "S 756 BiguanState");
    assert.equal(bodyOf(state).length, 12); // i32 sec, i32 exp, i32 zhenqi
    // ----------------------------------------------------

    // Persistence check (optional): wait for the checkpoint or read state via the admin API.
  } finally {
    for (const ws of sockets) ws.terminate();
    if (child && child.exitCode === null) {
      const exit = once(child, "exit");
      child.kill();
      await exit;
    }
    await fs.rm(dir, { recursive: true, force: true });
  }
});
