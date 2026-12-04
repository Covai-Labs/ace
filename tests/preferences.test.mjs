import assert from 'node:assert/strict';
import test from 'node:test';
import {
  DEFAULT_EXPORT_THEME,
  DEFAULT_INCLUDE_ATTRIBUTION,
  DEFAULT_INCLUDE_THINKING,
  DEFAULT_INCLUDE_ATTACHMENTS,
  DEFAULT_MESSAGE_NUMBERING,
  DEFAULT_THEME,
  getExportOptions,
  applyExportOptionChanges,
  resolveExportTheme,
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
  assert.equal(options.uiTheme, DEFAULT_THEME);
  assert.equal(options.exportTheme, DEFAULT_EXPORT_THEME);
  assert.equal(options.theme, 'modern-light');
  assert.equal(options.includeAttribution, DEFAULT_INCLUDE_ATTRIBUTION);
  assert.equal(options.includeThinking, DEFAULT_INCLUDE_THINKING);
  assert.equal(options.includeAttachments, DEFAULT_INCLUDE_ATTACHMENTS);
  assert.equal(options.messageNumbering, DEFAULT_MESSAGE_NUMBERING);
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
  assert.equal(options.uiTheme, 'dark');
  assert.equal(options.exportTheme, DEFAULT_EXPORT_THEME);
  assert.equal(options.theme, 'modern-light');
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
  assert.equal(optionsWithUndefined.theme, 'modern-light');
  assert.equal(optionsWithUndefined.includeAttribution, true);
  assert.equal(optionsWithUndefined.messageNumbering, 'per-message');
  assert.equal(optionsWithUndefined.customNull, null);
  assert.equal(optionsWithUndefined.customFalse, false);
});

test('applyExportOptionChanges updates options and returns true on changes', () => {
  const current = {
    theme: 'system',
    uiTheme: 'system',
    exportTheme: 'modern-light',
    includeAttribution: true,
    messageNumbering: 'off',
  };

  const changedTheme = applyExportOptionChanges(current, {
    theme: { newValue: 'modern-dark' },
  });
  assert.equal(changedTheme, true);
  assert.equal(current.uiTheme, 'modern-dark');
  assert.equal(current.theme, 'modern-light');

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

test('export theme defaults to light and can follow the UI theme', async () => {
  globalThis.chrome = {
    storage: {
      sync: {
        get: async () => ({}),
      },
    },
  };
  const defaults = await getExportOptions();
  assert.equal(defaults.exportTheme, DEFAULT_EXPORT_THEME);
  assert.equal(defaults.theme, 'modern-light');

  globalThis.chrome = {
    storage: {
      sync: {
        get: async () => ({ theme: 'modern-dark', exportTheme: 'same' }),
      },
    },
  };
  const followsUi = await getExportOptions();
  assert.equal(followsUi.exportTheme, 'same');
  assert.equal(followsUi.theme, 'modern-dark');

  globalThis.chrome = {
    storage: {
      sync: {
        get: async () => ({ theme: 'modern-dark', exportTheme: 'github-light' }),
      },
    },
  };
  const explicit = await getExportOptions();
  assert.equal(explicit.exportTheme, 'github-light');
  assert.equal(explicit.theme, 'github-light');

  assert.equal(
    (await getExportOptions({ exportTheme: 'solarized-light' })).theme,
    'solarized-light',
  );
});

test('resolveExportTheme follows the UI theme and system preference', () => {
  assert.equal(resolveExportTheme('same', 'modern-dark'), 'modern-dark');
  assert.equal(resolveExportTheme('same', 'light'), 'modern-light');
  assert.equal(resolveExportTheme('same', 'system', true), 'modern-dark');
  assert.equal(resolveExportTheme('same', 'system', false), 'modern-light');
  assert.equal(resolveExportTheme('dracula', 'modern-light'), 'dracula');
  assert.equal(resolveExportTheme(undefined, 'github-dark'), 'modern-light');
});

test('applyExportOptionChanges recomputes the resolved theme when either theme changes', () => {
  const current = { theme: 'modern-dark', uiTheme: 'modern-dark', exportTheme: 'same' };

  assert.equal(
    applyExportOptionChanges(current, { exportTheme: { newValue: 'github-light' } }),
    true,
  );
  assert.equal(current.exportTheme, 'github-light');
  assert.equal(current.theme, 'github-light');

  assert.equal(
    applyExportOptionChanges(current, {
      exportTheme: { newValue: 'same' },
      theme: { newValue: 'solarized-dark' },
    }),
    true,
  );
  assert.equal(current.exportTheme, 'same');
  assert.equal(current.uiTheme, 'solarized-dark');
  assert.equal(current.theme, 'solarized-dark');
});
