import fs from 'node:fs';
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildObsidianUri,
  cleanObsidianTitle,
  buildAppUri,
  NOTE_APP_TARGETS,
} from '../content/utils/uri-transfer.js';

const popupHtml = fs.readFileSync('entrypoints/popup/index.html', 'utf8');
const popupJs = fs.readFileSync('entrypoints/popup/popup.js', 'utf8');
const previewJs = fs.readFileSync('entrypoints/preview/preview.js', 'utf8');
const previewHtml = fs.readFileSync('entrypoints/preview/index.html', 'utf8');
const optionsHtml = fs.readFileSync('entrypoints/options/index.html', 'utf8');
const optionsJs = fs.readFileSync('entrypoints/options/options.js', 'utf8');
const backgroundJs = fs.readFileSync('entrypoints/background.js', 'utf8');

test('cleanObsidianTitle strips invalid filename and Obsidian reserved characters', () => {
  assert.equal(
    cleanObsidianTitle('My / Chat : [Test] #1 ? * Title | ^'),
    'My  Chat  Test 1   Title',
  );
  assert.equal(cleanObsidianTitle(''), 'AI Conversation');
});

test('buildObsidianUri handles emoji at truncation boundary and unpaired surrogates without URIError', () => {
  const emojiBoundaryTitle = `${'a'.repeat(244)}😀extra`;
  const uri = buildObsidianUri({
    title: emojiBoundaryTitle,
    content: 'Body with unpaired surrogate \uD800 here',
  });
  assert.ok(uri.startsWith('obsidian://new?'));
  assert.ok(uri.includes(`name=${'a'.repeat(244)}%F0%9F%98%80`));
  assert.ok(uri.includes('content=Body%20with%20unpaired%20surrogate%20%EF%BF%BD%20here'));

  const unpairedTitleUri = buildObsidianUri({
    title: 'Title \uD800 test',
    content: 'Content',
  });
  assert.ok(unpairedTitleUri.includes('name=Title%20%EF%BF%BD%20test'));
});

test('buildObsidianUri formats obsidian://new URI with percent-encoded spaces', () => {
  const uriShort = buildObsidianUri({
    title: 'Research Note',
    content: 'Some markdown + extra content',
    vault: 'Personal Vault',
  });
  assert.ok(uriShort.startsWith('obsidian://new?'));
  assert.ok(uriShort.includes('name=Research%20Note'));
  assert.ok(uriShort.includes('vault=Personal%20Vault'));
  assert.ok(uriShort.includes('content=Some%20markdown%20%2B%20extra%20content'));
  assert.ok(!uriShort.includes('+'));

  const uriNoVault = buildObsidianUri({
    title: 'Basic Note',
    content: 'Hello World',
  });
  assert.ok(!uriNoVault.includes('vault='));
});

test('buildAppUri generates URIs for Logseq, Bear, NotePlan, and Drafts with %20 spaces', () => {
  const logseq = buildAppUri('logseq', { title: 'Journal Note', content: 'Chat content' });
  assert.ok(logseq.startsWith('logseq://x-callback-url/quickCapture?'));
  assert.ok(logseq.includes('page=Journal%20Note'));
  assert.ok(logseq.includes('content=Chat%20content'));

  const bear = buildAppUri('bear', { title: 'Bear Note', content: 'Chat content' });
  assert.ok(bear.startsWith('bear://x-callback-url/create?'));
  assert.ok(bear.includes('title=Bear%20Note'));
  assert.ok(bear.includes('text=Chat%20content'));

  const noteplan = buildAppUri('noteplan', { title: 'Plan Note', content: 'Chat content' });
  assert.ok(noteplan.startsWith('noteplan://x-callback-url/addText?'));
  assert.ok(noteplan.includes('noteTitle=Plan%20Note'));
  assert.ok(noteplan.includes('text=Chat%20content'));

  const drafts = buildAppUri('drafts', { title: 'Draft Note', content: 'Chat content' });
  assert.ok(drafts.startsWith('drafts://x-callback-url/create?'));
  assert.ok(drafts.includes('text=%23%20Draft%20Note%0A%0AChat%20content'));
});

test('buildAppUri does not repeat the title heading of the Markdown export', () => {
  const content = '# My chat\n\n**Source:** Claude  \n\n## Prompt:\nHi\n\n# Heading in a message\n';
  for (const target of NOTE_APP_TARGETS) {
    const uri = decodeURIComponent(buildAppUri(target, { title: 'My chat', content }));
    assert.equal(uri.split('My chat').length - 1, 1, target);
    assert.ok(uri.includes('**Source:** Claude'), target);
    assert.ok(uri.includes('# Heading in a message'), target);
  }
});

test('popup and preview send note apps the Markdown export instead of the AI prompt', () => {
  assert.match(popupJs, /isNoteApp\s*\?\s*\{\s*action: 'COPY_CHAT',\s*format: 'markdown'/);
  assert.match(previewJs, /NOTE_APP_TARGETS\.includes\(targetPlatform\)/);
});

test('buildAppUri runs the Apple Notes shortcut with the Markdown as input', () => {
  const content = '# Trip & plan\n\n- café 🐢\n- 50% + 1';
  const uri = buildAppUri('apple-notes', { title: 'Ignored', content });
  assert.ok(uri.startsWith('shortcuts://run-shortcut?name=Save%20to%20Apple%20Notes&input=text&'));
  assert.ok(!uri.includes('+'));
  assert.equal(new URL(uri).searchParams.get('text'), content);
});

test('buildAppUri turns thinking blocks into quotes for Apple Notes', () => {
  const content = '# T\n\n<think>\nStep 1\n\nStep 2\n</think>\n\nAnswer';
  const uri = buildAppUri('apple-notes', { title: 'T', content });
  assert.equal(
    new URL(uri).searchParams.get('text'),
    '# T\n\n> **Thinking Process:**\n> \n> Step 1\n> \n> Step 2\n\nAnswer',
  );
  const code = '# T\n\n```xml\n<think>\nStep 1\n</think>\n```';
  const codeUri = buildAppUri('apple-notes', { title: 'T', content: code });
  assert.equal(new URL(codeUri).searchParams.get('text'), code);
});

test('popup, preview, and options UI include PKM app options', () => {
  assert.match(popupHtml, /<option value="obsidian">Obsidian<\/option>/);
  assert.match(popupHtml, /<option value="logseq">Logseq<\/option>/);
  assert.match(popupHtml, /<option value="bear">Bear<\/option>/);
  assert.match(previewHtml, /<option value="obsidian">Obsidian<\/option>/);
  assert.match(previewHtml, /<option value="logseq">Logseq<\/option>/);
  assert.match(optionsHtml, /<option value="obsidian">Obsidian \(obsidian:\/\/\)<\/option>/);
  assert.match(optionsHtml, /<option value="logseq">Logseq \(logseq:\/\/\)<\/option>/);
  assert.match(optionsHtml, /id="obsidian-vault-input"/);
  assert.match(optionsJs, /obsidianVaultName/);
  assert.match(backgroundJs, /NOTE_APP_TARGETS/);
  assert.match(popupHtml, /<option value="apple-notes">Apple Notes<\/option>/);
  assert.match(previewHtml, /<option value="apple-notes">Apple Notes<\/option>/);
  assert.match(optionsHtml, /<option value="apple-notes">/);
});
