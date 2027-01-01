import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { test } from 'node:test';

const src = readFileSync('entrypoints/background.js', 'utf8');
const start = src.indexOf('function scoreFrameReport(');
const end = src.indexOf('export default defineBackground(', start);
assert.ok(start >= 0 && end > start);
const discovery = src.slice(start, end);
const tabId = 11;

async function discover({ gone = [], slow = [], onlySubframe = false } = {}) {
  const pings = [];
  const timers = new Map();
  let listener;
  let queryId;
  let serial = 0;
  const chrome = {
    runtime: {
      onMessage: {
        addListener: (fn) => {
          listener = fn;
        },
        removeListener: (fn) => assert.equal(fn, listener),
      },
    },
    tabs: {
      async sendMessage(_tabId, request, options) {
        assert.equal(_tabId, tabId);
        if (request.action === 'DISCOVER_FRAMES') {
          queryId = request.queryId;
          for (const frameId of [0, 7, 9]) {
            listener(
              { action: 'FRAME_SCAN_START', queryId },
              { tab: { id: tabId }, frameId },
              () => {},
            );
          }
          return { acknowledged: true };
        }
        if (request.action === 'PING') {
          const { frameId } = options;
          pings.push(frameId);
          if (gone.includes(frameId)) throw new Error('Receiving end does not exist');
          if (slow.includes(frameId)) return new Promise(() => {});
          return { ok: true };
        }
        throw new Error('Unexpected message: ' + request.action);
      },
    },
  };
  const hooks = {
    setTimeout(fn, ms) {
      const id = ++serial;
      timers.set(id, { fn, ms });
      return id;
    },
    clearTimeout: (id) => timers.delete(id),
    setInterval: () => ++serial,
    clearInterval() {},
  };
  const result = runInNewContext(discovery + '\ndiscoverBestFrame(11, {})', {
    chrome,
    crypto: { randomUUID: () => 'scan' },
    console: { debug() {}, warn() {} },
    ...hooks,
  });
  const report = (frameId, count, available = true) =>
    listener(
      { action: 'FRAME_REPORT', queryId, data: { available, isDedicatedAi: available, count } },
      { tab: { id: tabId }, frameId },
      () => {},
    );
  report(0, 4, !onlySubframe);
  report(7, 8);
  const registered = [...timers.values()].find(({ ms }) => ms === 350);
  assert.ok(registered);
  registered.fn();
  // Frame 7 can disappear while another parser remains pending.
  report(9, 0, false);
  // Allow prompt replies and rejections to settle before the timeout fires.
  await new Promise((resolve) => setImmediate(resolve));
  for (const { fn, ms } of timers.values()) {
    if (ms === 1000) fn();
  }
  return { frame: await result, pings };
}

test('a completed frame that disappears cannot outrank a reachable top frame', async () => {
  const { frame, pings } = await discover({ gone: [7] });
  assert.equal(frame.frameId, 0);
  assert.ok(pings.includes(7));
});
test('a reachable selected subframe remains authoritative', async () => {
  const { frame, pings } = await discover();
  assert.equal(frame.frameId, 7);
  assert.ok(pings.includes(7));
});
test('a slow subframe does not silently become a top-frame export', async () => {
  const { frame } = await discover({ slow: [7] });
  assert.equal(frame.frameId, 7);
});
test('no valid report remains when the sole available frame disappears', async () => {
  const { frame } = await discover({ gone: [7], onlySubframe: true });
  assert.equal(frame, null);
});
