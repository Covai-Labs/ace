import { test, expect } from './fixtures';

test('only the invoked tab receives the content script without persistent access', async ({
  context,
  serviceWorker,
  extensionId,
}) => {
  await expect
    .poll(() =>
      serviceWorker.evaluate(async () =>
        (await chrome.tabs.query({})).some((t) =>
          (t.pendingUrl || t.url)?.includes('ace.covai.org/welcome'),
        ),
      ),
    )
    .toBe(true);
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
  const browser = context.browser();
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
  await expect.poll(listeners).toEqual([page.url()]);
  const grants = await serviceWorker.evaluate(() => chrome.permissions.getAll());
  expect(grants.origins ?? []).toEqual([]);
});
