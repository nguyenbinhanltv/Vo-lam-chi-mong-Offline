// The character list: server-side paging and sorting, filters kept in the URL and localStorage, column
// choice, saved filters, row selection with bulk actions, and CSV/JSON export.
import { $, h, td, fmt, when, ago, query, toast, modal, skeletonRows, emptyState, errorState } from './dom.js';
import { api, download } from './api.js';
import { store, can, go, hashOf, remember, prefs } from './state.js';
import { partyName, slotName, isCharGear, itemIcon, itemName, actionName } from './labels.js';

const DEFAULTS = { q: '', online: '', vip: '', sort: 'id', dir: 'asc', page: 1, size: 50 };
// [key, header, sort key or null, cell class, cell(r)]. "pick", "online" and "name" always show.
const COLUMNS = [
  ['id', 'ID', 'id', 'num muted', r => String(r.id)],
  ['account', 'Tài khoản', 'account', '', r => r.account],
  ['level', 'Cấp', 'level', 'num', r => String(r.level)],
  ['party', 'Phái', 'party', 'muted', r => partyName(r.party)],
  ['scene', 'Bản đồ', null, 'muted', r => r.scene ? (r.sceneName || String(r.scene)) : 'Chưa vào game'],
  ['status', 'Trạng thái', null, '', r => [r.vipTitle ? h('span', { class: 'badge', text: 'VIP' }) : null, r.accountLocked ? h('span', { class: 'badge bad', text: 'Khóa' }) : null,
    r.vipTitle || r.accountLocked ? null : h('span', { class: 'muted', text: '—' })]],
  ['login', 'Đăng nhập cuối', null, 'muted', r => h('span', { title: when(r.lastLoginAt), text: ago(r.lastLoginAt) })],
];
const selected = new Map(); // id → name, kept across pages until cleared

const filtersOf = params => {
  const f = { ...DEFAULTS };
  for (const k of Object.keys(DEFAULTS)) if (params.has(k)) f[k] = params.get(k);
  f.page = Math.max(1, Number(f.page) || 1);
  f.size = [25, 50, 100, 200].includes(Number(f.size)) ? Number(f.size) : 50;
  f.vip = f.vip === '1' ? '1' : '';
  return f;
};
const filterQuery = f => ({ q: f.q, online: f.online, vip: f.vip, sort: f.sort, dir: f.dir });

