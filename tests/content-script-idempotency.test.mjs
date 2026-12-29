import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const contentJsPath = path.resolve(process.cwd(), 'entrypoints/content.js');
const backgroundJsPath = path.resolve(process.cwd(), 'entrypoints/background.js');

test('content script guards against duplicate initialization in the same frame', () => {
  const src = fs.readFileSync(contentJsPath, 'utf8');
  assert.match(src, /if \(window\.__aiExporterContentLoaded\)/);
  assert.match(src, /window\.__aiExporterContentLoaded = true;/);
  // Guard must appear before the first message listener registration
  const guardIdx = src.indexOf('window.__aiExporterContentLoaded');
  const listenerIdx = src.indexOf('chrome.runtime.onMessage.addListener');
  assert.ok(guardIdx > 0 && listenerIdx > guardIdx);
});

test('content script responds to PING action', () => {
  const src = fs.readFileSync(contentJsPath, 'utf8');
  assert.match(
    src,
    /if \(request\.action === 'PING'\)\s*\{\s*sendResponse\(\{ ok: true \}\);\s*return true;\s*\}/,
  );
});

test('background onInstalled checks PING before injecting content script into existing tabs', () => {
  const src = fs.readFileSync(backgroundJsPath, 'utf8');
  const pingIdx = src.indexOf("action: 'PING'");
  const injectIdx = src.indexOf("files: ['content-scripts/content.js']");
  assert.ok(pingIdx > 0, 'background.js should send a PING before injecting on install/reload');
  assert.ok(injectIdx > pingIdx, 'PING check must run before executeScript');
  assert.match(src, /if \(pong\?\.ok\) return;/);
});
