import { normalizeMessageNumbering } from '../formatters/base.js';

export const DEFAULT_INCLUDE_ATTRIBUTION = true;
export const DEFAULT_INCLUDE_LINK = true;
export const DEFAULT_INCLUDE_THINKING = true;
export const DEFAULT_INCLUDE_ATTACHMENTS = true;
export const DEFAULT_INCLUDE_TIMESTAMPS = true;
export const DEFAULT_INCLUDE_TOC = true;
export const DEFAULT_PAGE_BREAK_PER_PROMPT = false;
export const DEFAULT_SPLIT_LONG_PNG = false;
export const DEFAULT_MESSAGE_NUMBERING = 'off';
export const DEFAULT_THEME = 'system';
export const DEFAULT_EXPORT_THEME = 'modern-light';

function systemPrefersDark() {
  try {
    return (
      typeof window !== 'undefined' &&
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-color-scheme: dark)').matches
    );
  } catch {
    return false;
  }
}

export function normalizeThemeKey(theme) {
  if (theme === 'light') return 'modern-light';
  if (theme === 'dark') return 'modern-dark';
  return theme;
}

/**
 * Resolves the export theme to a concrete theme key. `same` follows the UI
 * theme, and a `system` UI theme is resolved against the OS preference.
 * @param {string} [exportTheme]
 * @param {string} [uiTheme]
 * @param {boolean} [prefersDark]
 * @returns {string}
 */
export function resolveExportTheme(exportTheme, uiTheme, prefersDark = systemPrefersDark()) {
  const selected = exportTheme || DEFAULT_EXPORT_THEME;
  const base = selected === 'same' ? uiTheme : selected;
  if (!base || base === 'system') {
    return prefersDark ? 'modern-dark' : 'modern-light';
  }
  return normalizeThemeKey(base);
}

export async function getAttributionSetting() {
  try {
    const syncData = await chrome.storage.sync.get('includeAttribution');
    if (syncData && syncData.includeAttribution !== undefined) {
      return syncData.includeAttribution;
    }
  } catch {
    // Ignore storage errors and fall back to the default
  }
  return DEFAULT_INCLUDE_ATTRIBUTION;
}

export async function getMessageNumberingSetting() {
  try {
    const syncData = await chrome.storage.sync.get('messageNumbering');
    if (syncData && syncData.messageNumbering !== undefined) {
      return normalizeMessageNumbering(syncData.messageNumbering);
    }
  } catch {
    // Ignore storage errors and fall back to the default
  }
  return DEFAULT_MESSAGE_NUMBERING;
}

/**
 * Reads and normalizes all export-relevant preferences from chrome.storage.sync.
 * `theme` is the resolved theme for rendered exports (HTML/PDF/PNG), while
 * `uiTheme` keeps the raw UI setting and `exportTheme` the raw export setting.
 * @param {Record<string, any>} [overrides]
 * @returns {Promise<{ theme: string, uiTheme: string, exportTheme: string, includeAttribution: boolean, includeLink: boolean, messageNumbering: string, includeTimestamps: boolean, [key: string]: any }>}
 */
