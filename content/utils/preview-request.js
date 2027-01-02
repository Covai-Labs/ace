const PREVIEW_REQUEST_TTL_MS = 24 * 60 * 60 * 1000;
const REQUEST_PREFIX = 'previewRequest:';
const EXPIRY_PREFIX = 'previewRequestExpiry:';

function expiryKey(key) {
  return EXPIRY_PREFIX + key.slice(REQUEST_PREFIX.length);
}

async function removeStaleLocalRequests(storage) {
  try {
    // Prefer key enumeration; older browsers require a full storage read.
    const snapshot = typeof storage.getKeys === 'function' ? null : await storage.get(null);
    const keys = new Set(snapshot ? Object.keys(snapshot) : await storage.getKeys());
    const requests = [...keys].filter((key) => key.startsWith(REQUEST_PREFIX));
    const expiryKeys = [...keys].filter((key) => key.startsWith(EXPIRY_PREFIX));
    const legacy = requests.filter((key) => !keys.has(expiryKey(key)));
    const lookups = [...expiryKeys, ...legacy];
    const records = new Map(
      Object.entries(snapshot ?? (lookups.length ? await storage.get(lookups) : {})),
    );
    const now = Date.now();
    const expired = expiryKeys.filter(
      (key) => !keys.has(REQUEST_PREFIX + key.slice(EXPIRY_PREFIX.length)),
    );
    const migration = [];
    for (const key of requests) {
      const marker = expiryKey(key);
      const savedExpiry = records.get(marker);
      const created = records.get(key)?.previewRequestCreatedAt;
      const createdAt = Number.isFinite(created) ? created : now;
      const deadline = Number.isFinite(savedExpiry)
        ? savedExpiry
        : createdAt + PREVIEW_REQUEST_TTL_MS;
      if (deadline <= now) {
        expired.push(key, marker);
      } else if (!Number.isFinite(savedExpiry)) {
        // Give legacy requests without a timestamp one TTL from first observation.
        // Do not rewrite their payload: a preview may consume it concurrently.
        migration.push([marker, deadline]);
      }
    }
    if (migration.length) await storage.set(Object.fromEntries(migration));
    if (expired.length) await storage.remove(expired);
  } catch (error) {
    console.warn('[Preview] Could not clean up stale requests:', error);
  }
}

// Hand each preview its own payload. Only the request ID and format enter the URL.
export async function openPreviewRequest(tab, data) {
  const id = crypto.randomUUID();
  const key = REQUEST_PREFIX + id;
  const url = new URL(tab.url);
  url.searchParams.set('request', id);
  const { session, local } = globalThis.chrome.storage;
  const storage = session ?? local;
  if (!session) await removeStaleLocalRequests(local);
  const keys = session ? [key] : [key, expiryKey(key)];
  await storage.set(
    session
      ? { [key]: data }
      : Object.fromEntries([
          [key, data],
          [expiryKey(key), Date.now() + PREVIEW_REQUEST_TTL_MS],
        ]),
  );
  try {
    await globalThis.chrome.tabs.create({ ...tab, url: url.href });
  } catch (error) {
    try {
      await storage.remove(keys);
    } catch (cleanupError) {
      console.warn('[Preview] Could not remove the failed request:', cleanupError);
    }
    throw error;
  }
}

export async function readPreviewRequest(id) {
  const key = REQUEST_PREFIX + id;
  const { session, local } = globalThis.chrome.storage;
  const storage = session ?? local;
  try {
    const previous = window.sessionStorage.getItem(key);
    if (previous) return JSON.parse(previous);
  } catch (error) {
    console.warn('[Preview] Could not read the tab reload cache:', error);
  }

  const entry = Object.entries(await storage.get(key)).find(([name]) => name === key);
  const data = entry?.[1];
  if (!data) throw new Error('Preview unavailable. Please open it again.');

  const reloadData = { ...data, autoPrint: false, autoDownloadPng: false };
  try {
    window.sessionStorage.setItem(key, JSON.stringify(reloadData));
  } catch (error) {
    // Retain the request in extension storage if the tab cache exceeds its quota.
    // Clear auto-actions before the first view can dispatch them.
    console.warn('[Preview] Could not cache the reload payload:', error);
    await storage.set({ [key]: reloadData });
    return data;
  }

  const keys = session ? [key] : [key, expiryKey(key)];
  try {
    await storage.remove(keys);
  } catch (error) {
    // The tab already has its reload copy; prevent stale auto-actions on retry.
    console.warn('[Preview] Could not remove the preview request:', error);
    await storage.set({ [key]: reloadData });
  }
  return data;
}
