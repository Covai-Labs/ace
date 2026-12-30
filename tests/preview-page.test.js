import fs from 'node:fs';
import test from 'node:test';
import assert from 'node:assert/strict';

const previewHtml = fs.readFileSync('entrypoints/preview/index.html', 'utf8');
const previewJs = fs.readFileSync('entrypoints/preview/preview.js', 'utf8');

test('preview page includes format selector and action buttons', () => {
  assert.match(previewHtml, /id="format-tabs"/);
  assert.match(previewHtml, /value="html-render"/);
  assert.match(previewHtml, /value="html-source"/);
  assert.match(previewHtml, /value="markdown"/);
  assert.match(previewHtml, /value="json"/);
  assert.match(previewHtml, /value="openwebui"/);
  assert.match(previewHtml, /value="doc"/);
  assert.match(previewHtml, /value="png"/);
  assert.match(previewHtml, /value="pdf"/);
});

test('preview page includes editable filename input and wrapper', () => {
  assert.match(previewHtml, /id="preview-filename-input"/);
  assert.match(previewHtml, /class="preview-filename-input"/);
  assert.match(previewJs, /preview-filename-input/);
  assert.match(previewJs, /computedDefaultFilename/);
});

test('preview page includes code wrapper and sandboxed render wrapper with iframe', () => {
  assert.match(previewHtml, /id="code-wrapper"/);
  assert.match(previewHtml, /id="render-wrapper"/);
  assert.match(previewHtml, /id="preview-rendered"/);
  assert.match(previewHtml, /sandbox="allow-scripts allow-modals allow-same-origin"/);
});

test('preview script implements multi-format tab switching and listener attachment', () => {
  assert.match(previewJs, /formatTabsContainer/);
  assert.match(previewJs, /codeWrapper/);
  assert.match(previewJs, /renderWrapper/);
  assert.match(previewJs, /previewRendered/);
  assert.match(previewJs, /switchTab/);
  assert.match(previewJs, /formatTabsContainer\.addEventListener\('click'/);
});

test('preview script handles PDF format and autoPrint', () => {
  assert.match(previewHtml, /id="print-btn"/);
  assert.match(previewJs, /initialFormat === 'pdf'/);
  assert.match(previewJs, /printIframe/);
  assert.match(previewJs, /autoPrint/);
  assert.match(previewJs, /getCleanPdfTitle/);
  assert.match(previewJs, /syncIframeDocTitle/);
  assert.match(previewJs, /doc\.title = cleanTitle/);
  assert.match(previewJs, /filenameInput\.addEventListener\('input'/);
});

test('preview page exposes a separate export-theme dropdown', () => {
  assert.match(previewHtml, /id="preview-theme-select"/);
  assert.match(previewHtml, /value="same"/);
  assert.match(previewHtml, /data-i18n="exportThemeSame"/);
  assert.match(previewJs, /exportOptions\.exportTheme\s*=/);
  assert.match(previewJs, /chrome\.storage\.sync\.set\(\{ exportTheme: selected \}\)/);
  assert.match(previewJs, /resolveExportTheme/);
  assert.match(previewJs, /currentExportTheme/);
  assert.doesNotMatch(previewHtml, /export-light-mode/);
  assert.doesNotMatch(previewJs, /exportLightMode/);
  assert.doesNotMatch(previewJs, /data-export-light-mode/);
  assert.doesNotMatch(previewJs, /previewExportLightMode/);
});

test('preview page and script handle real PNG rendering and Word .doc MIME type with UTF-8 BOM', () => {
  assert.match(previewJs, /import { ImageFormatter }/);
  assert.match(previewJs, /application\/msword/);
  assert.match(previewJs, /\\ufeff/);
  assert.match(previewJs, /imageFormatter\.format/);
  assert.match(previewJs, /theme:\s*activeTheme/);
});

test('preview page and script include Transfer Chat option and ContinuationFormatter', () => {
  assert.match(previewHtml, /id="transfer-target-select"/);
  assert.match(previewHtml, /id="transfer-btn"/);
  assert.match(previewJs, /import \{[^}]*ContinuationFormatter[^}]*\}/);
  assert.match(previewJs, /TRANSFER_CHAT/);
});

