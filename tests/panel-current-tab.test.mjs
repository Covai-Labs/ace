import fs from 'node:fs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { parseHTML } from 'linkedom';

test('embedded popup force-parses the current tab and hands off clicks synchronously', async (t) => {
  const { window, document } = parseHTML(fs.readFileSync('entrypoints/popup/index.html', 'utf8'));
  const origin = 'chrome-extension://ace';
  const parent = { postMessage() {} };
  const originalEvent = globalThis.Event;
  const oldFetch = globalThis.fetch;
  Object.assign(globalThis, {
    window,
    document,
    location: { origin },
    Event: window.Event,
    fetch: async () => ({ ok: false }),
  });
  t.after(() => {
    delete globalThis.chrome;
    delete globalThis.window;
    delete globalThis.document;
    delete globalThis.location;
    globalThis.Event = originalEvent;
    globalThis.fetch = oldFetch;
  });
  window.parent = parent;
  for (const select of document.querySelectorAll('select'))
    Object.defineProperty(select, 'value', { value: select.options[0]?.value, writable: true });
  let start,
    refresh,
    active = 7;
  const listen = document.addEventListener.bind(document);
  document.addEventListener = (event, fn) =>
    event === 'DOMContentLoaded' ? (start = fn) : listen(event, fn);
  const watch = window.addEventListener.bind(window);
  window.addEventListener = (event, fn) =>
    event === 'message' ? (refresh = fn) : watch(event, fn);
  const calls = [],
    sent = [];
  const listeners = new Set();
  const store = { get: async () => ({}), set: async () => {} };
  globalThis.chrome = {
    runtime: {
      getURL: (path) => origin + '/' + path,
      onMessage: {
        addListener: (fn) => listeners.add(fn),
        removeListener: (fn) => listeners.delete(fn),
      },
      sendMessage: async (msg) => {
        sent.push(msg);
        return { success: true };
      },
    },
    storage: { sync: store, local: store },
    scripting: { executeScript: async () => [{ frameId: 0 }] },
    tabs: {
      query: async () => [{ id: active, url: 'https://example.org/' + active, windowId: 3 }],
      sendMessage: async (id, msg) => {
        if (msg.action !== 'DISCOVER_FRAMES') return;
        calls.push([id, msg.force]);
        for (const fn of listeners)
          fn(
            {
              action: 'FRAME_REPORT',
              queryId: msg.queryId,
              data: { available: true, platform: 'ChatGPT', title: 'Page ' + id, count: 2 },
            },
            { frameId: 0, documentId: 'doc' + id },
          );
      },
    },
  };
  await import('../entrypoints/popup/popup.js');
  await start();
  active = 8;
  await refresh({ source: parent, origin, data: { action: 'REFRESH_PANEL' } });
  assert.deepEqual(calls, [
    [7, false],
    [8, true],
  ]);
  assert.equal(document.getElementById('chat-title').textContent, 'Page 8');
  document.getElementById('allow-ai-sites').checked = true;
  document.getElementById('transfer-btn').click();
  document.getElementById('batch-export-btn').click();
  assert.deepEqual(
    sent.map((m) => m.action),
    ['TRANSFER_FROM_TAB', 'BATCH_EXPORT_TABS'],
  );
  assert.equal(sent[0].source.documentId, 'doc8');
  assert.ok(sent[0].allDestinations && sent.every((m) => m.promptInWorker));
  assert.equal(sent[1].windowId, 3);
});
