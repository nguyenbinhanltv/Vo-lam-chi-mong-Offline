// Records the game's WebSocket traffic from a Chrome you play in, through the DevTools protocol.
// Read-only: it never sends anything to the game server. See docs/CAPTURE.md.
//
// 1. Start Chrome with a separate profile and the debugging port (PowerShell):
//      & "C:\Program Files\Google\Chrome\Application\chrome.exe" --remote-debugging-port=9222 `
//        --user-data-dir="$env:TEMP\vlcm-capture"
// 2. node server/scripts/capture-ws.cjs [--port 9222] [--out file.jsonl] [--ws-match text] [--all]
// 3. Play: log in, open the panels you want, use every button. Ctrl+C stops and closes the file.
//
// The game tab opened by "Mở game" is attached before it runs (Target.setAutoAttach with
// waitForDebuggerOnStart), so its socket is recorded from the first frame. Only payloads made of
// whole game frames are kept (or sockets whose URL contains --ws-match); --all keeps everything.
//
// Raw captures hold login tickets, tokens and other players' names. They are written under
// server/storage/captures/ (not tracked by git). Export a cleaned subset with capture-decode.cjs.
const fs = require('node:fs');
const path = require('node:path');
const http = require('node:http');
const WebSocket = require('ws');
const { isGamePayload } = require('./lib/capture-format.cjs');

function arg(name, fallback) {
  const i = process.argv.indexOf(name);
  return i >= 0 ? process.argv[i + 1] : fallback;
}
const PORT = Number(arg('--port', 9222));
const HOST = arg('--host', '127.0.0.1');
const WS_MATCH = arg('--ws-match', '');
const ALL = process.argv.includes('--all');
const stamp = new Date().toISOString().replace(/[:.]/g, '-');
const OUT = path.resolve(arg('--out', path.join(__dirname, '../storage/captures', `capture-${stamp}.jsonl`)));

function getJson(url) {
  return new Promise((resolve, reject) => {
    http.get(url, (res) => {
      let s = '';
      res.on('data', (d) => (s += d));
      res.on('end', () => { try { resolve(JSON.parse(s)); } catch (e) { reject(e); } });
    }).on('error', reject);
  });
}