test('preview page and script handle PNG warning banner, options menu, and autoDownloadPng', () => {
  assert.match(previewHtml, /id="png-warning-banner"/);
  assert.match(previewHtml, /id="options-menu-btn"/);
  assert.match(previewHtml, /id="options-menu"/);
  assert.match(previewHtml, /id="png-quality-container"/);
  assert.match(previewHtml, /id="png-quality-checkbox"/);
  assert.match(previewHtml, /id="include-images-checkbox"/);
  assert.match(previewJs, /pngWarningBanner/);
  assert.match(previewJs, /optionsMenu/);
  assert.match(previewJs, /autoDownloadPng/);
});

test('preview script dynamically updates download button label based on format tab', () => {
  assert.match(previewJs, /updateDownloadButtonLabel/);
  assert.match(previewJs, /Download PNG/);
  assert.match(previewJs, /Download HTML/);
  assert.match(previewJs, /Download Markdown/);
  assert.match(previewJs, /Download JSON/);
  assert.match(previewJs, /Download Word Doc/);
  assert.match(previewJs, /printSavePdf/);
});

test('preview script contextually toggles copy button on png, pdf, and doc tabs', () => {
  assert.match(
    previewJs,
    /if\s*\(\s*tabName === 'png' \|\| tabName === 'pdf' \|\| tabName === 'doc'\s*\)/,
  );
});

test('preview page has global include-images control in options menu and recalculates on toggle', () => {
  assert.match(previewHtml, /id="options-menu"/);
  assert.match(previewHtml, /id="include-images-checkbox"/);
  assert.match(previewJs, /recalculateContent/);
  assert.match(previewJs, /stripImages/);
  assert.match(previewJs, /includeImagesCheckbox\.addEventListener\('change'/);
});

test('preview page has global include-thinking control in options menu and recalculates on toggle', () => {
  assert.match(previewHtml, /id="include-thinking-checkbox"/);
  assert.match(previewHtml, /id="options-menu"/);
  assert.match(previewJs, /stripThinking/);
  assert.match(previewJs, /includeThinkingCheckbox\.addEventListener\('change'/);
});

test('preview page has timestamps, ToC, and message-numbering controls in options menu', () => {
  assert.match(previewHtml, /id="include-timestamps-checkbox"/);
  assert.match(previewHtml, /id="include-toc-checkbox"/);
  assert.match(previewHtml, /id="preview-numbering-select"/);
  assert.match(previewJs, /includeTimestampsCheckbox\.addEventListener\('change'/);
  assert.match(previewJs, /includeTocCheckbox\.addEventListener\('change'/);
  assert.match(previewJs, /previewNumberingSelect\.addEventListener\('change'/);
  assert.match(previewJs, /exportOptions\.messageNumbering\s*=/);
});

test('preview page has an include-attachments control and recalculates content on toggle', () => {
  assert.match(previewHtml, /id="include-attachments-checkbox"/);
  assert.match(previewJs, /applyAttachmentOption/);
  assert.match(previewJs, /includeAttachmentsCheckbox\.addEventListener\('change'/);
});

test('preview requests fetch the conversation with attachments so the preview toggle works both ways', () => {
  const count = (file) =>
    (fs.readFileSync(file, 'utf8').match(/includeAttachments: true,/g) || []).length;
  assert.equal(count('entrypoints/popup/popup.js'), 2);
  assert.equal(count('entrypoints/background.js'), 1);
});

test('preview renders Word (.doc) format using docContent in the rendered iframe instead of raw code', () => {
  assert.match(
    previewJs,
    /tabName === 'html-render' \|\| tabName === 'png' \|\| tabName === 'pdf' \|\| tabName === 'doc'/,
  );
  assert.match(previewJs, /const renderContent = tabName === 'doc' \? docContent : htmlContent;/);
  assert.match(
    previewJs,
    /renderWrapper\.classList\.toggle\('doc-preview-mode', tabName === 'doc'\)/,
  );
  assert.match(previewJs, /docContent = sanitizeHtml\(fallbackContent\);/);
  assert.match(previewJs, /new DOMParser\(\)/);
});

test('preview initializes Open-WebUI JSON content on load, in fallback, and maps initialFormat', () => {
  assert.match(
    previewJs,
    /openwebuiContent = openwebuiFormatter\.format\(initialConv, exportOptions\);/,
  );
  assert.match(previewJs, /openwebuiContent = fallbackContent;/);
  assert.match(
    previewJs,
    /openwebuiContent = openwebuiFormatter\.format\(activeConv, exportOptions\);/,
  );
  assert.match(
    previewJs,
    /else if \(initialFormat === 'openwebui'\) \{\s*initialTab = 'openwebui';/,
  );
});
