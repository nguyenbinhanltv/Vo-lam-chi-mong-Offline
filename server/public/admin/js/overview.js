// Overview: server KPIs from the same body /healthz returns, plus the online-character chart.
// Refreshes every 10 s while the page is shown and the tab is visible.
import { $, h, svg, fmt, when, duration, bytes, stat, errorState } from './dom.js';
import { api } from './api.js';
import { hashOf, remember, prefs } from './state.js';

let timer = 0;
export const stopOverview = () => { clearInterval(timer); timer = 0; };

export function showOverview() {
  stopOverview();
  let range = prefs.get('overviewRange', '1h');
  const kpis = h('div', { class: 'stats kpis', 'aria-live': 'polite' });
  const server = h('div', { class: 'stats' });
  const chart = h('div', { class: 'chart' });
  const status = h('span', { class: 'muted', role: 'status' });
  const rangeSel = h('div', { class: 'seg', role: 'group', 'aria-label': 'Khoảng thời gian' });
  const holder = h('div');
  const drawRange = () => rangeSel.replaceChildren(...[['1h', '1 giờ'], ['24h', '24 giờ']].map(([v, t]) =>
    h('button', { type: 'button', text: t, 'aria-pressed': String(range === v), class: range === v ? 'active' : '', onclick: () => { range = v; prefs.set('overviewRange', v); drawRange(); load(); } })));
  drawRange();

  async function load() {
    if (!document.body.contains(kpis)) return stopOverview();
    try {
      const d = await api('overview?range=' + range);
      const hz = d.health || {};
      holder.querySelector('.state')?.remove();
      kpis.replaceChildren(
        stat('Nhân vật online', fmt(d.online)),
        stat('Kết nối WebSocket', fmt(hz.connections)),
        stat('Tổng nhân vật', fmt(d.characters)),
        stat('Đỉnh online', d.peak.at ? `${fmt(d.peak.online)} · ${when(d.peak.at)}` : fmt(d.peak.online)),
        stat('Báo lỗi của người chơi', fmt(d.bugReports)),
        stat('Thao tác quản trị 24 giờ', fmt(d.adminWrites24h)));
      server.replaceChildren(
        stat('Trạng thái', d.healthStatus === 200 ? 'Bình thường' : `Lỗi (${d.healthStatus ?? '—'})`),
        stat('Thời gian chạy', duration(hz.uptime)),
        stat('Bộ nhớ (RSS)', hz.memory ? bytes(hz.memory.rss) : '—'),
        stat('Heap đang dùng', hz.memory ? bytes(hz.memory.heapUsed) : '—'),
        stat('Độ trễ event loop p95', hz.eventLoopP95Ms != null ? `${hz.eventLoopP95Ms.toFixed(1)} ms` : '—'),
        stat('Gói nhận / gửi', `${fmt(hz.packetsIn)} / ${fmt(hz.packetsOut)}`),
        stat('Gói lỗi', fmt(hz.packetErrors)), stat('Bị giới hạn tốc độ', fmt(hz.rateLimited)),
        stat('Phó bản đang mở', fmt(hz.instances)),
        stat('Lưu trữ', hz.storage ? `${hz.storage.database} · phiên ${hz.storage.sessions}` : '—'),
        stat('Checkpoint', hz.persistence ? (hz.persistence.error ? `lỗi: ${hz.persistence.error}` : `đã lưu ${fmt(hz.persistence.savedRevision)} / ${fmt(hz.persistence.dirtyRevision)}`) : '—'));
      chart.replaceChildren(drawChart(d.samples, d.range));
      status.textContent = `Cập nhật lúc ${new Date().toLocaleTimeString('vi-VN', { hour12: false })} · tự làm mới mỗi 10 giây`;
    } catch (e) {
      status.textContent = '';
      if (!holder.querySelector('.state')) holder.append(errorState(e.message, load));
    }
  }
  remember(hashOf('/overview'));
  $('reload').onclick = load;
  $('main').replaceChildren(
    h('div', { class: 'toolbar' }, h('h2', { class: 'page-title', text: 'Tổng quan' }), h('span', { class: 'spacer' }), status),
    kpis,
    h('div', { class: 'card' }, h('div', { class: 'toolbar' }, h('h2', { text: 'Nhân vật online' }), h('span', { class: 'spacer' }), rangeSel), chart,
      h('p', { class: 'muted small', text: 'Máy chủ lấy mẫu mỗi 10 giây và giữ 24 giờ gần nhất trong bộ nhớ; khởi động lại thì biểu đồ bắt đầu lại.' })),
    h('div', { class: 'card' }, h('h2', { text: 'Máy chủ (/healthz)' }), server),
    holder);
  load();
  timer = setInterval(() => { if (!document.hidden) load(); }, 10_000);
}

// A step line of online counts over time, with a few axis labels. Built as SVG nodes, no markup strings.
function drawChart(samples, range) {
  if (!samples.length) return h('p', { class: 'muted', text: 'Chưa có số liệu.' });
  const W = 720, H = 180, L = 36, B = 22, T = 8, R = 8;
  const t0 = samples[0][0], t1 = Math.max(samples[samples.length - 1][0], t0 + 1);
  const max = Math.max(1, ...samples.map(s => s[1]));
  const x = t => L + (t - t0) / (t1 - t0) * (W - L - R), y = n => T + (1 - n / max) * (H - T - B);
  const path = samples.map(([t, n], i) => `${i ? 'L' : 'M'}${x(t).toFixed(1)},${y(n).toFixed(1)}`).join('');
  const area = `${path}L${x(t1).toFixed(1)},${y(0)}L${x(t0).toFixed(1)},${y(0)}Z`;
  const ticks = [0, Math.round(max / 2), max].filter((v, i, a) => a.indexOf(v) === i);
  const time = t => new Date(t).toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit', hour12: false });
  const last = samples[samples.length - 1][1];
  return svg('svg', { viewBox: `0 0 ${W} ${H}`, role: 'img', 'aria-label': `Số nhân vật online trong ${range === '24h' ? '24 giờ' : '1 giờ'} qua: hiện tại ${last}, cao nhất ${max}.`, preserveAspectRatio: 'none', class: 'chart-svg' },
    ...ticks.map(v => svg('g', {}, svg('line', { x1: L, x2: W - R, y1: y(v), y2: y(v), class: 'grid' }), svg('text', { x: L - 6, y: y(v) + 4, 'text-anchor': 'end', class: 'axis', text: String(v) }))),
    svg('path', { d: area, class: 'area' }), svg('path', { d: path, class: 'line' }),
    svg('text', { x: L, y: H - 6, class: 'axis', text: time(t0) }),
    svg('text', { x: W - R, y: H - 6, 'text-anchor': 'end', class: 'axis', text: time(t1) }));
}