async function main() {
  let version;
  try {
    version = await getJson(`http://${HOST}:${PORT}/json/version`);
  } catch {
    console.error(`Không kết nối được Chrome ở ${HOST}:${PORT}. Hãy mở Chrome với --remote-debugging-port=${PORT}.`);
    process.exit(1);
  }
  fs.mkdirSync(path.dirname(OUT), { recursive: true });
  const out = fs.createWriteStream(OUT, { flags: 'a' });
  const started = Date.now();
  const write = (row) => out.write(JSON.stringify(row) + '\n');
  write({ meta: { tool: 'capture-ws', started: new Date(started).toISOString(), browser: version.Browser, wsMatch: WS_MATCH || null, all: ALL } });

  const cdp = new WebSocket(version.webSocketDebuggerUrl, { perMessageDeflate: false, maxPayload: 256 * 1024 * 1024 });
  let next = 0;
  const pending = new Map();
  const call = (method, params = {}, sessionId) => new Promise((resolve) => {
    const id = ++next;
    pending.set(id, resolve);
    cdp.send(JSON.stringify(sessionId ? { id, method, params, sessionId } : { id, method, params }));
  });

  const sockets = new Map(); // "<session>|<requestId>" -> {url, keep}
  const stats = { C: 0, S: 0, skipped: 0, sockets: 0 };
  const attached = new Set();

  async function onAttached({ sessionId, targetInfo, waitingForDebugger }) {
    // A target can be attached twice (auto-attach and the explicit attach of an existing tab);
    // two sessions with Network enabled would record every frame twice. Keep the first.
    if (attached.has(targetInfo.targetId)) {
      if (waitingForDebugger) await call('Runtime.runIfWaitingForDebugger', {}, sessionId);
      await call('Target.detachFromTarget', { sessionId });
      return;
    }
    attached.add(targetInfo.targetId);
    const kind = targetInfo.type;
    if (['page', 'iframe', 'worker', 'shared_worker'].includes(kind)) {
      await call('Network.enable', { maxPostDataSize: 0 }, sessionId);
      // Children (out-of-process iframes, workers) of this target, attached the same way.
      await call('Target.setAutoAttach', { autoAttach: true, waitForDebuggerOnStart: true, flatten: true }, sessionId);
    }
    if (waitingForDebugger) await call('Runtime.runIfWaitingForDebugger', {}, sessionId);
  }

  async function buildOf(sessionId) {
    const r = await call('Runtime.evaluate', {
      expression: 'JSON.stringify({build: document.documentElement && document.documentElement.dataset.build || null, page: location.origin + location.pathname})',
      returnByValue: true,
    }, sessionId);
    try { return JSON.parse(r?.result?.value || '{}'); } catch { return {}; }
  }

  function onFrame(sessionId, dir, { requestId, response }) {
    const s = sockets.get(sessionId + '|' + requestId);
    if (!s || !response) return;
    if (response.opcode !== 2 && !ALL) { stats.skipped++; return; }
    const buf = response.opcode === 2 ? Buffer.from(response.payloadData, 'base64') : Buffer.from(response.payloadData, 'utf8');
    const keep = ALL || (WS_MATCH ? s.url.includes(WS_MATCH) : isGamePayload(buf));
    if (!keep) { stats.skipped++; return; }
    write({ t: Date.now() - started, dir, ws: s.url, b64: buf.toString('base64'), ...(response.opcode === 2 ? {} : { text: true }) });
    stats[dir]++;
  }

  cdp.on('message', (data) => {
    const msg = JSON.parse(data);
    if (msg.id && pending.has(msg.id)) { pending.get(msg.id)(msg.result); pending.delete(msg.id); return; }
    const p = msg.params || {};
    switch (msg.method) {
      case 'Target.attachedToTarget': onAttached(p).catch((e) => console.error('attach:', e.message)); break;
      case 'Target.targetCreated':
        if (p.targetInfo.type === 'page' && !attached.has(p.targetInfo.targetId)) {
          call('Target.attachToTarget', { targetId: p.targetInfo.targetId, flatten: true });
        }
        break;
      case 'Network.webSocketCreated':
        sockets.set(msg.sessionId + '|' + p.requestId, { url: p.url });
        stats.sockets++;
        buildOf(msg.sessionId).then((b) => write({ meta: { socket: p.url, ...b, at: Date.now() - started } }));
        break;
      case 'Network.webSocketFrameSent': onFrame(msg.sessionId, 'C', p); break;
      case 'Network.webSocketFrameReceived': onFrame(msg.sessionId, 'S', p); break;
      case 'Network.webSocketClosed': write({ meta: { closed: sockets.get(msg.sessionId + '|' + p.requestId)?.url || null, at: Date.now() - started } }); break;
      default:
    }
  });

  await new Promise((resolve, reject) => { cdp.once('open', resolve); cdp.once('error', reject); });
  await call('Target.setDiscoverTargets', { discover: true });
  await call('Target.setAutoAttach', { autoAttach: true, waitForDebuggerOnStart: true, flatten: true });
  const { targetInfos = [] } = (await call('Target.getTargets')) || {};
  for (const t of targetInfos) if (t.type === 'page' && !attached.has(t.targetId)) await call('Target.attachToTarget', { targetId: t.targetId, flatten: true });

  console.error(`Đang ghi vào ${OUT}`);
  console.error('Tab đã mở sẵn trước khi chạy script: socket cũ không ghi được, hãy tải lại tab game (F5).');
  const timer = setInterval(() => console.error(`  socket ${stats.sockets} | C ${stats.C} | S ${stats.S} | bỏ qua ${stats.skipped}`), 5000);
  const stop = () => {
    clearInterval(timer);
    write({ meta: { stopped: new Date().toISOString(), counts: stats } });
    out.end(() => { console.error(`Đã lưu ${stats.C + stats.S} gói tin vào ${OUT}`); process.exit(0); });
  };
  process.on('SIGINT', stop);
  process.on('SIGTERM', stop);
  cdp.on('close', () => { console.error('Chrome đã đóng.'); stop(); });
}

main().catch((e) => { console.error(e); process.exit(1); });