export function showRoles(params) {
  // A bare #/roles opens with the filters used last (localStorage); the URL wins when it has any.
  const f = filtersOf([...params.keys()].length ? params : new URLSearchParams(prefs.get('rolesLast', {})));
  let shown = prefs.get('rolesColumns', COLUMNS.map(c => c[0]));
  const save = () => {
    const state = { ...filterQuery(f), page: f.page === 1 ? '' : f.page, size: f.size === 50 ? '' : f.size };
    remember(hashOf('/roles', state));
    prefs.set('rolesLast', Object.fromEntries(Object.entries(state).filter(([, v]) => v !== '' && v !== undefined)));
  };

  const search = h('input', { type: 'search', placeholder: 'Tìm tên, tài khoản hoặc ID…', value: f.q, autocomplete: 'off', 'aria-label': 'Tìm nhân vật' });
  const onlineSel = h('select', { 'aria-label': 'Trạng thái online' }, [['', 'Mọi trạng thái'], ['1', 'Đang online'], ['0', 'Offline']].map(([v, t]) => h('option', { value: v, text: t, selected: f.online === v })));
  const vip = h('input', { type: 'checkbox', checked: f.vip === '1' });
  const size = h('select', { 'aria-label': 'Số dòng mỗi trang' }, [25, 50, 100, 200].map(n => h('option', { value: String(n), text: `${n} / trang`, selected: f.size === n })));
  const saved = h('select', { 'aria-label': 'Bộ lọc đã lưu' });
  const count = h('span', { class: 'muted', role: 'status' });
  const head = h('tr');
  const body = h('tbody');
  const pager = h('nav', { class: 'pager', 'aria-label': 'Phân trang' });
  const bar = h('div', { class: 'bulkbar hidden', role: 'region', 'aria-label': 'Thao tác với nhân vật đã chọn' });
  const holder = h('div', { class: 'data' }, h('table', { class: 'cards' }, h('caption', { class: 'sr-only', text: 'Danh sách nhân vật' }), h('thead', {}, head), body));
  let timer = 0, data = null;

  const reset = () => { f.page = 1; load(); };
  search.addEventListener('input', () => { clearTimeout(timer); timer = setTimeout(() => { f.q = search.value.trim(); reset(); }, 250); });
  onlineSel.addEventListener('change', () => { f.online = onlineSel.value; reset(); });
  vip.addEventListener('change', () => { f.vip = vip.checked ? '1' : ''; reset(); });
  size.addEventListener('change', () => { f.size = Number(size.value); reset(); });

  // Saved filters: a name for the current search/sort, stored in localStorage.
  function drawSaved() {
    const list = prefs.get('savedFilters', []);
    saved.replaceChildren(h('option', { value: '', text: list.length ? `Bộ lọc đã lưu (${list.length})` : 'Chưa lưu bộ lọc nào' }),
      ...list.map((s, i) => h('option', { value: String(i), text: s.name })));
    saved.disabled = !list.length;
  }
  saved.addEventListener('change', () => {
    const s = prefs.get('savedFilters', [])[Number(saved.value)];
    if (!s) return;
    Object.assign(f, DEFAULTS, s.filters, { page: 1 });
    search.value = f.q; onlineSel.value = f.online; vip.checked = f.vip === '1';
    load();
  });
  function saveFilter() {
    const name = h('input', { autofocus: true, maxlength: '40', placeholder: 'Ví dụ: VIP đang online', value: f.q ? `Tìm "${f.q}"` : '' });
    const keep = () => {
      const label = name.value.trim();
      if (!label) return toast('Cần đặt tên cho bộ lọc.', false);
      const list = prefs.get('savedFilters', []).filter(s => s.name !== label);
      list.push({ name: label, filters: filterQuery(f) });
      prefs.set('savedFilters', list); drawSaved(); m.close(); toast(`Đã lưu bộ lọc "${label}".`);
    };
    name.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); keep(); } });
    const list = prefs.get('savedFilters', []);
    const m = modal('Lưu bộ lọc', [
      h('p', { class: 'muted', text: 'Lưu ô tìm kiếm, trạng thái, VIP và cách sắp xếp hiện tại. Bộ lọc nằm trong trình duyệt này (localStorage).' }),
      h('label', { class: 'field' }, 'Tên bộ lọc', name),
      list.length ? h('div', {}, h('h3', { text: 'Đã lưu' }), h('ul', { class: 'plain' }, list.map(s => h('li', {}, h('span', { text: s.name }), ' ',
        h('button', { type: 'button', class: 'danger small', text: 'Xóa', 'aria-label': `Xóa bộ lọc ${s.name}`, onclick: e => {
          prefs.set('savedFilters', prefs.get('savedFilters', []).filter(v => v.name !== s.name)); e.target.closest('li').remove(); drawSaved();
        } }))))) : null,
    ], [h('button', { type: 'button', text: 'Hủy', onclick: () => m.close() }), h('button', { type: 'button', class: 'primary', text: 'Lưu', onclick: keep })]);
  }

  // Which optional columns show; kept in localStorage.
  const columnsMenu = h('details', { class: 'menu' }, h('summary', { text: 'Cột' }),
    h('div', { class: 'menu-body' }, COLUMNS.map(([key, label]) => h('label', {}, h('input', {
      type: 'checkbox', checked: shown.includes(key),
      onchange: e => { shown = e.target.checked ? [...shown, key] : shown.filter(k => k !== key); prefs.set('rolesColumns', shown); draw(); },
    }), ' ' + label))));

  const cols = () => COLUMNS.filter(c => shown.includes(c[0]));
  function drawHead() {
    const pageIds = data?.roles.map(r => r.id) || [];
    const all = h('input', {
      type: 'checkbox', 'aria-label': 'Chọn mọi nhân vật trên trang này',
      checked: pageIds.length > 0 && pageIds.every(id => selected.has(id)),
      onchange: e => { for (const r of data?.roles || []) e.target.checked ? selected.set(r.id, r.name) : selected.delete(r.id); draw(); },
    });
    const sortTh = (key, label, sortKey, cls) => {
      const active = sortKey && f.sort === sortKey;
      return h('th', { scope: 'col', class: [cls?.replace('muted', '').trim(), active ? 'sorted' : ''].filter(Boolean).join(' '), 'aria-sort': active ? (f.dir === 'asc' ? 'ascending' : 'descending') : null },
        sortKey ? h('button', { type: 'button', class: 'th-sort', text: label + (active ? (f.dir === 'asc' ? ' ▲' : ' ▼') : ''), title: 'Bấm để sắp xếp',
          onclick: () => { f.dir = active && f.dir === 'asc' ? 'desc' : 'asc'; f.sort = sortKey; reset(); } }) : label);
    };
    head.replaceChildren(h('th', { class: 'pick' }, all), h('th', {}, h('span', { class: 'sr-only', text: 'Online' })),
      sortTh('name', 'Nhân vật', 'name', ''), ...cols().map(([key, label, sortKey, cls]) => sortTh(key, label, sortKey, cls)));
  }
  function draw() {
    drawHead();
    drawBar();
    if (!data) return;
    body.replaceChildren(...data.roles.map(r => {
      const pick = h('input', { type: 'checkbox', checked: selected.has(r.id), 'aria-label': `Chọn ${r.name}`,
        onchange: e => { e.target.checked ? selected.set(r.id, r.name) : selected.delete(r.id); drawHead(); drawBar(); } });
      return h('tr', { class: 'click' + (selected.has(r.id) ? ' selected' : ''), onclick: e => { if (!e.target.closest('input, a, button, label')) go(`#/roles/${r.id}`); } },
        td('', { class: 'pick' }, pick),
        td('', { class: 'dot-cell' }, h('span', { class: 'dot' + (r.online ? ' on' : ''), role: 'img', 'aria-label': r.online ? 'Đang online' : 'Offline', title: r.online ? 'Đang online' : 'Offline' })),
        td('Nhân vật', { class: 'card-title' }, h('a', { class: 'link strong', href: `#/roles/${r.id}`, text: r.name })),
        ...cols().map(([key, label, , cls, cell]) => { const v = cell(r); return td(label, { class: cls }, ...(Array.isArray(v) ? v : [v])); }));
    }));
  }
  async function load() {
    save();
    data = null;
    drawHead();
    body.replaceChildren(...skeletonRows(3 + cols().length, 10));
    holder.querySelector('.state')?.remove();
    try {
      data = await api('roles' + query({ ...filterQuery(f), page: f.page, size: f.size }));
      f.page = data.page; save();
      count.textContent = `${fmt(data.total)} nhân vật`;
      draw();
      if (!data.roles.length) holder.append(emptyState(f.q || f.online || f.vip ? 'Không có nhân vật khớp bộ lọc' : 'Chưa có nhân vật nào', f.q ? 'Thử tìm theo ID hoặc tên tài khoản.' : null));
      pager.replaceChildren(
        h('span', { class: 'muted', text: `Trang ${data.page} / ${data.pages}` }),
        h('button', { type: 'button', text: '‹ Trước', disabled: data.page <= 1, onclick: () => { f.page--; load(); } }),
        h('button', { type: 'button', text: 'Sau ›', disabled: data.page >= data.pages, onclick: () => { f.page++; load(); } }));
    } catch (e) {
      body.replaceChildren(); pager.replaceChildren(); count.textContent = '';
      holder.append(errorState(e.message, load));
    }
  }

  function drawBar() {
    bar.classList.toggle('hidden', !selected.size);
    if (!selected.size) return bar.replaceChildren();
    const pageAll = data && data.roles.length && data.roles.every(r => selected.has(r.id)) && data.total > selected.size;
    bar.replaceChildren(...[
      h('b', { text: `Đã chọn ${fmt(selected.size)} nhân vật` }),
      pageAll ? h('button', { type: 'button', text: `Chọn cả ${fmt(data.total)} nhân vật khớp bộ lọc`, onclick: selectAll }) : null,
      h('button', { type: 'button', text: 'Bỏ chọn', onclick: () => { selected.clear(); draw(); } }),
      h('span', { class: 'spacer' }),
      can('bulk') ? h('button', { type: 'button', class: 'primary', text: 'Thao tác hàng loạt…', onclick: () => bulkDialog(() => { load(); }) })
        : h('span', { class: 'muted', text: `Vai trò ${store.me.actor.label} không chạy thao tác hàng loạt.` })].filter(Boolean));
  }
  async function selectAll() {
    try {
      const all = await api('roles' + query({ ...filterQuery(f), ids: 1 }));
      if (all.ids.length > 500) toast(`Mỗi lần chạy hàng loạt tối đa 500 nhân vật; đã chọn ${fmt(all.ids.length)}, hãy thu hẹp bộ lọc trước khi chạy.`, false);
      const names = new Map(data.roles.map(r => [r.id, r.name]));
      for (const id of all.ids) selected.set(id, names.get(id) || `#${id}`);
      draw();
    } catch (e) { toast(e.message, false); }
  }

  function exportDialog() {
    const format = h('select', {}, [['csv', 'CSV (mở bằng Excel)'], ['json', 'JSON']].map(([v, t]) => h('option', { value: v, text: t })));
    const sep = h('select', {}, [[',', 'Dấu phẩy (,)'], [';', 'Chấm phẩy (;) — Excel cài đặt tiếng Việt']].map(([v, t]) => h('option', { value: v, text: t, selected: prefs.get('csvSep', ',') === v })));
    const sepRow = h('label', { class: 'field' }, 'Dấu phân cách cột', sep);
    format.addEventListener('change', () => sepRow.classList.toggle('hidden', format.value !== 'csv'));
    const start = async () => {
      prefs.set('csvSep', sep.value);
      try { const name = await download('export' + query({ kind: 'roles', format: format.value, sep: format.value === 'csv' ? sep.value : '', ...filterQuery(f) })); toast(`Đã tải ${name}.`); m.close(); }
      catch (e) { toast(e.message, false); }
    };
    const m = modal('Xuất danh sách nhân vật', [
      h('p', { class: 'muted', text: `Xuất ${data ? fmt(data.total) : 'mọi'} nhân vật khớp bộ lọc hiện tại (mọi trang), theo thứ tự đang sắp xếp. CSV có BOM UTF-8 để Excel giữ đúng tiếng Việt.` }),
      h('label', { class: 'field' }, 'Định dạng', format), sepRow,
    ], [h('button', { type: 'button', text: 'Hủy', onclick: () => m.close() }), h('button', { type: 'button', class: 'primary', text: 'Tải xuống', onclick: start })]);
  }

  drawSaved();
  $('reload').onclick = load;
  $('main').replaceChildren(
    h('h2', { class: 'sr-only', text: 'Nhân vật' }),
    h('div', { class: 'toolbar' }, search, onlineSel, h('label', { class: 'check' }, vip, ' Chỉ VIP'), size, saved,
      h('button', { type: 'button', text: 'Lưu bộ lọc', onclick: saveFilter }), columnsMenu,
      can('export') ? h('button', { type: 'button', text: 'Xuất…', onclick: exportDialog }) : null,
      h('span', { class: 'spacer' }), count),
    bar, holder, pager);
  load();
  if (!matchMedia('(max-width: 640px)').matches) search.focus();
}

