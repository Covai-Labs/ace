import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { getWelcomePageUrl } from '../entrypoints/utils/install-pages.js';

test('the install welcome page uses the extension runtime URL', () => {
  const runtime = {
    getURL: (path) => `moz-extension://test-extension/${path}`,
  };

  assert.equal(getWelcomePageUrl(runtime), 'moz-extension://test-extension/welcome.html');
});

test('the welcome page is wired into the install handler', async () => {
  const background = await readFile(
    new URL('../entrypoints/background.js', import.meta.url),
    'utf8',
  );

  assert.match(background, /getWelcomePageUrl\(chrome\.runtime\)/);
  assert.doesNotMatch(background, /https:\/\/ace\.covai\.org\/welcome\.html/);
});

test('the bundled welcome page has no remotely loaded assets', async () => {
  const welcome = await readFile(new URL('../public/welcome.html', import.meta.url), 'utf8');

  assert.match(welcome, /<title>Welcome to AI Chat Exporter<\/title>/i);
  assert.match(welcome, /href="options\.html"/);
  assert.doesNotMatch(welcome, /<(?:script|img|iframe|source)\b[^>]*\bsrc=["']https?:\/\//i);
  assert.doesNotMatch(welcome, /<link\b[^>]*\bhref=["']https?:\/\//i);
  assert.doesNotMatch(welcome, /url\(\s*["']?https?:\/\//i);
});
