import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';
import {
  requestDestination,
  requestBatchAccess,
  injectContent,
  allSites,
} from '../content/utils/site-access.js';
import { hasPermission, removePermission } from '../content/utils/permissions.js';

for (const target of ['chrome', 'edge', 'firefox', 'safari']) {
  const path = `.output/${target}-mv3/manifest.json`;
  test(`${target} packaged host and script access`, { skip: !fs.existsSync(path) }, () => {
    const manifest = JSON.parse(fs.readFileSync(path, 'utf8'));
    if (target === 'safari') {
      assert.deepEqual(manifest.host_permissions, ['<all_urls>']);
      assert.ok(manifest.content_scripts.some((s) => s.matches.includes('<all_urls>')));
      return;
    }
    assert.deepEqual(manifest.host_permissions ?? [], []);
    assert.deepEqual(manifest.content_scripts ?? [], []);
    assert.deepEqual(manifest.optional_host_permissions, ['<all_urls>']);
    assert.ok(manifest.permissions.includes('activeTab'));
    assert.ok(manifest.permissions.includes('scripting'));
    assert.ok(fs.existsSync(`.output/${target}-mv3/content-scripts/content.js`));
  });
}

function mockChrome(t, api) {
  const previous = globalThis.chrome;
  globalThis.chrome = api;
  t.after(() => {
    globalThis.chrome = previous;
  });
}

test('batch requests are synchronous with the gesture and combine downloads only for files', async (t) => {
  const calls = [];
  mockChrome(t, {
    permissions: {
      request: async (spec) => {
        calls.push(spec);
        return false;
      },
    },
  });
  for (const mode of ['zip', 'combined', 'ai']) {
    const result = requestBatchAccess(mode);
    assert.deepEqual(
      calls.pop(),
      mode === 'ai'
        ? { origins: ['<all_urls>'] }
        : { origins: ['<all_urls>'], permissions: ['downloads'] },
    );
    assert.equal(await result, false);
  }
});

test('transfers request only the destination and note apps need no site grant', async (t) => {
  const calls = [];
  mockChrome(t, {
    permissions: {
      request: async (spec) => {
        calls.push(spec);
        return true;
      },
    },
  });
  assert.equal(await requestDestination('obsidian'), true);
  assert.equal(await requestDestination('claude'), true);
  assert.deepEqual(calls, [{ origins: ['https://claude.ai/*'] }]);
});

test('settings query and revoke the same host permission', async (t) => {
  let granted = true;
  mockChrome(t, {
    permissions: {
      contains: async (spec) => {
        assert.deepEqual(spec, { origins: ['<all_urls>'] });
        return granted;
      },
      remove: async (spec) => {
        assert.deepEqual(spec, { origins: ['<all_urls>'] });
        granted = false;
        return true;
      },
    },
  });
  assert.ok(await hasPermission(allSites));
  assert.ok(await removePermission(allSites));
  assert.equal(await hasPermission(allSites), false);
});

test('a blocked iframe still permits top-frame extraction but denied top frames fail', async (t) => {
  const targets = [];
  mockChrome(t, {
    scripting: {
      executeScript: async ({ target }) => {
        targets.push(target);
        if (target.allFrames || target.tabId === 2) throw Error('access denied');
        return [{ frameId: 0 }];
      },
    },
  });
  await injectContent(1, true);
  assert.deepEqual(targets, [{ tabId: 1, allFrames: true }, { tabId: 1 }]);
  await assert.rejects(injectContent(2, true), /access denied/);
});

test('batch injects into eligible background pages before reading, skipping denied tabs', async (t) => {
  const { extractAllTabsData } = await import('../content/utils/batch-exporter.js');
  const injected = [],
    read = [];
  mockChrome(t, {
    scripting: {
      executeScript: async ({ target }) => {
        injected.push(target.tabId);
        if (target.tabId === 2) throw Error('denied');
      },
    },
    tabs: {
      query: async () => [
        { id: 1, url: 'https://example.org/page' },
        { id: 2, url: 'https://blocked.example/' },
        { id: 3, url: 'chrome://extensions/' },
        { id: 4, url: 'https://chatgpt.com/c/test' },
      ],
      sendMessage: (id, message, options, reply) => {
        assert.ok(injected.includes(id));
        read.push(id);
        reply({ success: true, content: 'text ' + id });
      },
    },
  });
  const { results } = await extractAllTabsData({ articleEngine: 'auto', parserMode: 'auto' });
  assert.deepEqual(injected, [1, 2, 4]);
  assert.deepEqual(read, [1, 4]);
  assert.deepEqual(
    results.map((item) => item.content),
    ['text 1', 'text 4'],
  );
});

test('transfer injection waits for completion and targets the matching tab and origin', async (t) => {
  const previous = globalThis.defineBackground;
  globalThis.defineBackground = (fn) => fn;
  t.after(() => {
    globalThis.defineBackground = previous;
  });
  let updated;
  const calls = [];
  const record = { timestamp: Date.now(), url: 'https://claude.ai/new' };
  mockChrome(t, {
    storage: { local: { get: async () => ({ xfer_1: record, xfer_2: record, xfer_3: record }) } },
    tabs: {
      onUpdated: {
        addListener: (fn) => {
          updated = fn;
        },
      },
      get: async (id) => ({
        status: id === 3 ? 'loading' : 'complete',
        url: id === 2 ? 'https://example.org/' : record.url,
      }),
      sendMessage: async (id, msg) => {
        calls.push([id, msg]);
      },
    },
    scripting: {
      executeScript: async ({ target }) => {
        calls.push(target.tabId);
      },
    },
  });
  const bg = await import('../entrypoints/background.js');
  bg.default();
  for (const id of [1, 2, 3, 4]) updated(id, { status: 'complete' });
  await new Promise((resolve) => setImmediate(resolve));
  assert.deepEqual(calls, [1, [1, { action: 'TRY_TRANSFER_INJECT', key: 'xfer_1' }]]);
});
