/**
 * True when running inside a Safari Web Extension.
 * @returns {boolean}
 */
export function isSafariExtension() {
  return (
    typeof chrome !== 'undefined' &&
    Boolean(chrome.runtime?.getURL?.('')?.startsWith('safari-web-extension://'))
  );
}
