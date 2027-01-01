import { isSafariExtension } from './browser-env.js';

/**
 * Rotating tips displayed in the popup (and embedded side panel).
 * Tips with `safari: false` describe features that Safari does not support.
 */
export const POPUP_TIPS = [
  {
    id: 'side-panel',
    safari: false,
    text: 'For long exports, the Side Panel stays open even when you click elsewhere on the page. Close it anytime when you are done.',
  },
  {
    id: 'privacy-feedback',
    text: "No data is ever sent to my servers, so I don't know which AI chats you export most. Share feedback on GitHub so I can keep them working.",
    linkLabel: 'GitHub Discussions',
    linkUrl: 'https://github.com/Covai-Labs/ace/discussions',
  },
  {
    id: 'free-forever',
    text: 'This add-on will always be free. If you find it useful, a review or GitHub star helps more people find it.',
    links: [
      {
        label: 'Chrome',
        url: 'https://chromewebstore.google.com/detail/ai-chat-exporter-free-pri/cgakhbhkplndjjknhgegfcipffflcaoj',
      },
      {
        label: 'Firefox',
        url: 'https://addons.mozilla.org/en-US/firefox/addon/ai-chat-export/',
      },
      {
        label: 'GitHub',
        url: 'https://github.com/Covai-Labs/ace',
      },
    ],
  },
  {
    id: 'shortcuts',
    text: 'Press ? anytime in the popup to view keyboard shortcuts like E to export, C to copy, and O to open Preview.',
  },
  {
    id: 'transfer',
    text: 'Use the Transfer tab to continue a conversation in another AI chat or send it straight to Obsidian, Logseq, Bear, or Drafts.',
  },
  {
    id: 'batch',
    safari: false,
    text: 'Have several AI chat tabs open? Use the Batch tab to export them all at once as a ZIP archive or merged Markdown.',
  },
];

export const POPUP_TIP_STORAGE_KEY = 'popupTipIndex';
export const POPUP_TIPS_ENABLED_STORAGE_KEY = 'showPopupTips';

/**
 * Returns normalized link entries for a tip (supports both `links` and legacy `linkLabel`/`linkUrl`).
 * @param {(typeof POPUP_TIPS)[number] | null | undefined} tip
 * @returns {Array<{ label: string, url: string }>}
 */
export function getTipLinks(tip) {
  if (!tip) return [];
  if (Array.isArray(tip.links) && tip.links.length > 0) {
    return tip.links.filter((link) => link && link.label && link.url);
  }
  if (tip.linkLabel && tip.linkUrl) {
    return [{ label: tip.linkLabel, url: tip.linkUrl }];
  }
  return [];
}

/**
 * Reads whether rotating popup tips are enabled (defaults to true).
 * @param {{ get?: Function } | null | undefined} storage
 * @returns {Promise<boolean>}
 */
export async function getPopupTipsEnabled(storage) {
  if (!storage || typeof storage.get !== 'function') return true;
  try {
    const result = await storage.get([POPUP_TIPS_ENABLED_STORAGE_KEY]);
    return result?.[POPUP_TIPS_ENABLED_STORAGE_KEY] !== false;
  } catch {
    return true;
  }
}

/**
 * Persists whether rotating popup tips are enabled.
 * @param {{ set?: Function } | null | undefined} storage
 * @param {boolean} enabled
 * @returns {Promise<void>}
 */
export async function setPopupTipsEnabled(storage, enabled) {
  if (!storage || typeof storage.set !== 'function') return;
  try {
    await storage.set({ [POPUP_TIPS_ENABLED_STORAGE_KEY]: Boolean(enabled) });
  } catch {
    // Ignore storage persistence errors
  }
}

/**
 * Returns the next tip index in sequence so each open shows a different tip.
 * @param {unknown} previousIndex
 * @param {number} [total=POPUP_TIPS.length]
 * @returns {number}
 */
export function getNextTipIndex(previousIndex, total = POPUP_TIPS.length) {
  if (!total || total <= 0) return 0;
  if (typeof previousIndex !== 'number' || !Number.isInteger(previousIndex) || previousIndex < 0) {
    return 0;
  }
  return (previousIndex + 1) % total;
}

/**
 * Reads the last shown tip index, advances it, persists the new index, and returns the tip.
 * @param {{ get?: Function, set?: Function } | null | undefined} storage
 * @param {{ shouldPersist?: () => boolean }} [options]
 * @returns {Promise<{ index: number, tip: (typeof POPUP_TIPS)[number] }>}
 */
export async function pickNextPopupTip(storage, { shouldPersist } = {}) {
  let previousIndex = null;
  if (storage && typeof storage.get === 'function') {
    try {
      const result = await storage.get([POPUP_TIP_STORAGE_KEY]);
      previousIndex = result?.[POPUP_TIP_STORAGE_KEY] ?? null;
    } catch {
      previousIndex = null;
    }
  }

  const tips = isSafariExtension() ? POPUP_TIPS.filter((tip) => tip.safari !== false) : POPUP_TIPS;
  const index = getNextTipIndex(previousIndex, tips.length);
  const canPersist = typeof shouldPersist === 'function' ? shouldPersist() : true;

  if (canPersist && storage && typeof storage.set === 'function') {
    try {
      await storage.set({ [POPUP_TIP_STORAGE_KEY]: index });
    } catch {
      // Ignore storage persistence errors
    }
  }

  return { index, tip: tips[index] };
}
