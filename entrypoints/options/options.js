import { allSites } from '../../content/utils/site-access.js';
import { initI18n, applyI18n, t } from '../../content/utils/i18n.js';
import { formatFilename, DEFAULT_FILENAME_TEMPLATE } from '../../content/utils/filename.js';
import { DEFAULT_TRANSFER_PROMPT_TEMPLATE } from '../../content/formatters/continuation.js';
import {
  normalizeMessageNumbering,
  syncNumberingControlForToc,
} from '../../content/formatters/base.js';
import { isSafariExtension } from '../../content/utils/browser-env.js';
import {
  hasPermission,
  requestPermission,
  removePermission,
} from '../../content/utils/permissions.js';
import {
  POPUP_TIPS_ENABLED_STORAGE_KEY,
  getPopupTipsEnabled,
  setPopupTipsEnabled,
} from '../../content/utils/tips.js';

function applyTheme(theme) {
  if (theme && theme !== 'system') {
    document.documentElement.setAttribute('data-theme', theme);
  } else {
    document.documentElement.removeAttribute('data-theme');
  }
}

function normalizeExportThemeOption(value) {
  if (!value || value === 'light') return 'modern-light';
  if (value === 'dark') return 'modern-dark';
  return value;
}

async function updatePermissionUi(permName, statusEl, toggleBtn) {
  if (!statusEl || !toggleBtn) return;
  const isGranted = await hasPermission(permName);
  if (isGranted) {
    statusEl.textContent = `✓ ${t('permissionGranted') || 'Granted'}`;
    statusEl.style.color = 'var(--accent-color, #10b981)';
    toggleBtn.textContent = t('permissionRevoke') || 'Revoke';
    toggleBtn.dataset.action = 'revoke';
  } else {
    statusEl.textContent = `○ ${t('permissionNotGranted') || 'Not granted'}`;
    statusEl.style.color = 'var(--text-secondary, #94a3b8)';
    toggleBtn.textContent = t('permissionGrant') || 'Grant';
    toggleBtn.dataset.action = 'grant';
  }
}

if (typeof chrome !== 'undefined' && chrome.storage && chrome.storage.sync) {
  try {
    chrome.storage.sync.get(['theme'], (res) => {
      if (res && res.theme) {
        applyTheme(res.theme);
      }
    });
  } catch {
    // Ignore early fetch error
  }
}

