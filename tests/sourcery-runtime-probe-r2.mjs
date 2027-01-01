import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { webcrypto } from 'node:crypto';
import { test } from 'node:test';
import { runInNewContext } from 'node:vm';

// Run from the ACE project root. Execute real V8 R2 source sections with local
// browser API doubles; no extension source changes or network requests.
const read = (file) => readFileSync(file, 'utf8');
// Support both original V8 R2 and the local request helper in the same VM.
const helperPath = 'content/utils/preview-request.js';
const helpers = existsSync(helperPath)
  ? read(helperPath).replaceAll('export async function', 'async function') + '\n'
  : '';
const popup = read('entrypoints/popup/popup.js');
const background = read('entrypoints/background.js');
const preview = read('entrypoints/preview/preview.js');
const content = read('entrypoints/content.js');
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
const logger = { debug: noop, error: noop };
const origin = 'https://chat-a.example';
const tab = { id: 11, url: origin + '/chat', title: 'Chat A' };
const payload = { action: 'COPY_CHAT', format: 'html' };
const reply = (name) => ({
  success: true,
  content: name,
  conversation: { title: name, messages: [] },
});
const popupRouting =
  section(popup, 'function getSourceTabOrigin(', 'function applyTheme(') +
  section(popup, 'async function requestTopFramePreview(', 'function scoreFrameReport(');
const bgRouting = section(
  background,
  'async function requestTopFramePreview(',
  'async function openCommandPreview(',
);

async function route(kind, frameId, firstReply) {
  const calls = [];
  const chrome = {
    tabs: {
      get: async () => tab,
      sendMessage: async (_id, data, options) => {
        calls.push({ frameId: options?.frameId, directed: data.directed === true });
        if (!options) return reply('OTHER FRAME');
        if (firstReply instanceof Error) throw firstReply;
        // COPY_CHAT suppresses certain error replies, not successful replies.
        // A directed message to the top frame is also refused.
        if (options.frameId === 0 && data.directed === true) return undefined;
        if (
          options.frameId !== 0 &&
          data.directed !== true &&
          ['No parser available', 'No messages found in conversation'].includes(firstReply?.error)
        )
          return undefined;
        return firstReply;
      },
    },
  };
  const result = await evaluate(
    (kind === 'popup' ? popupRouting : bgRouting) +
      (kind === 'popup' ? 'requestPreview(payload)' : 'requestPreview(tab, payload)'),
    {
      chrome,
      logger,
      tab,
      payload,
      activeTargetFrameId: frameId,
      discoverBestFrame: async () => ({ frameId }),
    },
  );
  return { result, calls };
}

test('popup: a valid selected subframe supplies its own content without top-frame print authority', async () => {
  const { result, calls } = await route('popup', 7, reply('FRAME 7'));
  assert.equal(result.response.content, 'FRAME 7');
  assert.equal(calls.length, 1);
  assert.equal(calls[0].frameId, 7);
  assert.equal(result.source.previewSourceTabVerified, false);
  assert.equal(
    calls[0].directed,
    true,
    'The popup must explicitly direct a selected subframe request',
  );
});
for (const [label, failure] of [
  ['no reply', undefined],
  ['no parser', { success: false, error: 'No parser available' }],
  ['message rejection', new Error('frame gone')],
]) {
  test('popup: selected subframe must not broadcast after ' + label, async () => {
    const { result, calls } = await route('popup', 7, failure);
    assert.equal(result.source.previewSourceTabVerified, false);
    assert.equal(
      calls.filter((call) => call.frameId === undefined).length,
      0,
      'Broadcast can substitute another conversation; actual result: ' + result.response?.content,
    );
    assert.notEqual(result.response?.content, 'OTHER FRAME');
  });
}
test('background: selected subframe failure does not broadcast', async () => {
  const { result, calls } = await route('background', 7, undefined);
  assert.equal(calls.length, 1);
  assert.equal(calls[0].frameId, 7);
  assert.equal(calls[0].directed, true);
  assert.equal(result.previewSourceTabVerified, false);
});
test('popup: the verified top frame retains source-print authority', async () => {
  const { result, calls } = await route('popup', 0, reply('TOP'));
  assert.equal(calls[0].frameId, 0);
  assert.equal(result.source.previewSourceTabVerified, true);
  assert.equal(result.source.previewSourceTabOrigin, origin);
});
const copyBranch = section(
  content,
  "if (request.action === 'COPY_CHAT')",
  "if (request.action === 'GET_CURRENT_SELECTION')",
);
function copyError(currentFrameIsTop, directed, activeParser, format) {
  const replies = [];
  evaluate('(function () {' + copyBranch + '})()', {
    request: { action: 'COPY_CHAT', directed, format },
    currentFrameIsTop,
    activeParser,
    detectParser: noop,
    formatters: {},
    sendResponse: (value) => replies.push(value),
  });
  return replies;
}
test('content: top frame and direct subframe report parser failure; broadcast subframe stays silent', () => {
  assert.equal(copyError(true, false, null, 'html')[0]?.error, 'No parser available');
  assert.equal(copyError(false, true, null, 'html')[0]?.error, 'No parser available');
  assert.equal(copyError(false, false, null, 'html').length, 0);
  assert.equal(copyError(true, true, null, 'html').length, 0);
});
// Exercise the original success branch rather than inferring its behavior
// from shouldReply or from the tabs.sendMessage double.
async function copySuccess(directed) {
  const conversation = { title: 'Subframe', messages: [{ role: 'User', content: 'Hello' }] };
  return new Promise((resolve, reject) => {
    const timeout = setTimeout(() => reject(new Error('COPY_CHAT reply did not arrive')), 1000);
    const finish = (value) => {
      clearTimeout(timeout);
      resolve(value);
    };
    try {
      evaluate('(function () {' + copyBranch + '})()', {
        request: { action: 'COPY_CHAT', directed, format: 'text' },
        currentFrameIsTop: false,
        activeParser: { parse: async () => conversation },
        detectParser: noop,
        formatters: { text: { format: () => 'Hello' } },
        enrichConversation: (value) => value,
        runWithScanGuard: (fn) => fn(),
        getExportOptions: async () => ({}),
        applyAttachmentOption: (message) => message.content,
        logger,
        sendResponse: finish,
      });
    } catch (error) {
      clearTimeout(timeout);
      reject(error);
    }
  });
}
test('content: a successful direct subframe can reply', async () => {
  const result = await copySuccess(true);
  assert.equal(result.success, true);
  assert.equal(result.content, 'Hello');
});
test('content: an undirected subframe can also reply with valid content', async () => {
  const result = await copySuccess(false);
  assert.equal(result.success, true);
  assert.equal(result.content, 'Hello');
});
test('content: a broadcast subframe must not reply to an invalid format', () => {
  assert.equal(copyError(false, false, {}, 'invalid').length, 0);
});

