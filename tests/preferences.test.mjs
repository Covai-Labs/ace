import assert from 'node:assert/strict';
import test from 'node:test';
import {
  DEFAULT_EXPORT_LIGHT_MODE,
  DEFAULT_INCLUDE_ATTRIBUTION,
  DEFAULT_INCLUDE_THINKING,
  DEFAULT_INCLUDE_ATTACHMENTS,
  DEFAULT_MESSAGE_NUMBERING,
  DEFAULT_THEME,
  getExportOptions,
  applyExportOptionChanges,
} from '../content/utils/preferences.js';

test('getExportOptions returns defaults when storage is empty or throws', async () => {
  globalThis.chrome = {
    storage: {
      sync: {
        get: async () => ({}),
      },
    },
  };

  const options = await getExportOptions();
  assert.equal(options.theme, DEFAULT_THEME);
  assert.equal(options.includeAttribution, DEFAULT_INCLUDE_ATTRIBUTION);
  assert.equal(options.includeThinking, DEFAULT_INCLUDE_THINKING);
  assert.equal(options.includeAttachments, DEFAULT_INCLUDE_ATTACHMENTS);
  assert.equal(options.messageNumbering, DEFAULT_MESSAGE_NUMBERING);
  assert.equal(options.exportLightMode, DEFAULT_EXPORT_LIGHT_MODE);
});

test('getExportOptions normalizes and respects stored values', async () => {
  globalThis.chrome = {
    storage: {
      sync: {
        get: async () => ({
          theme: 'dark',
          includeAttribution: false,
          messageNumbering: 'perTurn',
        }),
      },
    },
  };

  const options = await getExportOptions();
  assert.equal(options.theme, 'dark');
  assert.equal(options.includeAttribution, false);
  assert.equal(options.messageNumbering, 'per-turn');
});

test('getExportOptions applies overrides', async () => {
  globalThis.chrome = {
    storage: {
      sync: {
        get: async () => ({
          theme: 'dark',
          includeAttribution: true,
          messageNumbering: 'per-message',
        }),
      },
    },
  };

  const options = await getExportOptions({ theme: 'light', highQuality: true });
  assert.equal(options.theme, 'light');
  assert.equal(options.includeAttribution, true);
  assert.equal(options.messageNumbering, 'per-message');
  assert.equal(options.highQuality, true);
});

test('getExportOptions ignores undefined overrides but preserves explicit non-undefined values', async () => {
  globalThis.chrome = {
    storage: {
      sync: {
        get: async () => ({
          theme: 'dark',
          includeAttribution: true,
          messageNumbering: 'per-message',
        }),
      },
    },
  };

  const optionsWithUndefined = await getExportOptions({
    theme: undefined,
    customNull: null,
    customFalse: false,
  });
  assert.equal(optionsWithUndefined.theme, 'dark');
  assert.equal(optionsWithUndefined.includeAttribution, true);
  assert.equal(optionsWithUndefined.messageNumbering, 'per-message');
  assert.equal(optionsWithUndefined.customNull, null);
  assert.equal(optionsWithUndefined.customFalse, false);
});

test('applyExportOptionChanges updates options and returns true on changes', () => {
  const current = {
    theme: 'system',
    includeAttribution: true,
    messageNumbering: 'off',
  };

  const changedTheme = applyExportOptionChanges(current, {
    theme: { newValue: 'modern-dark' },
  });
  assert.equal(changedTheme, true);
  assert.equal(current.theme, 'modern-dark');

  const changedAttribution = applyExportOptionChanges(current, {
    includeAttribution: { newValue: false },
  });
  assert.equal(changedAttribution, true);
  assert.equal(current.includeAttribution, false);

  const changedThinking = applyExportOptionChanges(current, {
    includeThinking: { newValue: false },
  });
  assert.equal(changedThinking, true);
  assert.equal(current.includeThinking, false);

  const changedAttachments = applyExportOptionChanges(current, {
    includeAttachments: { newValue: false },
  });
  assert.equal(changedAttachments, true);
  assert.equal(current.includeAttachments, false);

  const changedNumbering = applyExportOptionChanges(current, {
    messageNumbering: { newValue: 'per-message' },
  });
  assert.equal(changedNumbering, true);
  assert.equal(current.messageNumbering, 'per-message');

  const noChanges = applyExportOptionChanges(current, {
    unrelatedSetting: { newValue: 'xyz' },
  });
  assert.equal(noChanges, false);
});

test('getExportOptions reads the stored include-attachments value and honours overrides', async () => {
  globalThis.chrome = {
    storage: {
      sync: {
        get: async () => ({ includeAttachments: false }),
      },
    },
  };

  assert.equal((await getExportOptions()).includeAttachments, false);
  assert.equal((await getExportOptions({ includeAttachments: true })).includeAttachments, true);
});

test('getExportOptions and applyExportOptionChanges handle includeLink (default true)', async () => {
  globalThis.chrome = {
    storage: {
      sync: {
        get: async () => ({}),
      },
    },
  };
  assert.equal((await getExportOptions()).includeLink, true);

  globalThis.chrome = {
    storage: {
      sync: {
        get: async () => ({ includeLink: false }),
      },
    },
  };
  assert.equal((await getExportOptions()).includeLink, false);
  assert.equal((await getExportOptions({ includeLink: true })).includeLink, true);

  const current = { includeLink: true };
  assert.equal(applyExportOptionChanges(current, { includeLink: { newValue: false } }), true);
  assert.equal(current.includeLink, false);
});

test('getExportOptions and applyExportOptionChanges handle exportLightMode (default false)', async () => {
  globalThis.chrome = {
    storage: {
      sync: {
        get: async () => ({}),
      },
    },
  };
  assert.equal((await getExportOptions()).exportLightMode, false);

  globalThis.chrome = {
    storage: {
      sync: {
        get: async () => ({ exportLightMode: true }),
      },
    },
  };
  assert.equal((await getExportOptions()).exportLightMode, true);
  assert.equal((await getExportOptions({ exportLightMode: false })).exportLightMode, false);

  const current = { exportLightMode: false };
  assert.equal(applyExportOptionChanges(current, { exportLightMode: { newValue: true } }), true);
  assert.equal(current.exportLightMode, true);
});