document.addEventListener('DOMContentLoaded', async () => {
  if (window.self !== window.top) {
    document.documentElement.classList.add('in-iframe');
  }

  // Initialize localization
  await initI18n();
  applyI18n();

  const themeSelect = document.getElementById('theme-select');
  const exportThemeSelect = document.getElementById('export-theme-select');
  const languageSelect = document.getElementById('language-select');
  const defaultFormatSelect = document.getElementById('default-format-select');
  const defaultIncludeImages = document.getElementById('default-include-images');
  const defaultIncludeAttachments = document.getElementById('default-include-attachments');
  const includeAttribution = document.getElementById('include-attribution');
  const includeLink = document.getElementById('include-link');
  const defaultIncludeThinking = document.getElementById('default-include-thinking');
  const defaultIncludeTimestamps = document.getElementById('default-include-timestamps');
  const defaultIncludeToc = document.getElementById('default-include-toc');
  const defaultPageBreak = document.getElementById('default-page-break');
  const defaultSplitLongPng = document.getElementById('default-split-long-png');
  const showContextMenuCheckbox = document.getElementById('show-context-menu-checkbox');
  const showPopupTipsCheckbox = document.getElementById('show-popup-tips-checkbox');
  const messageNumberingSelect = document.getElementById('message-numbering-select');
  const filenameTemplateInput = document.getElementById('filename-template-input');
  const filenamePreview = document.getElementById('filename-preview');
  const parserModeSelect = document.getElementById('parser-mode-select');
  const articleEngineSelect = document.getElementById('article-engine-select');
  const defaultTransferSelect = document.getElementById('default-transfer-select');
  const toast = document.getElementById('toast');

  let toastTimer = null;
  function showToast(message) {
    const toastMsg = message || t('toastSaved') || 'Preferences saved!';
    toast.textContent = toastMsg;
    toast.classList.remove('hidden');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {
      toast.classList.add('hidden');
    }, 2000);
  }

  function updateFilenamePreview(template) {
    if (!filenamePreview) return;
    const sampleDate = new Date();
    filenamePreview.textContent = formatFilename(template || DEFAULT_FILENAME_TEMPLATE, {
      platform: 'Gemini',
      title: 'Comparing Markdown and PDF',
      date: sampleDate,
    });
  }

  const isFirefox =
    (typeof navigator !== 'undefined' && navigator.userAgent.includes('Firefox')) ||
    (typeof browser !== 'undefined' &&
      typeof browser.runtime !== 'undefined' &&
      Boolean(browser.runtime.getBrowserInfo));

  const obsidianVaultInput = document.getElementById('obsidian-vault-input');

  const stored = await chrome.storage.sync.get([
    'theme',
    'exportTheme',
    'uiLanguage',
    'defaultFormat',
    'includeImages',
    'includeAttribution',
    'includeLink',
    'includeThinking',
    'includeAttachments',
    'includeTimestamps',
    'includeToc',
    'pageBreakPerPrompt',
    'splitLongPng',
    'showContextMenu',
    'messageNumbering',
    'filenameTemplate',
    'parserMode',
    'articleEngine',
    'defaultTransferTarget',
    'obsidianVaultName',
    'launchMode',
    'transferAutoSend',
    'transferCopyToClipboard',
    'transferPromptTemplate',
  ]);

  const activeTheme = stored.theme || 'system';
  if (themeSelect) {
    const matchedVal =
      activeTheme === 'modern-dark'
        ? 'dark'
        : activeTheme === 'modern-light'
          ? 'light'
          : activeTheme;
    themeSelect.value = matchedVal;
  }
  applyTheme(activeTheme);

  if (exportThemeSelect) {
    exportThemeSelect.value = normalizeExportThemeOption(stored.exportTheme);
  }

  const activeLanguage = stored.uiLanguage || 'auto';
  if (languageSelect) languageSelect.value = activeLanguage;

  if (stored.defaultFormat) defaultFormatSelect.value = stored.defaultFormat;
  if (stored.includeImages !== undefined) defaultIncludeImages.checked = stored.includeImages;
  if (stored.includeAttribution !== undefined)
    includeAttribution.checked = stored.includeAttribution;
  if (includeLink) includeLink.checked = stored.includeLink !== false;
  if (stored.includeThinking !== undefined && defaultIncludeThinking)
    defaultIncludeThinking.checked = stored.includeThinking !== false;
  if (stored.includeAttachments !== undefined && defaultIncludeAttachments)
    defaultIncludeAttachments.checked = stored.includeAttachments !== false;
  if (defaultIncludeTimestamps)
    defaultIncludeTimestamps.checked = stored.includeTimestamps !== false;
  if (defaultIncludeToc) defaultIncludeToc.checked = stored.includeToc !== false;
  if (defaultPageBreak) defaultPageBreak.checked = stored.pageBreakPerPrompt === true;
  if (defaultSplitLongPng) defaultSplitLongPng.checked = stored.splitLongPng === true;
  if (showContextMenuCheckbox) showContextMenuCheckbox.checked = stored.showContextMenu !== false;
  if (showPopupTipsCheckbox) {
    showPopupTipsCheckbox.checked = await getPopupTipsEnabled(chrome.storage?.local);
  }
  if (messageNumberingSelect) {
    messageNumberingSelect.value = normalizeMessageNumbering(stored.messageNumbering);
    syncNumberingControlForToc(messageNumberingSelect, stored.includeToc !== false);
  }
  if (filenameTemplateInput) {
    filenameTemplateInput.value = stored.filenameTemplate || DEFAULT_FILENAME_TEMPLATE;
    updateFilenamePreview(filenameTemplateInput.value);
  }
  if (stored.parserMode) parserModeSelect.value = stored.parserMode;
  if (stored.articleEngine && articleEngineSelect) articleEngineSelect.value = stored.articleEngine;
  if (stored.defaultTransferTarget) defaultTransferSelect.value = stored.defaultTransferTarget;
  if (stored.obsidianVaultName && obsidianVaultInput)
    obsidianVaultInput.value = stored.obsidianVaultName;

  if (themeSelect) {
    themeSelect.addEventListener('change', () => {
      const selectedTheme = themeSelect.value;
      chrome.storage.sync.set({ theme: selectedTheme });
      applyTheme(selectedTheme);
      showToast();
    });
  }

  if (exportThemeSelect) {
    exportThemeSelect.addEventListener('change', () => {
      chrome.storage.sync.set({ exportTheme: exportThemeSelect.value });
      showToast();
    });
  }

  if (languageSelect) {
    languageSelect.addEventListener('change', async () => {
      const selectedLang = languageSelect.value;
      await chrome.storage.sync.set({ uiLanguage: selectedLang });
      await initI18n(selectedLang);
      applyI18n();
      showToast();
    });
  }

  defaultFormatSelect.addEventListener('change', () => {
    chrome.storage.sync.set({ defaultFormat: defaultFormatSelect.value });
    showToast();
  });

  defaultIncludeImages.addEventListener('change', () => {
    chrome.storage.sync.set({ includeImages: defaultIncludeImages.checked });
    showToast();
  });

  includeAttribution.addEventListener('change', () => {
    chrome.storage.sync.set({ includeAttribution: includeAttribution.checked });
    showToast();
  });

  if (includeLink) {
    includeLink.addEventListener('change', async () => {
      const checked = includeLink.checked;
      try {
        await chrome.storage.sync.set({ includeLink: checked });
        showToast();
      } catch {
        includeLink.checked = !checked;
        showToast('Failed to save preference');
      }
    });
  }

  if (defaultIncludeThinking) {
    defaultIncludeThinking.addEventListener('change', () => {
      chrome.storage.sync.set({ includeThinking: defaultIncludeThinking.checked });
      showToast();
    });
  }

  if (defaultIncludeAttachments) {
    defaultIncludeAttachments.addEventListener('change', () => {
      chrome.storage.sync.set({ includeAttachments: defaultIncludeAttachments.checked });
      showToast();
    });
  }

  if (defaultIncludeTimestamps) {
    defaultIncludeTimestamps.addEventListener('change', () => {
      chrome.storage.sync.set({ includeTimestamps: defaultIncludeTimestamps.checked });
      showToast();
    });
  }

  if (defaultIncludeToc) {
    defaultIncludeToc.addEventListener('change', () => {
      const updates = { includeToc: defaultIncludeToc.checked };
      if (messageNumberingSelect) {
        const resolved = syncNumberingControlForToc(
          messageNumberingSelect,
          defaultIncludeToc.checked,
        );
        if (defaultIncludeToc.checked) {
          updates.messageNumbering = resolved;
        }
      }
      chrome.storage.sync.set(updates);
      showToast();
    });
  }

  if (defaultPageBreak) {
    defaultPageBreak.addEventListener('change', () => {
      chrome.storage.sync.set({ pageBreakPerPrompt: defaultPageBreak.checked });
      showToast();
    });
  }

  if (defaultSplitLongPng) {
    defaultSplitLongPng.addEventListener('change', () => {
      chrome.storage.sync.set({ splitLongPng: defaultSplitLongPng.checked });
      showToast();
    });
  }

  if (showContextMenuCheckbox) {
    showContextMenuCheckbox.addEventListener('change', () => {
      chrome.storage.sync.set({ showContextMenu: showContextMenuCheckbox.checked });
      showToast();
    });
  }

  if (showPopupTipsCheckbox) {
    showPopupTipsCheckbox.addEventListener('change', () => {
      void setPopupTipsEnabled(chrome.storage?.local, showPopupTipsCheckbox.checked);
      showToast();
    });
  }

  if (messageNumberingSelect) {
    messageNumberingSelect.addEventListener('change', () => {
      chrome.storage.sync.set({ messageNumbering: messageNumberingSelect.value });
      showToast();
    });
  }

  if (filenameTemplateInput) {
    filenameTemplateInput.addEventListener('input', () => {
      updateFilenamePreview(filenameTemplateInput.value);
    });
    filenameTemplateInput.addEventListener('change', () => {
      const template = filenameTemplateInput.value.trim() || DEFAULT_FILENAME_TEMPLATE;
      filenameTemplateInput.value = template;
      chrome.storage.sync.set({ filenameTemplate: template });
      updateFilenamePreview(template);
      showToast();
    });
  }

  parserModeSelect.addEventListener('change', () => {
    chrome.storage.sync.set({ parserMode: parserModeSelect.value });
    showToast();
  });

  if (articleEngineSelect) {
    articleEngineSelect.addEventListener('change', () => {
      chrome.storage.sync.set({ articleEngine: articleEngineSelect.value });
      showToast();
    });
  }

  defaultTransferSelect.addEventListener('change', () => {
    chrome.storage.sync.set({ defaultTransferTarget: defaultTransferSelect.value });
    showToast();
  });

  if (obsidianVaultInput) {
    obsidianVaultInput.addEventListener('change', () => {
      chrome.storage.sync.set({ obsidianVaultName: obsidianVaultInput.value.trim() });
      showToast();
    });
  }

  const transferAutosendCheckbox = document.getElementById('transfer-autosend-checkbox');
  if (transferAutosendCheckbox) {
    transferAutosendCheckbox.checked = stored.transferAutoSend !== false;
    transferAutosendCheckbox.addEventListener('change', () => {
      chrome.storage.sync.set({ transferAutoSend: transferAutosendCheckbox.checked });
      showToast();
    });
  }

  const transferCopyClipboardCheckbox = document.getElementById('transfer-copy-clipboard-checkbox');
  if (transferCopyClipboardCheckbox) {
    transferCopyClipboardCheckbox.checked = stored.transferCopyToClipboard === true;
    transferCopyClipboardCheckbox.addEventListener('change', () => {
      chrome.storage.sync.set({ transferCopyToClipboard: transferCopyClipboardCheckbox.checked });
      showToast();
    });
  }

  const transferPromptInput = document.getElementById('transfer-prompt-input');
  const transferPromptReset = document.getElementById('transfer-prompt-reset');
  if (transferPromptInput) {
    transferPromptInput.value = stored.transferPromptTemplate || DEFAULT_TRANSFER_PROMPT_TEMPLATE;
    transferPromptInput.addEventListener('change', () => {
      const value = transferPromptInput.value.trim() || DEFAULT_TRANSFER_PROMPT_TEMPLATE;
      transferPromptInput.value = value.includes('{history}')
        ? value
        : DEFAULT_TRANSFER_PROMPT_TEMPLATE;
      chrome.storage.sync.set({ transferPromptTemplate: transferPromptInput.value });
      showToast();
    });
  }
  if (transferPromptReset) {
    transferPromptReset.addEventListener('click', () => {
      if (transferPromptInput) transferPromptInput.value = DEFAULT_TRANSFER_PROMPT_TEMPLATE;
      chrome.storage.sync.set({ transferPromptTemplate: DEFAULT_TRANSFER_PROMPT_TEMPLATE });
      showToast();
    });
  }

  const chromeShortcutsAction = document.getElementById('chrome-shortcuts-action');
  const firefoxShortcutsAction = document.getElementById('firefox-shortcuts-action');
  const configureShortcutsBtn = document.getElementById('configure-shortcuts-btn');
  const copyAboutAddonsBtn = document.getElementById('copy-about-addons-btn');

  if (isSafariExtension()) {
    // Safari has no shortcuts page that an extension can open
    if (chromeShortcutsAction) chromeShortcutsAction.classList.add('hidden');
    if (firefoxShortcutsAction) firefoxShortcutsAction.classList.add('hidden');
  } else if (isFirefox) {
    if (chromeShortcutsAction) chromeShortcutsAction.classList.add('hidden');
    if (firefoxShortcutsAction) firefoxShortcutsAction.classList.remove('hidden');
  } else {
    if (chromeShortcutsAction) chromeShortcutsAction.classList.remove('hidden');
    if (firefoxShortcutsAction) firefoxShortcutsAction.classList.add('hidden');
  }

  if (configureShortcutsBtn) {
    configureShortcutsBtn.addEventListener('click', () => {
      if (typeof chrome !== 'undefined' && chrome.tabs && chrome.tabs.create) {
        chrome.tabs.create({ url: 'chrome://extensions/shortcuts' });
      }
    });
  }

  if (copyAboutAddonsBtn) {
    copyAboutAddonsBtn.addEventListener('click', async () => {
      try {
        if (navigator.clipboard && navigator.clipboard.writeText) {
          await navigator.clipboard.writeText('about:addons');
        }
        showToast(t('copiedAboutAddons') || 'Copied!');
      } catch {
        showToast('about:addons');
      }
    });
  }

  const copySystemInfoBtn = document.getElementById('copy-system-info-btn');
  if (copySystemInfoBtn) {
    copySystemInfoBtn.addEventListener('click', async () => {
      const manifest =
        typeof chrome !== 'undefined' && chrome.runtime && chrome.runtime.getManifest
          ? chrome.runtime.getManifest()
          : { version: '1.12.1' };

      const userAgent = navigator.userAgent || 'Unknown';
      let browserName = 'Unknown';
      if (userAgent.includes('Firefox/')) {
        const match = userAgent.match(/Firefox\/([\d.]+)/);
        browserName = `Mozilla Firefox ${match ? match[1] : ''}`.trim();
      } else if (userAgent.includes('Edg/')) {
        const match = userAgent.match(/Edg\/([\d.]+)/);
        browserName = `Microsoft Edge ${match ? match[1] : ''}`.trim();
      } else if (userAgent.includes('Chrome/')) {
        const match = userAgent.match(/Chrome\/([\d.]+)/);
        browserName = `Google Chrome / Chromium ${match ? match[1] : ''}`.trim();
      } else if (userAgent.includes('Safari/')) {
        browserName = 'Safari';
      }

      const platform =
        navigator.platform ||
        (navigator.userAgentData && navigator.userAgentData.platform) ||
        'Unknown';
      const language = navigator.language || 'en';

      const debugInfo = [
        '### System & Environment Info',
        `- **Extension Version:** ${manifest.version || '1.12.1'}`,
        `- **Browser:** ${browserName}`,
        `- **Platform / OS:** ${platform}`,
        `- **Language:** ${language}`,
        `- **User Agent:** \`${userAgent}\``,
      ].join('\n');

      try {
        if (navigator.clipboard && navigator.clipboard.writeText) {
          await navigator.clipboard.writeText(debugInfo);
        }
        showToast(t('systemInfoCopied') || 'System info copied to clipboard!');
      } catch {
        showToast('System info copied!');
      }
    });
  }

  const feedbackLink = document.getElementById('feedback-link');
  if (feedbackLink) {
    const manifest =
      typeof chrome !== 'undefined' && chrome.runtime && chrome.runtime.getManifest
        ? chrome.runtime.getManifest()
        : { version: '1.12.1' };
    const userAgent = navigator.userAgent || '';
    let browser = 'Other';
    if (userAgent.includes('Firefox/')) browser = 'Firefox';
    else if (userAgent.includes('Edg/')) browser = 'Edge';
    else if (userAgent.includes('Chrome/')) browser = 'Chrome';
    else if (userAgent.includes('Safari/')) browser = 'Safari';

    const os = navigator.platform || '';
    const params = new URLSearchParams({
      v: manifest.version || '1.12.1',
      app_version: manifest.version || '1.12.1',
      browser: browser,
      os: os,
    });
    feedbackLink.href = `https://ace.covai.org/feedback.html?${params.toString()}`;
  }

  // Optional Permissions Management
  const sitesStatus = document.getElementById('perm-sites-status');
  const sitesToggle = document.getElementById('perm-sites-toggle');
  if (isSafariExtension()) {
    sitesToggle?.closest('.permission-row')?.remove();
  } else {
    sitesToggle?.addEventListener('click', async () => {
      sitesToggle.disabled = true;
      try {
        const action =
          sitesToggle.dataset.action === 'grant' ? requestPermission : removePermission;
        if (!(await action(allSites))) showToast('Site access unchanged.');
        await refreshAllPermissionsUi();
      } finally {
        sitesToggle.disabled = false;
      }
    });
  }
  const permDownloadsStatus = document.getElementById('perm-downloads-status');
  const permDownloadsToggle = document.getElementById('perm-downloads-toggle');
  const permClipboardStatus = document.getElementById('perm-clipboard-status');
  const permClipboardToggle = document.getElementById('perm-clipboard-toggle');

  async function refreshAllPermissionsUi() {
    await Promise.all([
      updatePermissionUi(allSites, sitesStatus, sitesToggle),
      updatePermissionUi('downloads', permDownloadsStatus, permDownloadsToggle),
      updatePermissionUi('clipboardWrite', permClipboardStatus, permClipboardToggle),
    ]);
  }

  if (isSafariExtension()) {
    // Safari has no downloads permission to grant
    permDownloadsToggle?.closest('.permission-row')?.remove();
  }

  if (permDownloadsToggle) {
    permDownloadsToggle.addEventListener('click', async () => {
      const action = permDownloadsToggle.dataset.action;
      permDownloadsToggle.disabled = true;
      let ok = false;
      try {
        if (action === 'grant') {
          ok = await requestPermission('downloads');
        } else {
          ok = await removePermission('downloads');
        }
      } finally {
        await refreshAllPermissionsUi();
        permDownloadsToggle.disabled = false;
        if (ok) {
          showToast(t('toastSaved') || 'Preferences saved!');
        } else if (action === 'grant') {
          showToast(t('permissionDeniedToast') || 'Permission request was cancelled or denied.');
        }
      }
    });
  }

  if (permClipboardToggle) {
    permClipboardToggle.addEventListener('click', async () => {
      const action = permClipboardToggle.dataset.action;
      permClipboardToggle.disabled = true;
      let ok = false;
      try {
        if (action === 'grant') {
          ok = await requestPermission('clipboardWrite');
        } else {
          ok = await removePermission('clipboardWrite');
        }
      } finally {
        await refreshAllPermissionsUi();
        permClipboardToggle.disabled = false;
        if (ok) {
          showToast(t('toastSaved') || 'Preferences saved!');
        } else if (action === 'grant') {
          showToast(t('permissionDeniedToast') || 'Permission request was cancelled or denied.');
        }
      }
    });
  }

  await refreshAllPermissionsUi();

  let permissionsApi = null;
  if (typeof browser !== 'undefined' && browser.permissions) {
    permissionsApi = browser.permissions;
  } else if (typeof chrome !== 'undefined' && chrome.permissions) {
    permissionsApi = chrome.permissions;
  }

  if (permissionsApi?.onAdded) {
    permissionsApi.onAdded.addListener(() => {
      void refreshAllPermissionsUi();
    });
  }
  if (permissionsApi?.onRemoved) {
    permissionsApi.onRemoved.addListener(() => {
      void refreshAllPermissionsUi();
    });
  }

  if (typeof chrome !== 'undefined' && chrome.storage && chrome.storage.onChanged) {
    chrome.storage.onChanged.addListener(async (changes, areaName) => {
      if (areaName === 'sync') {
        if (changes.theme) {
          const newTheme = changes.theme.newValue || 'system';
          const matchedVal =
            newTheme === 'modern-dark' ? 'dark' : newTheme === 'modern-light' ? 'light' : newTheme;
          if (themeSelect) themeSelect.value = matchedVal;
          applyTheme(newTheme);
        }
        if (changes.exportTheme && exportThemeSelect) {
          exportThemeSelect.value = normalizeExportThemeOption(changes.exportTheme.newValue);
        }
        if (changes.uiLanguage) {
          const newLang = changes.uiLanguage.newValue || 'auto';
          if (languageSelect) languageSelect.value = newLang;
          await initI18n(newLang);
          applyI18n();
        }
        if (changes.showContextMenu && showContextMenuCheckbox) {
          showContextMenuCheckbox.checked = changes.showContextMenu.newValue !== false;
        }
        if (changes.includeToc && defaultIncludeToc) {
          defaultIncludeToc.checked = changes.includeToc.newValue !== false;
        }
        if (changes.messageNumbering && messageNumberingSelect) {
          messageNumberingSelect.value = normalizeMessageNumbering(
            changes.messageNumbering.newValue,
          );
        }
        if ((changes.includeToc || changes.messageNumbering) && messageNumberingSelect) {
          syncNumberingControlForToc(
            messageNumberingSelect,
            defaultIncludeToc ? defaultIncludeToc.checked : true,
          );
        }
      }
      if (
        areaName === 'local' &&
        changes[POPUP_TIPS_ENABLED_STORAGE_KEY] &&
        showPopupTipsCheckbox
      ) {
        showPopupTipsCheckbox.checked = changes[POPUP_TIPS_ENABLED_STORAGE_KEY].newValue !== false;
      }
    });
  }

  // Sidebar Navigation & Scrollspy
  const navLinks = document.querySelectorAll('.options-nav .nav-item');
  if (navLinks.length > 0) {
    const sections = Array.from(navLinks)
      .map((link) => {
        const hash = link.getAttribute('href');
        return hash && hash.startsWith('#') ? document.getElementById(hash.slice(1)) : null;
      })
      .filter(Boolean);

    if (typeof IntersectionObserver !== 'undefined' && sections.length > 0) {
      const observer = new IntersectionObserver(
        (entries) => {
          entries.forEach((entry) => {
            if (entry.isIntersecting) {
              navLinks.forEach((link) => {
                if (link.getAttribute('href') === `#${entry.target.id}`) {
                  link.classList.add('active');
                } else {
                  link.classList.remove('active');
                }
              });
            }
          });
        },
        {
          rootMargin: '-10% 0px -70% 0px',
          threshold: 0,
        },
      );

      sections.forEach((section) => observer.observe(section));
    }

    navLinks.forEach((link) => {
      link.addEventListener('click', (e) => {
        const hash = link.getAttribute('href');
        if (hash && hash.startsWith('#')) {
          const target = document.getElementById(hash.slice(1));
          if (target) {
            e.preventDefault();
            target.scrollIntoView({ behavior: 'smooth', block: 'start' });
            if (history && history.replaceState) {
              history.replaceState(null, '', hash);
            }
            navLinks.forEach((l) => l.classList.remove('active'));
            link.classList.add('active');
          }
        }
      });
    });
  }
});
