// Shared page state, URL (hash) state and the preferences kept in localStorage.
import { api } from './api.js';
import { toast } from './dom.js';

// catalog: GET catalog; me: GET me ({ actor, perms, open }); current: the open character detail.
export const store = { catalog: null, me: null, current: null };
export const can = perm => !!store.me?.perms?.includes(perm);

// '#/roles/12/items?x=1' → { parts: ['roles', '12', 'items'], params: URLSearchParams }
export function parseHash() {
  const [path, qs = ''] = location.hash.replace(/^#/, '').split('?');
  return { parts: path.split('/').filter(Boolean), params: new URLSearchParams(qs) };
}
export const hashOf = (path, params = {}) => {
  const p = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) if (v !== '' && v !== undefined && v !== null && v !== false) p.set(k, String(v));
  const s = p.toString();
  return '#' + path + (s ? '?' + s : '');
};
// Navigates (renders through hashchange).
export const go = hash => { if (location.hash === hash) window.dispatchEvent(new HashChangeEvent('hashchange')); else location.hash = hash; };
// Writes the view's state into the address without re-rendering, so reload and links keep it.
export const remember = hash => { if (location.hash !== hash) history.replaceState(null, '', hash); };

const PREFS = 'vlcm-admin-prefs';
function readPrefs() { try { return JSON.parse(localStorage.getItem(PREFS)) || {}; } catch { return {}; } }
export const prefs = {
  get(key, fallback) { const v = readPrefs()[key]; return v === undefined ? fallback : v; },
  set(key, value) { const all = readPrefs(); all[key] = value; try { localStorage.setItem(PREFS, JSON.stringify(all)); } catch { /* private mode or full */ } },
};

// Runs a write on the open character: confirms if asked, shows the message (with "Hoàn tác" when the
// server kept the before state), then hands the returned character to `done`.
export async function runAction(id, action, body, { confirmText, confirm, done } = {}) {
  if (confirmText && !await confirm(confirmText, { danger: true })) return;
  try {
    const data = await api(`roles/${id}/${action}`, body);
    done(data.role);
    toast(data.message, true, data.undo && can('undo') ? { label: 'Hoàn tác', run: () => undo(data.undo.id, done) } : null);
  } catch (e) { toast(e.message, false); }
}
export async function undo(auditId, done) {
  try {
    const data = await api(`audit/${auditId}/undo`, {});
    done?.(data.role);
    toast(data.message);
    return true;
  } catch (e) { toast(e.message, false); return false; }
}
