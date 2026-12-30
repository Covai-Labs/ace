import { initI18n, applyI18n } from '../../content/utils/i18n.js';

function applyTheme(theme) {
  if (theme && theme !== 'system') {
    document.documentElement.setAttribute('data-theme', theme);
  } else {
    document.documentElement.removeAttribute('data-theme');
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
  // Buffer status updates emitted while storage/i18n initialize so applyI18n()
  // does not overwrite the frame's initial status with "Detecting...".
  const exportFrame = document.getElementById('sp-export-iframe');
  let statusEl = null;
  let pendingStatus = null;
  window.addEventListener('message', (event) => {
    if (event.source !== exportFrame?.contentWindow || event.origin !== location.origin) return;
    if (event.data?.action !== 'ACE_PANEL_STATUS') return;
    if (statusEl) statusEl.textContent = event.data.message;
    else pendingStatus = event.data.message;
  });

  if (typeof chrome !== 'undefined' && chrome.storage && chrome.storage.sync) {
    try {
      const stored = await chrome.storage.sync.get(['theme']);
      applyTheme(stored.theme || 'system');
    } catch {
      // Ignore
    }
  }

  await initI18n();
  applyI18n();

  statusEl = document.getElementById('sp-status');
  if (statusEl && pendingStatus !== null) {
    statusEl.textContent = pendingStatus;
  }
  const headerRefreshBtn = document.getElementById('sp-refresh-btn');
  const headerCloseBtn = document.getElementById('sp-close-btn');
  const tabBtns = document.querySelectorAll('.sp-tab-btn');
  const tabContents = document.querySelectorAll('.sp-tab-content');

  if (headerCloseBtn) {
    headerCloseBtn.addEventListener('click', () => {
      if (
        typeof browser !== 'undefined' &&
        browser.sidebarAction &&
        typeof browser.sidebarAction.close === 'function'
      ) {
        browser.sidebarAction.close();
      } else if (typeof window !== 'undefined' && typeof window.close === 'function') {
        window.close();
      }
    });
  }

  tabBtns.forEach((btn) => {
    btn.addEventListener('click', () => {
      const targetTab = btn.getAttribute('data-tab');
      tabBtns.forEach((b) => b.classList.remove('active'));
      tabContents.forEach((c) => c.classList.remove('active'));
      btn.classList.add('active');
      const activeContent = document.getElementById(targetTab);
      if (activeContent) {
        activeContent.classList.add('active');
      }
    });
  });

  // The embedded export view owns frame discovery and parsing. Reloading it
  // here discards the refresh message and loses the user's selections.
  function refreshAllPanels() {
    exportFrame?.contentWindow?.postMessage({ action: 'REFRESH_PANEL' }, location.origin);
  }

  let refreshDebounceTimer = null;
  function debouncedRefreshAllPanels(delayMs = 150) {
    if (refreshDebounceTimer) {
      clearTimeout(refreshDebounceTimer);
    }
    refreshDebounceTimer = setTimeout(() => {
      void refreshAllPanels();
    }, delayMs);
  }

  if (headerRefreshBtn) {
    headerRefreshBtn.addEventListener('click', () => {
      clearTimeout(refreshDebounceTimer);
      refreshAllPanels();
    });
  }

  if (typeof chrome !== 'undefined' && chrome.tabs) {
    if (chrome.tabs.onActivated) {
      chrome.tabs.onActivated.addListener(() => {
        debouncedRefreshAllPanels();
      });
    }
    if (chrome.tabs.onUpdated) {
      chrome.tabs.onUpdated.addListener(async (tabId, changeInfo) => {
        if (changeInfo.status === 'complete' || changeInfo.url || changeInfo.title) {
          const [activeTab] = await chrome.tabs.query({ active: true, currentWindow: true });
          if (activeTab && activeTab.id === tabId) {
            debouncedRefreshAllPanels();
          }
        }
      });
    }
  }

  if (typeof chrome !== 'undefined' && chrome.storage && chrome.storage.onChanged) {
    chrome.storage.onChanged.addListener(async (changes, areaName) => {
      if (areaName === 'sync') {
        if (changes.theme) {
          applyTheme(changes.theme.newValue || 'system');
        }
        if (changes.uiLanguage) {
          await initI18n(changes.uiLanguage.newValue || 'auto');
          applyI18n();
        }
      }
    });
  }
});
