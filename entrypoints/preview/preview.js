import { readPreviewRequest } from '../../content/utils/preview-request.js';
import { NOTE_APP_TARGETS } from '../../content/utils/uri-transfer.js';
import { MarkdownFormatter } from '../../content/formatters/markdown.js';
import { TextFormatter } from '../../content/formatters/text.js';
import { JsonFormatter } from '../../content/formatters/json.js';
import { OpenWebUIFormatter } from '../../content/formatters/openwebui.js';
import { HtmlFormatter } from '../../content/formatters/html.js';
import { DocFormatter } from '../../content/formatters/doc.js';
import { ImageFormatter } from '../../content/formatters/image.js';
import {
  getPromptBreakIndices,
  isArticleConversation,
  normalizeMessageNumbering,
  syncNumberingControlForToc,
} from '../../content/formatters/base.js';
import {
  ContinuationFormatter,
  stripEncodedImages,
} from '../../content/formatters/continuation.js';
import { stripImages } from '../../content/utils/strip-images.js';
import { stripThinking } from '../../content/utils/strip-thinking.js';
import { applyAttachmentOption } from '../../content/utils/strip-attachments.js';
import createDOMPurify from 'dompurify';
import { sanitizeHtml } from '../../content/utils/sanitizer.js';
import { katexCss, prismCss } from '../../content/lib/assets.js';
import { initI18n, applyI18n, t } from '../../content/utils/i18n.js';
import {
  formatFilename,
  resolveConversationTitle,
  DEFAULT_FILENAME_TEMPLATE,
} from '../../content/utils/filename.js';
import { buildPlatformSupportIssueUrl } from '../../content/utils/feedback.js';
import {
  getExportOptions,
  applyExportOptionChanges,
  resolveExportTheme,
} from '../../content/utils/preferences.js';
import {
  initTooltips,
  registerShortcutHandler,
  createShortcutSheet,
} from '../../content/utils/ui-shortcuts.js';
import renderMathInElement from 'katex/dist/contrib/auto-render.mjs';
import Prism from 'prismjs';
import 'prismjs/components/prism-c.min.js';
import 'prismjs/components/prism-cpp.min.js';
import 'prismjs/components/prism-csharp.min.js';
import 'prismjs/components/prism-java.min.js';
import 'prismjs/components/prism-python.min.js';
import 'prismjs/components/prism-bash.min.js';
import 'prismjs/components/prism-json.min.js';
import 'prismjs/components/prism-typescript.min.js';
import 'prismjs/components/prism-go.min.js';
import 'prismjs/components/prism-rust.min.js';
import 'prismjs/components/prism-markup-templating.min.js';
import 'prismjs/components/prism-php.min.js';
import 'prismjs/components/prism-ruby.min.js';
import 'prismjs/components/prism-sql.min.js';
import 'prismjs/components/prism-yaml.min.js';
import 'prismjs/components/prism-toml.min.js';
import 'prismjs/components/prism-markdown.min.js';
import 'prismjs/components/prism-latex.min.js';
import 'prismjs/components/prism-swift.min.js';
import 'prismjs/components/prism-kotlin.min.js';
import 'prismjs/components/prism-elixir.min.js';
import 'prismjs/components/prism-haskell.min.js';
import 'prismjs/components/prism-lua.min.js';
import 'prismjs/components/prism-matlab.min.js';
import 'prismjs/components/prism-diff.min.js';
import 'prismjs/components/prism-docker.min.js';
import 'prismjs/components/prism-nginx.min.js';
import 'prismjs/components/prism-r.min.js';
import 'prismjs/components/prism-scala.min.js';
import 'prismjs/components/prism-powershell.min.js';
import 'prismjs/components/prism-batch.min.js';
import 'prismjs/components/prism-ini.min.js';

function injectPreviewStyles(doc) {
  if (!doc || !doc.head) return;
  if (!doc.getElementById('katex-preview-style')) {
    const linkKaTeX = doc.createElement('link');
    linkKaTeX.id = 'katex-preview-style';
    linkKaTeX.rel = 'stylesheet';
    linkKaTeX.href = chrome.runtime.getURL('content/lib/katex/katex.min.css');
    doc.head.appendChild(linkKaTeX);
  }
  if (!doc.getElementById('prism-preview-style')) {
    const linkPrism = doc.createElement('link');
    linkPrism.id = 'prism-preview-style';
    linkPrism.rel = 'stylesheet';
    linkPrism.href = chrome.runtime.getURL('content/lib/prismjs/prism-tomorrow.min.css');
    doc.head.appendChild(linkPrism);
  }
}

