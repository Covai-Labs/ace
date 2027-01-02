import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
const src = readFileSync('entrypoints/popup/popup.js', 'utf8');
function block(from, to) {
  const start = src.indexOf(from);
  const end = src.indexOf(to, start);
  assert.ok(start >= 0 && end > start);
  return src.slice(start, end);
}
const code =
  block('let sessionPort = null;', 'const isAndroidRuntime') +
  block('const MAX_RETRIES =', "window.addEventListener('message'") +
  '({checkAvailability, current:()=>sessionPort})';
const noop = () => {};
const missing = 'Could not establish connection. Receiving end does not exist.';
const ready = { available: true, platform: 'ACE', count: 1, frameId: 0 };
function fixture({ report = ready, send = async () => ready, inject, fail = false } = {}) {
  const events = [],
    ports = [],
    errors = [];
  let reads = 0,
    lastError;
  const chrome = {
    runtime: {
      get lastError() {
        reads++;
        return lastError;
      },
    },
    scripting: inject ? { executeScript: inject } : undefined,
    tabs: {
      sendMessage: send,
      connect(id, { name }) {
        events.push('connect');
        if (fail) throw new Error(missing);
        const listeners = [];
        const port = {
          id,
          name,
          onDisconnect: { addListener: (fn) => listeners.push(fn) },
          disconnect: noop,
          drop(type) {
            lastError = type === 'chrome' ? { message: missing } : undefined;
            port.error = type === 'firefox' ? { message: missing } : undefined;
            for (const fn of listeners) fn(port);
            lastError = undefined;
          },
        };
        ports.push(port);
        return port;
      },
    },
  };
  const el = { classList: { add: noop, remove: noop } };
  const flow = runInNewContext(code, {
    chrome,
    logger: { debug: noop, info: noop, warn: noop },
    tab: null,
    activeTargetFrameId: null,
    getActiveTab: async () => ({ id: 7 }),
    chatInfoEl: el,
    actionsEl: el,
    errorEl: el,
    chatTitleEl: el,
    msgCountEl: null,
    continueTargetSelect: null,
    copilotRedirectBox: null,
    filenameInput: null,
    storedSettings: {},
    setStatus: noop,
    t: noop,
    showError: () => errors.push(true),
    setTimeout: queueMicrotask,
    resolveConversationTitle: noop,
    shouldShowUnsupportedWarning: noop,
    updateUnsupportedWarning: noop,
    updateCopyButtonVisibility: noop,
    discoverBestFrame: async () => {
      events.push('discover');
      return report;
    },
  });
  return { ...flow, ports, events, errors, reads: () => reads };
}
test('No receiver: no port and the existing error UI still runs', async () => {
  const f = fixture({
    report: null,
    send: async () => {
      throw new Error(missing);
    },
  });
  await f.checkAvailability();
  assert.equal(f.errors.length, 1);
  assert.equal(f.ports.length, 0);
});
test('A successful report precedes the session', async () => {
  const f = fixture();
  await f.checkAvailability();
  assert.deepEqual(f.events, ['discover', 'connect']);
  assert.equal(f.current().name, 'popup-tab-session');
  assert.equal(f.current().id, 7);
});
for (const type of ['chrome', 'firefox', 'normal']) {
  test('Disconnect: ' + type, async () => {
    const f = fixture();
    await f.checkAvailability();
    f.ports[0].drop(type);
    if (type === 'chrome') assert.equal(f.reads(), 1);
    assert.equal(f.current(), null);
  });
}
test('Late disconnect from prior scan cannot clear the new session', async () => {
  const f = fixture();
  await f.checkAvailability();
  await f.checkAvailability();
  f.ports[0].drop('chrome');
  assert.equal(f.current(), f.ports[1]);
  assert.equal(f.reads(), 1);
});
test('After an initial missing receiver the normal retry can connect', async () => {
  let live = false;
  const f = fixture({
    report: null,
    inject: async () => {
      live = true;
    },
    send: async () => {
      if (!live) throw new Error(missing);
      return ready;
    },
  });
  await f.checkAvailability();
  assert.deepEqual(f.events, ['discover', 'discover', 'connect']);
  assert.equal(f.errors.length, 0);
});
test('Synchronous port failure does not override content availability', async () => {
  const f = fixture({ fail: true });
  await f.checkAvailability();
  assert.equal(f.current(), null);
  assert.equal(f.errors.length, 0);
});
