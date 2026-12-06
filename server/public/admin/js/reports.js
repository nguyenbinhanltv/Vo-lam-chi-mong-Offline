// Players' bug reports (in-game "Gửi BUG" form). Filters live in the URL: #/reports?kind=&q=.
import { $, h, td, when, skeletonRows, emptyState, errorState } from './dom.js';
import { api } from './api.js';
import { hashOf, remember } from './state.js';

export async function showReports(params) {
  const state = { kind: params.get('kind') || '', q: params.get('q') || '' };
  const kind = h('select', { 'aria-label': 'Loại báo lỗi' }, [h('option', { value: '', text: 'Mọi loại' }), ...['Gửi BUG', 'Ý kiến hay', 'Khiếu nại', 'Khác'].map(k => h('option', { value: k, text: k, selected: state.kind === k }))]);
  const search = h('input', { type: 'search', placeholder: 'Tìm tiêu đề, nội dung, nhân vật…', value: state.q, 'aria-label': 'Tìm báo lỗi' });
  const count = h('span', { class: 'muted', role: 'status' });
  const body = h('tbody', {}, skeletonRows(6, 6));
  const COLS = ['Thời gian', 'Loại', 'Tiêu đề', 'Nội dung', 'Nhân vật', 'Vị trí'];
  const holder = h('div', { class: 'data' }, h('table', { class: 'cards' },
    h('thead', {}, h('tr', {}, COLS.map((t, i) => h('th', { scope: 'col', class: i === 5 ? 'hide-sm' : '', text: t })))), body));
  const reload = () => showReports(new URLSearchParams(location.hash.split('?')[1] || ''));
  $('reload').onclick = reload;
  $('main').replaceChildren(h('h2', { class: 'sr-only', text: 'Báo lỗi' }), h('div', { class: 'toolbar' }, search, kind, h('span', { class: 'spacer' }), count), holder);
  let reports;
  try { reports = (await api('bug-reports')).reports; }
  catch (e) { body.replaceChildren(); holder.append(errorState(e.message, reload)); return; }
  function draw() {
    state.kind = kind.value; state.q = search.value.trim();
    remember(hashOf('/reports', state));
    const q = state.q.toLowerCase();
    const rows = reports.filter(r => (!state.kind || r.kind === state.kind) &&
      (!q || [r.title, r.content, r.name, r.account].some(v => String(v || '').toLowerCase().includes(q))));
    count.textContent = `${rows.length} / ${reports.length} báo lỗi`;
    holder.querySelector('.state')?.remove();
    body.replaceChildren(...rows.map(r => h('tr', {},
      td('Thời gian', { class: 'muted nowrap', text: when(r.at) }),
      td('Loại', {}, h('span', { class: 'badge' + (r.kind === 'Gửi BUG' ? ' warn' : r.kind === 'Khiếu nại' ? ' bad' : ''), text: r.kind })),
      td('Tiêu đề', { class: 'wrap card-title' }, h('b', { text: r.title })),
      td('Nội dung', { class: 'wrap', text: r.content }),
      td('Nhân vật', {}, h('a', { class: 'link', href: `#/roles/${r.role}`, text: r.name }), h('div', { class: 'muted', text: `${r.account} · cấp ${r.level}` })),
      td('Vị trí', { class: 'hide-sm muted', text: `${r.scene} (${r.x}, ${r.y})` }))));
    if (!rows.length) holder.append(reports.length ? emptyState('Không có báo lỗi khớp bộ lọc') : emptyState('Chưa có báo lỗi nào', 'Người chơi gửi báo lỗi từ Cài đặt → Gửi BUG trong game.'));
  }
  kind.addEventListener('change', draw); search.addEventListener('input', draw);
  draw();
}
