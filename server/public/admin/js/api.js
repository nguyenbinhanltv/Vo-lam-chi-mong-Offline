// The admin API client. Every request carries X-VLCM-Admin (CSRF guard) and, when one is saved, the token
// in X-VLCM-Admin-Token, leaving Authorization free for a proxy's basic auth.
const KEY = 'vlcm-admin-token';
let token = sessionStorage.getItem(KEY) || '';
let onUnauthorized = () => {};

export const session = {
  get token() { return token; },
  set(value) { token = value; if (value) sessionStorage.setItem(KEY, value); else sessionStorage.removeItem(KEY); },
  onUnauthorized(fn) { onUnauthorized = fn; },
};

const headers = body => ({ 'X-VLCM-Admin': '1', ...(token ? { 'X-VLCM-Admin-Token': token } : {}), ...(body ? { 'Content-Type': 'application/json' } : {}) });

export async function api(path, body) {
  const res = await fetch('/admin-api/' + path, { method: body ? 'POST' : 'GET', headers: headers(body), body: body ? JSON.stringify(body) : undefined });
  let data;
  try { data = await res.json(); } catch { data = { ok: false, error: `Lỗi máy chủ (${res.status}).` }; }
  if (res.status === 401) { onUnauthorized(data.error); throw Error(data.error); }
  if (!data.ok) throw Error(data.error || `Lỗi (${res.status}).`);
  return data;
}

// Fetches a file from the API (the headers rule out a plain link) and hands it to the browser as a download.
export async function download(path) {
  const res = await fetch('/admin-api/' + path, { headers: headers() });
  if (!res.ok) {
    let error = `Lỗi (${res.status}).`;
    try { error = (await res.json()).error || error; } catch { /* not JSON */ }
    if (res.status === 401) onUnauthorized(error);
    throw Error(error);
  }
  const name = /filename="([^"]+)"/.exec(res.headers.get('Content-Disposition') || '')?.[1] || 'xuat-du-lieu';
  const url = URL.createObjectURL(await res.blob());
  const a = Object.assign(document.createElement('a'), { href: url, download: name });
  document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
  return name;
}
