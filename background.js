import { openPreviewRequest } from '../content/utils/preview-request.js';
import { getAltShiftPrefix } from '../content/utils/shortcut-label.js';
import { formatSelectionPrompt } from '../content/formatters/continuation.js';
import {
  batchExportTabs,
  extractAllTabsData,
  buildBatchAiPrompt,
} from '../content/utils/batch-exporter.js';
import { buildAppUri, NOTE_APP_TARGETS } from '../content/utils/uri-transfer.js';

async function getPreviewSettings() {
  try {
    return await chrome.storage.sync.get(['parserMode', 'articleEngine']);
  } catch {
    // Storage may be unavailable or reject the request. Use parser defaults.
    return {};
  }
}

function scoreFrameReport(report) {
  return (report.count || 0) * 10 + (report.isTopFrame ? 5 : 0);
}

function selectPreviewFrame(reports) {
  const available = [...reports.values()].filter((report) => report.available);
  const chats = available.filter((report) => report.isDedicatedAi && report.count > 0);
  const candidates = chats.length ? chats : available;
  candidates.sort((a, b) => scoreFrameReport(b) - scoreFrameReport(a));
  return candidates[0] || null;
}

// ChatGPT can wait 60 seconds for its helper. Probe only outstanding scans.
const FRAME_SCAN_LIMIT_MS = 70_000;
const FRAME_PROBE_MS = 5_000;

async function isScanActive(tabId, frameId, queryId) {
  try {
    const response = await chrome.tabs.sendMessage(
      tabId,
      { action: 'FRAME_SCAN_STATUS', queryId },
      { frameId },
    );
    return response?.active === true;
  } catch {
    // A removed frame has no receiver. A new document has no matching scan.
    return false;
  }
}

async function isFrameReachable(tabId, frameId) {
  let timer;
  try {
    const response = await Promise.race([
      globalThis.chrome.tabs.sendMessage(tabId, { action: 'PING' }, { frameId }),
      // A slow but potentially live frame must not silently lose its conversation.
      new Promise((resolve) => {
        timer = setTimeout(() => resolve({ ok: true }), 1000);
      }),
    ]);
    return response?.ok === true;
  } catch (error) {
    console.debug('[AI Exporter Background] Frame no longer reachable:', error);
    return false;
  } finally {
    clearTimeout(timer);
  }
}

function selectScanResult(reports, incomplete) {
  const best = selectPreviewFrame(reports);
  // Wait for slow chats until the deadline, then keep any usable report.
  if (incomplete && !best) return { incomplete: true };
  return best;
}

function discoverBestFrame(tabId, { parserMode, articleEngine }) {
  return new Promise((resolve) => {
    const reports = new Map();
    const pending = new Set();
    const completed = new Set();
    const probing = new Set();
    const queryId = crypto.randomUUID();
    let registrationComplete = false;
    let allowArticle = false;
    let finished = false;

    function finish() {
      if (finished) return;
      finished = true;
      clearTimeout(registrationTimer);
      clearTimeout(articleTimer);
      clearTimeout(deadline);
      clearInterval(probeTimer);
      chrome.runtime.onMessage.removeListener(listener);
      const incomplete = pending.size > 0;
      const candidates = [...reports.values()].filter((report) => report.available);
      Promise.all(
        candidates.map(async (report) => {
          if (!(await isFrameReachable(tabId, report.frameId))) reports.delete(report.frameId);
        }),
      ).then(
        () => resolve(selectScanResult(reports, incomplete)),
        (error) => {
          console.warn('[AI Exporter Background] Frame validation unavailable:', error);
          resolve(selectScanResult(reports, incomplete));
        },
      );
    }

    function checkReports() {
      if (!registrationComplete || !completed.has(0) || pending.size) return;
      if (allowArticle || selectPreviewFrame(reports)?.isDedicatedAi) finish();
    }

    async function probe(frameId) {
      if (probing.has(frameId)) return;
      probing.add(frameId);
      const active = await isScanActive(tabId, frameId, queryId);
      probing.delete(frameId);
      // A final report can arrive while the status request is in flight.
      if (finished || active || !pending.has(frameId)) return;
      pending.delete(frameId);
      completed.add(frameId);
      checkReports();
    }

    function checkPendingFrames() {
      if (!pending.size) {
        // Retain the short fallback for pages without a discovery responder.
        finish();
        return;
      }
      for (const frameId of pending) void probe(frameId);
    }

    function listener(msg, sender, sendResponse) {
      if (
        msg?.queryId !== queryId ||
        sender.tab?.id !== tabId ||
        !Number.isInteger(sender.frameId)
      ) {
        return;
      }
      const { frameId } = sender;
      if (msg.action === 'FRAME_SCAN_START' && !completed.has(frameId)) {
        pending.add(frameId);
        sendResponse({ acknowledged: true });
      } else if (msg.action === 'FRAME_REPORT') {
        pending.delete(frameId);
        completed.add(frameId);
        sendResponse({ acknowledged: true });
        if (msg.data) reports.set(frameId, { ...msg.data, frameId, isTopFrame: frameId === 0 });
        checkReports();
      }
    }

    // Allow frames to register before choosing a result. Parsing may take much longer.
    const registrationTimer = setTimeout(() => {
      registrationComplete = true;
      checkReports();
    }, 350);
    const articleTimer = setTimeout(() => {
      allowArticle = true;
      checkReports();
    }, 1500);
    const probeTimer = setInterval(checkPendingFrames, FRAME_PROBE_MS);
    const deadline = setTimeout(finish, FRAME_SCAN_LIMIT_MS);
    chrome.runtime.onMessage.addListener(listener);
    chrome.tabs
      .sendMessage(tabId, {
        action: 'DISCOVER_FRAMES',
        queryId,
        trackPending: true,
        force: false,
        parserMode: parserMode || 'auto',
        articleEngine: articleEngine || 'auto',
      })
      .catch(() => {
        // A frame may still send a report even if the acknowledgement channel closes.
      });
  });
}

