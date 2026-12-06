// The admin audit log, with "Hoàn tác" on safe edits made in the last 10 minutes and CSV/JSON export.
// Filters live in the URL: #/audit?action=&ok=&q=&role=&page=.
import { $, h, td, fmt, when, query, toast, modal, skeletonRows, emptyState, errorState, confirmDialog } from './dom.js';
import { api, download } from './api.js';
import { can, hashOf, remember, prefs, undo } from './state.js';
import { actionName, FIELD_LABELS } from './labels.js';

const SIZE = 50;
export function showAudit(params) {
  const state = { action: params.get('action') || '', ok: params.get('ok') || '', q: params.get('q') || '', role: params.get('role') || '', page: Math.max(1, Number(params.get('page')) || 1) };
  const action = h('select', { 'aria-label': 'Thao tác' });
  const ok = h('select', { 'aria-label': 'Kết quả' }, [['', 'Mọi kết quả'], ['1', 'Thành công'], ['0', 'Bị từ chối']].map(([v, t]) => h('option', { value: v, text: t, selected: state.ok === v })));
  const search = h('input', { type: 'search', placeholder: 'Tìm nhân vật, tài khoản, người làm, IP…', value: state.q, 'aria-label': 'Tìm trong nhật ký' });
  const count = h('span', { class: 'muted', role: 'status' });
  const body = h('tbody');
  const pager = h('nav', { class: 'pager', 'aria-label': 'Phân trang' });
  const COLS = ['Thời gian', 'Thao tác', 'Nhân vật', 'Kết quả', 'Thay đổi', 'Người làm · IP', ''];
  const holder = h('div', { class: 'data' }, h('table', { class: 'cards' },
    h('thead', {}, h('tr', {}, COLS.map(t => h('th', { scope: 'col', text: t })))), body));
  let timer = 0;
  const change = () => { state.page = 1; load(); };
  action.addEventListener('change', () => { state.action = action.value; change(); });
  ok.addEventListener('change', () => { state.ok = ok.value; change(); });
  search.addEventListener('input', () => { clearTimeout(timer); timer = setTimeout(() => { state.q = search.value.trim(); change(); }, 250); });
  const changes = c => {
    const keys = Object.keys(c || {});
    if (!keys.length) return h('span', { class: 'changes', text: '—' });
    return h('span', { class: 'changes' }, keys.flatMap((k, i) => [i ? '; ' : '', h('b', { text: FIELD_LABELS[k] || k }), ` ${c[k][0] ?? '∅'} → ${c[k][1] ?? '∅'}`]));
  };
  const minutesLeft = iso => Math.max(0, Math.ceil((Date.parse(iso) - Date.now()) / 60000));
  async function undoRow(e) {
    if (!await confirmDialog(`Hoàn tác "${actionName(e.action)}" trên ${e.name}?\n${e.message || ''}`, { yes: 'Hoàn tác' })) return;
    if (await undo(e.id)) load();
  }
  async function load() {
    remember(hashOf('/audit', { ...state, page: state.page > 1 ? state.page : '' }));
    body.replaceChildren(...skeletonRows(COLS.length, 8));
    holder.querySelector('.state')?.remove();
    try {
      const data = await api('audit' + query({ action: state.action, ok: state.ok, q: state.q, role: state.role, offset: (state.page - 1) * SIZE, size: SIZE }));
      action.replaceChildren(h('option', { value: '', text: 'Mọi thao tác' }), ...data.actions.map(a => h('option', { value: a, text: actionName(a), selected: state.action === a })));
      count.textContent = `${fmt(data.total)} bản ghi`;
      body.replaceChildren(...data.entries.map(e => h('tr', {},
        td('Thời gian', { class: 'muted nowrap', text: when(e.at) }),
        td('Thao tác', { class: 'card-title', text: actionName(e.action) }),
        td('Nhân vật', {}, e.action === 'delete' ? h('span', { text: e.name }) : h('a', { class: 'link', href: `#/roles/${e.role}`, text: e.name }), h('div', { class: 'muted', text: `#${e.role} · ${e.account}` })),
        td('Kết quả', { class: 'wrap' }, h('span', { class: 'badge' + (e.ok ? ' on' : ' bad'), text: e.ok ? 'Thành công' : 'Từ chối' }),
          e.undoneBy ? h('span', { class: 'badge', style: 'margin-left:4px', text: 'Đã hoàn tác' }) : null,
          h('div', { class: 'muted', text: e.ok ? e.message : e.error })),
        td('Thay đổi', { class: 'wrap' }, changes(e.changes)),
        td('Người làm · IP', { class: 'muted' }, h('div', { text: e.actor || '—' }), h('div', { class: 'small', text: e.ip || '' })),
        td('', { class: 'actions' }, e.undoable && can('undo')
          ? h('button', { type: 'button', text: 'Hoàn tác', title: `Còn ${minutesLeft(e.undoUntil)} phút`, 'aria-label': `Hoàn tác ${actionName(e.action)} trên ${e.name}`, onclick: () => undoRow(e) })
          : null))));
      if (!data.entries.length) holder.append(data.total || state.action || state.ok || state.q
        ? emptyState('Không có bản ghi khớp bộ lọc') : emptyState('Chưa có thao tác quản trị nào', 'Mọi thay đổi nhân vật từ trang này sẽ được ghi lại ở đây.'));
      const pages = Math.max(1, Math.ceil(data.total / SIZE));
      pager.replaceChildren(h('span', { class: 'muted', text: `Trang ${state.page} / ${pages}` }),
        h('button', { type: 'button', text: '‹ Mới hơn', disabled: state.page <= 1, onclick: () => { state.page--; load(); } }),
        h('button', { type: 'button', text: 'Cũ hơn ›', disabled: state.page >= pages, onclick: () => { state.page++; load(); } }));
    } catch (e) { body.replaceChildren(); pager.replaceChildren(); holder.append(errorState(e.message, load)); }
  }
  function exportDialog() {
    const format = h('select', {}, [['csv', 'CSV (mở bằng Excel)'], ['json', 'JSON']].map(([v, t]) => h('option', { value: v, text: t })));
    const sep = h('select', {}, [[',', 'Dấu phẩy (,)'], [';', 'Chấm phẩy (;) — Excel cài đặt tiếng Việt']].map(([v, t]) => h('option', { value: v, text: t, selected: prefs.get('csvSep', ',') === v })));
    const start = async () => {
      prefs.set('csvSep', sep.value);
      try { toast(`Đã tải ${await download('export' + query({ kind: 'audit', format: format.value, sep: format.value === 'csv' ? sep.value : '' }))}.`); m.close(); }
      catch (e) { toast(e.message, false); }
    };
    const m = modal('Xuất nhật ký quản trị', [h('p', { class: 'muted', text: 'Xuất toàn bộ nhật ký, mới nhất trước.' }),
      h('label', { class: 'field' }, 'Định dạng', format), h('label', { class: 'field' }, 'Dấu phân cách cột (CSV)', sep)],
    [h('button', { type: 'button', text: 'Hủy', onclick: () => m.close() }), h('button', { type: 'button', class: 'primary', text: 'Tải xuống', onclick: start })]);
  }
  $('reload').onclick = load;
  $('main').replaceChildren(h('h2', { class: 'sr-only', text: 'Nhật ký quản trị' }),
    h('div', { class: 'toolbar' }, search, action, ok, state.role ? h('a', { class: 'badge', href: hashOf('/audit', { ...state, role: '', page: '' }), text: `Nhân vật #${state.role} ×`, title: 'Bỏ lọc theo nhân vật' }) : null,
      can('export') ? h('button', { type: 'button', text: 'Xuất…', onclick: exportDialog }) : null,
      h('span', { class: 'spacer' }), count),
    holder, pager);
  load();
}
