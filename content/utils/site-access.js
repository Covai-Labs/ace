import { isSafariExtension } from './browser-env.js';
import { requestPermission, hasPermission } from './permissions.js';

export const PLATFORM_URLS = {
  chatgpt: 'https://chatgpt.com/',
  claude: 'https://claude.ai/new',
  gemini: 'https://gemini.google.com/app',
  deepseek: 'https://chat.deepseek.com/',
  perplexity: 'https://www.perplexity.ai/',
  qwen: 'https://chat.qwen.ai/',
  mistral: 'https://chat.mistral.ai/',
  lumo: 'https://lumo.proton.me/',
  copilot: 'https://copilot.com/',
  meta: 'https://www.meta.ai/',
  z_ai: 'https://chat.z.ai/',
  grok: 'https://grok.com/',
  dola: 'https://www.dola.com/',
};

export const allSites = { origins: ['<all_urls>'] };

// Call directly in the gesture handler. Firefox can lose user activation after an await.
export function requestBatchAccess(mode) {
  if (isSafariExtension()) return Promise.resolve(true);
  return requestPermission(mode === 'ai' ? allSites : { ...allSites, permissions: ['downloads'] });
}

export function destinationAccess(target) {
  return { origins: [new URL(PLATFORM_URLS[target]).origin + '/*'] };
}

export async function requestDestination(target) {
  if (isSafariExtension() || !Object.hasOwn(PLATFORM_URLS, target)) return Promise.resolve(true);
  const spec = destinationAccess(target);
  // Shortcuts may lose activation while reading the saved target. An existing
  // grant still works even if the browser rejects a non-gesture request.
  return (await requestPermission(spec)) || hasPermission(spec);
}

// Recheck access through the browser even if the tab already has an old listener.
// The content script guards against duplicate initialization.
export async function injectContent(tabId, allFrames = false) {
  if (isSafariExtension()) return;
  const files = ['content-scripts/content.js'];
  if (allFrames) {
    try {
      const results = await chrome.scripting.executeScript({
        target: { tabId, allFrames: true },
        files,
      });
      if (results.some((result) => result.frameId === 0 && !result.error)) return;
    } catch {
      // Chromium can reject the entire call for a single inaccessible iframe.
    }
  }
  await chrome.scripting.executeScript({ target: { tabId }, files });
}
