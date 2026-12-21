import assert from 'node:assert/strict';
import { test } from 'node:test';
import { HtmlFormatter } from '../content/formatters/html.js';
import { DocFormatter } from '../content/formatters/doc.js';

const baseConversation = {
  title: 'Partial Chat',
  messages: [
    { role: 'User', content: 'Hello' },
    { role: 'Lumo', content: 'Hi there' },
  ],
  metadata: {
    Source: 'Lumo',
    Method: 'DOM',
  },
};

test('HtmlFormatter renders escaped metadata.Warning when present', () => {
  const formatter = new HtmlFormatter();
  const withWarning = formatter.format({
    ...baseConversation,
    metadata: {
      ...baseConversation.metadata,
      Warning: 'Only rendered 5 of 64 turns <check>.',
    },
  });

  assert.match(withWarning, /class="meta-warning" role="alert"/);
  assert.match(withWarning, /Only rendered 5 of 64 turns &lt;check&gt;\./);

  const withoutWarning = formatter.format(baseConversation);
  assert.doesNotMatch(withoutWarning, /class="meta-warning"/);
});

test('DocFormatter renders escaped metadata.Warning when present', () => {
  const formatter = new DocFormatter();
  const withWarning = formatter.format({
    ...baseConversation,
    metadata: {
      ...baseConversation.metadata,
      Warning: 'Only rendered 5 of 64 turns <check>.',
    },
  });

  assert.match(withWarning, /<strong>Warning:<\/strong>/);
  assert.match(withWarning, /Only rendered 5 of 64 turns &lt;check&gt;\./);

  const withoutWarning = formatter.format(baseConversation);
  assert.doesNotMatch(withoutWarning, /<strong>Warning:<\/strong>/);
});
