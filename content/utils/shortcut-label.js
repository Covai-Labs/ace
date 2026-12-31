/**
 * Returns the Alt+Shift prefix as the current platform writes it: `⌥⇧` on macOS,
 * `Alt+Shift+` everywhere else.
 * @returns {Promise<string>}
 */
export async function getAltShiftPrefix() {
  try {
    const info = await chrome.runtime.getPlatformInfo();
    if (info?.os === 'mac') return '⌥⇧';
  } catch {
    // Fall back to the generic label when the platform is unknown
  }
  return 'Alt+Shift+';
}