// ---------- bulk actions: pick an action, preview the characters, run, report per row ----------
const BULK = [
  ['item-add', 'Thêm vật phẩm vào túi', itemForm],
  ['level', 'Đặt cấp', ctx => numberForm(ctx, 'Cấp mới', 1, ctx.catalog.maxLevel, v => ({ action: 'basic', body: { level: v } }), `cấp → `)],
  ['copper', 'Đặt số đồng', ctx => numberForm(ctx, 'Số đồng', 0, 1e12, v => ({ action: 'basic', body: { copper: v } }), 'đồng → ')],
  ['gold', 'Đặt TPoint', ctx => numberForm(ctx, 'TPoint', 0, 1e12, v => ({ action: 'basic', body: { gold: v } }), 'TPoint → ')],
  ['material-pack', 'Thêm toàn bộ vật phẩm nâng cấp', ctx => fixed(ctx, { action: 'material-pack', body: {} }, 'Mỗi nhân vật nhận một ô đầy của mỗi loại vật phẩm nâng cấp.')],
  ['seals', 'Gia hạn Ấn Lăng Ba 30 ngày', ctx => fixed(ctx, { action: 'seals', body: { days: 30 } }, 'Gia hạn cả Ấn Lăng Ba và Ấn Lăng Ba – Thú cưỡi thêm 30 ngày.')],
  ['title', 'Trao một danh hiệu', titleForm],
  ['test-preset', 'Gói test tính năng', ctx => {
    const pick = h('select', { autofocus: true }, ctx.catalog.testPresets.map(p => h('option', { value: p.key, text: p.name })));
    ctx.form.replaceChildren(h('label', { class: 'field' }, 'Gói', pick),
      h('p', { class: 'muted', text: 'Nâng cấp tới mức tính năng cần, nới túi và thêm vật phẩm tính năng đó tiêu hao.' }));
    return () => ({ action: 'test-preset', body: { preset: pick.value }, summary: pick.selectedOptions[0]?.textContent || '' });
  }],
  ['kick', 'Đưa ra khỏi game', ctx => fixed(ctx, { action: 'kick', body: {} }, 'Chỉ áp dụng cho nhân vật đang online; nhân vật offline sẽ báo lỗi ở dòng của nó.')],
];
function fixed(ctx, spec, note) { ctx.form.replaceChildren(h('p', { class: 'muted', text: note })); return () => spec; }
function numberForm(ctx, label, min, max, make, describe) {
  const input = h('input', { type: 'number', min: String(min), max: String(max), required: true, autofocus: true });
  ctx.form.replaceChildren(h('label', { class: 'field' }, `${label} (${fmt(min)}–${fmt(max)})`, input));
  return () => {
    const v = Number(input.value);
    if (input.value === '' || !Number.isInteger(v) || v < min || v > max) throw Error(`${label}: cần số nguyên từ ${fmt(min)} đến ${fmt(max)}.`);
    return { ...make(v), summary: describe + fmt(v) };
  };
}
function itemForm(ctx) {
  const items = ctx.catalog.items;
  const search = h('input', { type: 'search', placeholder: 'Lọc theo tên hoặc mã…', autofocus: true, 'aria-label': 'Lọc vật phẩm' });
  const pick = h('select', { size: 8, style: 'width:100%', 'aria-label': 'Vật phẩm' });
  const preview = h('div', { class: 'row' });
  const count = h('input', { type: 'number', class: 'small', value: '1', min: '1', max: '9999' });
  const fill = () => {
    const q = search.value.trim().toLowerCase();
    const list = items.filter(d => !q || d.name.toLowerCase().includes(q) || String(d.id) === q).slice(0, 300);
    pick.replaceChildren(...list.map(d => h('option', { value: String(d.id), text: `${d.name} · ${d.kind === 2 ? slotName(d.position) : 'tối đa ' + d.stack + '/ô'} · #${d.id}` })));
    if (list.length) pick.selectedIndex = 0;
    sync();
  };
  const sync = () => { const d = items.find(v => String(v.id) === pick.value); preview.replaceChildren(...(d ? [itemIcon(d), itemName(d)] : [h('span', { class: 'muted', text: 'Không có vật phẩm khớp.' })]).filter(Boolean)); };
  search.addEventListener('input', fill); pick.addEventListener('change', sync);
  fill();
  ctx.form.replaceChildren(search, pick, preview, h('label', { class: 'field inline' }, 'Số lượng mỗi nhân vật', count));
  return () => {
    const d = items.find(v => String(v.id) === pick.value);
    if (!d) throw Error('Hãy chọn một vật phẩm.');
    const n = Number(count.value);
    if (!Number.isInteger(n) || n < 1 || n > 9999) throw Error('Số lượng: cần số nguyên từ 1 đến 9.999.');
    return { action: 'item-add', body: { itemId: d.id, count: n }, summary: `${n} × ${d.name}` };
  };
}
function titleForm(ctx) {
  const pick = h('select', { autofocus: true }, ctx.catalog.titles.map(t => h('option', { value: String(t.id), text: t.name })));
  ctx.form.replaceChildren(h('label', { class: 'field' }, 'Danh hiệu', pick));
  return () => ({ action: 'title', body: { titleId: Number(pick.value), owned: true }, summary: pick.selectedOptions[0]?.textContent || '' });
}

