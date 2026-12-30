import test from 'node:test';
import assert from 'node:assert/strict';
import { isSafariExtension } from '../content/utils/browser-env.js';
import { withTabKeptAwake } from '../content/utils/batch-exporter.js';
import { openBrowserShortcutsPage } from '../content/utils/ui-shortcuts.js';
import { POPUP_TIPS, pickNextPopupTip } from '../content/utils/tips.js';
import wxtConfig from '../wxt.config.ts';

function mockChrome(baseUrl) {
  const openedUrls = [];
  globalThis.chrome = {
    runtime: { getURL: (path) => `${baseUrl}${path}` },
    tabs: { create: async ({ url }) => openedUrls.push(url) },
  };
  return openedUrls;
}

test('isSafariExtension only matches safari-web-extension:// URLs', () => {
  mockChrome('safari-web-extension://id/');
  assert.equal(isSafariExtension(), true);
  mockChrome('chrome-extension://id/');
  assert.equal(isSafariExtension(), false);
  delete globalThis.chrome;
  assert.equal(isSafariExtension(), false);
});

test('openBrowserShortcutsPage does not open chrome:// pages in Safari', () => {
  const safariUrls = mockChrome('safari-web-extension://id/');
  assert.equal(openBrowserShortcutsPage(), false);
  assert.deepEqual(safariUrls, []);

  const chromeUrls = mockChrome('chrome-extension://id/');
  assert.equal(openBrowserShortcutsPage(), true);
  assert.deepEqual(chromeUrls, ['chrome://extensions/shortcuts']);
  delete globalThis.chrome;
});

test('Safari skips tips about the side panel and batch files', async () => {
  mockChrome('safari-web-extension://id/');
  const store = {};
  const storage = {
    get: async () => ({ ...store }),
    set: async (items) => Object.assign(store, items),
  };
  const seen = new Set();
  for (let i = 0; i < POPUP_TIPS.length; i++) {
    seen.add((await pickNextPopupTip(storage)).tip.id);
  }
  delete globalThis.chrome;
  assert.ok(!seen.has('side-panel'));
  assert.ok(!seen.has('batch'));
  assert.equal(seen.size, POPUP_TIPS.length - 2);
});

test('withTabKeptAwake pings the tab only in Safari and only until the work is done', async () => {
  const work = () => new Promise((resolve) => setTimeout(() => resolve('done'), 600));
  const countPings = async (baseUrl) => {
    const pings = [];
    mockChrome(baseUrl);
    globalThis.chrome.tabs.sendMessage = async (tabId, message) => {
      pings.push([tabId, message.action]);
    };
    assert.equal(await withTabKeptAwake(7, work), 'done');
    const during = pings.length;
    await new Promise((resolve) => setTimeout(resolve, 300));
    assert.equal(pings.length, during);
    delete globalThis.chrome;
    return pings;
  };

  const safariPings = await countPings('safari-web-extension://id/');
  assert.ok(safariPings.length >= 1);
  assert.deepEqual(safariPings[0], [7, 'PING']);
  assert.deepEqual(await countPings('chrome-extension://id/'), []);
});

test('Safari manifest omits APIs that Safari does not support', () => {
  const manifest = wxtConfig.manifest({ browser: 'safari' });
  assert.ok(!manifest.permissions.includes('sidePanel'));
  assert.ok(!manifest.optional_permissions.includes('downloads'));
  assert.equal(manifest.side_panel, undefined);
  assert.equal(manifest.sidebar_action, undefined);
  assert.equal(manifest.commands.open_sidepanel, undefined);
  assert.ok(manifest.browser_specific_settings.safari.strict_min_version);
});

test('Chromium manifest keeps the side panel and downloads permission', () => {
  const manifest = wxtConfig.manifest({ browser: 'chrome' });
  assert.ok(manifest.permissions.includes('sidePanel'));
  assert.deepEqual(manifest.optional_permissions, ['downloads', 'clipboardWrite']);
  assert.ok(manifest.side_panel);
  assert.ok(manifest.commands.open_sidepanel);
});
