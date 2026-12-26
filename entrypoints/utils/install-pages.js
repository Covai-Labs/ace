export function getWelcomePageUrl(runtime) {
  if (typeof runtime?.getURL !== 'function') {
    throw new TypeError('The browser runtime must support getURL()');
  }

  return runtime.getURL('welcome.html');
}

export function registerWelcomePageHandler(runtime, tabs, logger = console) {
  const welcomePageUrl = typeof runtime?.getURL === 'function' ? getWelcomePageUrl(runtime) : null;

  runtime?.onInstalled?.addListener(async (details) => {
    if (details?.reason !== 'install' || !welcomePageUrl) return;

    try {
      await tabs.create({ url: welcomePageUrl });
    } catch (error) {
      logger.warn('[AI Exporter Background] Failed to open welcome page:', error);
    }
  });
}
