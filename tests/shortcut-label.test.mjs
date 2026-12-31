import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';
import { getAltShiftPrefix } from '../content/utils/shortcut-label.js';

async function prefixFor(getPlatformInfo) {
  const original = globalThis.chrome;
  globalThis.chrome = { runtime: { getPlatformInfo } };
  try {
    return await getAltShiftPrefix();
  } finally {
    globalThis.chrome = original;
  }
}

test('getAltShiftPrefix uses macOS modifier symbols on Mac', async () => {
  assert.equal(await prefixFor(async () => ({ os: 'mac' })), '⌥⇧');
});

test('getAltShiftPrefix keeps Alt+Shift on other platforms', async () => {
  for (const os of ['win', 'linux', 'cros', 'android']) {
    assert.equal(await prefixFor(async () => ({ os })), 'Alt+Shift+');
  }
});

test('getAltShiftPrefix falls back to Alt+Shift when the platform is unknown', async () => {
  assert.equal(await prefixFor(undefined), 'Alt+Shift+');
  assert.equal(
    await prefixFor(async () => {
      throw new Error('unavailable');
    }),
    'Alt+Shift+',
  );
});

test('context menu titles do not hardcode the Alt+Shift label', () => {
  const bg = fs.readFileSync('entrypoints/background.js', 'utf8');
  assert.doesNotMatch(bg, /\(Alt\+Shift\+/);
});
