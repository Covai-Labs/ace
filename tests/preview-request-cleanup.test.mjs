import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { test } from 'node:test';

const source = readFileSync('content/utils/preview-request.js', 'utf8').replaceAll(
  'export async function',
  'async function',
);
const now = 2_000_000_000_000;
const ttl = 24 * 60 * 60 * 1000;
const key = 'previewRequest:new-id';
const expiry = 'previewRequestExpiry:new-id';
const oldKey = 'previewRequest:expired';
const freshKey = 'previewRequest:fresh';
const legacyKey = 'previewRequest:legacy';
const legacyExpiry = 'previewRequestExpiry:legacy';
const settingsKey = 'settings';
const tab = { url: 'https://extension.example/preview.html?format=pdf', active: true };
const payload = { previewContent: 'Chat A', autoPrint: true, autoDownloadPng: true };

function fixture({
  session = false,
  modern = true,
  failScan = false,
  failOpen = false,
  failCache = false,
  failRemove = false,
} = {}) {
  const entries = {
    [oldKey]: { previewRequestCreatedAt: now - ttl },
    [freshKey]: { previewRequestCreatedAt: now - ttl + 1 },
    [legacyKey]: { previewContent: 'Legacy request' },
    [settingsKey]: { previewRequestCreatedAt: now - ttl * 2 },
    'previewRequestExpiry:orphan': now + ttl,
  };
  const localCalls = [];
  let time = now;
  let serial = 0;
  function storage(state, calls = []) {
    const api = {
      async get(names) {
        calls.push(['get', names]);
        if (names === null && failScan) throw new Error('Storage scan failure');
        const list = names == null ? Object.keys(state) : Array.isArray(names) ? names : [names];
        return Object.fromEntries(
          list
            .filter((name) => Object.hasOwn(state, name))
            .map((name) => [name, structuredClone(state[name])]),
        );
      },
      async set(values) {
        calls.push(['set', Object.keys(values)]);
        Object.assign(state, structuredClone(values));
      },
      async remove(names) {
        calls.push(['remove', names]);
        if (failRemove) throw new Error('Remove failure');
        for (const name of Array.isArray(names) ? names : [names]) delete state[name];
      },
    };
    if (modern) {
      api.getKeys = async () => {
        calls.push(['getKeys']);
        if (failScan) throw new Error('Storage scan failure');
        return Object.keys(state);
      };
    }
    return api;
  }
  const sessionEntries = {};
  const tabs = [];
  const reload = new Map();
  const api = runInNewContext(source + '\n({ openPreviewRequest, readPreviewRequest });', {
    URL,
    Date: { now: () => time },
    crypto: { randomUUID: () => (++serial === 1 ? 'new-id' : 'new-id-' + serial) },
    console: { warn() {} },
    chrome: {
      storage: {
        local: storage(entries, localCalls),
        ...(session ? { session: storage(sessionEntries) } : {}),
      },
      tabs: {
        async create(options) {
          if (failOpen) throw new Error('Tab creation failure');
          tabs.push(options);
        },
      },
    },
    window: {
      sessionStorage: {
        getItem: (name) => reload.get(name) ?? null,
        setItem: (name, value) => {
          if (failCache) throw new Error('QuotaExceededError');
          reload.set(name, value);
        },
      },
    },
  });
  return {
    ...api,
    entries,
    localCalls,
    sessionEntries,
    tabs,
    setTime: (value) => {
      time = value;
    },
  };
}