export async function getExportOptions(overrides = {}) {
  let uiTheme = DEFAULT_THEME;
  let exportTheme = DEFAULT_EXPORT_THEME;
  let includeAttribution = DEFAULT_INCLUDE_ATTRIBUTION;
  let includeLink = DEFAULT_INCLUDE_LINK;
  let includeThinking = DEFAULT_INCLUDE_THINKING;
  let includeAttachments = DEFAULT_INCLUDE_ATTACHMENTS;
  let includeTimestamps = DEFAULT_INCLUDE_TIMESTAMPS;
  let includeToc = DEFAULT_INCLUDE_TOC;
  let pageBreakPerPrompt = DEFAULT_PAGE_BREAK_PER_PROMPT;
  let splitLongPng = DEFAULT_SPLIT_LONG_PNG;
  let messageNumbering = DEFAULT_MESSAGE_NUMBERING;

  try {
    if (typeof chrome !== 'undefined' && chrome.storage && chrome.storage.sync) {
      const syncData = await chrome.storage.sync.get([
        'theme',
        'exportTheme',
        'includeAttribution',
        'includeLink',
        'includeThinking',
        'includeAttachments',
        'includeTimestamps',
        'includeToc',
        'pageBreakPerPrompt',
        'splitLongPng',
        'messageNumbering',
      ]);
      if (syncData) {
        if (syncData.theme) uiTheme = syncData.theme;
        if (syncData.exportTheme) exportTheme = syncData.exportTheme;
        if (syncData.includeAttribution !== undefined) {
          includeAttribution = syncData.includeAttribution;
        }
        if (syncData.includeLink !== undefined) {
          includeLink = syncData.includeLink !== false;
        }
        if (syncData.includeThinking !== undefined) {
          includeThinking = syncData.includeThinking !== false;
        }
        if (syncData.includeAttachments !== undefined) {
          includeAttachments = syncData.includeAttachments !== false;
        }
        if (syncData.includeTimestamps !== undefined) {
          includeTimestamps = syncData.includeTimestamps !== false;
        }
        if (syncData.includeToc !== undefined) {
          includeToc = syncData.includeToc !== false;
        }
        if (syncData.pageBreakPerPrompt !== undefined) {
          pageBreakPerPrompt = syncData.pageBreakPerPrompt === true;
        }
        if (syncData.splitLongPng !== undefined) {
          splitLongPng = syncData.splitLongPng === true;
        }
        if (syncData.messageNumbering !== undefined) {
          messageNumbering = normalizeMessageNumbering(syncData.messageNumbering);
        }
      }
    }
  } catch {
    // Fall back to defaults on storage failure or standalone mode
  }

  const cleanOverrides = Object.fromEntries(
    Object.entries(overrides).filter(([, value]) => value !== undefined),
  );

  const resolvedUiTheme = cleanOverrides.uiTheme ?? uiTheme;
  const resolvedExportTheme = cleanOverrides.exportTheme ?? exportTheme;

  return {
    theme: cleanOverrides.theme ?? resolveExportTheme(resolvedExportTheme, resolvedUiTheme),
    uiTheme,
    exportTheme,
    includeAttribution,
    includeLink,
    includeThinking,
    includeAttachments,
    includeTimestamps,
    includeToc,
    pageBreakPerPrompt,
    splitLongPng,
    messageNumbering,
    ...cleanOverrides,
  };
}

/**
 * Updates an in-memory export options object when chrome.storage.onChanged fires.
 * @param {Record<string, any>} currentOptions
 * @param {Record<string, { newValue?: any, oldValue?: any }>} changes
 * @returns {boolean} True if any export-related option changed.
 */
export function applyExportOptionChanges(currentOptions, changes) {
  if (!changes || !currentOptions) return false;
  let changed = false;

  if (changes.theme) {
    currentOptions.uiTheme = changes.theme.newValue || DEFAULT_THEME;
    currentOptions.theme = resolveExportTheme(
      currentOptions.exportTheme || DEFAULT_EXPORT_THEME,
      currentOptions.uiTheme,
    );
    changed = true;
  }
  if (changes.exportTheme) {
    currentOptions.exportTheme = changes.exportTheme.newValue || DEFAULT_EXPORT_THEME;
    currentOptions.theme = resolveExportTheme(
      currentOptions.exportTheme,
      currentOptions.uiTheme || DEFAULT_THEME,
    );
    changed = true;
  }
  if (changes.includeAttribution) {
    currentOptions.includeAttribution = changes.includeAttribution.newValue !== false;
    changed = true;
  }
  if (changes.includeLink) {
    currentOptions.includeLink = changes.includeLink.newValue !== false;
    changed = true;
  }
  if (changes.includeThinking) {
    currentOptions.includeThinking = changes.includeThinking.newValue !== false;
    changed = true;
  }
  if (changes.includeAttachments) {
    currentOptions.includeAttachments = changes.includeAttachments.newValue !== false;
    changed = true;
  }
  if (changes.includeToc) {
    currentOptions.includeToc = changes.includeToc.newValue !== false;
    changed = true;
  }
  if (changes.pageBreakPerPrompt) {
    currentOptions.pageBreakPerPrompt = changes.pageBreakPerPrompt.newValue === true;
    changed = true;
  }
  if (changes.includeTimestamps) {
    currentOptions.includeTimestamps = changes.includeTimestamps.newValue !== false;
    changed = true;
  }
  if (changes.messageNumbering) {
    currentOptions.messageNumbering = normalizeMessageNumbering(changes.messageNumbering.newValue);
    changed = true;
  }

  return changed;
}
