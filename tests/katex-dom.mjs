import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';
import { runInNewContext } from 'node:vm';
import { test } from 'node:test';
import { webcrypto } from 'node:crypto';
const require = createRequire(resolve('package.json'));
const { parseHTML } = require('linkedom');
const { build } = await import(pathToFileURL(require.resolve('vite')));
const old = process.env.BASELINE === '1';
const fixture = (mode) => {
  const {
    document,
    HTMLElement,
    Element,
    Node,
    CustomEvent,
    Event,
    MutationObserver,
    DOMParser,
    DocumentFragment,
    Text,
    SVGElement,
  } = parseHTML(
    (mode === 'BackCompat' ? '' : '<!doctype html>') +
      '<html><head><title>Test</title></head><body><p>ACE</p></body></html>',
  );
  Object.defineProperty(document, 'compatMode', { value: mode });
  const logs = [];
  const listeners = [];
  const noop = () => {};
  const runtime = {
    id: 'ace',
    getManifest: () => ({ version: '1.31.0' }),
    getURL: (path) => 'chrome-extension://ace/' + path,
    onMessage: { addListener: (fn) => listeners.push(fn), removeListener: noop },
    sendMessage: async () => {},
  };
  const context = {
    document,
    HTMLElement,
    Element,
    Node,
    CustomEvent,
    Event,
    MutationObserver,
    DOMParser,
    DocumentFragment,
    Text,
    SVGElement,
    URL,
    URLSearchParams,
    crypto: webcrypto,
    chrome: { runtime },
    browser: { runtime },
    location: new URL('https://ace.test/'),
    navigator: { userAgent: 'test' },
    setTimeout,
    clearTimeout,
    setInterval,
    clearInterval,
    AbortController,
    TextEncoder,
    TextDecoder,
    Blob,
    atob,
    btoa,
    performance,
    console: {
      warn: (...args) => logs.push(args.join(' ')),
      error: (...args) => logs.push(args.join(' ')),
      log: noop,
      debug: noop,
      info: noop,
    },
    postMessage: noop,
    addEventListener: noop,
    removeEventListener: noop,
    dispatchEvent: noop,
  };
  context.self = context.top = context.window = context;
  return { context, logs, listeners };
};
const output = await build({
  configFile: false,
  logLevel: 'silent',
  build: {
    write: false,
    lib: { entry: resolve('content/formatters/image.js'), name: 'AceFormat', formats: ['iife'] },
  },
});
const code = (Array.isArray(output) ? output[0] : output).output.find(
  (x) => x.type === 'chunk' && x.isEntry,
).code;
for (const mode of ['BackCompat', 'CSS1Compat']) {
  const quirks = mode === 'BackCompat';
  for (const target of ['chrome-mv3', 'firefox-mv3']) {
    test(target + ' / ' + mode + ' / content script', async () => {
      const { context, logs, listeners } = fixture(mode);
      await runInNewContext(
        readFileSync('.output/' + target + '/content-scripts/content.js', 'utf8'),
        context,
      );
      const count = logs.filter((line) => /KaTeX.*quirks mode/i.test(line)).length;
      console.log(target, mode, 'KaTeX warnings:', count, 'message listeners:', listeners.length);
      assert.ok(listeners.length > 0);
      assert.equal(count > 0, old && quirks);
    });
  }
  test('ImageFormatter / ' + mode, async () => {
    const { context, logs } = fixture(mode);
    runInNewContext(code, context);
    const container = context.document.createElement('div');
    container.innerHTML =
      '<span class="math-inline">$x^2$</span><span class="math-block">$$y^2$$</span>';
    context.document.body.appendChild(container);
    await new context.AceFormat.ImageFormatter().prepareContainer(container);
    const count = container.querySelectorAll('.katex').length;
    console.log(mode, 'formulas:', count, 'messages:', logs);
    assert.equal(
      logs.some((line) => /KaTeX.*quirks mode/i.test(line)),
      old && quirks,
    );
    if (!quirks) assert.equal(count, 2);
    else if (!old) assert.equal(container.textContent, '$x^2$$$y^2$$');
  });
}
