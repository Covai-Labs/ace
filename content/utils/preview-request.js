// Hand each preview its own payload. Only the request ID and format enter the URL.
export async function openPreviewRequest(tab, data) {
  const id = crypto.randomUUID();
  const key = 'previewRequest:' + id;
  const url = new URL(tab.url);
  url.searchParams.set('request', id);
  const storage = chrome.storage.session ?? chrome.storage.local;
  await storage.set({ [key]: data });
  try {
    await chrome.tabs.create({ ...tab, url: url.href });
  } catch (error) {
    await storage.remove(key);
    throw error;
  }
}

export async function readPreviewRequest(id) {
  const key = 'previewRequest:' + id;
  const storage = chrome.storage.session ?? chrome.storage.local;
  const data = (await storage.get(key))[key];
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