function bulkDialog(after) {
  const ids = [...selected.keys()];
  if (ids.length > 500) return toast('Mỗi lần chạy tối đa 500 nhân vật. Hãy bỏ chọn bớt.', false);
  const ctx = { catalog: store.catalog, form: h('div', { class: 'bulk-form' }) };
  const which = h('select', { 'aria-label': 'Thao tác' }, BULK.map(([key, label]) => h('option', { value: key, text: label })));
  let build;
  const pickForm = () => { build = BULK.find(([key]) => key === which.value)[2](ctx); };
  which.addEventListener('change', pickForm);
  pickForm();
  const next = h('button', { type: 'button', class: 'primary', text: 'Xem trước' });
  const m = modal(`Thao tác hàng loạt (${fmt(ids.length)} nhân vật)`, [h('label', { class: 'field' }, 'Thao tác', which), ctx.form],
    [h('button', { type: 'button', text: 'Hủy', onclick: () => m.close() }), next], { wide: true });
  next.addEventListener('click', async () => {
    let spec;
    try { spec = build(); } catch (e) { return toast(e.message, false); }
    next.disabled = true;
    try {
      const { preview } = await api('bulk', { action: spec.action, ids, body: spec.body, dryRun: true });
      previewStep(m, spec, which.selectedOptions[0].textContent, preview, after);
    } catch (e) { toast(e.message, false); next.disabled = false; }
  });
}