function storageFixture() {
  const state = {};
  const launches = [];
  const chrome = {
    storage: {
      local: {
        set: async (data) => {
          Object.assign(state, structuredClone(data));
        },
        get: async (keys) => {
          const list = keys == null ? Object.keys(state) : Array.isArray(keys) ? keys : [keys];
          return Object.fromEntries(
            list
              .filter((key) => Object.hasOwn(state, key))
              .map((key) => [key, structuredClone(state[key])]),
          );
        },
        remove: async (keys) => {
          for (const key of Array.isArray(keys) ? keys : [keys]) delete state[key];
        },
      },
    },
    runtime: { getURL: (path) => 'chrome-extension://test/' + path },
    tabs: {
      create: async (options) => {
        launches.push(options.url);
      },
    },
  };
  return { chrome, launches };
}
const popupPreview = section(popup, "previewBtn.addEventListener('click'", 'const transferBtn =');
const popupExport = section(
  popup,
  "exportBtn.addEventListener('click'",
  "copyBtn.addEventListener('click'",
);
const bgPreview = section(
  background,
  'async function openCommandPreview(',
  'async function handleCommand(',
);
const previewRead = section(
  preview,
  helpers
    ? 'const requestId = new URL(window.location.href)'
    : 'const data = await chrome.storage.local.get([',
  'const autoDownloadPng =',
);
function record(name, id, site) {
  return {
    response: reply(name),
    previewSourceTabId: id,
    previewSourceTabOrigin: site,
    previewSourceTabVerified: true,
  };
}
async function launchPopup(chrome, data, button) {
  const el = {
    addEventListener: (_name, handler) => {
      el.click = handler;
    },
  };
  evaluate(helpers + (button === 'export' ? popupExport : popupPreview), {
    chrome,
    previewBtn: el,
    exportBtn: el,
    formatSelect: { value: 'pdf' },
    filenameInput: null,
    includeImagesCheckbox: { checked: true },
    pngQualityCheckbox: null,
    pngSplitCheckbox: null,
    storedSettings: {},
    t: () => '',
    setBtnLabel: noop,
    setStatus: noop,
    updateCopyButtonVisibility: noop,
    closePopupIfNotEmbedded: noop,
    requestPreview: async () => ({
      response: data.response,
      targetTab: { title: data.response.content },
      source: {
        previewSourceTabId: data.previewSourceTabId,
        previewSourceTabOrigin: data.previewSourceTabOrigin,
        previewSourceTabVerified: data.previewSourceTabVerified,
      },
    }),
  });
  await el.click();
}
async function launchBackground(chrome, data) {
  await evaluate(helpers + bgPreview + "openCommandPreview(tab, 'preview.html', 'pdf', data)", {
    chrome,
    data,
    tab: { id: data.previewSourceTabId, title: data.response.content },
  });
}
async function readPreview(chrome, url, cache = new Map()) {
  const sessionStorage = {
    getItem: (key) => cache.get(key) ?? null,
    setItem: (key, value) => cache.set(key, value),
  };
  return evaluate(
    helpers +
      '(async () => { let conversation, title, previewFilename, previewSourceTabId, previewSourceTabOrigin, initialFormat; ' +
      previewRead +
      'return { content: data.previewContent, title, previewSourceTabId, previewSourceTabOrigin, autoPrint }; })()',
    { chrome, window: { location: new URL(url), sessionStorage } },
  );
}
for (const [first, second] of [
  ['open', 'background'],
  ['export', 'open'],
]) {
  test(
    'preview isolation: ' + first + ' A then ' + second + ' B before A reads storage',
    async () => {
      const { chrome, launches } = storageFixture();
      const a = record('CHAT A', 11, origin);
      const b = record('CHAT B', 22, 'https://chat-b.example');
      await launchPopup(chrome, a, first);
      if (second === 'background') await launchBackground(chrome, b);
      else await launchPopup(chrome, b, second);
      assert.equal(launches.length, 2);
      const viewA = await readPreview(chrome, launches[0]);
      const viewB = await readPreview(chrome, launches[1]);
      assert.equal(viewB.content, 'CHAT B');
      assert.equal(viewB.previewSourceTabId, 22);
      assert.equal(
        viewA.content,
        'CHAT A',
        'A must retain its own content and source; actual: ' + JSON.stringify(viewA),
      );
      assert.equal(viewA.previewSourceTabId, 11);
      assert.equal(viewA.previewSourceTabOrigin, origin);
    },
  );
}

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
