import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import {
  getWelcomePageUrl,
  registerWelcomePageHandler,
} from '../entrypoints/utils/install-pages.js';

test('the install welcome page uses the extension runtime URL', () => {
  const runtime = {
    getURL: (path) => `moz-extension://test-extension/${path}`,
  };

  assert.equal(getWelcomePageUrl(runtime), 'moz-extension://test-extension/welcome.html');
});

test('the welcome page opens on install but not on update', async () => {
  let installedListener;
  const runtime = {
    getURL: (path) => `chrome-extension://test-extension/${path}`,
    onInstalled: {
      addListener: (listener) => {
        installedListener = listener;
      },
    },
  };
  const openedTabs = [];
  const tabs = {
    create: async (properties) => openedTabs.push(properties),
  };

  registerWelcomePageHandler(runtime, tabs);
  assert.equal(typeof installedListener, 'function');

  await installedListener({ reason: 'update' });
  assert.deepEqual(openedTabs, []);

  await installedListener({ reason: 'install' });
  assert.deepEqual(openedTabs, [{ url: 'chrome-extension://test-extension/welcome.html' }]);

  const background = await readFile(
    new URL('../entrypoints/background.js', import.meta.url),
    'utf8',
  );
  assert.match(
    background,
    /registerWelcomePageHandler\(extensionApi\.runtime, extensionApi\.tabs\)/,
  );
});

test('the bundled welcome page has no remotely loaded assets', async () => {
  const welcome = await readFile(new URL('../public/welcome.html', import.meta.url), 'utf8');

  assert.match(welcome, /<title>Welcome to AI Chat Exporter<\/title>/i);
  assert.match(welcome, /main\s*\{[^}]*box-sizing:\s*border-box/s);
  assert.match(welcome, /href="options\.html"/);
  assert.doesNotMatch(welcome, /<(?:script|img|iframe|source)\b[^>]*\bsrc=["']https?:\/\//i);
  assert.doesNotMatch(welcome, /<link\b[^>]*\bhref=["']https?:\/\//i);
  assert.doesNotMatch(welcome, /url\(\s*["']?https?:\/\//i);
});
