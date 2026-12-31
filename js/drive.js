// Google Drive backup using the hidden per-app folder (drive.appdata scope):
// the file never shows up in your normal Drive, and the app can't see anything else.
const SCOPE = 'https://www.googleapis.com/auth/drive.appdata';
const FILE_NAME = 'chit-tracker-data.json';
const API = 'https://www.googleapis.com/drive/v3/files';
const UPLOAD = 'https://www.googleapis.com/upload/drive/v3/files';

let token = null;
let tokenExpiry = 0;

function loadGis() {
  if (window.google?.accounts?.oauth2) return Promise.resolve();
  return new Promise((resolve, reject) => {
    const s = document.createElement('script');
    s.src = 'https://accounts.google.com/gsi/client';
    s.onload = resolve;
    s.onerror = () => reject(new Error('Could not load Google sign-in. Are you offline?'));
    document.head.append(s);
  });
}

/** A Web client ID looks like 1234567890-abcdef123.apps.googleusercontent.com (not a secret, not a project ID). */
export const looksLikeClientId = (id) => /^\d+-[a-z0-9]+\.apps\.googleusercontent\.com$/i.test(id);

async function getToken(clientId) {
  if (!clientId) throw new Error('Add your Google Client ID in Settings first.');
  if (!looksLikeClientId(clientId)) {
    throw new Error('That is not a Google Client ID. It must look like 1234567890-abc123.apps.googleusercontent.com (no spaces, nothing extra).');
  }
  if (token && Date.now() < tokenExpiry) return token;
  await loadGis();
  return new Promise((resolve, reject) => {
    const client = google.accounts.oauth2.initTokenClient({
      client_id: clientId,
      scope: SCOPE,
      callback: (r) => {
        if (r.error) return reject(new Error(r.error_description || r.error));
        token = r.access_token;
        tokenExpiry = Date.now() + (r.expires_in - 60) * 1000;
        resolve(token);
      },
      error_callback: (e) => reject(new Error(e.message || e.type || 'Google sign-in was cancelled.')),
    });
    client.requestAccessToken();
  });
}

async function call(url, tok, options = {}) {
  const res = await fetch(url, { ...options, headers: { Authorization: `Bearer ${tok}`, ...options.headers } });
  if (!res.ok) throw new Error(`Drive error ${res.status}: ${(await res.text()).slice(0, 200)}`);
  return res;
}

async function findFile(tok) {
  const q = encodeURIComponent(`name='${FILE_NAME}'`);
  const res = await call(`${API}?spaces=appDataFolder&q=${q}&fields=files(id,modifiedTime)`, tok);
  return (await res.json()).files[0] ?? null;
}

/** Upload the doc, creating the file the first time. */
export async function backupToDrive(clientId, doc) {
  const tok = await getToken(clientId);
  const existing = await findFile(tok);
  const body = JSON.stringify(doc);
  if (existing) {
    await call(`${UPLOAD}/${existing.id}?uploadType=media`, tok, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body,
    });
    return;
  }
  const boundary = 'chit' + Date.now();
  const meta = JSON.stringify({ name: FILE_NAME, parents: ['appDataFolder'] });
  const multipart =
    `--${boundary}\r\nContent-Type: application/json\r\n\r\n${meta}\r\n` +
    `--${boundary}\r\nContent-Type: application/json\r\n\r\n${body}\r\n--${boundary}--`;
  await call(`${UPLOAD}?uploadType=multipart`, tok, {
    method: 'POST',
    headers: { 'Content-Type': `multipart/related; boundary=${boundary}` },
    body: multipart,
  });
}

/** Download the doc, or null if nothing has been backed up yet. */
export async function restoreFromDrive(clientId) {
  const tok = await getToken(clientId);
  const file = await findFile(tok);
  if (!file) return null;
  return (await call(`${API}/${file.id}?alt=media`, tok)).json();
}