function previewStep(m, spec, label, preview, after) {
  const found = preview.filter(p => !p.missing);
  const body = m.dlg.querySelector('.modal-body');
  body.replaceChildren(
    h('p', {}, h('b', { text: label }), spec.summary ? ` — ${spec.summary}` : '', ` cho ${fmt(found.length)} nhân vật` + (found.length < preview.length ? ` (${preview.length - found.length} ID không còn tồn tại)` : '') + '.'),
    h('p', { class: 'muted', text: 'Mỗi nhân vật chạy riêng và có bản ghi nhật ký riêng; một dòng bị từ chối không chặn các dòng khác. Nhân vật đang online nhận thay đổi ngay.' }),
    h('div', { class: 'tbl-wrap' }, h('table', { class: 'cards' },
      h('thead', {}, h('tr', {}, ['ID', 'Nhân vật', 'Tài khoản', 'Cấp', 'Online'].map(t => h('th', { scope: 'col', text: t })))),
      h('tbody', {}, preview.map(p => h('tr', { class: p.missing ? 'issue' : '' },
        td('ID', { class: 'num muted', text: String(p.id) }), td('Nhân vật', { class: 'card-title', text: p.missing ? 'Không tìm thấy' : p.name }),
        td('Tài khoản', { text: p.account || '—' }), td('Cấp', { class: 'num', text: p.level ? String(p.level) : '—' }), td('Online', { text: p.online ? 'có' : 'không' })))))));
  const run = h('button', { type: 'button', class: 'primary', text: `Chạy cho ${fmt(found.length)} nhân vật`, disabled: !found.length });
  m.footer.replaceChildren(h('button', { type: 'button', text: 'Hủy', onclick: () => m.close() }), run);
  run.focus();
  run.addEventListener('click', async () => {
    run.disabled = true; run.textContent = 'Đang chạy…';
    body.setAttribute('aria-busy', 'true');
    try {
      const res = await api('bulk', { action: spec.action, ids: found.map(p => p.id), body: spec.body });
      resultStep(m, label, res);
      after();
    } catch (e) { toast(e.message, false); run.disabled = false; run.textContent = 'Chạy lại'; }
    finally { body.removeAttribute('aria-busy'); }
  });
}

