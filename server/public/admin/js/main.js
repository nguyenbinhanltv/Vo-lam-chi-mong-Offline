// Entry point of the admin page (/admin/): sign-in, routing, header and keyboard shortcuts.
// Routes: #/overview, #/roles[?filters], #/roles/<id>[/<tab>], #/reports[?…], #/audit[?…].
import { $ } from './dom.js';
import { api, session } from './api.js';
import { store, parseHash } from './state.js';
import { showOverview, stopOverview } from './overview.js';
import { showRoles } from './roles.js';
import { showRole } from './role.js';
import { showReports } from './reports.js';
import { showAudit } from './audit.js';
import { openPalette } from './palette.js';

function logout(message) {
  session.set('');
  stopOverview();
  $('app').classList.add('hidden'); $('login').classList.remove('hidden');
  $('login-error').textContent = message || '';
  $('token').value = ''; $('token').focus();
}
session.onUnauthorized(logout);

// Without a saved token this still succeeds when the server runs with ADMIN_LOCAL=1 (run.sh / run.bat).
async function start() {
  const hadToken = !!session.token;
  try {
    store.me = await api('me');
    store.catalog = await api('catalog');
    $('login').classList.add('hidden'); $('app').classList.remove('hidden');
    $('logout').classList.toggle('hidden', store.me.open);
    $('who').textContent = store.me.open ? 'Máy này (không cần mã)' : `${store.me.actor.name} · ${store.me.actor.label}`;
    route();
  } catch (e) { logout(hadToken ? e.message : ''); }
}

function route() {
  const { parts: [page = 'overview', id, sub], params } = parseHash();
  for (const a of document.querySelectorAll('header nav a')) {
    const on = a.dataset.view === page;
    a.classList.toggle('active', on);
    if (on) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current');
  }
  if (page !== 'overview') stopOverview();
  if (page !== 'roles' || !id) store.current = null;
  if (page === 'roles' && id) return showRole(Number(id), sub);
  if (page === 'roles') return showRoles(params);
  if (page === 'reports') return showReports(params);
  if (page === 'audit') return showAudit(params);
  return showOverview();
}
window.addEventListener('hashchange', () => { if (!$('app').classList.contains('hidden')) { route(); $('main').focus({ preventScroll: true }); } });

document.addEventListener('keydown', e => {
  if ((e.ctrlKey || e.metaKey) && !e.altKey && e.key.toLowerCase() === 'k' && !$('app').classList.contains('hidden')) {
    e.preventDefault();
    if (!$('confirm').open && !$('modal').open) openPalette();
  }
});
$('palette-open').addEventListener('click', openPalette);
$('login-form').addEventListener('submit', e => { e.preventDefault(); session.set($('token').value.trim()); start(); });
$('logout').addEventListener('click', () => logout());
start();
