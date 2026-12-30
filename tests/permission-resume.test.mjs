import assert from 'node:assert/strict';
import test from 'node:test';
import { parseHTML } from 'linkedom';
import { aiSites, requestDestination } from '../content/utils/site-access.js';
import { TRANSFER_TARGETS } from '../content/transfer/targets.js';

const source = { id: 7, windowId: 2, url: 'https://example.org/a' };
const popup = 'chrome-extension://ace/popup.html';
const transfer = {
  action: 'TRANSFER_FROM_TAB',
  targetPlatform: 'claude',
  promptInWorker: true,
  source: { ...source, frameId: 4 },
  options: { includeImages: false },
};
const batch = { action: 'BATCH_EXPORT_TABS', windowId: 2, mode: 'combined', promptInWorker: true };
async function startWorker(t) {
  const permission = Promise.withResolvers();
  const requests = [],
    transfers = [],
    downloads = [],
    reads = [];
  let listener;
  const tabs = [{ ...source }];
  globalThis.defineBackground = (fn) => fn;
  globalThis.chrome = {
    runtime: {
      getURL: (path) => 'chrome-extension://ace/' + path,
      onMessage: {
        addListener: (fn) => {
          listener = fn;
        },
      },
      sendMessage: async () => {},
    },
    permissions: {
      request: (spec) => {
        requests.push(spec);
        return permission.promise;
      },
      contains: () => permission.promise,
    },
    storage: {
      sync: { get: async () => ({ transferAutoSend: false }), set: async () => {} },
      local: { get: async () => ({}), set: async (data) => transfers.push(data) },
    },
    scripting: { executeScript: async () => [{ frameId: 0 }] },
    downloads: {
      download: async (data) => {
        downloads.push(data);
        return 11;
      },
    },
    tabs: {
      get: async (id) => tabs.find((tab) => tab.id === id),
      query: async ({ windowId }) =>
        tabs.filter((tab) => tab.windowId === windowId).map((tab) => ({ ...tab })),
      sendMessage: async (id, msg, opts, reply) => {
        reads.push([id, msg.action, opts.frameId]);
        if (reply) reply({ success: true, content: 'test' });
        else return { success: true, payload: 'fixture' };
      },
      create: async ({ url }) => {
        assert.equal(url, 'https://claude.ai/new');
        return { id: 42 };
      },
    },
  };
  t.after(() => {
    delete globalThis.chrome;
    delete globalThis.defineBackground;
  });
  const bg = await import('../entrypoints/background.js');
  bg.default();
  function click(message, url = popup) {
    const result = Promise.withResolvers();
    if (!listener(message, { url }, result.resolve)) return null;
    return result.promise;
  }
  return { click, permission, requests, transfers, downloads, reads, tabs };
}

test('worker completes one transfer after grant without another popup message', async (t) => {
  const w = await startWorker(t);
  const done = w.click(transfer);
  assert.deepEqual(w.requests, [{ origins: ['https://claude.ai/*'] }]);
  assert.deepEqual(w.reads, []);
  w.permission.resolve(true);
  assert.ok((await done).success);
  assert.deepEqual(w.reads, [[7, 'GET_CONTINUATION_PAYLOAD', 4]]);
  assert.equal(w.transfers.length, 1);
  assert.equal(w.transfers[0].xfer_42.autoSend, false);
});
test('batch combines permissions and only reads unchanged tabs from the original window', async (t) => {
  const w = await startWorker(t);
  w.tabs.push({ ...source, id: 8 });
  const done = w.click(batch);
  assert.deepEqual(w.requests, [{ origins: ['<all_urls>'], permissions: ['downloads'] }]);
  w.tabs[1].url = 'https://another.example/';
  w.tabs.push({ ...source, id: 9 });
  w.permission.resolve(true);
  assert.ok((await done).success);
  assert.deepEqual(w.reads, [[7, 'COPY_CHAT', 0]]);
  assert.equal(w.downloads.length, 1);
});
test('reject non-popup messages and never resume denied actions', async (t) => {
  const w = await startWorker(t);
  assert.equal(w.click(transfer, source.url), null);
  assert.equal(w.click(batch, source.url), null);
  assert.equal(w.requests.length, 0);
  const actions = [w.click(transfer), w.click(batch)];
  w.permission.resolve(false);
  for (const action of actions) assert.equal((await action).success, false);
  assert.deepEqual([...w.transfers, ...w.downloads, ...w.reads], []);
});
test('navigation during consent cancels a transfer', async (t) => {
  const w = await startWorker(t);
  const done = w.click(transfer);
  w.tabs[0].url = 'https://example.org/b';
  w.permission.resolve(true);
  assert.equal((await done).success, false);
  assert.deepEqual(w.reads, []);
});
test('group consent covers the registered AI sites only, and excludes note apps', async (t) => {
  const w = await startWorker(t);
  assert.equal(await requestDestination('obsidian', true), true);
  const done = w.click({ ...transfer, allDestinations: true });
  assert.deepEqual(w.requests, [aiSites]);
  assert.deepEqual(
    aiSites.origins,
    TRANSFER_TARGETS.map((target) => new URL(target.url).origin + '/*'),
  );
  w.permission.resolve(true);
  assert.ok((await done).success);
});

test('header refresh signals just the export frame without reloading either frame', async (t) => {
  const { window, document } = parseHTML(
    '<html><body><button id="sp-refresh-btn"></button><div id="sp-status"></div><iframe id="sp-export-iframe"></iframe><iframe id="sp-settings-iframe"></iframe></body></html>',
  );
  Object.assign(globalThis, { window, document, location: { origin: 'chrome-extension://ace' } });
  t.after(() => {
    delete globalThis.window;
    delete globalThis.document;
    delete globalThis.location;
  });
  const messages = [];
  const frame = { postMessage: (...args) => messages.push(args) };
  Object.defineProperty(document.getElementById('sp-export-iframe'), 'contentWindow', {
    value: frame,
  });
  let start;
  const listen = document.addEventListener.bind(document);
  document.addEventListener = (event, handler) => {
    if (event === 'DOMContentLoaded') start = handler;
    else listen(event, handler);
  };
  await import('../entrypoints/sidepanel/sidepanel.js');
  await start();
  document.getElementById('sp-refresh-btn').click();
  assert.deepEqual(messages, [[{ action: 'REFRESH_PANEL' }, location.origin]]);
});

test('AI batch resumes to the requested chat without downloads permission', async (t) => {
  const w = await startWorker(t);
  const done = w.click({ ...batch, mode: 'ai', targetAi: 'claude' });
  assert.deepEqual(w.requests, [{ origins: ['<all_urls>'] }]);
  w.permission.resolve(true);
  assert.ok((await done).success);
  assert.equal(w.downloads.length, 0);
  assert.equal(w.transfers.length, 1);
  assert.equal(w.transfers[0].xfer_42.targetPlatform, 'claude');
});

test('non-worker batch honors pre-prompt sourceUrls snapshot', async (t) => {
  const w = await startWorker(t);
  // Simulate a tab opened during the popup permission prompt before the worker runs.
  w.tabs.push({ ...source, id: 9, url: 'https://opened-during-prompt.example/' });
  const done = w.click({
    ...batch,
    promptInWorker: false,
    sourceUrls: [[source.id, source.url]],
  });
  w.permission.resolve(true);
  assert.deepEqual(w.requests, []);
  assert.ok((await done).success);
  assert.deepEqual(w.reads, [[source.id, 'COPY_CHAT', 0]]);
});
