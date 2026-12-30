import { test, expect } from './fixtures';

const MOCK_CONVERSATION = {
  platform: 'ChatGPT',
  title: 'Quantum Mechanics Notes',
  url: 'https://chatgpt.com/c/test-chat',
  createdAt: '2026-10-12T10:00:00.000Z',
  messages: [
    {
      role: 'User',
      content: 'Explain Schrödinger equation and show a Python formula.',
    },
    {
      role: 'ChatGPT',
      content:
        'The time-dependent Schrödinger equation is:\n\n$$i\\hbar\\frac{\\partial}{\\partial t}\\Psi(r,t) = \\hat{H}\\Psi(r,t)$$\n\nHere is a Python example:\n\n```python\nimport numpy as np\ndef wave_packet(x):\n    return np.exp(-x**2)\n```',
    },
  ],
};

test.describe('Preview Workspace', () => {
  for (const [name, conversation] of [
    ['single prompt', MOCK_CONVERSATION],
    ['article', { ...MOCK_CONVERSATION, rawArticle: true }],
  ] as const) {
    test(`PNG page breaks retain the rendered preview for ${name}`, async ({
      openExtensionPage,
      setStorage,
    }) => {
      await setStorage('local', { previewConversation: conversation });
      await setStorage('sync', { pageBreakPerPrompt: true, splitLongPng: false });
      const page = await openExtensionPage('preview.html?export_format=png');
      await page.evaluate(() => {
        Object.assign(window, {
          html2canvas: (element: HTMLElement) =>
            Promise.resolve({
              toBlob: (callback: BlobCallback) => {
                callback(new Blob([element.className], { type: 'image/png' }));
              },
            }),
        });
      });
      await expect(page.locator('#format-tabs')).toHaveValue('png');
      const downloadPromise = page.waitForEvent('download');
      await page.locator('#download-btn').click();
      const download = await downloadPromise;
      const stream = await download.createReadStream();
      const chunks: Buffer[] = [];
      for await (const chunk of stream) chunks.push(chunk);
      expect(Buffer.concat(chunks).toString()).toBe('container');
    });
  }

  test('changing page breaks replaces a cached PNG with a ZIP at prompt boundaries', async ({
    openExtensionPage,
    setStorage,
  }) => {
    const conversation = {
      ...MOCK_CONVERSATION,
      messages: [...MOCK_CONVERSATION.messages, { role: 'User', content: 'Another question' }],
    };
    await setStorage('local', { previewConversation: conversation });
    await setStorage('sync', { pageBreakPerPrompt: false, splitLongPng: false });
    const page = await openExtensionPage('preview.html?export_format=png');
    await page.evaluate(() => {
      Object.assign(window, {
        html2canvas: () =>
          Promise.resolve({
            toBlob: (callback: BlobCallback) => {
              callback(new Blob(['image'], { type: 'image/png' }));
            },
          }),
      });
    });
    await expect(page.locator('#format-tabs')).toHaveValue('png');
    let downloadPromise = page.waitForEvent('download');
    await page.locator('#download-btn').click();
    expect((await downloadPromise).suggestedFilename()).toMatch(/\.png$/);
    await page.locator('#options-menu-btn').click();
    await page.locator('#page-break-prompt-checkbox').check();
    downloadPromise = page.waitForEvent('download');
    await page.locator('#download-btn').click();
    expect((await downloadPromise).suggestedFilename()).toMatch(/\.zip$/);
  });

  test('loads conversation data and switches format tabs', async ({
    openExtensionPage,
    setStorage,
  }) => {
    // Seed storage with conversation
    await setStorage('local', {
      previewTitle: 'Quantum Mechanics Notes',
      previewFilename: 'ChatGPT - Quantum Mechanics Notes - 2026-10-12',
      previewConversation: MOCK_CONVERSATION,
    });

    const page = await openExtensionPage('preview.html');

    // Filename input should reflect seeded title/filename
    const filenameInput = page.locator('#preview-filename-input');
    await expect(filenameInput).toHaveValue(/Quantum Mechanics/);

    // Format selector
    const formatSelect = page.locator('#format-tabs');
    await expect(formatSelect).toBeVisible();

    // Select Markdown format
    await formatSelect.selectOption('markdown');
    await expect(formatSelect).toHaveValue('markdown');

    // Verify rendered code contains markdown content
    const codeEl = page.locator('#preview-code');
    await expect(codeEl).toBeVisible();
    await expect(codeEl).toContainText('Quantum Mechanics');
    await expect(codeEl).toContainText('Schrödinger');

    // Select JSON format
    await formatSelect.selectOption('json');
    await expect(formatSelect).toHaveValue('json');
    await expect(codeEl).toContainText('"title": "Quantum Mechanics Notes"');
    await expect(codeEl).toContainText('"schemaVersion": 1');

    // Select Plain Text format
    await formatSelect.selectOption('text');
    await expect(formatSelect).toHaveValue('text');
    await expect(codeEl).toContainText('Prompt [1]:');
    await expect(codeEl).toContainText('Response [1]:');
  });

  test('HTML live render activates iframe and displays math & code', async ({
    openExtensionPage,
    setStorage,
  }) => {
    await setStorage('local', {
      previewTitle: 'Quantum Mechanics Notes',
      previewFilename: 'ChatGPT - Quantum Mechanics Notes - 2026-10-12',
      previewConversation: MOCK_CONVERSATION,
    });

    const page = await openExtensionPage('preview.html');

    // Select HTML Live format
    const formatSelect = page.locator('#format-tabs');
    await formatSelect.selectOption('html-render');
    await expect(formatSelect).toHaveValue('html-render');

    // Render wrapper and iframe should be visible
    const renderWrapper = page.locator('#render-wrapper');
    await expect(renderWrapper).toBeVisible();

    const iframe = page.frameLocator('#preview-rendered');
    // Inside the rendered HTML, KaTeX and code blocks should be rendered
    const mathOrCode = iframe.locator('.katex, pre, code');
    await expect(mathOrCode.first()).toBeVisible({ timeout: 10000 });
  });
});

test('Workspace asks for the selected site and reports both denial and transfer errors', async ({
  openExtensionPage,
  setStorage,
}) => {
  await setStorage('local', { previewConversation: MOCK_CONVERSATION });
  const page = await openExtensionPage('preview.html');
  await expect(page.locator('#transfer-menu-btn')).toBeVisible();
  await page.evaluate(() => {
    const events: string[] = [];
    let requests = 0;
    Object.assign(window, { events, alert: (message: string) => events.push(message) });
    Object.assign(chrome.permissions, {
      request: async ({ origins }: { origins: string[] }) => {
        events.push(origins.join(','));
        requests += 1;
        return requests > 1;
      },
      contains: async () => false,
    });
    Object.assign(chrome.runtime, {
      sendMessage: async (msg: { action: string; targetPlatform: string }) => {
        if (msg.action === 'TRANSFER_CHAT') events.push('transfer ' + msg.targetPlatform);
        return { success: false, error: 'Destination unavailable' };
      },
    });
  });
  const transfer = async () => {
    await page.locator('#transfer-menu-btn').click();
    await page.getByRole('menuitem', { name: 'Claude', exact: true }).click();
    await expect(page.locator('#transfer-btn')).toBeEnabled();
  };
  await transfer();
  const events = () => page.evaluate(() => Reflect.get(window, 'events'));
  expect(await events()).toEqual(['https://claude.ai/*', expect.stringMatching(/access/i)]);
  await transfer();
  expect((await events()).slice(2)).toEqual([
    'https://claude.ai/*',
    'transfer claude',
    expect.stringContaining('Destination unavailable'),
  ]);
});
