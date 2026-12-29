import test from 'node:test';
import assert from 'node:assert/strict';

function setupBrowserGlobals({ runtimeId = 'test-ext-id', tabs = [], sendMessageImpl } = {}) {
  const runtimeListeners = [];
  const installedListeners = [];
  const executeScriptCalls = [];
  const sendMessageCalls = [];

  const mockDocument = {
    readyState: 'complete',
    body: { appendChild() {}, removeChild() {} },
    createElement() {
      return {
        style: {},
        setAttribute() {},
        appendChild() {},
        click() {},
      };
    },
    addEventListener() {},
    querySelector() {
      return null;
    },
    querySelectorAll() {
      return [];
    },
  };

  const mockWindow = {
    location: { href: 'https://example.com/' },
    document: mockDocument,
    self: null,
    top: null,
    addEventListener() {},
    removeEventListener() {},
  };
  mockWindow.self = mockWindow;
  mockWindow.top = mockWindow;

  const mockChrome = {
    runtime: {
      id: runtimeId,
      getManifest() {
        return { version: '1.31.0' };
      },
      setUninstallURL() {},
      onMessage: {
        addListener(fn) {
          runtimeListeners.push(fn);
        },
        removeListener(fn) {
          const idx = runtimeListeners.indexOf(fn);
          if (idx >= 0) runtimeListeners.splice(idx, 1);
        },
      },
      onInstalled: {
        addListener(fn) {
          installedListeners.push(fn);
        },
      },
    },
    storage: {
      sync: {
        async get() {
          return {};
        },
        async remove() {},
      },
      local: {
        async get() {
          return {};
        },
        async set() {},
        async remove() {},
      },
      onChanged: { addListener() {} },
    },
    tabs: {
      async query() {
        return tabs;
      },
      async sendMessage(tabId, message, options) {
        sendMessageCalls.push({ tabId, message, options });
        if (sendMessageImpl) return sendMessageImpl(tabId, message, options);
        return undefined;
      },
    },
    scripting: {
      async executeScript(details) {
        executeScriptCalls.push(details);
        return [];
      },
    },
  };

  const prevWindow = globalThis.window;
  const prevDocument = globalThis.document;
  const prevChrome = globalThis.chrome;
  const prevDefineCS = globalThis.defineContentScript;
  const prevDefineBG = globalThis.defineBackground;

  globalThis.window = mockWindow;
  globalThis.document = mockDocument;
  globalThis.chrome = mockChrome;
  globalThis.defineContentScript = (cfg) => cfg;
  globalThis.defineBackground = (fn) => ({ main: fn });

  return {
    mockWindow,
    mockChrome,
    runtimeListeners,
    installedListeners,
    executeScriptCalls,
    sendMessageCalls,
    restore() {
      globalThis.window = prevWindow;
      globalThis.document = prevDocument;
      globalThis.chrome = prevChrome;
      globalThis.defineContentScript = prevDefineCS;
      globalThis.defineBackground = prevDefineBG;
    },
  };
}

test('content script main() registers only one onMessage listener when invoked twice and answers PING', async () => {
  const env = setupBrowserGlobals();
  try {
    const mod = await import('../entrypoints/content.js');
    mod.default.main();
    mod.default.main();

    assert.equal(env.runtimeListeners.length, 1);

    let reply = null;
    const handled = env.runtimeListeners[0]({ action: 'PING' }, {}, (res) => {
      reply = res;
    });
    assert.equal(handled, true);
    assert.deepEqual(reply, { ok: true });
  } finally {
    env.restore();
  }
});

test('content script re-initializes if previous context runtime becomes invalidated', async () => {
  const env = setupBrowserGlobals({ runtimeId: 'ext-id-1' });
  try {
    const mod = await import('../entrypoints/content.js');
    mod.default.main();
    assert.equal(env.runtimeListeners.length, 1);

    // Simulate the previous extension context being invalidated (runtime.id becomes unreadable)
    env.mockChrome.runtime.id = undefined;
    mod.default.main();
    assert.equal(env.runtimeListeners.length, 2);
  } finally {
    env.restore();
  }
});

test('background onInstalled skips executeScript when PING succeeds and injects when PING fails', async () => {
  const env = setupBrowserGlobals({
    tabs: [
      { id: 101, url: 'https://gemini.google.com/app/abc' },
      { id: 202, url: 'https://chatgpt.com/c/def' },
    ],
    sendMessageImpl: async (tabId, message) => {
      if (message?.action === 'PING' && tabId === 101) {
        return { ok: true };
      }
      throw new Error('Receiving end does not exist');
    },
  });

  try {
    const mod = await import('../entrypoints/background.js');
    mod.default.main();
    assert.equal(env.installedListeners.length, 1);

    await env.installedListeners[0]({ reason: 'update' });

    assert.deepEqual(
      env.sendMessageCalls.map((c) => ({
        tabId: c.tabId,
        action: c.message.action,
        options: c.options,
      })),
      [
        { tabId: 101, action: 'PING', options: { frameId: 0 } },
        { tabId: 202, action: 'PING', options: { frameId: 0 } },
      ],
    );
    assert.equal(env.executeScriptCalls.length, 1);
    assert.equal(env.executeScriptCalls[0].target.tabId, 202);
    assert.deepEqual(env.executeScriptCalls[0].files, ['content-scripts/content.js']);
  } finally {
    env.restore();
  }
});
