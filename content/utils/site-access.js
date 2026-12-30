import { getTransferTarget, TRANSFER_TARGETS } from '../transfer/targets.js';
import { isSafariExtension } from './browser-env.js';
import { requestPermission, hasPermission } from './permissions.js';

const allUrls = '<all_urls>';
export const allSites = { origins: [allUrls] };

// Call directly in the gesture handler. Firefox can lose user activation after an await.
export function requestBatchAccess(mode) {
  if (isSafariExtension()) return Promise.resolve(true);
  return requestPermission(mode === 'ai' ? allSites : { ...allSites, permissions: ['downloads'] });
}

export function destinationAccess(target) {
  const destination = getTransferTarget(target);
  return destination ? { origins: [new URL(destination.url).origin + '/*'] } : null;
}

export const aiSites = {
  origins: TRANSFER_TARGETS.map(({ id }) => destinationAccess(id).origins[0]),
};

export async function requestDestination(target, allDestinations = false) {
  const destination = destinationAccess(target);
  if (isSafariExtension() || !destination) return true;
  const spec = allDestinations ? aiSites : destination;
  // Shortcuts may lose activation while reading the saved target. An existing
  // grant still works even if the browser rejects a non-gesture request.
  return (await requestPermission(spec)) || hasPermission(spec);
}

// Recheck access through the browser even if the tab already has an old listener.
// The content script guards against duplicate initialization.
export async function injectContent(tabId, allFrames = false) {
  const { scripting, tabs } = globalThis.chrome;
  if (isSafariExtension()) {
    // Existing tabs can predate installation or retain an invalidated listener.
    try {
      const pong = await tabs.sendMessage(tabId, { action: 'PING' }, { frameId: 0 });
      if (pong?.ok) return;
    } catch {
      // No live listener. Recover using the same injection as other browsers.
    }
  }
  const files = ['content-scripts/content.js'];
  if (allFrames) {
    try {
      const results = await scripting.executeScript({
        target: { tabId, allFrames: true },
        files,
      });
      if (results.some((result) => result.frameId === 0 && !result.error)) return;
    } catch {
      // Chromium can reject the entire call for a single inaccessible iframe.
    }
  }
  await scripting.executeScript({ target: { tabId }, files });
}