function registerPreviewRequestCleanup() {
  const api = globalThis.chrome;
  const storage = api?.storage?.session;
  const tabs = api?.tabs;
  if (!storage || !tabs?.onCreated || !tabs.onUpdated || !tabs.onRemoved) return;

  const preview = new URL(api.runtime.getURL('preview.html'));
  const requestPrefix = 'previewRequest:';
  const tabPrefix = 'previewRequestTab:';
  const isRequestId = (id) =>
    typeof id === 'string' &&
    /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id);

  function getRequestId(url) {
    if (typeof url !== 'string') return null;
    try {
      const candidate = new URL(url);
      if (
        candidate.protocol !== preview.protocol ||
        candidate.host !== preview.host ||
        candidate.pathname !== preview.pathname
      ) {
        return null;
      }
      const id = candidate.searchParams.get('request');
      return isRequestId(id) ? id : null;
    } catch {
      return null;
    }
  }

  async function removeTabRequest(tabId) {
    const index = tabPrefix + tabId;
    try {
      const records = await storage.get(index);
      const id = Object.entries(records).find(([key]) => key === index)?.[1];
      if (!isRequestId(id)) return;
      // A duplicated preview may still need the same request for reload.
      const openTabs = await tabs.query({});
      const stillOpen = openTabs.some(
        (tab) =>
          tab.id !== tabId &&
          (getRequestId(tab.url) === id || getRequestId(tab.pendingUrl) === id),
      );
      await storage.remove(stillOpen ? index : [index, requestPrefix + id]);
    } catch (error) {
      console.warn('[AI Exporter Background] Preview tab cleanup unavailable:', error);
    }
  }

  async function trackTab(tabId, url) {
    const id = getRequestId(url);
    if (!Number.isInteger(tabId) || !id) return;
    try {
      await storage.set({ [tabPrefix + tabId]: id });
      // A tab may close before its asynchronous index write completes.
      const openTabs = await tabs.query({});
      if (!openTabs.some((tab) => tab.id === tabId)) await removeTabRequest(tabId);
    } catch (error) {
      console.warn('[AI Exporter Background] Preview tab tracking unavailable:', error);
    }
  }

  tabs.onCreated.addListener((tab) => {
    void trackTab(tab.id, tab.pendingUrl || tab.url);
  });
  tabs.onUpdated.addListener((tabId, changeInfo, tab) => {
    const url = changeInfo.url || (changeInfo.status === 'complete' ? tab.url : null);
    if (url) void trackTab(tabId, url);
  });
  tabs.onRemoved.addListener((tabId) => {
    void removeTabRequest(tabId);
  });
}

