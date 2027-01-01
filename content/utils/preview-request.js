const PREVIEW_REQUEST_TTL_MS = 24 * 60 * 60 * 1000;

async function removeStaleLocalRequests(storage) {
  const cutoff = Date.now() - PREVIEW_REQUEST_TTL_MS;
  try {
    const expired = Object.entries(await storage.get(null))
      .filter(
        ([key, data]) =>
          key.startsWith('previewRequest:') &&
          typeof data?.previewRequestCreatedAt === 'number' &&
          data.previewRequestCreatedAt <= cutoff,
      )
      .map(([key]) => key);
    if (expired.length) await storage.remove(expired);
  } catch {
    // Cleanup must not prevent a new preview.
  }
}

// Hand each preview its own payload. Only the request ID and format enter the URL.
export async function openPreviewRequest(tab, data) {
  const id = crypto.randomUUID();
  const key = 'previewRequest:' + id;
  const url = new URL(tab.url);
  url.searchParams.set('request', id);
  const { session, local } = globalThis.chrome.storage;
  const storage = session ?? local;
  if (!session) await removeStaleLocalRequests(local);
  await storage.set({
    [key]: session ? data : { ...data, previewRequestCreatedAt: Date.now() },
  });
  try {
    await globalThis.chrome.tabs.create({ ...tab, url: url.href });
  } catch (error) {
    await storage.remove(key);
    throw error;
  }
}

export async function readPreviewRequest(id) {
  const key = 'previewRequest:' + id;
  const storage = globalThis.chrome.storage.session ?? globalThis.chrome.storage.local;
  const entry = Object.entries(await storage.get(key)).find(([name]) => name === key);
  const data = entry?.[1];
  if (!data) {
    const previous = window.sessionStorage.getItem(key);
    if (!previous) throw new Error('Preview unavailable. Please open it again.');
    return JSON.parse(previous);
  }

  // Keep reloads local to this tab, without a second print or PNG download.
  try {
    window.sessionStorage.setItem(
      key,
      JSON.stringify({ ...data, autoPrint: false, autoDownloadPng: false }),
    );
  } catch {
    // Large conversations can exceed the per-tab quota. The first view still works.
  }
  await storage.remove(key);
  return data;
}
