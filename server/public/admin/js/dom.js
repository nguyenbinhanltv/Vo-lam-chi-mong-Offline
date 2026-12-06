// DOM helpers shared by every view. Text always goes through textContent, never HTML: character names,
// accounts and bug reports are player input.
export const $ = id => document.getElementById(id);

// h('tag', { class, text, onclick, 'data-x': … }, ...children)
export function h(tag, props, ...children) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props || {})) {
    if (v === undefined || v === null || v === false) continue;
    if (k === 'class') el.className = v;
    else if (k === 'text') el.textContent = v;
    else if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (k in el && typeof v !== 'string') el[k] = v;
    else el.setAttribute(k, v === true ? '' : v);
  }
  for (const c of children.flat()) if (c !== null && c !== undefined && c !== false) el.append(c instanceof Node ? c : String(c));
  return el;
}

// SVG elements need their namespace; attributes only, text through textContent.
export function svg(tag, attrs, ...children) {
  const el = document.createElementNS('http://www.w3.org/2000/svg', tag);
  for (const [k, v] of Object.entries(attrs || {})) if (v !== undefined && v !== null) {
    if (k === 'text') el.textContent = v; else el.setAttribute(k, String(v));
  }
  for (const c of children.flat()) if (c) el.append(c);
  return el;
}

export const fmt = n => Number(n || 0).toLocaleString('vi-VN');
export const when = iso => { if (!iso) return '—'; const d = new Date(iso); return isNaN(d) ? '—' : d.toLocaleString('vi-VN', { hour12: false }); };
export const ago = iso => {
  if (!iso) return 'chưa đăng nhập';
  const s = Math.max(0, (Date.now() - new Date(iso)) / 1000);
  return s < 60 ? 'vừa xong' : s < 3600 ? `${Math.floor(s / 60)} phút trước` : s < 86400 ? `${Math.floor(s / 3600)} giờ trước` : `${Math.floor(s / 86400)} ngày trước`;
};
export const duration = sec => {
  const s = Math.floor(sec || 0), d = Math.floor(s / 86400), hh = Math.floor(s % 86400 / 3600), m = Math.floor(s % 3600 / 60);
  return d ? `${d} ngày ${hh} giờ` : hh ? `${hh} giờ ${m} phút` : `${m} phút ${s % 60} giây`;
};
export const bytes = n => n >= 1073741824 ? `${(n / 1073741824).toFixed(2)} GB` : `${(n / 1048576).toFixed(1)} MB`;
export const query = o => {
  const p = new URLSearchParams();
  for (const [k, v] of Object.entries(o)) if (v !== '' && v !== undefined && v !== null && v !== false) p.set(k, v);
  const s = p.toString();
  return s ? '?' + s : '';
};

// Feedback: a success fades after 4.5 s (8 s when it offers an action), an error stays until closed.
export function toast(text, ok = true, action = null) {
  const el = h('div', { class: ok ? 'ok' : 'err', role: ok ? 'status' : 'alert' },
    h('span', { text }),
    action ? h('button', { type: 'button', class: 'toast-action', text: action.label, onclick: () => { el.remove(); action.run(); } }) : null,
    h('button', { type: 'button', 'aria-label': 'Đóng', title: 'Đóng', text: '×', onclick: () => el.remove() }));
  $('toast').append(el);
  if (ok) setTimeout(() => el.remove(), action ? 8000 : 4500);
}

// The one confirmation box. Resolves true only on the yes button; Esc, "Hủy" and the backdrop say no.
export function confirmDialog(text, { danger = false, yes = 'Đồng ý' } = {}) {
  const dlg = $('confirm');
  $('confirm-text').textContent = text;
  $('confirm-yes').textContent = yes;
  $('confirm-yes').className = danger ? 'primary bad' : 'primary';
  return new Promise(resolve => {
    const done = v => { dlg.close(); $('confirm-yes').onclick = $('confirm-no').onclick = dlg.oncancel = null; resolve(v); };
    $('confirm-yes').onclick = () => done(true);
    $('confirm-no').onclick = () => done(false);
    dlg.oncancel = e => { e.preventDefault(); done(false); };
    dlg.onclick = e => { if (e.target === dlg) done(false); };
    dlg.showModal();
    $('confirm-no').focus();
  });
}

// A general modal: title, body nodes and footer buttons. Returns { close, body, footer }.
export function modal(title, body, buttons = [], { wide = false, onclose } = {}) {
  const dlg = $('modal');
  dlg.className = wide ? 'wide' : '';
  const footer = h('div', { class: 'row modal-foot' }, buttons);
  dlg.replaceChildren(h('h2', { id: 'modal-title', text: title }), h('div', { class: 'modal-body' }, body), footer);
  dlg.setAttribute('aria-labelledby', 'modal-title');
  const close = () => { if (dlg.open) dlg.close(); };
  dlg.onclose = () => onclose?.();
  dlg.onclick = e => { if (e.target === dlg) close(); };
  dlg.showModal();
  (dlg.querySelector('[autofocus]') || dlg.querySelector('input, select, button'))?.focus();
  return { close, dlg, footer };
}

// Loading, empty and error views shared by every page.
export const skeletonRows = (cols, rows = 8) => Array.from({ length: rows }, () =>
  h('tr', { 'aria-hidden': 'true' }, Array.from({ length: cols }, (_, i) => h('td', {}, h('span', { class: 'skel', style: `width:${40 + ((i * 37) % 50)}%` })))));
export const emptyState = (title, hint, action) => h('div', { class: 'state' }, h('div', { class: 'big', text: title }), hint ? h('div', { text: hint }) : null, action || null);
export const errorState = (message, retry) => h('div', { class: 'state err', role: 'alert' }, h('div', { class: 'big', text: 'Không tải được dữ liệu' }), h('div', { text: message }),
  retry ? h('button', { type: 'button', text: 'Thử lại', onclick: retry }) : null);
export const stat = (k, v) => h('div', { class: 'stat' }, h('div', { class: 'k', text: k }), h('div', { class: 'v', text: v }));
// A table cell that becomes a "label: value" line in the mobile card layout.
export const td = (label, props, ...children) => h('td', { ...props, 'data-label': label }, ...children);