function hasUnsafeSourceResources(root) {
  for (const element of root.querySelectorAll(
    '[src], [poster], [background], svg image, svg use',
  )) {
    const url =
      element.getAttribute('src') ||
      element.getAttribute('poster') ||
      element.getAttribute('background') ||
      element.getAttribute('href') ||
      element.getAttribute('xlink:href') ||
      '';
    if (url && !/^(?:data:image\/|#)/i.test(url.trim())) return true;
  }

  return false;
}

function getPrintApi() {
  return globalThis.browser ?? globalThis.chrome ?? null;
}

function copySourcePrintStyles(doc, head) {
  for (const source of doc.head.querySelectorAll('style')) {
    const style = doc.createElement('style');
    style.textContent = source.textContent;
    if (source.media) style.media = source.media;
    head.appendChild(style);
  }
}

function prepareSourcePrintStyles(doc, root, head) {
  const runtime = getPrintApi()?.runtime;
  if (typeof runtime?.getURL !== 'function') return false;
  // Reuse the bundled CSS, without relative font paths or external stylesheet loads.
  const katexUrl = runtime.getURL('content/lib/katex/katex.min.css');
  const prismUrl = runtime.getURL('content/lib/prismjs/prism-tomorrow.min.css');
  for (const link of doc.querySelectorAll('link[rel~="stylesheet" i]')) {
    const href = link.getAttribute('href');
    if (href !== katexUrl && href !== prismUrl) return false;
  }

  copySourcePrintStyles(doc, head);
  for (const style of root.querySelectorAll('style')) {
    if (/<\/style/i.test(style.textContent)) return false;
    if (katexCss) style.textContent = style.textContent.replace(katexCss, '');
    if (prismCss) style.textContent = style.textContent.replace(prismCss, '');
  }
  // querySelectorAll only visits descendants. Check the root's inline style too.
  for (const element of [root, ...root.querySelectorAll('style, [style]')]) {
    const css = element.matches('style') ? element.textContent : element.getAttribute('style');
    // Keep the existing preview for CSS that could request additional resources.
    if (/@import\b|url\s*\(|image-set\s*\(/i.test(css)) return false;
  }

  const vendorStyle = doc.createElement('style');
  vendorStyle.textContent =
    katexCss.replace(
      /url\(fonts\/([^)]*)\)/g,
      (_, font) => 'url("' + runtime.getURL('content/lib/katex/fonts/' + font) + '")',
    ) +
    '\n' +
    prismCss;
  head.appendChild(vendorStyle);

  return true;
}

function addSourcePrintPolicy(doc, head) {
  const charset = doc.createElement('meta');
  charset.setAttribute('charset', 'utf-8');
  const referrer = doc.createElement('meta');
  referrer.name = 'referrer';
  referrer.content = 'no-referrer';
  const policy = doc.createElement('meta');
  policy.httpEquiv = 'Content-Security-Policy';
  policy.content =
    "default-src 'none'; style-src 'unsafe-inline'; img-src data:; " +
    "font-src data: chrome-extension: moz-extension:; base-uri 'none'; form-action 'none'";
  head.prepend(charset, policy, referrer);
}

function addSourcePrintProbe(doc, root, head) {
  // Test both style elements and inline attributes against the inherited source CSP.
  const probeStyle = doc.createElement('style');
  probeStyle.textContent = '#ace-print-style-probe { width: 37px; }';
  head.appendChild(probeStyle);
  const probe = doc.createElement('div');
  probe.id = 'ace-print-style-probe';
  probe.setAttribute('style', 'height: 19px;');
  root.querySelector('body').appendChild(probe);
}

// The source page must never load conversation-provided resources with its own credentials.
function createSourcePrintDocument(doc) {
  if (!doc.head || !doc.body || !doc.defaultView) return null;
  if (doc.querySelector('iframe, object, embed, audio, video, source, track, [srcset]'))
    return null;
  if (hasUnsafeSourceResources(doc)) return null;

  // Sanitize only a detached copy. Build the surrounding document from known fields.
  const purify = createDOMPurify(doc.defaultView);
  if (!purify.isSupported) return null;
  const body = doc.body.cloneNode(true);
  purify.sanitize(body, { IN_PLACE: true });
  body.querySelectorAll('img').forEach((image) => image.setAttribute('loading', 'eager'));

  const root = doc.createElement('html');
  const head = doc.createElement('head');
  const title = doc.createElement('title');
  title.textContent = doc.title;
  head.appendChild(title);
  for (const name of ['lang', 'dir', 'class', 'data-theme', 'style']) {
    const value = doc.documentElement.getAttribute(name);
    if (value?.trim()) root.setAttribute(name, value);
  }
  root.append(head, body);

  if (!prepareSourcePrintStyles(doc, root, head)) return null;
  addSourcePrintPolicy(doc, head);
  addSourcePrintProbe(doc, root, head);
  // Unicode mode matches lone surrogates without splitting valid pairs.
  return { srcdoc: root.outerHTML.replace(/[\uD800-\uDFFF]/gu, '\uFFFD') };
}

// This function runs in the source tab, so it must not depend on extension-page closures.
async function printInSourceTab({ srcdoc }, title, expectedOrigin) {
  const frameId = 'ace-isolated-print-frame';
  const matchesOrigin = () => window.location.origin === expectedOrigin;

  if (!matchesOrigin()) return 'fallback';
  const deadline = Date.now() + 60000;
  while (document.getElementById(frameId)) {
    if (Date.now() >= deadline) return 'busy';
    await new Promise((resolve) => setTimeout(resolve, 250));
    if (!matchesOrigin()) return 'fallback';
  }

  const frame = document.createElement('iframe');
  frame.id = frameId;
  frame.setAttribute('sandbox', 'allow-same-origin allow-modals');
  frame.referrerPolicy = 'no-referrer';
  frame.style.cssText =
    'position:fixed;left:-9999px;top:0;width:800px;height:600px;border:0;opacity:0;pointer-events:none;';

  let previousTitle = null;
  let temporaryTitle;
  let cleaned = false;
  let loadTimer;
  let recoveryTimer;
  let printWindow;
  let printStarted = false;
  let printReturned = false;

  function markPrintStart() {
    printStarted = true;
  }

  function printMediaActive() {
    return printWindow.matchMedia('print').matches || window.matchMedia('print').matches;
  }

  function cleanup() {
    if (cleaned) return;
    cleaned = true;
    clearTimeout(loadTimer);
    clearTimeout(recoveryTimer);
    printWindow?.removeEventListener('beforeprint', markPrintStart);
    printWindow?.removeEventListener('afterprint', cleanup);
    window.removeEventListener('afterprint', cleanup);
    window.removeEventListener('pagehide', cleanup);
    window.removeEventListener('focus', scheduleRecovery);
    document.removeEventListener('visibilitychange', scheduleRecovery);
    document.removeEventListener('pointerdown', onInteraction, true);
    document.removeEventListener('keydown', onInteraction, true);
    frame.removeEventListener('ace-reset-source-print', resetPrint);
    // Only restore our temporary value. Preserve a new title from the site.
    if (previousTitle !== null && document.title === temporaryTitle) document.title = previousTitle;
    frame.remove();
  }

  function resetPrint() {
    if (printReturned && !printMediaActive()) cleanup();
  }

  function recoverIfActivePage() {
    if (document.visibilityState === 'visible' && document.hasFocus()) resetPrint();
  }

  // A native dialog can outlive print(). Wait for the source page to regain focus
  // or receive real input instead of destroying its frame on a fixed deadline.
  function scheduleRecovery(event) {
    if (!event.isTrusted || !printStarted) return;
    clearTimeout(recoveryTimer);
    recoveryTimer = setTimeout(recoverIfActivePage, 750);
  }

  function onInteraction(event) {
    if (event.isTrusted && printStarted) recoverIfActivePage();
  }

  function observePrint() {
    printWindow.addEventListener('beforeprint', markPrintStart, { once: true });
    printWindow.addEventListener('afterprint', cleanup, { once: true });
    window.addEventListener('afterprint', cleanup, { once: true });
    window.addEventListener('pagehide', cleanup, { once: true });
    window.addEventListener('focus', scheduleRecovery);
    document.addEventListener('visibilitychange', scheduleRecovery);
    document.addEventListener('pointerdown', onInteraction, true);
    document.addEventListener('keydown', onInteraction, true);
    frame.addEventListener('ace-reset-source-print', resetPrint);
  }

  async function loadFrame() {
    const loaded = new Promise((resolve) => {
      frame.addEventListener('load', () => resolve(true), { once: true });
      loadTimer = setTimeout(() => resolve(false), 10000);
    });
    frame.srcdoc = '<!DOCTYPE html>\n' + srcdoc;
    document.body.appendChild(frame);
    if (!(await loaded)) return false;
    clearTimeout(loadTimer);
    return true;
  }

  function hasPrintStyles(printDoc) {
    const probe = printDoc?.getElementById('ace-print-style-probe');
    if (!probe || !printWindow) return false;
    const probeStyle = printWindow.getComputedStyle(probe);
    if (
      probeStyle.width !== '37px' ||
      probeStyle.height !== '19px' ||
      Array.from(printDoc.querySelectorAll('style')).some((style) => !style.sheet)
    ) {
      return false;
    }
    probe.remove();
    return true;
  }

  async function waitForPrintFonts(printDoc) {
    if (!printDoc.fonts) return true;
    const fontsReady = await Promise.race([
      printDoc.fonts.ready.then(() => true),
      new Promise((resolve) => {
        loadTimer = setTimeout(() => resolve(false), 10000);
      }),
    ]);
    clearTimeout(loadTimer);
    return fontsReady && !Array.from(printDoc.fonts).some((font) => font.status === 'error');
  }

  async function preparePrintDocument() {
    printWindow = frame.contentWindow;
    const printDoc = frame.contentDocument;
    if (!hasPrintStyles(printDoc)) return false;
    if (!(await waitForPrintFonts(printDoc))) return false;
    if (Array.from(printDoc.images).some((image) => !image.complete || !image.naturalWidth)) {
      return false;
    }
    return matchesOrigin() && frame.isConnected;
  }

  async function triggerNativePrint() {
    previousTitle = document.title;
    document.title = title;
    // Reading it back accounts for whitespace normalization in the title setter.
    temporaryTitle = document.title;
    observePrint();
    await new Promise((resolve) => setTimeout(resolve, 50));
    if (cleaned || !frame.isConnected || !matchesOrigin()) {
      cleanup();
      return 'fallback';
    }
    printWindow.focus();
    printWindow.print();
    printReturned = true;
    // A sandbox may silently refuse print() without either print event.
    if (!cleaned && !printStarted && !printMediaActive()) {
      await new Promise((resolve) => setTimeout(resolve, 1000));
    }
    if (cleaned || printStarted) return 'printed';
    if (printMediaActive()) {
      markPrintStart();
      return 'printed';
    }
    cleanup();
    return 'fallback';
  }

  try {
    if (!(await loadFrame())) return 'fallback';
    if (!(await preparePrintDocument())) return 'fallback';
    return await triggerNativePrint();
  } catch (err) {
    console.warn('[ACE] Isolated print unavailable:', err);
    cleanup();
    return 'fallback';
  } finally {
    if (previousTitle === null || cleaned) cleanup();
  }
}

// Runs in the source tab only after the user confirms that native print has closed.
function resetSourcePrint(expectedOrigin) {
  if (window.location.origin !== expectedOrigin) return false;
  const frame = document.getElementById('ace-isolated-print-frame');
  if (!frame) return true;
  frame.dispatchEvent(new Event('ace-reset-source-print'));
  return !frame.isConnected;
}

function applyTheme(theme, targetDoc = document) {
  if (!targetDoc || !targetDoc.documentElement) return;
  if (theme && theme !== 'system') {
    targetDoc.documentElement.setAttribute('data-theme', theme);
  } else {
    targetDoc.documentElement.removeAttribute('data-theme');
  }
}

document.addEventListener('DOMContentLoaded', async () => {
  if (window.self !== window.top) {
    document.documentElement.classList.add('in-iframe');
  }

  await initI18n();
  applyI18n();

  const titleEl = document.getElementById('preview-title');
  const filenameInput = document.getElementById('preview-filename-input');
  const codeEl = document.getElementById('preview-code');
  const copyBtn = document.getElementById('copy-btn');
  const downloadBtn = document.getElementById('download-btn');
  const printBtn = document.getElementById('print-btn');
  const formatTabsContainer = document.getElementById('format-tabs');

  let cachedPngBlob = null;
  let pngCacheGeneration = 0;
  function invalidatePngCache() {
    cachedPngBlob = null;
    pngCacheGeneration += 1;
  }

  const pngWarningBanner = document.getElementById('png-warning-banner');
  const pngQualityCheckbox = document.getElementById('png-quality-checkbox');
  const pngSplitCheckbox = document.getElementById('png-split-checkbox');
  const includeImagesCheckbox = document.getElementById('include-images-checkbox');
  const includeAttachmentsCheckbox = document.getElementById('include-attachments-checkbox');
  const includeThinkingCheckbox = document.getElementById('include-thinking-checkbox');
  const includeTimestampsCheckbox = document.getElementById('include-timestamps-checkbox');
  const previewNumberingSelect = document.getElementById('preview-numbering-select');
  const optionsMenuBtn = document.getElementById('options-menu-btn');
  const optionsMenu = document.getElementById('options-menu');

  if (pngQualityCheckbox) {
    pngQualityCheckbox.addEventListener('change', () => {
      invalidatePngCache();
    });
  }
  if (pngSplitCheckbox) {
    pngSplitCheckbox.addEventListener('change', () => {
      invalidatePngCache();
      if (typeof chrome !== 'undefined' && chrome.storage?.sync) {
        chrome.storage.sync.set({ splitLongPng: pngSplitCheckbox.checked });
      }
    });
  }
  if (includeImagesCheckbox) {
    includeImagesCheckbox.addEventListener('change', () => {
      invalidatePngCache();
      recalculateContent();
    });
  }
  if (includeThinkingCheckbox) {
    includeThinkingCheckbox.addEventListener('change', () => {
      invalidatePngCache();
      recalculateContent();
    });
  }
  if (includeAttachmentsCheckbox) {
    includeAttachmentsCheckbox.addEventListener('change', () => {
      invalidatePngCache();
      recalculateContent();
    });
  }
  if (includeTimestampsCheckbox) {
    includeTimestampsCheckbox.addEventListener('change', () => {
      exportOptions.includeTimestamps = includeTimestampsCheckbox.checked;
      invalidatePngCache();
      recalculateContent();
    });
  }
  if (previewNumberingSelect) {
    previewNumberingSelect.addEventListener('change', () => {
      exportOptions.messageNumbering = previewNumberingSelect.value;
      invalidatePngCache();
      recalculateContent();
    });
  }

  // Single Options menu: toggle on button, close on outside click / Escape.
  // Interacting with items inside keeps it open for multi-toggle flows.
  if (optionsMenuBtn && optionsMenu) {
    optionsMenuBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      const willOpen = optionsMenu.classList.contains('hidden');
      optionsMenu.classList.toggle('hidden');
      optionsMenuBtn.setAttribute('aria-expanded', String(willOpen));
    });
    document.addEventListener('click', (e) => {
      if (!optionsMenu.classList.contains('hidden') && !optionsMenu.contains(e.target)) {
        optionsMenu.classList.add('hidden');
        optionsMenuBtn.setAttribute('aria-expanded', 'false');
      }
    });
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && !optionsMenu.classList.contains('hidden')) {
        optionsMenu.classList.add('hidden');
        optionsMenuBtn.setAttribute('aria-expanded', 'false');
      }
    });
  }

  const codeWrapper = document.getElementById('code-wrapper');
  const renderWrapper = document.getElementById('render-wrapper');
  const previewRendered = document.getElementById('preview-rendered');

  const markdownFormatter = new MarkdownFormatter();
  const textFormatter = new TextFormatter();
  const jsonFormatter = new JsonFormatter();
  const openwebuiFormatter = new OpenWebUIFormatter();
  const htmlFormatter = new HtmlFormatter();
  const docFormatter = new DocFormatter();
  const imageFormatter = new ImageFormatter();
  const continuationFormatter = new ContinuationFormatter();

  const transferBtn = document.getElementById('transfer-btn');
  const transferTargetSelect = document.getElementById('transfer-target-select');

  let exportOptions = await getExportOptions();
  let uiTheme = exportOptions.uiTheme;
  let currentExportTheme = exportOptions.theme;
  applyTheme(uiTheme, document);

  const normalizeThemeForDropdown = (theme) => {
    if (theme === 'dark') return 'modern-dark';
    if (theme === 'light') return 'modern-light';
    return theme || 'same';
  };

  const previewThemeSelect = document.getElementById('preview-theme-select');
  if (previewThemeSelect) {
    previewThemeSelect.value = normalizeThemeForDropdown(exportOptions.exportTheme);
    previewThemeSelect.addEventListener('change', () => {
      const selected = previewThemeSelect.value;
      exportOptions.exportTheme = selected;
      currentExportTheme = resolveExportTheme(selected, uiTheme);
      exportOptions.theme = currentExportTheme;
      chrome.storage.sync.set({ exportTheme: selected });
      syncThemeToIframe(currentExportTheme);
      invalidatePngCache();
      recalculateContent();
    });
  }

  if (previewNumberingSelect) {
    previewNumberingSelect.value = normalizeMessageNumbering(exportOptions.messageNumbering);
    exportOptions.messageNumbering = syncNumberingControlForToc(
      previewNumberingSelect,
      exportOptions.includeToc !== false,
    );
  }
  if (includeThinkingCheckbox) {
    includeThinkingCheckbox.checked = exportOptions.includeThinking !== false;
  }
  if (includeAttachmentsCheckbox) {
    includeAttachmentsCheckbox.checked = exportOptions.includeAttachments !== false;
  }
  if (includeTimestampsCheckbox) {
    includeTimestampsCheckbox.checked = exportOptions.includeTimestamps !== false;
  }

  let currentActiveTab = 'html-render';

  const syncThemeToIframe = (theme) => {
    const resolved = theme || currentExportTheme;
    try {
      if (previewRendered && previewRendered.contentWindow) {
        previewRendered.contentWindow.postMessage(
          { action: 'setTheme', theme: resolved },
          window.location.origin,
        );
      }
    } catch {
      // Ignore iframe postMessage error
    }
    try {
      const doc =
        previewRendered.contentDocument ||
        (previewRendered.contentWindow && previewRendered.contentWindow.document);
      if (!doc || !doc.documentElement) return;
      const themeDropdown = doc.getElementById('theme-select-dropdown');
      if (resolved && resolved !== 'system') {
        doc.documentElement.dataset.theme = resolved;
        if (themeDropdown) themeDropdown.value = resolved;
      } else {
        const isDark = window.matchMedia('(prefers-color-scheme: dark)').matches;
        const fallback = isDark ? 'modern-dark' : 'modern-light';
        doc.documentElement.dataset.theme = fallback;
        if (themeDropdown) themeDropdown.value = fallback;
      }
    } catch {
      // Ignore iframe DOM access error
    }
  };

  if (typeof chrome !== 'undefined' && chrome.storage && chrome.storage.onChanged) {
    chrome.storage.onChanged.addListener((changes, areaName) => {
      if (areaName === 'sync' && applyExportOptionChanges(exportOptions, changes)) {
        if (changes.theme || changes.exportTheme) {
          uiTheme = exportOptions.uiTheme;
          currentExportTheme = exportOptions.theme;
          applyTheme(uiTheme, document);
          if (previewThemeSelect)
            previewThemeSelect.value = normalizeThemeForDropdown(exportOptions.exportTheme);
          syncThemeToIframe(currentExportTheme);
        }
        if (changes.messageNumbering && previewNumberingSelect) {
          exportOptions.messageNumbering = normalizeMessageNumbering(
            changes.messageNumbering.newValue,
          );
          previewNumberingSelect.value = exportOptions.messageNumbering;
        }
        if (changes.includeThinking && includeThinkingCheckbox) {
          includeThinkingCheckbox.checked = exportOptions.includeThinking !== false;
        }
        if (changes.includeAttachments && includeAttachmentsCheckbox) {
          includeAttachmentsCheckbox.checked = exportOptions.includeAttachments !== false;
        }
        if (changes.includeTimestamps && includeTimestampsCheckbox) {
          includeTimestampsCheckbox.checked = exportOptions.includeTimestamps !== false;
        }
        if (changes.includeToc) {
          const tocEl = document.getElementById('include-toc-checkbox');
          if (tocEl) tocEl.checked = exportOptions.includeToc !== false;
        }
        if ((changes.includeToc || changes.messageNumbering) && previewNumberingSelect) {
          exportOptions.messageNumbering = syncNumberingControlForToc(
            previewNumberingSelect,
            exportOptions.includeToc !== false,
          );
        }
        if (changes.pageBreakPerPrompt) {
          const pbEl = document.getElementById('page-break-prompt-checkbox');
          if (pbEl) pbEl.checked = exportOptions.pageBreakPerPrompt === true;
        }
        invalidatePngCache();
        recalculateContent();
      }
    });
  }

  const systemColorScheme =
    typeof window !== 'undefined' && typeof window.matchMedia === 'function'
      ? window.matchMedia('(prefers-color-scheme: dark)')
      : null;
  if (systemColorScheme && typeof systemColorScheme.addEventListener === 'function') {
    systemColorScheme.addEventListener('change', () => {
      if (exportOptions.exportTheme !== 'same') return;
      const resolved = resolveExportTheme('same', exportOptions.uiTheme);
      if (resolved === currentExportTheme) return;
      currentExportTheme = resolved;
      exportOptions.theme = resolved;
      syncThemeToIframe(resolved);
      invalidatePngCache();
      recalculateContent();
    });
  }

  let conversation = null;
  let title = 'Untitled Chat';
  let initialFormat;
  let previewFilename = null;
  let previewSourceTabId = null;
  let previewSourceTabOrigin = null;
  let effectiveFilename = null;

  let htmlContent = '';
  let markdownContent = '';
  let textContent = '';
  let jsonContent = '';
  let openwebuiContent = '';
  let docContent = '';

  let activeContent = '';
  let activeExtension = 'html';

  let currentBlobUrl = null;

  const getCleanPdfTitle = () => {
    const raw =
      (filenameInput ? filenameInput.value.trim() : '') ||
      previewFilename ||
      effectiveFilename ||
      conversation?.title ||
      title ||
      'AI Chat Export';
    return raw.replace(/\.pdf$/i, '').trim() || 'AI Chat Export';
  };

  const syncIframeDocTitle = (cleanTitle) => {
    const titleToSet = cleanTitle || getCleanPdfTitle();
    try {
      const doc =
        previewRendered?.contentDocument ||
        (previewRendered?.contentWindow && previewRendered.contentWindow.document);
      if (doc) {
        doc.title = titleToSet;
      }
    } catch {
      // Ignore iframe access error
    }
  };

  const setIframeContent = (content) => {
    if (currentBlobUrl) {
      URL.revokeObjectURL(currentBlobUrl);
      currentBlobUrl = null;
    }

    const parser = new DOMParser();
    const parsedDoc = parser.parseFromString(content, 'text/html');
    parsedDoc.querySelectorAll('script').forEach((el) => el.remove());
    parsedDoc.querySelectorAll('*').forEach((el) => {
      for (const attr of Array.from(el.attributes)) {
        const name = attr.name.toLowerCase();
        if (name.startsWith('on')) {
          el.removeAttribute(attr.name);
        } else if (
          name === 'href' ||
          name === 'src' ||
          name === 'action' ||
          name === 'formaction'
        ) {
          const normalized = Array.from(attr.value)
            .filter((ch) => {
              const code = ch.charCodeAt(0);
              return code > 32 && code !== 127;
            })
            .join('')
            .toLowerCase();
          if (name === 'src') {
            if (!/^(?:https?:|data:image\/|blob:|\/|\.\/)/i.test(normalized)) {
              el.removeAttribute(attr.name);
            }
          } else if (!/^(?:https?:|mailto:|tel:|#|\/|\.\/)/i.test(normalized)) {
            el.removeAttribute(attr.name);
          }
        }
      }
    });
    const cleanForPreview = `<!DOCTYPE html>\n${parsedDoc.documentElement.outerHTML}`;
    const blob = new Blob([cleanForPreview], { type: 'text/html' });
    currentBlobUrl = URL.createObjectURL(blob);
    previewRendered.src = currentBlobUrl;
  };

  previewRendered.addEventListener('load', () => {
    syncThemeToIframe(currentExportTheme);
    syncIframeDocTitle();
    try {
      const doc =
        previewRendered.contentDocument ||
        (previewRendered.contentWindow && previewRendered.contentWindow.document);
      if (!doc) return;

      injectPreviewStyles(doc);

      try {
        if (doc.body && typeof renderMathInElement === 'function') {
          // Render the math spans emitted by markdownToHtml. Bare dollars are
          // not delimiters here, so currency such as "$15 hasta $200+" stays
          // plain text in the preview and in print/PDF output.
          doc.querySelectorAll('.math-inline').forEach((el) => {
            if (el.querySelector('.katex')) return;
            renderMathInElement(el, {
              delimiters: [{ left: '$', right: '$', display: false }],
              throwOnError: false,
            });
          });
          doc.querySelectorAll('.math-block').forEach((el) => {
            if (el.querySelector('.katex')) return;
            renderMathInElement(el, {
              delimiters: [{ left: '$$', right: '$$', display: true }],
              throwOnError: false,
            });
          });
          // Legacy explicit bracket delimiters only; single dollars may be prices.
          renderMathInElement(doc.body, {
            delimiters: [
              { left: '\\[', right: '\\]', display: true },
              { left: '\\(', right: '\\)', display: false },
            ],
            throwOnError: false,
          });
        }
        if (doc.body && typeof Prism !== 'undefined' && Prism.highlightAllUnder) {
          if (!Prism.languages['markup-templating']) {
            Prism.languages['markup-templating'] = {
              buildPlaceholders: function (env, language, placeholderPattern) {
                if (env.language !== language) return;
                env.tokenStack = [];
                env.code = env.code.replace(placeholderPattern, function (match) {
                  var placeholder = '___' + language.toUpperCase() + env.tokenStack.length + '___';
                  env.tokenStack.push(match);
                  return placeholder;
                });
              },
              tokenizePlaceholders: function (env, language) {
                if (env.language !== language || !env.tokenStack) return;
                env.grammar = Prism.languages[language];
                var j = 0;
                function walkTokens(tokens) {
                  for (var i = 0; i < tokens.length; i++) {
                    if (j >= env.tokenStack.length) break;
                    var token = tokens[i];
                    if (
                      typeof token === 'string' ||
                      (token && token.content && typeof token.content === 'string')
                    ) {
                      var str = typeof token === 'string' ? token : token.content;
                      var placeholder = '___' + language.toUpperCase() + j + '___';
                      var index = str.indexOf(placeholder);
                      if (index > -1) {
                        var before = str.substring(0, index);
                        var middle = new Prism.Token(
                          language,
                          Prism.tokenize(env.tokenStack[j], env.grammar),
                          'language-' + language,
                          env.tokenStack[j],
                        );
                        var after = str.substring(index + placeholder.length);
                        var replacement = [];
                        if (before) replacement.push(before);
                        replacement.push(middle);
                        if (after) replacement.push(after);
                        if (typeof token === 'string') {
                          tokens.splice.apply(tokens, [i, 1].concat(replacement));
                        } else {
                          token.content = replacement;
                        }
                        j++;
                      }
                    } else if (token && token.content && Array.isArray(token.content)) {
                      walkTokens(token.content);
                    }
                  }
                }
                walkTokens(env.tokens);
              },
            };
          }
          Prism.highlightAllUnder(doc.body);
        }
      } catch (e) {
        console.warn('[Preview] Math/Prism rendering failed:', e);
      }

      const toggle = doc.getElementById('theme-toggle-checkbox');
      if (toggle) {
        toggle.addEventListener('change', (e) => {
          invalidatePngCache();
          if (e.target.checked) {
            doc.documentElement.setAttribute('data-theme', 'dark');
          } else {
            doc.documentElement.removeAttribute('data-theme');
          }
        });
      }

      doc.addEventListener('click', async (e) => {
        const codeBtn = e.target.closest('.copy-code-btn');
        if (codeBtn) {
          const card = codeBtn.closest('.code-card');
          const codeBlock = card ? card.querySelector('code') : null;
          if (!codeBlock) return;
          const span = codeBtn.querySelector('span');
          const originalBtnText = span ? span.textContent : 'Copy';
          try {
            await navigator.clipboard.writeText(codeBlock.textContent);
            if (span) span.textContent = 'Copied!';
            codeBtn.style.borderColor = '#10b981';
            codeBtn.style.color = '#10b981';

            setTimeout(() => {
              if (span) span.textContent = originalBtnText;
              codeBtn.style.borderColor = '';
              codeBtn.style.color = '';
            }, 2000);
          } catch (err) {
            console.error('Failed to copy text: ', err);
          }
        }

        const msgBtn = e.target.closest('.copy-msg-btn');
        if (msgBtn) {
          const card = msgBtn.closest('.message-card');
          const content = card ? card.querySelector('.message-content') : null;
          if (!content) return;
          const span = msgBtn.querySelector('span');
          const originalBtnText = span ? span.textContent : 'Copy';
          try {
            await navigator.clipboard.writeText(
              (content.innerText || content.textContent || '').trim(),
            );
            if (span) span.textContent = 'Copied!';
            msgBtn.style.borderColor = '#10b981';
            msgBtn.style.color = '#10b981';

            setTimeout(() => {
              if (span) span.textContent = originalBtnText;
              msgBtn.style.borderColor = '';
              msgBtn.style.color = '';
            }, 2000);
          } catch (err) {
            console.error('Failed to copy message text: ', err);
          }
        }
      });
    } catch (err) {
      console.error('Failed to initialize content inside iframe:', err);
    }
  });

  const turnSelectBtn = document.getElementById('turn-select-btn');
  const turnCountBadge = document.getElementById('turn-count-badge');
  const turnDrawer = document.getElementById('turn-selector-drawer');
  const turnSelectAllBtn = document.getElementById('turn-select-all-btn');
  const turnSelectPromptsBtn = document.getElementById('turn-select-prompts-btn');
  const turnSelectResponsesBtn = document.getElementById('turn-select-responses-btn');
  const turnDeselectAllBtn = document.getElementById('turn-deselect-all-btn');
  const turnCloseBtn = document.getElementById('turn-drawer-close-btn');
  const turnListContainer = document.getElementById('turn-list-container');

  const pageBreakCheckbox = document.getElementById('page-break-prompt-checkbox');
  const includeTocCheckbox = document.getElementById('include-toc-checkbox');

  if (pageBreakCheckbox) {
    pageBreakCheckbox.checked = exportOptions.pageBreakPerPrompt === true;
  }
  if (includeTocCheckbox) {
    includeTocCheckbox.checked = exportOptions.includeToc !== false;
  }

  let selectedIndices = new Set();
  let lastCheckedIndex = null;

  const updateTurnBadge = () => {
    if (turnCountBadge) {
      const total = conversation?.messages?.length || 0;
      turnCountBadge.textContent = `${selectedIndices.size}/${total}`;
    }
  };

  const renderTurnList = () => {
    if (!turnListContainer || !conversation || !Array.isArray(conversation.messages)) return;
    turnListContainer.innerHTML = '';

    conversation.messages.forEach((msg, idx) => {
      const isSelected = selectedIndices.has(idx);
      const itemEl = document.createElement('div');
      itemEl.className = `turn-item ${isSelected ? 'selected' : ''}`;
      itemEl.dataset.index = idx;

      const roleLabel = msg.role === 'User' ? 'User' : conversation.metadata?.Source || 'Assistant';
      const snippetText =
        (msg.content || '')
          .replace(/<[^>]*>/g, '')
          .trim()
          .substring(0, 70) || '(Empty message)';

      const checkbox = document.createElement('input');
      checkbox.type = 'checkbox';
      checkbox.checked = isSelected;
      checkbox.dataset.index = idx;

      const infoDiv = document.createElement('div');
      infoDiv.className = 'turn-item-info';

      const roleDiv = document.createElement('div');
      roleDiv.className = 'turn-item-role';
      roleDiv.textContent = `${roleLabel} #${idx + 1}`;

      const snippetDiv = document.createElement('div');
      snippetDiv.className = 'turn-item-snippet';
      snippetDiv.textContent = snippetText;

      infoDiv.appendChild(roleDiv);
      infoDiv.appendChild(snippetDiv);
      itemEl.appendChild(checkbox);
      itemEl.appendChild(infoDiv);

      itemEl.addEventListener('click', (e) => {
        const checkbox = itemEl.querySelector('input[type="checkbox"]');
        let shouldCheck = !selectedIndices.has(idx);
        if (e.target === checkbox) {
          shouldCheck = checkbox.checked;
        }

        if (e.shiftKey && lastCheckedIndex !== null && lastCheckedIndex !== idx) {
          const start = Math.min(lastCheckedIndex, idx);
          const end = Math.max(lastCheckedIndex, idx);
          for (let i = start; i <= end; i++) {
            if (shouldCheck) selectedIndices.add(i);
            else selectedIndices.delete(i);
          }
        } else {
          if (shouldCheck) selectedIndices.add(idx);
          else selectedIndices.delete(idx);
        }

        lastCheckedIndex = idx;
        renderTurnList();
        recalculateContent();
      });

      turnListContainer.appendChild(itemEl);
    });

    updateTurnBadge();
  };

  const getActiveConversation = () => {
    if (!conversation || !Array.isArray(conversation.messages)) return conversation;

    const includeImages = includeImagesCheckbox ? includeImagesCheckbox.checked : true;
    const includeThinking = includeThinkingCheckbox ? includeThinkingCheckbox.checked : true;
    const includeAttachments = includeAttachmentsCheckbox
      ? includeAttachmentsCheckbox.checked
      : true;
    const filteredMessages = conversation.messages
      .filter((_, idx) => selectedIndices.has(idx))
      .map((msg) => {
        let content = msg.content;
        if (!includeImages && content) {
          content = stripImages(content);
        }
        if (!includeThinking && content) {
          content = stripThinking(content);
        }
        if (content) {
          content = applyAttachmentOption(
            { ...msg, content },
            { includeAttachments, imagesStripped: !includeImages },
          );
        }
        if (content !== msg.content) {
          return { ...msg, content };
        }
        return msg;
      });
    return { ...conversation, messages: filteredMessages };
  };

  const recalculateContent = () => {
    if (!conversation || !Array.isArray(conversation.messages)) return;
    const activeConv = getActiveConversation();

    const shouldIncludeToc = Boolean(includeTocCheckbox && includeTocCheckbox.checked);

    htmlContent = htmlFormatter.format(activeConv, {
      ...exportOptions,
      theme: currentExportTheme,
      includeToc: shouldIncludeToc,
    });
    markdownContent = markdownFormatter.format(activeConv, {
      ...exportOptions,
      includeToc: shouldIncludeToc,
    });
    textContent = textFormatter.format(activeConv, {
      ...exportOptions,
      includeToc: shouldIncludeToc,
    });
    jsonContent = jsonFormatter.format(activeConv, exportOptions);
    openwebuiContent = openwebuiFormatter.format(activeConv, exportOptions);
    docContent = docFormatter.format(activeConv, {
      ...exportOptions,
      includeToc: shouldIncludeToc,
    });

    invalidatePngCache();
    switchTab(currentActiveTab);
  };

  const turnDoneBtn = document.getElementById('turn-done-btn');
  const turnDoneBottomBtn = document.getElementById('turn-done-bottom-btn');

  if (turnSelectBtn && turnDrawer) {
    turnSelectBtn.addEventListener('click', () => {
      turnDrawer.classList.toggle('hidden');
    });
  }
  if (turnCloseBtn && turnDrawer) {
    turnCloseBtn.addEventListener('click', () => {
      turnDrawer.classList.add('hidden');
    });
  }
  if (turnDoneBtn && turnDrawer) {
    turnDoneBtn.addEventListener('click', () => {
      turnDrawer.classList.add('hidden');
    });
  }
  if (turnDoneBottomBtn && turnDrawer) {
    turnDoneBottomBtn.addEventListener('click', () => {
      turnDrawer.classList.add('hidden');
    });
  }
  if (turnSelectAllBtn) {
    turnSelectAllBtn.addEventListener('click', () => {
      if (conversation?.messages) {
        selectedIndices = new Set(conversation.messages.map((_, i) => i));
        renderTurnList();
        recalculateContent();
      }
    });
  }
  if (turnSelectPromptsBtn) {
    turnSelectPromptsBtn.addEventListener('click', () => {
      if (conversation?.messages) {
        selectedIndices = new Set(
          conversation.messages
            .map((msg, idx) => (msg.role === 'User' ? idx : null))
            .filter((idx) => idx !== null),
        );
        renderTurnList();
        recalculateContent();
      }
    });
  }
  if (turnSelectResponsesBtn) {
    turnSelectResponsesBtn.addEventListener('click', () => {
      if (conversation?.messages) {
        selectedIndices = new Set(
          conversation.messages
            .map((msg, idx) => (msg.role !== 'User' ? idx : null))
            .filter((idx) => idx !== null),
        );
        renderTurnList();
        recalculateContent();
      }
    });
  }
  if (turnDeselectAllBtn) {
    turnDeselectAllBtn.addEventListener('click', () => {
      selectedIndices.clear();
      renderTurnList();
      recalculateContent();
    });
  }
  if (pageBreakCheckbox) {
    pageBreakCheckbox.addEventListener('change', () => {
      exportOptions.pageBreakPerPrompt = pageBreakCheckbox.checked;
      if (typeof chrome !== 'undefined' && chrome.storage && chrome.storage.sync) {
        chrome.storage.sync.set({ pageBreakPerPrompt: pageBreakCheckbox.checked });
      }
      recalculateContent();
    });
  }
  if (includeTocCheckbox) {
    includeTocCheckbox.addEventListener('change', () => {
      exportOptions.includeToc = includeTocCheckbox.checked;
      const updates = { includeToc: includeTocCheckbox.checked };
      if (previewNumberingSelect) {
        const resolved = syncNumberingControlForToc(
          previewNumberingSelect,
          includeTocCheckbox.checked,
        );
        exportOptions.messageNumbering = resolved;
        if (includeTocCheckbox.checked) updates.messageNumbering = resolved;
      }
      if (typeof chrome !== 'undefined' && chrome.storage && chrome.storage.sync) {
        chrome.storage.sync.set(updates);
      }
      recalculateContent();
    });
  }
  const isMatchingSourceTab = (srcTab) => {
    if (!srcTab?.url || !/^https?:\/\//i.test(srcTab.url) || srcTab.discarded) return false;
    return new URL(srcTab.url).origin === previewSourceTabOrigin;
  };

  const activatePrintTab = async (api, tab) => {
    await api.tabs.update(tab.id, { active: true });
    if (Number.isInteger(tab.windowId) && api.windows?.update) {
      await api.windows.update(tab.windowId, { focused: true }).catch((err) => {
        console.warn('[Preview] Could not focus the window:', err);
      });
    }
  };

  const restorePreviewFocus = async (api, previewTab) => {
    if (!Number.isInteger(previewTab?.id)) return;
    try {
      await activatePrintTab(api, previewTab);
    } catch (err) {
      console.warn('[Preview] Could not restore preview focus:', err);
    }
  };

  const hasSourcePrintApi = (api) =>
    Boolean(
      api?.tabs?.get && api.tabs.getCurrent && api.tabs.update && api.scripting?.executeScript,
    );

  /** @returns {'printed' | 'busy' | 'fallback' | 'unknown'} */
  const getSourcePrintResult = (result) => {
    switch (result) {
      case 'printed':
      case 'busy':
      case 'fallback':
        return result;
      default:
        return 'unknown';
    }
  };

  /** @returns {Promise<'printed' | 'busy' | 'fallback' | 'unknown'>} */
  const tryPrintViaSourceTab = async (doc, cleanTitle) => {
    const api = getPrintApi();
    if (!hasSourcePrintApi(api)) return 'fallback';
    if (!doc?.documentElement || !Number.isInteger(previewSourceTabId) || !previewSourceTabOrigin) {
      return 'fallback';
    }
    let previewTab;
    let dispatched = false;
    let result = 'fallback';
    try {
      const srcTab = await api.tabs.get(previewSourceTabId);
      if (!isMatchingSourceTab(srcTab)) return 'fallback';
      const printDocument = createSourcePrintDocument(doc);
      if (!printDocument) return 'fallback';
      previewTab = await api.tabs.getCurrent();
      if (!Number.isInteger(previewTab?.id)) return 'fallback';

      // Native print must run after the source tab gains focus.
      await activatePrintTab(api, srcTab);
      dispatched = true;
      const [injectionResult] = await api.scripting.executeScript({
        target: { tabId: srcTab.id, frameIds: [0] },
        func: printInSourceTab,
        args: [printDocument, cleanTitle, previewSourceTabOrigin],
      });
      result = getSourcePrintResult(injectionResult?.result);
      return result;
    } catch (err) {
      console.warn('[Preview] Source-tab print unavailable:', err);
      // A rejected response does not prove that native print never started.
      result = dispatched ? 'unknown' : 'fallback';
      return result;
    } finally {
      if (result !== 'printed') await restorePreviewFocus(api, previewTab);
    }
  };

  const recoverSourcePrint = async () => {
    const api = getPrintApi();
    if (!hasSourcePrintApi(api)) return false;
    try {
      const srcTab = await api.tabs.get(previewSourceTabId);
      if (!isMatchingSourceTab(srcTab)) return false;
      const [injectionResult] = await api.scripting.executeScript({
        target: { tabId: srcTab.id, frameIds: [0] },
        func: resetSourcePrint,
        args: [previewSourceTabOrigin],
      });
      return injectionResult?.result === true;
    } catch (err) {
      console.warn('[Preview] Source-tab print reset unavailable:', err);
      return false;
    }
  };

  const preparePreviewPrint = (cleanTitle) => {
    try {
      const doc =
        previewRendered.contentDocument ||
        (previewRendered.contentWindow && previewRendered.contentWindow.document);
      if (doc) {
        doc.title = cleanTitle;
        if (doc.documentElement) {
          doc.documentElement.dataset.theme = currentExportTheme;
          let printStyle = doc.getElementById('print-custom-style');
          if (!printStyle) {
            printStyle = doc.createElement('style');
            printStyle.id = 'print-custom-style';
            doc.head.appendChild(printStyle);
          }
          let cssRules = '';
          if (pageBreakCheckbox && pageBreakCheckbox.checked) {
            cssRules +=
              '.message-card.page-break-before { page-break-before: always !important; break-before: page !important; }';
          }
          printStyle.textContent = cssRules;
        }
      }
    } catch {
      // Ignore iframe style injection errors
    }
  };

  const printPreviewFallback = (cleanTitle) => {
    const previousDocumentTitle = document.title;
    document.title = cleanTitle;

    try {
      if (previewRendered.contentWindow) {
        previewRendered.contentWindow.focus();
        previewRendered.contentWindow.print();
        setTimeout(() => {
          document.title = previousDocumentTitle || `${cleanTitle} - Chat Export Preview`;
        }, 1000);
        return;
      }
    } catch (err) {
      console.warn('[Preview] Iframe print access blocked, falling back to window.print():', err);
    }
    window.print();
    setTimeout(() => {
      document.title = previousDocumentTitle || `${cleanTitle} - Chat Export Preview`;
    }, 1000);
  };

  const offerPrintRecovery = async (cleanTitle) => {
    const confirmed = window.confirm(
      'A previous print request may still be active. Close any native print dialog before you continue. Reset the source print and print in this preview instead?',
    );
    if (!confirmed) return;
    if (await recoverSourcePrint()) {
      printPreviewFallback(cleanTitle);
      return;
    }
    if (
      window.confirm(
        'Could not verify the source print state. Close any print dialog and reload the source tab before you continue. Print in this preview anyway?',
      )
    ) {
      printPreviewFallback(cleanTitle);
    }
  };

  const runPrint = async () => {
    if (!previewRendered) return;
    const cleanTitle = getCleanPdfTitle();
    preparePreviewPrint(cleanTitle);

    // Execute native print in the matching source web tab origin so the extension popup stays responsive.
    let doc;
    try {
      doc = previewRendered.contentDocument;
    } catch (err) {
      console.warn('[Preview] Print document unavailable:', err);
      printPreviewFallback(cleanTitle);
      return;
    }
    const result = await tryPrintViaSourceTab(doc, cleanTitle);
    switch (result) {
      case 'printed':
        return;
      case 'busy':
      case 'unknown':
        await offerPrintRecovery(cleanTitle);
        return;
      case 'fallback':
        printPreviewFallback(cleanTitle);
        return;
    }
  };

  let printInProgress = false;
  const printIframe = async () => {
    if (printInProgress) return;
    printInProgress = true;
    try {
      await runPrint();
    } catch (err) {
      console.error('[Preview] Print request failed:', err);
    } finally {
      printInProgress = false;
    }
  };

  const updateDownloadButtonLabel = (extension) => {
    if (!downloadBtn) return;
    const downloadSvgIcon = `<svg viewBox="0 0 24 24" class="icon"><path d="M19 12v7H5v-7H3v7c0 1.1.9 2 2 2h14c1.1 0 2-.9 2-2v-7h-2zm-6 .67l2.59-2.58L17 11.5l-5 5-5-5 1.41-1.41L11 12.67V3h2v9.67z"/></svg>`;
    const printSvgIcon = `<svg viewBox="0 0 24 24" class="icon"><path d="M19 8H5c-1.66 0-3 1.34-3 3v6h4v4h12v-4h4v-6c0-1.66-1.34-3-3-3zm-3 11H8v-5h8v5zm3-7c-.55 0-1-.45-1-1s.45-1 1-1 1 .45 1 1-.45 1-1 1zm-1-9H6v4h12V3z"/></svg>`;
    let label = t('downloadFile') || 'Download File';
    let icon = downloadSvgIcon;
    if (extension === 'png') {
      label = t('downloadPng') || 'Download PNG';
    } else if (extension === 'html') {
      label = t('downloadHtml') || 'Download HTML';
    } else if (extension === 'md') {
      label = t('downloadMarkdown') || 'Download Markdown';
    } else if (extension === 'txt') {
      label = t('downloadPlainText') || 'Download Plain Text';
    } else if (extension === 'json') {
      label = t('downloadJson') || 'Download JSON';
    } else if (extension === 'openwebui') {
      label = 'Download Open-WebUI JSON';
    } else if (extension === 'doc') {
      label = t('downloadWordDoc') || 'Download Word Doc';
    } else if (extension === 'pdf') {
      label = t('printSavePdf') || 'Print / Save PDF';
      icon = printSvgIcon;
    }
    downloadBtn.innerHTML = `${icon} ${label}`;
  };

  const mapTabToFormatParam = (tabName) => {
    switch (tabName) {
      case 'markdown':
        return 'md';
      case 'text':
        return 'text';
      case 'json':
        return 'json';
      case 'openwebui':
        return 'openwebui';
      case 'html-render':
        return 'html';
      case 'html-source':
        return 'source';
      case 'doc':
        return 'doc';
      case 'png':
        return 'png';
      case 'pdf':
        return 'pdf';
      default:
        return null;
    }
  };

  const mapFormatParamToTab = (param) => {
    if (!param) return null;
    const p = String(param).trim().toLowerCase();
    if (p === 'md' || p === 'markdown') return 'markdown';
    if (p === 'txt' || p === 'text') return 'text';
    if (p === 'json') return 'json';
    if (p === 'openwebui' || p === 'open-webui') return 'openwebui';
    if (p === 'html' || p === 'live' || p === 'html-render') return 'html-render';
    if (p === 'source' || p === 'html-source') return 'html-source';
    if (p === 'doc' || p === 'word') return 'doc';
    if (p === 'png' || p === 'image') return 'png';
    if (p === 'pdf') return 'pdf';
    return null;
  };

  const syncUrlFormat = (tabName) => {
    const code = mapTabToFormatParam(tabName);
    if (!code || typeof window === 'undefined' || !window.location) return;
    try {
      const url = new URL(window.location.href);
      if (url.searchParams.get('export_format') !== code || url.searchParams.has('format')) {
        url.searchParams.set('export_format', code);
        if (url.searchParams.has('format')) {
          url.searchParams.delete('format');
        }
        window.history.replaceState(null, '', url.pathname + url.search + url.hash);
      }
    } catch {
      // Ignore URL sync errors in restricted environments or tests
    }
  };

  const switchTab = (tabName) => {
    currentActiveTab = tabName;
    syncUrlFormat(tabName);
    if (formatTabsContainer && formatTabsContainer.tagName === 'SELECT') {
      formatTabsContainer.value = tabName;
    } else if (formatTabsContainer) {
      const buttons = formatTabsContainer.querySelectorAll('.control-btn');
      buttons.forEach((btn) => {
        if (btn.getAttribute('data-tab') === tabName) {
          btn.classList.add('active');
        } else {
          btn.classList.remove('active');
        }
      });
    }

    if (pngWarningBanner) {
      pngWarningBanner.classList.toggle('hidden', tabName !== 'png');
    }
    // Context-sensitive Options menu rows live in one menu now: ToC is
    // always available, page-break only matters for PDF, HQ PNG only for PNG.
    const pngQualityContainer = document.getElementById('png-quality-container');
    if (pngQualityContainer) {
      pngQualityContainer.classList.toggle('hidden', tabName !== 'png');
    }
    const pngSplitContainer = document.getElementById('png-split-container');
    if (pngSplitContainer) {
      pngSplitContainer.classList.toggle('hidden', tabName !== 'png');
    }
    {
      // Keep pageBreakContainer visible across HTML and PDF tabs so users can configure print page breaks anytime
      const printHint = document.getElementById('print-hint');
      if (printHint) {
        printHint.classList.toggle('hidden', tabName !== 'pdf');
      }
    }

    // Contextual copy button: hide on png, pdf, and doc; show on text code/markup formats
    if (copyBtn) {
      if (tabName === 'png' || tabName === 'pdf' || tabName === 'doc') {
        copyBtn.classList.add('hidden');
      } else {
        copyBtn.classList.remove('hidden');
      }
    }

    if (tabName === 'html-render' || tabName === 'png' || tabName === 'pdf' || tabName === 'doc') {
      const renderContent = tabName === 'doc' ? docContent : htmlContent;
      activeContent = renderContent;
      if (tabName === 'png') {
        activeExtension = 'png';
      } else if (tabName === 'pdf') {
        activeExtension = 'pdf';
      } else if (tabName === 'doc') {
        activeExtension = 'doc';
      } else {
        activeExtension = 'html';
      }

      codeWrapper.classList.add('hidden');
      renderWrapper.classList.remove('hidden');
      renderWrapper.classList.toggle('doc-preview-mode', tabName === 'doc');
      if (printBtn) {
        printBtn.classList.add('hidden');
      }

      if (
        !previewRendered.src ||
        previewRendered.src === 'about:blank' ||
        previewRendered.getAttribute('data-content') !== renderContent
      ) {
        previewRendered.setAttribute('data-content', renderContent);
        setIframeContent(renderContent);
      }
    } else {
      renderWrapper.classList.add('hidden');
      codeWrapper.classList.remove('hidden');
      if (printBtn) printBtn.classList.add('hidden');

      if (tabName === 'html-source') {
        activeContent = htmlContent;
        activeExtension = 'html';
      } else if (tabName === 'markdown') {
        activeContent = markdownContent;
        activeExtension = 'md';
      } else if (tabName === 'text') {
        activeContent = textContent;
        activeExtension = 'txt';
      } else if (tabName === 'json') {
        activeContent = jsonContent;
        activeExtension = 'json';
      } else if (tabName === 'openwebui') {
        activeContent = openwebuiContent;
        activeExtension = 'openwebui';
      }

      const codeFormatLabel = document.getElementById('code-format-label');
      if (codeFormatLabel) {
        const formatLabels = {
          'html-source': 'HTML SOURCE',
          markdown: 'MARKDOWN',
          text: 'PLAIN TEXT',
          json: 'JSON',
          openwebui: 'OPEN-WEBUI JSON',
        };
        codeFormatLabel.textContent = formatLabels[tabName] || tabName.toUpperCase();
      }

      codeEl.textContent = activeContent;
    }

    updateDownloadButtonLabel(activeExtension);
  };

  if (formatTabsContainer && formatTabsContainer.tagName === 'SELECT') {
    formatTabsContainer.addEventListener('change', (e) => {
      switchTab(e.target.value);
    });
  } else if (formatTabsContainer) {
    formatTabsContainer.addEventListener('click', (e) => {
      const btn = e.target.closest('.control-btn');
      if (btn && btn.hasAttribute('data-tab')) {
        switchTab(btn.getAttribute('data-tab'));
      }
    });
  }

  if (printBtn) {
    printBtn.addEventListener('click', () => {
      void printIframe();
    });
  }

  previewRendered.addEventListener('load', () => {
    syncThemeToIframe(currentExportTheme);
    syncIframeDocTitle();
  });

  previewFilename = null;

  try {
    const requestId = new URL(window.location.href).searchParams.get('request');
    // Legacy previews can display content but cannot authorize a source-tab print.
    const data =
      requestId !== null
        ? await readPreviewRequest(requestId)
        : await globalThis.chrome.storage.local.get([
            'previewConversation',
            'previewContent',
            'previewTitle',
            'previewFilename',
            'previewFormat',
            'highQualityPng',
            'splitLongPng',
            'includeImages',
            'includeThinking',
          ]);

    conversation = data.previewConversation || null;
    title = data.previewTitle || 'Untitled Chat';
    previewFilename = data.previewFilename || null;
    previewSourceTabId =
      data.previewSourceTabVerified === true && Number.isInteger(data.previewSourceTabId)
        ? data.previewSourceTabId
        : null;
    previewSourceTabOrigin =
      previewSourceTabId !== null && typeof data.previewSourceTabOrigin === 'string'
        ? data.previewSourceTabOrigin
        : null;
    initialFormat = data.previewFormat || 'markdown';
    const autoPrint = data.autoPrint || false;
    const autoDownloadPng = data.autoDownloadPng || false;

    if (conversation && Array.isArray(conversation.messages)) {
      selectedIndices = new Set(conversation.messages.map((_, i) => i));
    }

    if (pngQualityCheckbox && data.highQualityPng !== undefined) {
      pngQualityCheckbox.checked = data.highQualityPng;
    }
    if (pngSplitCheckbox) {
      if (data.splitLongPng !== undefined) {
        pngSplitCheckbox.checked = data.splitLongPng === true;
      } else {
        pngSplitCheckbox.checked = exportOptions.splitLongPng === true;
      }
    }
    if (includeImagesCheckbox && data.includeImages !== undefined) {
      includeImagesCheckbox.checked = data.includeImages;
    }
    if (includeThinkingCheckbox && data.includeThinking !== undefined) {
      includeThinkingCheckbox.checked = data.includeThinking;
    }

    let filenameTemplate = DEFAULT_FILENAME_TEMPLATE;
    try {
      const syncData = await chrome.storage.sync.get('filenameTemplate');
      if (syncData && syncData.filenameTemplate) {
        filenameTemplate = syncData.filenameTemplate;
      }
    } catch {
      // Fallback to default
    }

    const platform = conversation?.metadata?.Source || 'AI';
    const displayTitle = resolveConversationTitle(
      conversation?.title || title,
      platform,
      typeof document !== 'undefined' ? document : null,
    );
    const computedDefaultFilename = formatFilename(filenameTemplate, {
      platform,
      title: displayTitle,
    });

    effectiveFilename = previewFilename || computedDefaultFilename;
    if (filenameInput) {
      filenameInput.value = effectiveFilename;
      filenameInput.addEventListener('input', () => {
        const clean = getCleanPdfTitle();
        document.title = `${clean} - Chat Export Preview`;
        syncIframeDocTitle(clean);
      });
    }
    if (titleEl) {
      titleEl.textContent = displayTitle;
    }
    document.title = `${effectiveFilename} - Chat Export Preview`;
    syncIframeDocTitle(getCleanPdfTitle());

    const feedbackBtn = document.getElementById('feedback-btn');
    const genericArticleNotice = document.getElementById('generic-article-notice');
    const previewRequestSupportBtn = document.getElementById('preview-request-support-btn');

    function openFeedbackOptions() {
      const url =
        typeof chrome !== 'undefined' && chrome.runtime?.getURL
          ? chrome.runtime.getURL('options.html#feedback-section')
          : 'options.html#feedback-section';
      if (typeof chrome !== 'undefined' && chrome.tabs?.create) {
        chrome.tabs.create({ url });
      } else {
        window.open(url, '_blank');
      }
    }

    function openFeedbackIssue(convo) {
      const pageUrl =
        convo?.url ||
        convo?.metadata?.Link ||
        convo?.metadata?.url ||
        convo?.metadata?.sourceUrl ||
        '';
      let domain = '';
      try {
        if (pageUrl) domain = new URL(pageUrl).hostname;
      } catch {
        // Ignore invalid URL
      }

      const platform = convo?.platform || convo?.metadata?.Source || 'Chat Export';
      const isGeneric =
        convo?.isDedicatedAi === false ||
        convo?.platform === 'WebArticle' ||
        convo?.platform === 'Article';
      let issueUrl;
      if (isGeneric) {
        issueUrl = buildPlatformSupportIssueUrl(pageUrl || '');
      } else {
        const issueTitle = `[Feedback] Issue with ${platform}`;
        const issueBody = `### Feedback / Platform Request\n\n- **Platform**: ${platform === 'Chat Export' ? 'Unknown' : platform}\n- **Website Domain**: ${domain || 'N/A'}\n- **Messages Extracted**: ${convo?.messages?.length || 0}\n- **Extracted as Generic Web Article**: No\n\n### Description\nPlease describe what is not working or what feature/platform support you are requesting:\n\n- **Page URL (optional)**: `;
        issueUrl = `https://github.com/Covai-Labs/ace/issues/new?title=${encodeURIComponent(issueTitle)}&body=${encodeURIComponent(issueBody)}`;
      }
      if (typeof chrome !== 'undefined' && chrome.tabs?.create) {
        chrome.tabs.create({ url: issueUrl });
      } else {
        window.open(issueUrl, '_blank');
      }
    }

    if (genericArticleNotice) {
      if (
        conversation &&
        (conversation.isDedicatedAi === false ||
          conversation.platform === 'WebArticle' ||
          conversation.platform === 'Article')
      ) {
        genericArticleNotice.classList.remove('hidden');
      } else {
        genericArticleNotice.classList.add('hidden');
      }
    }

    if (feedbackBtn) {
      feedbackBtn.addEventListener('click', () => openFeedbackOptions());
    }
    const githubIssueBtn = document.getElementById('github-issue-btn');
    if (githubIssueBtn) {
      githubIssueBtn.addEventListener('click', () => openFeedbackIssue(conversation));
    }
    if (previewRequestSupportBtn) {
      previewRequestSupportBtn.addEventListener('click', () => openFeedbackIssue(conversation));
    }

    if (conversation) {
      const includeImages = includeImagesCheckbox ? includeImagesCheckbox.checked : true;
      const includeThinking = includeThinkingCheckbox ? includeThinkingCheckbox.checked : true;
      const includeAttachments = includeAttachmentsCheckbox
        ? includeAttachmentsCheckbox.checked
        : true;
      const initialMessages = conversation.messages.map((msg) => {
        let content = msg.content;
        if (!includeImages && content) {
          content = stripImages(content);
        }
        if (!includeThinking && content) {
          content = stripThinking(content);
        }
        if (content) {
          content = applyAttachmentOption(
            { ...msg, content },
            { includeAttachments, imagesStripped: !includeImages },
          );
        }
        if (content !== msg.content) {
          return { ...msg, content };
        }
        return msg;
      });
      const initialConv = { ...conversation, messages: initialMessages };
      const initialIncludeToc = Boolean(includeTocCheckbox && includeTocCheckbox.checked);
      htmlContent = htmlFormatter.format(initialConv, {
        ...exportOptions,
        theme: currentExportTheme,
        includeToc: initialIncludeToc,
      });
      markdownContent = markdownFormatter.format(initialConv, {
        ...exportOptions,
        includeToc: initialIncludeToc,
      });
      textContent = textFormatter.format(initialConv, {
        ...exportOptions,
        includeToc: initialIncludeToc,
      });
      jsonContent = jsonFormatter.format(initialConv, exportOptions);
      openwebuiContent = openwebuiFormatter.format(initialConv, exportOptions);
      docContent = docFormatter.format(initialConv, {
        ...exportOptions,
        includeToc: initialIncludeToc,
      });
    } else {
      const fallbackContent = data.previewContent || '';
      htmlContent = sanitizeHtml(fallbackContent);
      markdownContent = fallbackContent;
      textContent = fallbackContent;
      jsonContent = fallbackContent;
      openwebuiContent = fallbackContent;
      docContent = sanitizeHtml(fallbackContent);
    }

    renderTurnList();

    let initialTab = 'html-render';
    if (initialFormat === 'json') {
      initialTab = 'json';
    } else if (initialFormat === 'openwebui') {
      initialTab = 'openwebui';
    } else if (initialFormat === 'markdown') {
      initialTab = 'markdown';
    } else if (initialFormat === 'text' || initialFormat === 'txt') {
      initialTab = 'text';
    } else if (initialFormat === 'doc') {
      initialTab = 'doc';
    } else if (initialFormat === 'png') {
      initialTab = 'png';
    } else if (initialFormat === 'pdf') {
      initialTab = 'pdf';
    } else if (initialFormat === 'html') {
      initialTab = 'html-render';
    }

    try {
      if (typeof window !== 'undefined' && window.location && window.location.search) {
        const searchParams = new URLSearchParams(window.location.search);
        const urlFormat = searchParams.get('export_format') || searchParams.get('format');
        const mappedUrlTab = mapFormatParamToTab(urlFormat);
        if (mappedUrlTab) {
          initialTab = mappedUrlTab;
        }
      }
    } catch {
      // Fall back to storage initialFormat
    }

    if (autoPrint && (initialFormat === 'pdf' || initialFormat === 'html')) {
      previewRendered.addEventListener(
        'load',
        () => {
          setTimeout(() => {
            void printIframe();
          }, 400);
        },
        { once: true },
      );
    }

    switchTab(initialTab);

    if (autoDownloadPng && initialFormat === 'png') {
      setTimeout(() => {
        downloadBtn.click();
      }, 300);
    }
  } catch (error) {
    console.error('Failed to load preview data:', error);
    codeEl.textContent = 'Error loading content: ' + error.message;
  }

  copyBtn.addEventListener('click', async () => {
    if (!activeContent && !cachedPngBlob) return;
    copyBtn.disabled = true;
    const originalText = copyBtn.innerHTML;

    try {
      if (
        activeExtension === 'png' &&
        cachedPngBlob &&
        cachedPngBlob.type === 'image/png' &&
        typeof ClipboardItem !== 'undefined' &&
        navigator.clipboard &&
        navigator.clipboard.write
      ) {
        await navigator.clipboard.write([
          new ClipboardItem({
            'image/png': cachedPngBlob,
          }),
        ]);
      } else {
        await navigator.clipboard.writeText(activeContent);
      }
      copyBtn.innerHTML = `
        <svg viewBox="0 0 24 24" class="icon"><path d="M9 16.17L4.83 12l-1.42 1.41L9 19 21 7l-1.41-1.41z"/></svg>
        Copied!
      `;
      setTimeout(() => {
        copyBtn.innerHTML = originalText;
        copyBtn.disabled = false;
      }, 2000);
    } catch (e) {
      console.error(e);
      copyBtn.textContent = 'Copy Failed';
      setTimeout(() => {
        copyBtn.innerHTML = originalText;
        copyBtn.disabled = false;
      }, 2000);
    }
  });

  downloadBtn.addEventListener('click', async () => {
    if (activeExtension === 'pdf') {
      await printIframe();
      return;
    }

    let downloadBaseName = filenameInput ? filenameInput.value.trim() : '';
    if (!downloadBaseName) {
      downloadBaseName = previewFilename;
    }
    if (!downloadBaseName) {
      let filenameTemplate = DEFAULT_FILENAME_TEMPLATE;
      try {
        const syncData = await chrome.storage.sync.get('filenameTemplate');
        if (syncData && syncData.filenameTemplate) {
          filenameTemplate = syncData.filenameTemplate;
        }
      } catch {
        // Fallback to default
      }
      const platform = conversation?.metadata?.Source || 'AI';
      downloadBaseName = formatFilename(filenameTemplate, {
        platform,
        title: conversation?.title || title || 'Conversation',
      });
    }

    const fileExt = activeExtension === 'openwebui' ? 'json' : activeExtension;
    const filename =
      activeExtension === 'openwebui'
        ? `${downloadBaseName}-openwebui.${fileExt}`
        : `${downloadBaseName}.${fileExt}`;

    const getActiveTheme = () => {
      if (previewThemeSelect && previewThemeSelect.value) {
        return previewThemeSelect.value === 'same' ? currentExportTheme : previewThemeSelect.value;
      }
      try {
        const doc =
          previewRendered.contentDocument ||
          (previewRendered.contentWindow && previewRendered.contentWindow.document);
        if (doc && doc.documentElement) {
          const dt = doc.documentElement.getAttribute('data-theme');
          if (dt) return dt;
        }
      } catch {
        // Ignore cross-origin error
      }
      return currentExportTheme;
    };

    if (activeExtension === 'png') {
      const originalText = downloadBtn.innerHTML;
      try {
        downloadBtn.disabled = true;
        downloadBtn.textContent = 'Rendering PNG...';

        let pngBlob = cachedPngBlob;
        if (!pngBlob && conversation) {
          const renderGen = pngCacheGeneration;
          const isHighQuality = pngQualityCheckbox ? pngQualityCheckbox.checked : true;
          const isSplitLongPng = pngSplitCheckbox ? pngSplitCheckbox.checked : true;
          const includeImages = includeImagesCheckbox ? includeImagesCheckbox.checked : true;
          const activeTheme = getActiveTheme();
          const activeConv = getActiveConversation();

          // Directly capture the rendered HTML container from the preview iframe
          let container = null;
          try {
            let doc =
              previewRendered.contentDocument ||
              (previewRendered.contentWindow && previewRendered.contentWindow.document);
            container = doc?.querySelector('.container');
            if (!container) {
              await new Promise((res) => setTimeout(res, 200));
              doc =
                previewRendered.contentDocument ||
                (previewRendered.contentWindow && previewRendered.contentWindow.document);
              container = doc?.querySelector('.container');
            }
          } catch {
            // Ignore iframe DOM access error
          }

          if (container && typeof imageFormatter.prepareContainer === 'function') {
            await imageFormatter.prepareContainer(container);
          }

          const requestedScale = isHighQuality ? 2 : 1;
          const needsSplit =
            (exportOptions.pageBreakPerPrompt &&
              !isArticleConversation(activeConv) &&
              getPromptBreakIndices(activeConv?.messages).size > 0) ||
            (isSplitLongPng &&
              container &&
              typeof imageFormatter.calculateSafeScale === 'function' &&
              imageFormatter.calculateSafeScale(container, requestedScale) < requestedScale &&
              (activeConv?.messages?.length || 0) > 1);

          if (container && !needsSplit && typeof imageFormatter.captureElement === 'function') {
            pngBlob = await imageFormatter.captureElement(container, {
              highQuality: isHighQuality,
              includeImages,
              theme: activeTheme,
              _prepared: true,
            });
          } else {
            pngBlob = await imageFormatter.format(activeConv, {
              ...exportOptions,
              highQuality: isHighQuality,
              splitLongPng: isSplitLongPng,
              includeImages,
              includeToc: Boolean(includeTocCheckbox && includeTocCheckbox.checked),
              theme: activeTheme,
            });
          }
          if (renderGen === pngCacheGeneration) {
            cachedPngBlob = pngBlob;
          }
        }

        if (!pngBlob) {
          throw new Error('PNG generation failed');
        }

        let downloadFilename = filename;
        if (pngBlob.type === 'application/zip' && downloadFilename.endsWith('.png')) {
          downloadFilename = downloadFilename.replace(/\.png$/, '.zip');
        }

        const url = URL.createObjectURL(pngBlob);
        const a = document.createElement('a');
        a.href = url;
        a.download = downloadFilename;
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        setTimeout(() => {
          try {
            URL.revokeObjectURL(url);
          } catch (err) {
            console.warn('Failed to revoke object URL:', err);
          }
        }, 60000);
      } catch (err) {
        console.error('[Preview] PNG download failed:', err);
        alert('PNG Download Failed: ' + err.message);
      } finally {
        downloadBtn.disabled = false;
        downloadBtn.innerHTML = originalText;
      }
      return;
    }

    if (!activeContent) return;

    let mimeType = 'text/plain';
    let blobParts = [activeContent];

    if (activeExtension === 'html') {
      mimeType = 'text/html';
    } else if (activeExtension === 'doc') {
      mimeType = 'application/msword';
      blobParts = ['\ufeff', activeContent];
    } else if (activeExtension === 'json' || activeExtension === 'openwebui') {
      mimeType = 'application/json';
    } else if (activeExtension === 'md') {
      mimeType = 'text/markdown';
    }

    const blob = new Blob(blobParts, { type: `${mimeType};charset=utf-8` });
    const url = URL.createObjectURL(blob);

    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();

    document.body.removeChild(a);
    setTimeout(() => {
      try {
        URL.revokeObjectURL(url);
      } catch (err) {
        console.warn('Failed to revoke object URL:', err);
      }
    }, 60000);
  });

  if (transferBtn && transferTargetSelect) {
    transferBtn.addEventListener('click', async () => {
      const targetPlatform = transferTargetSelect.value || 'claude';
      const originalText = transferBtn.innerHTML;

      try {
        transferBtn.disabled = true;
        transferBtn.textContent = 'Transferring...';

        let payload = '';
        let autoSend = true;
        let copyToClipboard = false;
        let template;
        try {
          const syncData = await chrome.storage.sync.get([
            'transferAutoSend',
            'transferCopyToClipboard',
            'transferPromptTemplate',
          ]);
          if (syncData) {
            if (syncData.transferAutoSend !== undefined) {
              autoSend = syncData.transferAutoSend !== false;
            }
            if (syncData.transferCopyToClipboard) {
              copyToClipboard = true;
            }
            if (
              typeof syncData.transferPromptTemplate === 'string' &&
              syncData.transferPromptTemplate.includes('{history}')
            ) {
              template = syncData.transferPromptTemplate;
            }
          }
        } catch {
          // Defaults apply
        }
        if (conversation) {
          const activeConv = getActiveConversation();
          const source = activeConv?.metadata?.Source || '';
          const isArticle = source === 'Web Article' || source === 'WebArticle';
          if (NOTE_APP_TARGETS.includes(targetPlatform)) {
            // Note apps get the Markdown export, not the prompt that continues the chat.
            const messages = activeConv.messages.map((msg) => ({
              ...msg,
              content: stripEncodedImages(msg.content),
            }));
            payload = markdownFormatter.format(
              { ...activeConv, messages },
              { ...exportOptions, includeToc: false },
            );
          } else {
            payload = continuationFormatter.format(activeConv, '', { template, isArticle });
          }
        } else {
          payload = stripEncodedImages(markdownContent || activeContent);
        }

        if (copyToClipboard && payload) {
          try {
            if (navigator.clipboard?.writeText) {
              await navigator.clipboard.writeText(payload);
            }
          } catch (err) {
            console.warn('[Preview] Failed to copy to clipboard on transfer:', err);
          }
        }

        await chrome.runtime.sendMessage({
          action: 'TRANSFER_CHAT',
          targetPlatform: targetPlatform,
          title: title || 'AI Conversation',
          payload: payload,
          autoSend,
        });
      } catch (err) {
        console.error('[Preview] Transfer chat failed:', err);
        alert('Transfer failed: ' + err.message);
      } finally {
        transferBtn.disabled = false;
        transferBtn.innerHTML = originalText;
      }
    });
  }

  // Theme-aware tooltips, Help/More menu, Code Card controls, and Shortcuts
  initTooltips();

  const workspaceMoreBtn = document.getElementById('workspace-more-btn');
  const workspaceMoreMenu = document.getElementById('workspace-more-menu');
  const workspaceShortcutsBtn = document.getElementById('workspace-shortcuts-btn');

  if (workspaceMoreBtn && workspaceMoreMenu) {
    workspaceMoreBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      const willOpen = workspaceMoreMenu.classList.contains('hidden');
      workspaceMoreMenu.classList.toggle('hidden', !willOpen);
      workspaceMoreBtn.setAttribute('aria-expanded', willOpen ? 'true' : 'false');
    });

    document.addEventListener('click', (e) => {
      if (
        !workspaceMoreMenu.classList.contains('hidden') &&
        !workspaceMoreMenu.contains(e.target) &&
        e.target !== workspaceMoreBtn &&
        !workspaceMoreBtn.contains(e.target)
      ) {
        workspaceMoreMenu.classList.add('hidden');
        workspaceMoreBtn.setAttribute('aria-expanded', 'false');
      }
    });
  }

  const codeWrapBtn = document.getElementById('code-wrap-btn');
  if (codeWrapBtn && codeEl) {
    codeWrapBtn.addEventListener('click', () => {
      const wrapped = codeEl.classList.toggle('code-wrap-active');
      codeWrapBtn.classList.toggle('active', wrapped);
    });
  }

  const codeCardCopyBtn = document.getElementById('code-card-copy-btn');
  if (codeCardCopyBtn && copyBtn) {
    codeCardCopyBtn.addEventListener('click', () => copyBtn.click());
  }

  const transferMenuBtn = document.getElementById('transfer-menu-btn');
  const transferMenu = document.getElementById('transfer-menu');

  if (transferMenuBtn && transferMenu && transferTargetSelect && transferBtn) {
    const buildTransferMenu = () => {
      transferMenu.textContent = '';
      const groups = transferTargetSelect.querySelectorAll('optgroup');
      groups.forEach((group) => {
        const groupLabel = document.createElement('div');
        groupLabel.className = 'transfer-menu-group-label';
        groupLabel.textContent = group.label;
        transferMenu.appendChild(groupLabel);
        group.querySelectorAll('option').forEach((opt) => {
          const item = document.createElement('button');
          item.type = 'button';
          item.className = 'transfer-menu-item';
          item.setAttribute('role', 'menuitem');
          item.textContent = opt.textContent;
          item.addEventListener('click', () => {
            transferTargetSelect.value = opt.value;
            transferMenu.classList.add('hidden');
            transferMenuBtn.setAttribute('aria-expanded', 'false');
            transferBtn.click();
          });
          transferMenu.appendChild(item);
        });
      });
    };

    buildTransferMenu();

    transferMenuBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      const willOpen = transferMenu.classList.contains('hidden');
      transferMenu.classList.toggle('hidden', !willOpen);
      transferMenuBtn.setAttribute('aria-expanded', willOpen ? 'true' : 'false');
      if (willOpen) {
        transferMenu.querySelector('.transfer-menu-item')?.focus();
      }
    });

    transferMenu.addEventListener('keydown', (e) => {
      if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
      const items = Array.from(transferMenu.querySelectorAll('.transfer-menu-item'));
      if (!items.length) return;
      e.preventDefault();
      const currentIdx = items.indexOf(document.activeElement);
      const nextIdx =
        e.key === 'ArrowDown'
          ? (currentIdx + 1) % items.length
          : (currentIdx - 1 + items.length) % items.length;
      items[nextIdx]?.focus();
    });

    document.addEventListener('click', (e) => {
      if (
        !transferMenu.classList.contains('hidden') &&
        !transferMenu.contains(e.target) &&
        e.target !== transferMenuBtn &&
        !transferMenuBtn.contains(e.target)
      ) {
        transferMenu.classList.add('hidden');
        transferMenuBtn.setAttribute('aria-expanded', 'false');
      }
    });
  }

  const shortcutSheet = createShortcutSheet({
    title: 'Workspace Shortcuts',
    localShortcuts: [
      { key: '1 – 9', label: 'Switch format tab (Live → PDF)' },
      { key: 'C', label: 'Copy current view' },
      { key: 'D / E', label: 'Download current format' },
      { key: 'M', label: 'Select messages' },
      { key: 'P', label: 'Toggle Options menu' },
      { key: 'T', label: 'Transfer conversation' },
      { key: '?', label: 'Show / hide shortcuts' },
    ],
  });

  if (workspaceShortcutsBtn) {
    workspaceShortcutsBtn.addEventListener('click', () => {
      workspaceMoreMenu?.classList.add('hidden');
      workspaceMoreBtn?.setAttribute('aria-expanded', 'false');
      shortcutSheet.toggle();
    });
  }

  const formatTabOrder = [
    'html-render',
    'html-source',
    'markdown',
    'text',
    'json',
    'openwebui',
    'doc',
    'png',
    'pdf',
  ];

  const shortcutBindings = {
    c: () => {
      if (copyBtn && !copyBtn.classList.contains('hidden')) copyBtn.click();
    },
    d: () => downloadBtn?.click(),
    e: () => downloadBtn?.click(),
    m: () => turnSelectBtn?.click(),
    p: () => document.getElementById('options-menu-btn')?.click(),
    t: () => (transferMenuBtn ? transferMenuBtn.click() : transferBtn?.click()),
    '?': () => shortcutSheet.toggle(),
  };
  formatTabOrder.forEach((tabId, idx) => {
    shortcutBindings[String(idx + 1)] = () => switchTab(tabId);
  });

  registerShortcutHandler(shortcutBindings, {
    onEscape: () => {
      if (shortcutSheet.isOpen()) {
        shortcutSheet.close();
      } else if (transferMenu && !transferMenu.classList.contains('hidden')) {
        transferMenu.classList.add('hidden');
        transferMenuBtn?.setAttribute('aria-expanded', 'false');
        transferMenuBtn?.focus();
      } else if (workspaceMoreMenu && !workspaceMoreMenu.classList.contains('hidden')) {
        workspaceMoreMenu.classList.add('hidden');
        workspaceMoreBtn?.setAttribute('aria-expanded', 'false');
      } else if (turnDrawer && !turnDrawer.classList.contains('hidden')) {
        turnDrawer.classList.add('hidden');
      }
    },
  });
});
