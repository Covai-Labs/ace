import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {
  POPUP_TIPS,
  POPUP_TIP_STORAGE_KEY,
  POPUP_TIPS_ENABLED_STORAGE_KEY,
  getNextTipIndex,
  getPopupTipsEnabled,
  getTipLinks,
  pickNextPopupTip,
  setPopupTipsEnabled,
} from '../content/utils/tips.js';

test('POPUP_TIPS includes core user-facing tips', () => {
  assert.ok(POPUP_TIPS.length >= 3);
  const ids = POPUP_TIPS.map((tip) => tip.id);
  assert.ok(ids.includes('side-panel'));
  assert.ok(ids.includes('privacy-feedback'));
  assert.ok(ids.includes('free-forever'));
  for (const tip of POPUP_TIPS) {
    assert.ok(typeof tip.text === 'string' && tip.text.trim().length > 0);
  }
});

test('getNextTipIndex cycles cleanly and handles invalid previous values', () => {
  assert.equal(getNextTipIndex(null, 3), 0);
  assert.equal(getNextTipIndex(undefined, 3), 0);
  assert.equal(getNextTipIndex(-1, 3), 0);
  assert.equal(getNextTipIndex('1', 3), 0);
  assert.equal(getNextTipIndex(0, 3), 1);
  assert.equal(getNextTipIndex(1, 3), 2);
  assert.equal(getNextTipIndex(2, 3), 0);
  assert.equal(getNextTipIndex(5, 0), 0);
});

test('pickNextPopupTip rotates and persists index on every open', async () => {
  const data = {};
  const storage = {
    async get(keys) {
      const out = {};
      for (const k of keys) {
        if (k in data) out[k] = data[k];
      }
      return out;
    },
    async set(obj) {
      Object.assign(data, obj);
    },
  };

  const first = await pickNextPopupTip(storage);
  assert.equal(first.index, 0);
  assert.equal(data[POPUP_TIP_STORAGE_KEY], 0);

  const second = await pickNextPopupTip(storage);
  assert.equal(second.index, 1);
  assert.notEqual(second.tip.id, first.tip.id);
  assert.equal(data[POPUP_TIP_STORAGE_KEY], 1);

  // Wrap around after showing all tips
  for (let i = 2; i < POPUP_TIPS.length; i += 1) {
    const next = await pickNextPopupTip(storage);
    assert.equal(next.index, i);
  }
  const wrapped = await pickNextPopupTip(storage);
  assert.equal(wrapped.index, 0);
});

test('pickNextPopupTip falls back gracefully when storage throws or is absent', async () => {
  const missing = await pickNextPopupTip(null);
  assert.equal(missing.index, 0);
  assert.equal(missing.tip.id, POPUP_TIPS[0].id);

  const broken = await pickNextPopupTip({
    async get() {
      throw new Error('read failed');
    },
    async set() {
      throw new Error('write failed');
    },
  });
  assert.equal(broken.index, 0);
  assert.equal(broken.tip.id, POPUP_TIPS[0].id);
});

test('free-forever tip includes Chrome, Firefox, and GitHub links', () => {
  const tip = POPUP_TIPS.find((t) => t.id === 'free-forever');
  assert.ok(tip);
  const links = getTipLinks(tip);
  assert.deepEqual(
    links.map((l) => l.label),
    ['Chrome', 'Firefox', 'GitHub'],
  );
  assert.ok(links[0].url.includes('chromewebstore.google.com'));
  assert.ok(links[1].url.includes('addons.mozilla.org'));
  assert.ok(links[2].url.includes('github.com/Covai-Labs/ace'));
});

test('getTipLinks supports legacy linkLabel/linkUrl and empty inputs', () => {
  assert.deepEqual(getTipLinks(null), []);
  assert.deepEqual(getTipLinks({ id: 'x', text: 'hi' }), []);
  assert.deepEqual(
    getTipLinks({ id: 'y', text: 'hi', linkLabel: 'Docs', linkUrl: 'https://example.com' }),
    [{ label: 'Docs', url: 'https://example.com' }],
  );
});

test('getPopupTipsEnabled and setPopupTipsEnabled persist toggle state', async () => {
  const data = {};
  const storage = {
    async get(keys) {
      const out = {};
      for (const k of keys) {
        if (k in data) out[k] = data[k];
      }
      return out;
    },
    async set(obj) {
      Object.assign(data, obj);
    },
  };

  assert.equal(await getPopupTipsEnabled(storage), true);
  await setPopupTipsEnabled(storage, false);
  assert.equal(data[POPUP_TIPS_ENABLED_STORAGE_KEY], false);
  assert.equal(await getPopupTipsEnabled(storage), false);
  await setPopupTipsEnabled(storage, true);
  assert.equal(data[POPUP_TIPS_ENABLED_STORAGE_KEY], true);
  assert.equal(await getPopupTipsEnabled(storage), true);
});

test('getPopupTipsEnabled and setPopupTipsEnabled handle missing or broken storage', async () => {
  assert.equal(await getPopupTipsEnabled(null), true);
  await setPopupTipsEnabled(null, false);
  assert.equal(
    await getPopupTipsEnabled({
      async get() {
        throw new Error('read failed');
      },
    }),
    true,
  );
  await setPopupTipsEnabled(
    {
      async set() {
        throw new Error('write failed');
      },
    },
    false,
  );
});

test('pickNextPopupTip skips persisting when shouldPersist returns false during delayed read', async () => {
  const data = { [POPUP_TIP_STORAGE_KEY]: 0 };
  let dismissed = false;
  let setCalls = 0;
  const storage = {
    async get() {
      // Simulate user dismissing while storage read is in flight
      dismissed = true;
      return { [POPUP_TIP_STORAGE_KEY]: data[POPUP_TIP_STORAGE_KEY] };
    },
    async set(obj) {
      setCalls += 1;
      Object.assign(data, obj);
    },
  };

  await pickNextPopupTip(storage, { shouldPersist: () => !dismissed });
  assert.equal(setCalls, 0);
  assert.equal(data[POPUP_TIP_STORAGE_KEY], 0);
});

test('popup markup, styles, and script wire rotating tip banner and dismiss toggle', () => {
  const html = fs.readFileSync('entrypoints/popup/index.html', 'utf8');
  const css = fs.readFileSync('entrypoints/popup/popup.css', 'utf8');
  const js = fs.readFileSync('entrypoints/popup/popup.js', 'utf8');
  const optionsHtml = fs.readFileSync('entrypoints/options/index.html', 'utf8');
  const optionsJs = fs.readFileSync('entrypoints/options/options.js', 'utf8');
  const sidepanelHtml = fs.readFileSync('entrypoints/sidepanel/index.html', 'utf8');

  assert.match(html, /id="popup-tip-banner"/);
  assert.match(html, /id="popup-tip-text"/);
  assert.match(html, /id="popup-tip-links"/);
  assert.match(html, /id="popup-tip-next-btn"/);
  assert.match(html, /id="popup-tip-close-btn"/);
  assert.match(css, /\.popup-tip-banner/);
  assert.match(css, /\.popup-tip-close-btn/);
  assert.match(js, /pickNextPopupTip/);
  assert.match(js, /getPopupTipsEnabled/);
  assert.match(js, /setPopupTipsEnabled/);
  assert.match(optionsHtml, /id="show-popup-tips-checkbox"/);
  assert.match(optionsJs, /show-popup-tips-checkbox/);
  assert.match(sidepanelHtml, /src="popup\.html"/);
});
