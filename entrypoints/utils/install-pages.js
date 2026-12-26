export function getWelcomePageUrl(runtime) {
  if (typeof runtime?.getURL !== 'function') {
    throw new TypeError('The browser runtime must support getURL()');
  }

  return runtime.getURL('welcome.html');
}