function resultStep(m, label, res) {
  const body = m.dlg.querySelector('.modal-body');
  body.replaceChildren(
    h('p', { role: 'status' }, h('b', { text: `${label}: ` }), `${fmt(res.done)} thành công, ${fmt(res.failed)} lỗi.`),
    h('div', { class: 'tbl-wrap' }, h('table', { class: 'cards' },
      h('thead', {}, h('tr', {}, ['ID', 'Nhân vật', 'Kết quả', 'Chi tiết'].map(t => h('th', { scope: 'col', text: t })))),
      h('tbody', {}, res.results.map(r => h('tr', { class: r.ok ? '' : 'issue' },
        td('ID', { class: 'num muted', text: String(r.id) }),
        td('Nhân vật', { class: 'card-title' }, r.name ? h('a', { class: 'link', href: `#/roles/${r.id}`, text: r.name, onclick: () => m.close() }) : '—'),
        td('Kết quả', {}, h('span', { class: 'badge' + (r.ok ? ' on' : ' bad'), text: r.ok ? 'Thành công' : 'Lỗi' })),
        td('Chi tiết', { class: 'wrap', text: r.ok ? r.message : r.error })))))));
  m.footer.replaceChildren(
    h('a', { class: 'link', href: hashOf('/audit', { action: res.action }), text: `Xem trong nhật ký (${actionName(res.action)})`, onclick: () => m.close() }),
    h('span', { class: 'spacer' }),
    h('button', { type: 'button', text: 'Bỏ chọn và đóng', onclick: () => { selected.clear(); m.close(); go(location.hash); } }),
    h('button', { type: 'button', class: 'primary', text: 'Đóng', onclick: () => m.close() }));
}