export default defineBackground(() => {
  registerPreviewRequestCleanup();
  const extVersion =
    typeof chrome !== 'undefined' && chrome.runtime?.getManifest
      ? chrome.runtime.getManifest()?.version || '1.12.1'
      : '1.12.1';
  const UNINSTALL_URL = `https://ace.covai.org/uninstall-feedback.html?v=${extVersion}`;
  const WELCOME_URL = 'https://ace.covai.org/welcome.html';

  if (typeof chrome !== 'undefined' && chrome.runtime?.setUninstallURL) {
    chrome.runtime.setUninstallURL(UNINSTALL_URL);
  }

  const TRANSFER_TARGETS = [
    { id: 'chatgpt', label: 'ChatGPT' },
    { id: 'claude', label: 'Claude' },
    { id: 'gemini', label: 'Gemini' },
    { id: 'deepseek', label: 'DeepSeek' },
    { id: 'perplexity', label: 'Perplexity' },
    { id: 'qwen', label: 'Qwen' },
    { id: 'mistral', label: 'Mistral' },
    { id: 'lumo', label: 'Lumo' },
    { id: 'copilot', label: 'Copilot' },
    { id: 'meta', label: 'Meta AI' },
    { id: 'z_ai', label: 'Z.ai' },
    { id: 'grok', label: 'Grok' },
    { id: 'dola', label: 'Dola' },
  ];

  const TRANSFER_TARGET_IDS = TRANSFER_TARGETS.map((t) => t.id);

  // Transfer-only registry (12 targets). Export/parsing still supports all platforms.
  const PLATFORM_URLS = {
    chatgpt: 'https://chatgpt.com/',
    claude: 'https://claude.ai/new',
    gemini: 'https://gemini.google.com/app',
    deepseek: 'https://chat.deepseek.com/',
    perplexity: 'https://www.perplexity.ai/',
    qwen: 'https://chat.qwen.ai/',
    mistral: 'https://chat.mistral.ai/',
    lumo: 'https://lumo.proton.me/',
    copilot: 'https://copilot.com/',
    meta: 'https://www.meta.ai/',
    z_ai: 'https://chat.z.ai/',
    grok: 'https://grok.com/',
    dola: 'https://www.dola.com/',
  };

  const SUPPORTED_DOCUMENT_URL_PATTERNS = ['<all_urls>'];

  let setupContextMenusSeq = 0;
  let lastKnownShowContextMenu;
  let lastKnownDefaultFormat = 'markdown';

  function getFormatDownloadTitle(format, altShift) {
    if (format === 'markdown') {
      const downloadTitle =
        chrome.i18n?.getMessage('contextMenuDownloadMarkdown') || 'Download Markdown';
      return `${downloadTitle} (${altShift}D)`;
    }
    const titles = {
      text: 'Download Plain Text',
      json: 'Download JSON',
      openwebui: 'Download Open-WebUI JSON',
      html: 'Download HTML',
      doc: 'Download Word (.doc)',
      png: 'Download PNG',
      pdf: 'Download PDF',
    };
    return titles[format] || `Download ${(format || 'markdown').toUpperCase()}`;
  }

  function getFormatCopyTitle(format, altShift) {
    if (format === 'markdown') {
      const copyTitle = chrome.i18n?.getMessage('contextMenuCopyMarkdown') || 'Copy Markdown';
      return `${copyTitle} (${altShift}C)`;
    }
    const titles = {
      text: 'Copy Plain Text',
      json: 'Copy JSON',
      html: 'Copy HTML',
    };
    if (titles[format]) {
      return titles[format];
    }
    const copyTitle = chrome.i18n?.getMessage('contextMenuCopyMarkdown') || 'Copy Markdown';
    return `${copyTitle} (${altShift}C)`;
  }

  async function setupContextMenus() {
    if (typeof chrome === 'undefined' || !chrome.contextMenus) return;

    const currentSeq = ++setupContextMenusSeq;

    let showContextMenu;
    let defaultFormat = 'markdown';
    try {
      const syncData = await chrome.storage.sync.get('showContextMenu');
      if (currentSeq !== setupContextMenusSeq) return;
      showContextMenu = syncData?.showContextMenu !== false;
      lastKnownShowContextMenu = showContextMenu;
      try {
        const formatData = await chrome.storage.sync.get('defaultFormat');
        if (currentSeq !== setupContextMenusSeq) return;
        if (formatData?.defaultFormat) {
          defaultFormat = formatData.defaultFormat;
        }
      } catch {
        defaultFormat = lastKnownDefaultFormat || 'markdown';
      }
      lastKnownDefaultFormat = defaultFormat;
    } catch {
      if (currentSeq !== setupContextMenusSeq) return;
      // Preserve last-known user preference if available; otherwise fall back to default (true)
      showContextMenu = lastKnownShowContextMenu !== undefined ? lastKnownShowContextMenu : true;
      defaultFormat = lastKnownDefaultFormat || 'markdown';
    }

    if (currentSeq !== setupContextMenusSeq) return;

    if (!showContextMenu) {
      chrome.contextMenus.removeAll();
      return;
    }

    const altShift = await getAltShiftPrefix();
    if (currentSeq !== setupContextMenusSeq) return;

    chrome.contextMenus.removeAll(() => {
      if (currentSeq !== setupContextMenusSeq) return;

      const parentTitle = chrome.i18n?.getMessage('contextMenuParent') || 'ACE - Export';
      const copyTitle = getFormatCopyTitle(defaultFormat, altShift);
      const downloadTitle = getFormatDownloadTitle(defaultFormat, altShift);
      const previewTitle =
        chrome.i18n?.getMessage('contextMenuOpenPreview') || 'Open in Preview Tab';
      const sendToAITitle = chrome.i18n?.getMessage('contextMenuSendToAI') || 'Send to AI';

      // Root item scoped only to supported AI chat platforms
      chrome.contextMenus.create({
        id: 'ai-exporter-root',
        title: parentTitle,
        contexts: ['page', 'selection'],
        documentUrlPatterns: SUPPORTED_DOCUMENT_URL_PATTERNS,
      });

      // Sub-item: Copy (reflects defaultFormat when copyable)
      chrome.contextMenus.create({
        id: 'ai-exporter-copy-markdown',
        parentId: 'ai-exporter-root',
        title: copyTitle,
        contexts: ['page', 'selection'],
        documentUrlPatterns: SUPPORTED_DOCUMENT_URL_PATTERNS,
      });

      // Sub-item: Download (reflects defaultFormat)
      chrome.contextMenus.create({
        id: 'ai-exporter-download-markdown',
        parentId: 'ai-exporter-root',
        title: downloadTitle,
        contexts: ['page', 'selection'],
        documentUrlPatterns: SUPPORTED_DOCUMENT_URL_PATTERNS,
      });

      // Sub-item: Open Preview Tab
      chrome.contextMenus.create({
        id: 'ai-exporter-open-preview',
        parentId: 'ai-exporter-root',
        title: `${previewTitle} (${altShift}P)`,
        contexts: ['page', 'selection'],
        documentUrlPatterns: SUPPORTED_DOCUMENT_URL_PATTERNS,
      });

      // Submenu item: Send to AI (nested under root so Chrome shows the short root title)
      chrome.contextMenus.create({
        id: 'ai-exporter-transfer-root',
        parentId: 'ai-exporter-root',
        title: sendToAITitle,
        contexts: ['page', 'selection'],
        documentUrlPatterns: SUPPORTED_DOCUMENT_URL_PATTERNS,
      });

      // Child items for each transfer target
      for (const target of TRANSFER_TARGETS) {
        chrome.contextMenus.create({
          id: `ai-exporter-transfer-${target.id}`,
          parentId: 'ai-exporter-transfer-root',
          title: target.label,
          contexts: ['page', 'selection'],
          documentUrlPatterns: SUPPORTED_DOCUMENT_URL_PATTERNS,
        });
      }
    });
  }

  async function syncSidePanelBehavior() {
    const sidePanelApi = typeof chrome !== 'undefined' ? chrome['sidePanel'] : undefined;
    if (sidePanelApi && typeof sidePanelApi['setPanelBehavior'] === 'function') {
      try {
        await sidePanelApi['setPanelBehavior']({ openPanelOnActionClick: false });
      } catch (err) {
        console.warn('[AI Exporter Background] Failed to set side panel behavior:', err);
      }
    }
  }

  if (typeof chrome !== 'undefined' && chrome.runtime?.onStartup) {
    chrome.runtime.onStartup.addListener(() => {
      void syncSidePanelBehavior();
      void setupContextMenus();
    });
  }

  if (typeof chrome !== 'undefined' && chrome.runtime?.onInstalled) {
    chrome.runtime.onInstalled.addListener(async (details) => {
      console.log('AI Chat Exporter installed/updated:', details?.reason);

      if (details?.reason === 'install') {
        try {
          await chrome.tabs.create({ url: WELCOME_URL });
        } catch (e) {
          console.warn('[AI Exporter Background] Failed to open welcome page:', e);
        }
      }

      try {
        await chrome.storage.sync.remove('launchMode');
      } catch (e) {
        console.warn('[AI Exporter Background] Failed to remove obsolete launchMode setting:', e);
      }
      await syncSidePanelBehavior();
      await setupContextMenus();

      // Inject content script into existing tabs on install/reload (skip if already active)
      if (typeof chrome !== 'undefined' && chrome.scripting?.executeScript && chrome.tabs?.query) {
        try {
          const tabs = await chrome.tabs.query({ url: ['http://*/*', 'https://*/*'] });
          await Promise.allSettled(
            tabs.map(async (t) => {
              if (!t.id) return;
              if (typeof chrome.tabs.sendMessage === 'function') {
                try {
                  const pong = await chrome.tabs.sendMessage(
                    t.id,
                    { action: 'PING' },
                    { frameId: 0 },
                  );
                  if (pong?.ok) return;
                } catch {
                  // Content script is not active in the top frame yet — inject below.
                }
              }
              await chrome.scripting
                .executeScript({
                  target: { tabId: t.id },
                  files: ['content-scripts/content.js'],
                })
                .catch(() => {});
            }),
          );
        } catch (e) {
          console.warn('[AI Exporter Background] Failed to inject content script on install:', e);
        }
      }
    });
  }

  if (typeof chrome !== 'undefined' && chrome.storage?.onChanged) {
    chrome.storage.onChanged.addListener((changes, areaName) => {
      if (areaName === 'sync' && ('showContextMenu' in changes || 'defaultFormat' in changes)) {
        void setupContextMenus();
      }
    });
  }

  async function performTransfer(target, payload = '', title = 'AI Conversation', autoSend = true) {
    if (NOTE_APP_TARGETS.includes(target)) {
      const syncData = await chrome.storage.sync.get('obsidianVaultName');
      const vault = syncData?.obsidianVaultName || '';
      const appUri = buildAppUri(target, { title, content: payload, vault });

      await chrome.tabs.create({ url: appUri });
      return { success: true, uri: appUri };
    }

    if (!TRANSFER_TARGET_IDS.includes(target)) {
      throw new Error(`Unsupported transfer target: ${target}`);
    }

    const isOversized = (payload || '').length > 7000000; // > 10 chunks of 700KB
    if (isOversized) {
      throw new Error('Transfer payload is too large.');
    }

    const url = PLATFORM_URLS[target] || 'https://chatgpt.com/';
    const tab = await chrome.tabs.create({ url });
    const base = {
      targetPlatform: target,
      url,
      timestamp: Date.now(),
      autoSend,
    };
    let transferStatus = { success: true, truncated: false };
    if (tab && tab.id !== undefined) {
      const key = `xfer_${tab.id}`;
      try {
        await chrome.storage.local.set({ [key]: { ...base, payload } });
      } catch {
        // If truncated, ensure autoSend is false so user can review rather than auto-submitting broken prompt
        transferStatus = await writeChunkedOrTruncated(
          tab.id,
          { ...base, autoSend: false },
          payload,
        );
      }
      pruneTransferKeys();
    } else {
      // No tab id (rare) — legacy singular record so transfer still works.
      try {
        await chrome.storage.local.set({ pendingContinuation: { ...base, payload } });
      } catch {
        await chrome.storage.local.set({
          pendingContinuation: {
            ...base,
            autoSend: false,
            payload: truncatedPayload(payload),
            truncated: true,
          },
        });
        transferStatus = { success: true, truncated: true };
      }
    }
    return transferStatus;
  }

  async function handleTransferContextMenu(targetId, info, tab) {
    let syncData;
    try {
      syncData = await chrome.storage.sync.get([
        'transferAutoSend',
        'selectionPromptTemplate',
        'transferCopyToClipboard',
      ]);
    } catch {
      // Defaults apply
    }
    const autoSend = syncData?.transferAutoSend !== false;
    const copyToClipboard = Boolean(syncData?.transferCopyToClipboard);

    const targetFrameId = typeof info.frameId === 'number' ? info.frameId : undefined;
    let sendOptions = targetFrameId !== undefined ? { frameId: targetFrameId } : undefined;

    let selectedText = info.selectionText ? info.selectionText.trim() : '';

    // If info.selectionText is empty, query content script in tab
    if (!selectedText && tab && tab.id !== undefined) {
      try {
        const selRes = await chrome.tabs.sendMessage(
          tab.id,
          { action: 'GET_CURRENT_SELECTION' },
          sendOptions,
        );
        if (selRes && selRes.success && typeof selRes.selection === 'string') {
          selectedText = selRes.selection.trim();
        }
      } catch {
        if (targetFrameId && targetFrameId !== 0) {
          try {
            const topRes = await chrome.tabs.sendMessage(
              tab.id,
              { action: 'GET_CURRENT_SELECTION' },
              { frameId: 0 },
            );
            if (topRes && topRes.success && typeof topRes.selection === 'string') {
              selectedText = topRes.selection.trim();
            }
          } catch {
            // Ignore
          }
        }
      }
    }

    // 1. Text is selected: format selected text excerpt
    if (selectedText && selectedText.length > 0) {
      const effectiveUrl = info.frameUrl || info.pageUrl || tab.url || '';
      let pageSource = '';
      try {
        if (effectiveUrl) {
          pageSource = new URL(effectiveUrl).hostname;
        }
      } catch {
        pageSource = effectiveUrl;
      }

      const payload = formatSelectionPrompt(selectedText, {
        title: tab.title || '',
        source: pageSource,
        url: effectiveUrl,
        template: syncData?.selectionPromptTemplate,
      });

      if (copyToClipboard && tab?.id !== undefined) {
        try {
          await chrome.tabs.sendMessage(
            tab.id,
            { action: 'COPY_TO_CLIPBOARD', text: payload },
            sendOptions,
          );
        } catch {
          // Ignore
        }
      }

      try {
        await performTransfer(targetId, payload, tab.title || 'AI Selection', autoSend);
      } catch (err) {
        console.error('[AI Exporter Background] Selection transfer failed:', err);
      }
      return;
    }

    // 2. No text selected: ask content script to extract (article or AI chat continuation)
    try {
      let response;
      try {
        response = await chrome.tabs.sendMessage(
          tab.id,
          { action: 'GET_CONTINUATION_PAYLOAD' },
          sendOptions,
        );
      } catch {
        // If content script was not already loaded in the target frame, attempt injection
        if (typeof chrome !== 'undefined' && chrome.scripting?.executeScript) {
          try {
            const scriptTarget =
              targetFrameId !== undefined
                ? { tabId: tab.id, frameIds: [targetFrameId] }
                : { tabId: tab.id };
            await chrome.scripting.executeScript({
              target: scriptTarget,
              files: ['content-scripts/content.js'],
            });
            await new Promise((resolve) => setTimeout(resolve, 150));
            response = await chrome.tabs.sendMessage(
              tab.id,
              { action: 'GET_CONTINUATION_PAYLOAD' },
              sendOptions,
            );
          } catch (injectErr) {
            console.warn('[AI Exporter Background] Script injection retry failed:', injectErr);
          }
        }
      }

      // If subframe failed or returned empty, try fallback to top frame if targetFrameId was not 0
      if ((!response || !response.success) && targetFrameId && targetFrameId !== 0) {
        try {
          response = await chrome.tabs.sendMessage(
            tab.id,
            { action: 'GET_CONTINUATION_PAYLOAD' },
            { frameId: 0 },
          );
          if (response && response.success) {
            sendOptions = { frameId: 0 };
          }
        } catch {
          // Ignore
        }
      }

      if (response && response.success && response.payload) {
        if (copyToClipboard && tab?.id !== undefined) {
          try {
            await chrome.tabs.sendMessage(
              tab.id,
              { action: 'COPY_TO_CLIPBOARD', text: response.payload },
              sendOptions,
            );
          } catch {
            // Ignore
          }
        }
        await performTransfer(targetId, response.payload, tab.title || 'AI Conversation', autoSend);
      } else {
        console.warn(
          '[AI Exporter Background] GET_CONTINUATION_PAYLOAD failed or empty:',
          response?.error,
        );
      }
    } catch (err) {
      console.warn('[AI Exporter Background] Transfer from context menu failed:', err);
    }
  }

  if (typeof chrome !== 'undefined' && chrome.runtime?.onMessage) {
    chrome.runtime.onMessage.addListener((request, sender, sendResponse) => {
      if (request.action === 'OPEN_SIDE_PANEL') {
        void (async () => {
          try {
            const sidePanelApi = typeof chrome !== 'undefined' ? chrome['sidePanel'] : undefined;
            if (sidePanelApi && typeof sidePanelApi['open'] === 'function') {
              let windowId = request.windowId || sender.tab?.windowId;
              if (!windowId) {
                const currentWin = await chrome.windows.getCurrent();
                windowId = currentWin.id;
              }
              await sidePanelApi['open']({ windowId });
              sendResponse({ success: true });
            } else if (
              typeof browser !== 'undefined' &&
              browser.sidebarAction &&
              typeof browser.sidebarAction.open === 'function'
            ) {
              await browser.sidebarAction.open();
              sendResponse({ success: true });
            } else {
              sendResponse({ success: false, error: 'Side panel API unavailable' });
            }
          } catch (err) {
            console.error('[AI Exporter Background] Failed to open side panel:', err);
            sendResponse({ success: false, error: err.message });
          }
        })();
        return true;
      }

      if (request.action === 'TRANSFER_CHAT') {
        void (async () => {
          try {
            const res = await performTransfer(
              request.targetPlatform,
              request.payload || '',
              request.title || 'AI Conversation',
              request.autoSend !== false,
            );
            sendResponse(res);
          } catch (e) {
            console.error('[AI Exporter Background] Transfer failed:', e);
            sendResponse({ success: false, error: e.message });
          }
        })();
        return true;
      }

      if (request.action === 'BATCH_EXPORT_TABS') {
        void (async () => {
          try {
            const mode = request.mode || 'zip';
            const windowId = request.windowId || null;
            const options = request.options || {};
            const targetAi = request.targetAi || null;
            const customPrompt = request.customPrompt || '';

            if (mode === 'ai') {
              const { validTabs, results } = await extractAllTabsData(
                options,
                windowId,
                (processed, total, title) => {
                  chrome.runtime
                    .sendMessage({
                      action: 'BATCH_PROGRESS',
                      processed,
                      total,
                      title,
                    })
                    .catch(() => {});
                },
              );

              const syncData = await chrome.storage.sync.get(['transferAutoSend']);
              const autoSend = syncData?.transferAutoSend !== false;

              const prompt = buildBatchAiPrompt(results, customPrompt);
              const effectiveTarget =
                targetAi && !NOTE_APP_TARGETS.includes(targetAi) ? targetAi : 'chatgpt';
              const transferRes = await performTransfer(
                effectiveTarget,
                prompt,
                `Synthesized Chats (${results.length})`,
                autoSend,
              );

              const result = {
                total: validTabs.length,
                extracted: results.length,
                failed: validTabs.length - results.length,
                truncated: Boolean(transferRes?.truncated),
              };

              if (transferRes?.truncated) {
                chrome.runtime
                  .sendMessage({
                    action: 'BATCH_ERROR',
                    error:
                      'Batch synthesis prompt exceeded storage quota (500K chars) and was truncated.',
                  })
                  .catch(() => {});
                sendResponse({ success: false, error: 'Synthesis prompt truncated', result });
                return;
              }

              chrome.runtime
                .sendMessage({
                  action: 'BATCH_COMPLETE',
                  result,
                })
                .catch(() => {});
              sendResponse({ success: true, result });
              return;
            }

            const result = await batchExportTabs(
              options,
              mode,
              windowId,
              (processed, total, title) => {
                chrome.runtime
                  .sendMessage({
                    action: 'BATCH_PROGRESS',
                    processed,
                    total,
                    title,
                  })
                  .catch(() => {});
              },
            );

            chrome.runtime
              .sendMessage({
                action: 'BATCH_COMPLETE',
                result,
              })
              .catch(() => {});
            sendResponse({ success: true, result });
          } catch (err) {
            console.error('[AI Exporter Background] Batch export failed:', err);
            chrome.runtime
              .sendMessage({
                action: 'BATCH_ERROR',
                error: err.message,
              })
              .catch(() => {});
            sendResponse({ success: false, error: err.message });
          }
        })();
        return true;
      }
    });
  }

  async function getActiveTab() {
    if (typeof chrome === 'undefined' || !chrome.tabs) return null;
    try {
      const [tab] = await chrome.tabs.query({ active: true, lastFocusedWindow: true });
      if (tab) return tab;
    } catch {
      // Ignore
    }
    try {
      const [fallbackTab] = await chrome.tabs.query({ active: true, currentWindow: true });
      return fallbackTab || null;
    } catch {
      return null;
    }
  }

  async function requestTopFramePreview(tab, payload) {
    let response;
    let sourceOrigin = null;
    try {
      const before = await chrome.tabs.get(tab.id);
      response = await chrome.tabs.sendMessage(tab.id, payload, { frameId: 0 });
      if (response?.success) {
        const after = await chrome.tabs.get(tab.id).catch(() => null);
        if (
          before.url === tab.url &&
          after?.url === before.url &&
          /^https?:\/\//i.test(before.url)
        ) {
          sourceOrigin = new URL(before.url).origin;
        }
      }
    } catch (err) {
      console.warn('[AI Exporter Background] Top-frame preview unavailable:', err);
    }
    return { response, sourceOrigin };
  }

  async function requestFramePreview(tabId, payload, frameId) {
    try {
      if (Number.isInteger(frameId)) {
        return await chrome.tabs.sendMessage(tabId, { ...payload, directed: true }, { frameId });
      }
      return await chrome.tabs.sendMessage(tabId, payload);
    } catch (err) {
      console.warn('[AI Exporter Background] Preview unavailable:', err);
      return undefined;
    }
  }

  async function requestPreview(tab, payload) {
    let response;
    let sourceOrigin = null;
    const bestFrame = await discoverBestFrame(tab.id, payload);
    if (bestFrame?.incomplete) {
      response = { success: false, error: 'Frame discovery timed out' };
    } else if (!bestFrame || bestFrame.frameId === 0) {
      ({ response, sourceOrigin } = await requestTopFramePreview(tab, payload));
    } else {
      response = await requestFramePreview(tab.id, payload, bestFrame.frameId);
    }

    // Do not replace a known subframe conversation with the wrapper page's article.
    if ((!bestFrame || bestFrame.frameId === 0) && !response?.success) {
      sourceOrigin = null;
      response = await requestFramePreview(tab.id, payload);
    }

    return {
      response,
      previewSourceTabId: sourceOrigin && Number.isInteger(tab.id) ? tab.id : null,
      previewSourceTabOrigin: sourceOrigin,
      previewSourceTabVerified: Boolean(sourceOrigin && Number.isInteger(tab.id)),
    };
  }

  async function openCommandPreview(tab, previewPath, format, preview) {
    const { response, previewSourceTabId, previewSourceTabOrigin, previewSourceTabVerified } =
      preview;
    if (response && response.success) {
      await openPreviewRequest(
        { url: chrome.runtime.getURL(previewPath) },
        {
          previewConversation: response.conversation || null,
          previewContent: response.content,
          previewTitle: tab.title || 'AI Conversation',
          previewFormat: format,
          previewFilename: null,
          previewSourceTabId,
          previewSourceTabOrigin,
          previewSourceTabVerified,
          autoPrint: format === 'pdf',
          autoDownloadPng: format === 'png',
        },
      );
    } else {
      try {
        await chrome.tabs.sendMessage(
          tab.id,
          {
            action: 'SHOW_TOAST',
            message: 'Unable to open preview. Please try again.',
            toastType: 'error',
          },
          { frameId: 0 },
        );
      } catch (err) {
        console.warn('[AI Exporter Background] Preview notice unavailable:', err);
      }
    }
  }

  async function handleCommand(
    command,
    previewPath = 'preview.html',
    format = 'markdown',
    targetTab = null,
  ) {
    const tab = targetTab || (await getActiveTab());
    if (!tab || !tab.id) return;

    if (command === 'copy_markdown' || command === 'copy_format') {
      try {
        await chrome.tabs.sendMessage(tab.id, {
          action: 'EXECUTE_SHORTCUT',
          shortcutAction: command,
          format,
        });
      } catch (err) {
        console.warn(`[AI Exporter Background] Shortcut ${command} failed:`, err);
      }
    } else if (command === 'download_markdown' || command === 'download_format') {
      if (format === 'pdf' || format === 'png') {
        await handleCommand('open_preview', previewPath, format, tab);
        return;
      }

      try {
        await chrome.tabs.sendMessage(tab.id, {
          action: 'EXECUTE_SHORTCUT',
          shortcutAction: command,
          format,
        });
      } catch (err) {
        console.warn(`[AI Exporter Background] Shortcut ${command} failed:`, err);
      }
    } else if (command === 'open_preview') {
      try {
        const settings = await getPreviewSettings();
        const preview = await requestPreview(tab, {
          action: 'COPY_CHAT',
          // The preview applies the attachments option itself, so it needs them all.
          includeAttachments: true,
          format: format === 'pdf' ? 'html' : 'markdown',
          parserMode: settings?.parserMode || 'auto',
          articleEngine: settings?.articleEngine || 'auto',
        });
        await openCommandPreview(tab, previewPath, format, preview);
      } catch (err) {
        console.warn('[AI Exporter Background] Shortcut open_preview failed:', err);
      }
    }
  }

  if (typeof chrome !== 'undefined' && chrome.commands?.onCommand) {
    chrome.commands.onCommand.addListener(async (command) => {
      if (command === 'copy_json') {
        void handleCommand('copy_format', 'preview.html', 'json');
      } else if (command === 'download_pdf') {
        void handleCommand('open_preview', 'preview.html', 'pdf');
      } else if (command === 'open_sidepanel') {
        const tab = await getActiveTab();
        if (tab?.windowId && chrome.sidePanel?.open) {
          void chrome.sidePanel.open({ windowId: tab.windowId }).catch(() => {});
        }
      } else if (command === 'transfer_last_target') {
        const tab = await getActiveTab();
        if (!tab?.id) return;
        let targetId = 'claude';
        try {
          const syncData = await chrome.storage.sync.get('lastTransferTarget');
          if (
            syncData?.lastTransferTarget &&
            TRANSFER_TARGET_IDS.includes(syncData.lastTransferTarget)
          ) {
            targetId = syncData.lastTransferTarget;
          }
        } catch {
          // Use default target
        }
        await handleTransferContextMenu(targetId, {}, tab);
      } else {
        void handleCommand(command, 'preview.html', 'markdown');
      }
    });
  }

  if (typeof chrome !== 'undefined' && chrome.contextMenus?.onClicked) {
    chrome.contextMenus.onClicked.addListener(async (info, tab) => {
      if (info.menuItemId === 'ai-exporter-copy-markdown') {
        let format = lastKnownDefaultFormat || 'markdown';
        try {
          const syncData = await chrome.storage.sync.get('defaultFormat');
          if (syncData?.defaultFormat) format = syncData.defaultFormat;
        } catch {
          // Use last known format
        }
        const copyFormat = ['markdown', 'text', 'json', 'html'].includes(format)
          ? format
          : 'markdown';
        void handleCommand('copy_format', 'preview.html', copyFormat, tab);
      } else if (info.menuItemId === 'ai-exporter-download-markdown') {
        let format = lastKnownDefaultFormat || 'markdown';
        try {
          const syncData = await chrome.storage.sync.get('defaultFormat');
          if (syncData?.defaultFormat) format = syncData.defaultFormat;
        } catch {
          // Use last known format
        }
        void handleCommand('download_format', 'preview.html', format, tab);
      } else if (info.menuItemId === 'ai-exporter-open-preview') {
        void handleCommand('open_preview', 'preview.html', 'markdown', tab);
      } else if (
        typeof info.menuItemId === 'string' &&
        info.menuItemId.startsWith('ai-exporter-transfer-')
      ) {
        const targetId = info.menuItemId.replace('ai-exporter-transfer-', '');
        if (!TRANSFER_TARGET_IDS.includes(targetId)) return;

        const currentTab = tab || (await getActiveTab());
        if (!currentTab || !currentTab.id) return;

        await handleTransferContextMenu(targetId, info, currentTab);
      }
    });
  }

  // Quota fallback: chunk the payload across tab-scoped keys, else store an
  // honestly-marked truncation. Limits mirror content/transfer/records.js.
  async function writeChunkedOrTruncated(tabId, base, payload) {
    const key = `xfer_${tabId}`;
    const parts = [];
    for (let i = 0; i < payload.length; i += 700000) {
      parts.push(payload.slice(i, i + 700000));
    }
    if (parts.length > 1 && parts.length <= 10) {
      const obj = { [key]: { ...base, chunked: true, count: parts.length } };
      parts.forEach((part, i) => {
        obj[`xfer_${tabId}_c${i}`] = part;
      });
      try {
        await chrome.storage.local.set(obj);
        return { success: true, truncated: false };
      } catch {
        // Fall through to truncation
      }
    }
    await chrome.storage.local.set({
      [key]: { ...base, payload: truncatedPayload(payload), truncated: true },
    });
    return { success: true, truncated: true };
  }

  function truncatedPayload(payload) {
    return `${(payload || '').slice(0, 500000)}\n\n[Truncated: conversation too large to transfer in full.]`;
  }

  // Best-effort cleanup of other tabs' records. Only expired entries are
  // removed, so a concurrent fresh transfer is never touched.
  function pruneTransferKeys() {
    void (async () => {
      try {
        const dump = (await chrome.storage.local.get(null)) || {};
        const now = Date.now();
        const dead = [];
        for (const [k, v] of Object.entries(dump)) {
          if (!k.startsWith('xfer_') || k.includes('_c')) continue;
          if (!v || typeof v !== 'object' || now - (v.timestamp || 0) >= 300000) {
            dead.push(k);
            const tabId = k.slice('xfer_'.length);
            for (const ck of Object.keys(dump)) {
              if (ck.startsWith(`xfer_${tabId}_c`)) dead.push(ck);
            }
          }
        }
        if (dead.length > 0) await chrome.storage.local.remove(dead);
      } catch {
        // Ignore
      }
    })();
  }

  // Nudge the target tab once it finishes loading so late-hydrating
  // composers (React/SPA) get a retry even if document_idle fired early.
  if (typeof chrome !== 'undefined' && chrome.tabs?.onUpdated) {
    chrome.tabs.onUpdated.addListener(async (tabId, changeInfo) => {
      if (!changeInfo || changeInfo.status !== 'complete') return;
      try {
        const key = `xfer_${tabId}`;
        const res = await chrome.storage.local.get(key);
        const data = res && res[key];
        if (!data || Date.now() - (data.timestamp || 0) > 300000) return;
        chrome.tabs.sendMessage(tabId, { action: 'TRY_TRANSFER_INJECT', key }).catch(() => {});
      } catch {
        // Ignore
      }
    });
  }
});
