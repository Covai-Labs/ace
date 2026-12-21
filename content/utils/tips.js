/**
 * Rotating tips displayed in the popup (and embedded side panel).
 */
export const POPUP_TIPS = [
  {
    id: 'side-panel',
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
    linkLabel: 'Star on GitHub',
    linkUrl: 'https://github.com/Covai-Labs/ace',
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
    text: 'Have several AI chat tabs open? Use the Batch tab to export them all at once as a ZIP archive or merged Markdown.',
  },
];

export const POPUP_TIP_STORAGE_KEY = 'popupTipIndex';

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
 * @returns {Promise<{ index: number, tip: (typeof POPUP_TIPS)[number] }>}
 */
export async function pickNextPopupTip(storage) {
  let previousIndex = null;
  if (storage && typeof storage.get === 'function') {
    try {
      const result = await storage.get([POPUP_TIP_STORAGE_KEY]);
      previousIndex = result?.[POPUP_TIP_STORAGE_KEY] ?? null;
    } catch {
      previousIndex = null;
    }
  }

  const index = getNextTipIndex(previousIndex, POPUP_TIPS.length);

  if (storage && typeof storage.set === 'function') {
    try {
      await storage.set({ [POPUP_TIP_STORAGE_KEY]: index });
    } catch {
      // Ignore storage persistence errors
    }
  }

  return { index, tip: POPUP_TIPS[index] };
}
