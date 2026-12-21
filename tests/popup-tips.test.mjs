import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {
  POPUP_TIPS,
  POPUP_TIP_STORAGE_KEY,
  getNextTipIndex,
  pickNextPopupTip,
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

test('popup markup, styles, and script wire rotating tip banner', () => {
  const html = fs.readFileSync('entrypoints/popup/index.html', 'utf8');
  const css = fs.readFileSync('entrypoints/popup/popup.css', 'utf8');
  const js = fs.readFileSync('entrypoints/popup/popup.js', 'utf8');
  const sidepanelHtml = fs.readFileSync('entrypoints/sidepanel/index.html', 'utf8');

  assert.match(html, /id="popup-tip-banner"/);
  assert.match(html, /id="popup-tip-text"/);
  assert.match(html, /id="popup-tip-link"/);
  assert.match(html, /id="popup-tip-next-btn"/);
  assert.match(css, /\.popup-tip-banner/);
  assert.match(js, /pickNextPopupTip/);
  assert.match(sidepanelHtml, /src="popup\.html"/);
});
