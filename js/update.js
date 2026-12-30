import { APP_VERSION } from './version.js';

/** Throw away the service worker and cached files, then reload. Your saved chits are NOT touched. */
export async function hardRefresh() {
  const registrations = await navigator.serviceWorker?.getRegistrations?.() ?? [];
  await Promise.all(registrations.map((r) => r.unregister()));
  await Promise.all((await caches.keys()).map((k) => caches.delete(k)));
  location.reload();
}

async function latestVersion() {
  const res = await fetch(`js/version.js?check=${Date.now()}`, { cache: 'no-store' });
  return (await res.text()).match(/APP_VERSION = '([^']+)'/)?.[1];
}

/** Calls onStale() when the server has a newer version than the code running right now. */
export function watchForUpdates(onStale) {
  const check = async () => {
    try {
      const latest = await latestVersion();
      if (latest && latest !== APP_VERSION) onStale();
    } catch { /* offline: nothing to compare with */ }
  };
  check();
  document.addEventListener('visibilitychange', () => { if (!document.hidden) check(); });
}
