// Command palette (Ctrl+K / ⌘K): jump to a page or open a character by name, account or ID.
// Arrow keys move, Enter opens, Esc closes.
import { $, h, fmt } from './dom.js';
import { api } from './api.js';
import { go } from './state.js';
import { partyName } from './labels.js';

const PAGES = [
  ['Tổng quan', '#/overview', 'tổng quan overview kpi online'],
  ['Nhân vật', '#/roles', 'nhân vật danh sách roles'],
  ['Nhân vật đang online', '#/roles?online=1', 'online đang chơi'],
  ['Báo lỗi', '#/reports', 'báo lỗi bug reports'],
  ['Nhật ký', '#/audit', 'nhật ký audit hoàn tác lịch sử'],
];
const fold = s => String(s).normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/g, 'd').replace(/Đ/g, 'D').toLowerCase();

export function openPalette() {
  const dlg = $('palette');
  if (dlg.open) return;
  const input = h('input', { type: 'search', placeholder: 'Gõ tên nhân vật, tài khoản, ID hoặc trang…', autocomplete: 'off',
    role: 'combobox', 'aria-expanded': 'true', 'aria-controls': 'palette-list', 'aria-autocomplete': 'list', 'aria-label': 'Tìm nhanh' });
  const list = h('ul', { id: 'palette-list', role: 'listbox', 'aria-label': 'Kết quả' });
  const hint = h('div', { class: 'muted small', text: '↑ ↓ để chọn · Enter để mở · Esc để đóng' });
  let items = [], active = 0, seq = 0, timer = 0;

  const close = () => { clearTimeout(timer); if (dlg.open) dlg.close(); };
  const open = item => { close(); go(item.hash); };
  function draw() {
    list.replaceChildren(...items.map((item, i) => h('li', {
      id: `palette-${i}`, role: 'option', 'aria-selected': String(i === active), class: i === active ? 'active' : '',
      onmousedown: e => e.preventDefault(), onclick: () => open(item), onmousemove: () => { if (active !== i) { active = i; draw(); } },
    }, h('span', { class: 'pal-kind', text: item.kind }), h('span', { class: 'pal-label', text: item.label }), item.hint ? h('span', { class: 'muted small', text: item.hint }) : null)));
    if (!items.length) list.append(h('li', { class: 'muted', role: 'presentation', text: 'Không có kết quả.' }));
    input.setAttribute('aria-activedescendant', items.length ? `palette-${active}` : '');
    list.querySelector('.active')?.scrollIntoView({ block: 'nearest' });
  }
  async function search() {
    const q = input.value.trim(), mine = ++seq, f = fold(q);
    const pages = PAGES.filter(([label, , words]) => !f || fold(label + ' ' + words).includes(f)).map(([label, hash]) => ({ kind: 'Trang', label, hash }));
    const direct = /^\d+$/.test(q) ? [{ kind: 'Mở', label: `Nhân vật ID ${q}`, hash: `#/roles/${q}` }] : [];
    items = [...direct, ...pages]; active = 0; draw();
    if (!q) return;
    try {
      const data = await api('roles?' + new URLSearchParams({ q, size: '8' }));
      if (mine !== seq) return; // a newer keystroke owns the list
      const chars = data.roles.map(r => ({ kind: r.online ? '● Online' : 'Nhân vật', label: r.name, hint: `#${r.id} · ${r.account} · cấp ${r.level} · ${partyName(r.party)}`, hash: `#/roles/${r.id}` }));
      const more = data.total > data.roles.length ? [{ kind: 'Tìm', label: `Xem cả ${fmt(data.total)} kết quả cho "${q}"`, hash: `#/roles?q=${encodeURIComponent(q)}` }] : [];
      // Characters first: opening one is what the palette is for.
      items = [...chars, ...direct.filter(d => !chars.some(c => c.hash === d.hash)), ...more, ...pages];
      active = 0; draw();
    } catch { /* the page list still works */ }
  }
  input.addEventListener('input', () => { clearTimeout(timer); timer = setTimeout(search, 120); });
  input.addEventListener('keydown', e => {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      if (items.length) { active = (active + (e.key === 'ArrowDown' ? 1 : -1) + items.length) % items.length; draw(); }
    } else if (e.key === 'Enter') {
      e.preventDefault();
      clearTimeout(timer);
      if (items[active]) open(items[active]);
    }
  });
  dlg.replaceChildren(input, list, hint);
  dlg.onclick = e => { if (e.target === dlg) close(); };
  dlg.showModal();
  input.focus();
  search();
}