for (const modern of [true, false]) {
  test('local cleanup with getKeys=' + modern, async () => {
    const f = fixture({ modern });
    await f.openPreviewRequest(tab, payload);
    assert.equal(Object.hasOwn(f.entries, oldKey), false);
    for (const name of [freshKey, legacyKey, settingsKey]) {
      assert.ok(Object.hasOwn(f.entries, name), name);
    }
    assert.equal(f.entries[expiry], now + ttl);
    assert.equal(f.entries[legacyExpiry], now + ttl);
    assert.equal(Object.hasOwn(f.entries, 'previewRequestExpiry:orphan'), false);
    assert.equal(f.entries[key].previewContent, payload.previewContent);
    assert.equal(new URL(f.tabs[0].url).searchParams.get('request'), 'new-id');
    if (modern) {
      assert.equal(f.localCalls.some(([method, arg]) => method === 'get' && arg === null), false);
      assert.equal(
        f.localCalls.some(([method, arg]) => method === 'get' && arg?.includes(settingsKey)),
        false,
      );
    }
  });
}
test('modern cleanup does not read payloads that have expiry markers', async () => {
  const f = fixture();
  await f.openPreviewRequest(tab, payload);
  f.localCalls.length = 0;
  await f.openPreviewRequest(tab, payload);
  assert.equal(f.localCalls.some(([method, arg]) => method === 'get' && arg?.includes(key)), false);
});
test('legacy records receive a grace period and expire on a later sweep', async () => {
  const f = fixture();
  await f.openPreviewRequest(tab, payload);
  f.setTime(now + ttl - 1);
  await f.openPreviewRequest(tab, payload);
  assert.ok(Object.hasOwn(f.entries, legacyKey));
  f.setTime(now + ttl);
  await f.openPreviewRequest(tab, payload);
  assert.equal(Object.hasOwn(f.entries, legacyKey), false);
  assert.equal(Object.hasOwn(f.entries, legacyExpiry), false);
  assert.ok(Object.hasOwn(f.entries, settingsKey));
});
test('session storage does not read or write local storage', async () => {
  const f = fixture({ session: true });
  await f.openPreviewRequest(tab, payload);
  assert.equal(f.localCalls.length, 0);
  assert.deepEqual(f.sessionEntries[key], payload);
});
for (const session of [true, false]) {
  for (const failCache of [false, true]) {
    test('reload keeps data; session=' + session + ', quota error=' + failCache, async () => {
      const f = fixture({ session, failCache });
      const state = session ? f.sessionEntries : f.entries;
      await f.openPreviewRequest(tab, payload);
      const first = await f.readPreviewRequest('new-id');
      assert.equal(first.autoPrint, true);
      assert.equal(first.autoDownloadPng, true);
      assert.equal(Object.hasOwn(state, key), failCache);
      if (!session) assert.equal(Object.hasOwn(state, expiry), failCache);
      for (let n = 0; n < 2; n++) {
        const reload = await f.readPreviewRequest('new-id');
        assert.equal(reload.previewContent, payload.previewContent);
        assert.equal(reload.autoPrint, false);
        assert.equal(reload.autoDownloadPng, false);
      }
    });
  }
}
test('failure to remove a request cannot repeat auto-actions', async () => {
  const f = fixture({ failRemove: true });
  await f.openPreviewRequest(tab, payload);
  assert.equal((await f.readPreviewRequest('new-id')).autoPrint, true);
  assert.equal(f.entries[key].autoPrint, false);
  assert.equal((await f.readPreviewRequest('new-id')).autoPrint, false);
});
test('local cleanup failure does not prevent preview launch', async () => {
  const f = fixture({ failScan: true });
  await f.openPreviewRequest(tab, payload);
  assert.equal(f.tabs.length, 1);
  assert.ok(Object.hasOwn(f.entries, key));
});
test('tab creation failure removes its own payload and expiry marker', async () => {
  const f = fixture({ failOpen: true });
  await assert.rejects(f.openPreviewRequest(tab, payload), /Tab creation failure/);
  assert.equal(Object.hasOwn(f.entries, key), false);
  assert.equal(Object.hasOwn(f.entries, expiry), false);
  assert.ok(Object.hasOwn(f.entries, freshKey));
});
test('cleanup failure does not mask a tab creation error', async () => {
  const f = fixture({ failOpen: true, failRemove: true });
  await assert.rejects(f.openPreviewRequest(tab, payload), /Tab creation failure/);
});
