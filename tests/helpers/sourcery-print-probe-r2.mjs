import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { webcrypto } from 'node:crypto';
import { test } from 'node:test';
import { runInNewContext } from 'node:vm';

const preview = readFileSync('entrypoints/preview/preview.js', 'utf8');
function section(source, start, end) {
  const a = source.indexOf(start);
  const b = source.indexOf(end, a + start.length);
  assert.ok(a >= 0 && b > a, 'Source layout differs: ' + start);
  return source.slice(a, b);
}
const evaluate = (code, bindings) =>
  runInNewContext(code, {
    URL,
    crypto: webcrypto,
    console: { warn() {}, error() {} },
    ...bindings,
  });
const noop = () => {};
const origin = 'https://chat-a.example';
const tab = { id: 11, url: origin + '/chat', title: 'Chat A' };

const sourcePrint = section(
  preview,
  'async function printInSourceTab(',
  '// Runs in the source tab only after',
);
const printFlow = section(preview, 'const isMatchingSourceTab =', 'let printInProgress =');
const resetSource = section(preview, 'function resetSourcePrint(', 'function applyTheme(');
function sourcePage({ cssOK = true, actualOrigin = origin } = {}) {
  const doc = new EventTarget();
  const win = new EventTarget();
  const printWin = new EventTarget();
  const frame = new EventTarget();
  const events = { sourcePrint: 0, frameRemove: 0, frameCreate: 0, titleAtPrint: null };
  let present = false;
  const attributes = {};
  const probe = { remove: noop };
  Object.assign(printWin, {
    getComputedStyle: () => ({ width: cssOK ? '37px' : '0px', height: '19px' }),
    focus: noop,
    matchMedia: () => ({ matches: false }),
    print: () => {
      events.sourcePrint++;
      events.titleAtPrint = doc.title;
      printWin.dispatchEvent(new Event('beforeprint'));
      printWin.dispatchEvent(new Event('afterprint'));
      win.dispatchEvent(new Event('afterprint'));
    },
  });
  Object.assign(frame, {
    setAttribute: (name, value) => {
      attributes[name] = value;
    },
    style: {},
    contentWindow: printWin,
    isConnected: false,
    contentDocument: {
      getElementById: () => probe,
      querySelectorAll: () => [{ sheet: {} }],
      images: [],
    },
    remove: () => {
      events.frameRemove++;
      present = false;
      frame.isConnected = false;
    },
  });
  Object.assign(doc, {
    title: 'Original source title',
    createElement: () => {
      events.frameCreate++;
      return frame;
    },
    getElementById: () => (present ? frame : null),
    body: {
      appendChild: () => {
        present = true;
        frame.isConnected = true;
        queueMicrotask(() => frame.dispatchEvent(new Event('load')));
      },
    },
  });
  Object.assign(win, {
    location: { origin: actualOrigin },
    matchMedia: () => ({ matches: false }),
  });
  return {
    doc,
    win,
    events,
    frame,
    attributes,
    bindings: { document: doc, window: win, Event, setTimeout, clearTimeout },
  };
}
async function simulatePrint({
  cssOK = true,
  tabOrigin = origin,
  actualOrigin = origin,
  uncertain = false,
} = {}) {
  const source = sourcePage({ cssOK, actualOrigin });
  const events = { injection: 0, previewPrint: 0, confirms: 0 };
  const calls = [];
  const previewDoc = {
    title: 'Preview',
    documentElement: { dataset: {} },
    getElementById: () => ({}),
  };
  const wrapper = { title: 'Preview window' };
  const pendingTimers = [];
  const chrome = {
    tabs: {
      get: async () => ({ ...tab, url: tabOrigin + '/chat' }),
      getCurrent: async () => ({ id: 99 }),
      update: async (id) => {
        calls.push(id);
      },
    },
    scripting: {
      executeScript: async ({ func, args, target }) => {
        events.injection++;
        assert.equal(target.frameIds[0], 0);
        if (uncertain) throw new Error('Response lost after dispatch');
        // Execute the actual injected function in its own emulated source page.
        const result = await evaluate('(' + func.toString() + ')(...args)', {
          ...source.bindings,
          args,
        });
        return [{ result }];
      },
    },
  };
  await evaluate(sourcePrint + resetSource + printFlow + 'runPrint()', {
    chrome,
    previewSourceTabId: 11,
    previewSourceTabOrigin: origin,
    getPrintApi: () => chrome,
    // Use a safe document fixture; sanitizer and actual browser CSP are not simulated here.
    createSourcePrintDocument: () => ({ srcdoc: '<html><body>Local fixture</body></html>' }),
    previewRendered: {
      contentDocument: previewDoc,
      contentWindow: {
        focus: noop,
        print: () => {
          events.previewPrint++;
        },
      },
    },
    getCleanPdfTitle: () => 'Export title',
    currentExportTheme: 'light',
    pageBreakCheckbox: null,
    document: wrapper,
    window: {
      confirm: () => {
        events.confirms++;
        return false;
      },
      print: () => {
        events.previewPrint++;
      },
    },
    setTimeout: (fn, delay) => {
      pendingTimers.push(
        new Promise((resolve) => {
          setTimeout(() => {
            fn();
            resolve();
          }, delay);
        }),
      );
    },
  });
  await Promise.all(pendingTimers);
  return { source, events, calls, wrapper };
}
test('print: origin mismatch before dispatch prevents injection and uses fallback once', async () => {
  const { events, wrapper } = await simulatePrint({ tabOrigin: 'https://other.example' });
  assert.equal(events.injection, 0);
  assert.equal(events.previewPrint, 1);
  assert.equal(wrapper.title, 'Preview window');
});
test('print: origin change at injection prevents iframe creation and uses fallback once', async () => {
  const { source, events } = await simulatePrint({ actualOrigin: 'https://other.example' });
  assert.equal(events.injection, 1);
  assert.equal(source.events.frameCreate, 0);
  assert.equal(source.events.sourcePrint, 0);
  assert.equal(events.previewPrint, 1);
});
test('print: failed style probe never calls source print and falls back once', async () => {
  const { source, events, calls } = await simulatePrint({ cssOK: false });
  assert.equal(source.events.sourcePrint, 0);
  assert.equal(source.events.frameRemove, 1);
  assert.equal(events.previewPrint, 1);
  assert.equal(calls.at(-1), 99);
});
test('print: valid source print retains sandbox, restores title and cleans up once', async () => {
  const { source, events } = await simulatePrint();
  assert.equal(source.events.sourcePrint, 1);
  assert.equal(source.events.titleAtPrint, 'Export title');
  assert.equal(source.doc.title, 'Original source title');
  assert.equal(source.events.frameRemove, 1);
  assert.equal(source.attributes.sandbox, 'allow-same-origin allow-modals');
  assert.equal(events.previewPrint, 0);
});
test('print: uncertain dispatch never starts a second print without user consent', async () => {
  const { events } = await simulatePrint({ uncertain: true });
  assert.equal(events.injection, 1);
  assert.equal(events.confirms, 1);
  assert.equal(events.previewPrint, 0);
});
