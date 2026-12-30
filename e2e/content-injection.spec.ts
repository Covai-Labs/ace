import type { Page, Worker } from '@playwright/test';
import { test, expect } from './fixtures';

async function waitForInstall(serviceWorker: Worker) {
  await expect
    .poll(() =>
      serviceWorker.evaluate(async () =>
        (await chrome.tabs.query({})).some((t) =>
          (t.pendingUrl || t.url)?.includes('ace.covai.org/welcome'),
        ),
      ),
    )
    .toBe(true);
}

async function invokeAction(page: Page, extensionId: string) {
  const browser = page.context().browser();
  if (!browser) throw new Error('Expected a Chromium browser');
  const browserSession = await browser.newBrowserCDPSession();
  const { targetInfos } = await browserSession.send('Target.getTargets', {
    filter: [{ type: 'tab' }],
  });
  const targetInfo = targetInfos.find((t) => t.url === page.url());
  if (!targetInfo) throw new Error('Fixture tab missing from Chromium targets');
  await browserSession.send('Extensions.triggerAction', {
    id: extensionId,
    targetId: targetInfo.targetId,
  });
}

test('only the invoked tab receives the content script without persistent access', async ({
  context,
  serviceWorker,
  extensionId,
}) => {
  await waitForInstall(serviceWorker);
  const other = await context.newPage();
  await other.goto('http://localhost:3333/ping');
  const page = await context.newPage();
  await page.goto('http://localhost:3333/fixtures/chatgpt-chat.html');
  await page.bringToFront();
  const listeners = () =>
    serviceWorker.evaluate(async () => {
      const tabs = await chrome.tabs.query({ url: 'http://localhost:3333/*' });
      return Promise.all(
        tabs.map(async (tab) => {
          if (tab.id === undefined) return null;
          try {
            const response = await chrome.tabs.sendMessage(tab.id, { action: 'PING' });
            return response?.ok ? tab.url : null;
          } catch {
            return null;
          }
        }),
      ).then((results) => results.filter(Boolean));
    });
  expect(await listeners()).toEqual([]);
  await invokeAction(page, extensionId);
  await expect.poll(listeners).toEqual([page.url()]);
  const grants = await serviceWorker.evaluate(() => chrome.permissions.getAll());
  expect(grants.origins ?? []).toEqual([]);
});

test('a pending image does not block tab-scoped transfer to a ready composer', async ({
  context,
  serviceWorker,
  extensionId,
}) => {
  await waitForInstall(serviceWorker);
  const page = await context.newPage();
  await page.goto('http://localhost:3333/ping');
  await page.bringToFront();
  await invokeAction(page, extensionId);
  const url = 'http://localhost:3333/transfer-fixture';
  const key = await serviceWorker.evaluate(async (destination) => {
    const [source] = await chrome.tabs.query({ url: 'http://localhost:3333/ping' });
    if (source?.id === undefined) throw new Error('Missing source tab');
    const key = `xfer_${source.id}`;
    await chrome.storage.local.set({
      [key]: {
        url: destination,
        targetPlatform: 'deepseek',
        timestamp: Date.now(),
        payload: 'Local fixture text',
        autoSend: false,
      },
    });
    return key;
  }, url);
  await page.route(url, (route) =>
    route.fulfill({
      contentType: 'text/html',
      body: '<!doctype html><form><textarea></textarea></form><img src="/pending-image">',
    }),
  );
  const pending = Promise.withResolvers<void>();
  await page.route('**/pending-image', async (route) => {
    await pending.promise;
    await route.abort();
  });
  try {
    await page.goto(url, { waitUntil: 'domcontentloaded' });
    await expect(page.locator('textarea')).toHaveValue('Local fixture text');
    expect(await page.evaluate(() => document.readyState)).toBe('interactive');
    await expect
      .poll(() => serviceWorker.evaluate((k) => chrome.storage.local.get(k), key))
      .toEqual({});
  } finally {
    pending.resolve();
    await page.waitForLoadState('load');
  }
});
