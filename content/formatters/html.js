import {
  ExportFormatter,
  getMessageNumbers,
  getTocItems,
  isArticleConversation,
  resolveConversationLink,
  shouldIncludeAttribution,
  shouldIncludeTimestamps,
  formatMessageTimestamp,
  getOmittedAttachmentsSuffix,
  getPromptBreakIndices,
} from './base.js';
import { sanitizeHtml } from '../utils/sanitizer.js';
import { preprocessDilMarkup, DIL_STYLES } from './dil.js';
import { katexCss, katexJs, autoRenderJs, prismCss, prismJs } from '../lib/assets.js';

export class HtmlFormatter extends ExportFormatter {
  format(conversation, options = {}) {
    const { title, messages } = conversation;
    const promptBreaks = options.pageBreakPerPrompt ? getPromptBreakIndices(messages) : new Set();
    const now = new Date();
    const formattedDate = `${now.getMonth() + 1}/${now.getDate()}/${now.getFullYear()} ${now.toLocaleTimeString('en-US', { hour12: false })}`;

    const platform = conversation.metadata?.Source || 'AI';
    const link = resolveConversationLink(conversation, options, '');
    const model = conversation.metadata?.Model || '';
    const method = conversation.metadata?.Method || '';
    const warning = conversation.metadata?.Warning || '';
    const selectedTheme = options?.theme || conversation?.theme || '';
    const themeAttr =
      selectedTheme && selectedTheme !== 'system'
        ? ` data-theme="${escapeHtml(selectedTheme)}"`
        : '';

    const isWebArticle = isArticleConversation(conversation);
    const messageNumbers = getMessageNumbers(messages, options?.messageNumbering);
    const includeTimestamps = shouldIncludeTimestamps(options);

    // Table of Contents
    let tocHtml = '';
    if (options?.includeToc && !isWebArticle && messages && messages.length > 0) {
      const tocItems = getTocItems(messages, {
        messageNumbering: options?.messageNumbering,
        includeTimestamps,
        platform,
      })
        .map((item) => {
          const numberPrefix = item.number !== null ? `[${item.number}] ` : '';
          const dateSuffix = item.timestamp
            ? ` <span class="toc-date">${escapeHtml(item.timestamp)}</span>`
            : '';
          return `<li><a href="#msg-card-${item.index}"><strong>${escapeHtml(numberPrefix + item.label)}:</strong> ${escapeHtml(item.snippet)}${dateSuffix}</a></li>`;
        })
        .join('\n');
      tocHtml = `
        <nav class="toc-card" aria-label="Table of Contents">
          <div class="toc-title">📑 Table of Contents</div>
          <ol class="toc-list${messageNumbers[0] !== null ? ' toc-list-numbered' : ''}">
            ${tocItems}
          </ol>
        </nav>
      `;
    }

    // Convert messages
    const formattedMessages = isWebArticle
      ? messages
          .map((msg, idx) => {
            const htmlContent = sanitizeHtml(markdownToHtml(msg.content));
            return `
        <article id="msg-card-${idx}" class="article-card">
          <div class="message-content">
            ${htmlContent}
          </div>
        </article>
      `;
          })
          .join('\n')
      : messages
          .map((msg, idx) => {
            const isUser = msg.role === 'User';
            const roleClass = isUser ? 'role-user' : 'role-assistant';
            const roleName = isUser
              ? 'User'
              : msg.role && msg.role !== 'Assistant'
                ? msg.role
                : platform;
            const avatarText = isUser ? 'U' : roleName[0] || 'A';
            const msgNumber = messageNumbers[idx];
            const displayName =
              (msgNumber !== null ? `${roleName} [${msgNumber}]` : roleName) +
              getOmittedAttachmentsSuffix(msg);
            const timestamp = includeTimestamps ? formatMessageTimestamp(msg?.timestamp) : null;
            const dateBadge = timestamp
              ? `<span class="message-timestamp">${escapeHtml(timestamp)}</span>`
              : '';
            const htmlContent = sanitizeHtml(markdownToHtml(msg.content));

            return `
        <div id="msg-card-${idx}" class="message-card ${roleClass}${promptBreaks.has(idx) ? ' page-break-before' : ''}">
          <div class="message-header">
            <div class="message-header-info">
              <div class="message-avatar">${avatarText}</div>
              <span>${escapeHtml(displayName)}</span>
              ${dateBadge}
            </div>
            <button class="copy-msg-btn" title="Copy message text">
              <svg class="copy-icon" viewBox="0 0 24 24" width="13" height="13"><path d="M16 1H4c-1.1 0-2 .9-2 2v14h2V3h12V1zm3 4H8c-1.1 0-2 .9-2 2v14c0 1.1.9 2 2 2h11c1.1 0 2-.9 2-2V7c0-1.1-.9-2-2-2zm0 16H8V7h11v14z"/></svg>
              <span>Copy</span>
            </button>
          </div>
          <div class="message-content">
            ${htmlContent}
          </div>
        </div>
      `;
          })
          .join('\n');

    const katexHeaders = `
  <style>
${katexCss}
${prismCss}
  </style>
  <script>
${katexJs}
  </script>
  <script>
${autoRenderJs}
  </script>
  <script>
${prismJs}
  </script>
  <script>
    function renderMath() {
      if (!window.renderMathInElement) return;

      // Render only the math spans emitted by markdownToHtml. Bare dollar signs
      // are never used as delimiters here, so currency amounts like
      // "$15 hasta $200+" stay plain text instead of being rendered as math.
      document.querySelectorAll('.math-inline').forEach(function (el) {
        if (el.querySelector('.katex')) return;
        renderMathInElement(el, {
          delimiters: [{left: '$', right: '$', display: false}],
          throwOnError: false
        });
      });
      document.querySelectorAll('.math-block').forEach(function (el) {
        if (el.querySelector('.katex')) return;
        renderMathInElement(el, {
          delimiters: [{left: '$$', right: '$$', display: true}],
          throwOnError: false
        });
      });

      // Legacy explicit bracket delimiters only. These are unambiguous, unlike
      // single dollars which also occur in prices.
      renderMathInElement(document.body, {
        delimiters: [
          {left: '\\\\[', right: '\\\\]', display: true},
          {left: '\\\\(', right: '\\\\)', display: false}
        ],
        throwOnError: false
      });
    }
    if (document.readyState === 'loading') {
      document.addEventListener('DOMContentLoaded', renderMath);
    } else {
      renderMath();
    }
  </script>
    `;

    return `<!DOCTYPE html>
<html lang="en"${themeAttr}>
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>${escapeHtml(title || 'AI Chat Export')}</title>
  <style>
    :root, [data-theme="modern-light"] {
      --bg-app: #f8fafc;
      --bg-card: #ffffff;
      --bg-bubble-user: #e2e8f0;
      --bg-bubble-ai: #ffffff;
      --text-primary: #0f172a;
      --text-secondary: #475569;
      --accent: #4f46e5;
      --accent-light: #e0e7ff;
      --border: #e2e8f0;
      --code-bg: #f6f8fa;
      --code-text: #24292f;
      --code-header-bg: #eaeef2;
      --scrollbar-thumb: #cbd5e1;
    }

    [data-theme="modern-dark"], [data-theme="dark"] {
      --bg-app: #0f172a;
      --bg-card: #1e293b;
      --bg-bubble-user: #334155;
      --bg-bubble-ai: #1e293b;
      --text-primary: #f8fafc;
      --text-secondary: #94a3b8;
      --accent: #6366f1;
      --accent-light: #312e81;
      --border: #334155;
      --code-bg: #020617;
      --code-text: #f8fafc;
      --code-header-bg: #0f172a;
      --scrollbar-thumb: #475569;
    }

    [data-theme="github-light"] {
      --bg-app: #ffffff;
      --bg-card: #ffffff;
      --bg-bubble-user: #f6f8fa;
      --bg-bubble-ai: #ffffff;
      --text-primary: #1f2328;
      --text-secondary: #656d76;
      --accent: #0969da;
      --accent-light: #ddf4ff;
      --border: #d0d7de;
      --code-bg: #f6f8fa;
      --code-text: #1f2328;
      --code-header-bg: #eaeef2;
      --scrollbar-thumb: #d0d7de;
    }

    [data-theme="github-dark"] {
      --bg-app: #0d1117;
      --bg-card: #161b22;
      --bg-bubble-user: #21262d;
      --bg-bubble-ai: #161b22;
      --text-primary: #e6edf3;
      --text-secondary: #8d96a0;
      --accent: #2f81f7;
      --accent-light: #101d2e;
      --border: #30363d;
      --code-bg: #161b22;
      --code-text: #e6edf3;
      --code-header-bg: #21262d;
      --scrollbar-thumb: #30363d;
    }

    [data-theme="nord"] {
      --bg-app: #2e3440;
      --bg-card: #3b4252;
      --bg-bubble-user: #434c5e;
      --bg-bubble-ai: #3b4252;
      --text-primary: #eceff4;
      --text-secondary: #d8dee9;
      --accent: #88c0d0;
      --accent-light: #3b4252;
      --border: #4c566a;
      --code-bg: #242933;
      --code-text: #eceff4;
      --code-header-bg: #2e3440;
      --scrollbar-thumb: #4c566a;
    }

    [data-theme="dracula"] {
      --bg-app: #282a36;
      --bg-card: #343746;
      --bg-bubble-user: #44475a;
      --bg-bubble-ai: #343746;
      --text-primary: #f8f8f2;
      --text-secondary: #6272a4;
      --accent: #bd93f9;
      --accent-light: #3b2d54;
      --border: #44475a;
      --code-bg: #1e1f29;
      --code-text: #f8f8f2;
      --code-header-bg: #282a36;
      --scrollbar-thumb: #6272a4;
    }

    [data-theme="solarized-light"] {
      --bg-app: #fdf6e3;
      --bg-card: #eee8d5;
      --bg-bubble-user: #eee8d5;
      --bg-bubble-ai: #fdf6e3;
      --text-primary: #657b83;
      --text-secondary: #93a1a1;
      --accent: #268bd2;
      --accent-light: #e0f2fe;
      --border: #d3cbb7;
      --code-bg: #eee8d5;
      --code-text: #586e75;
      --code-header-bg: #e4ddc8;
      --scrollbar-thumb: #93a1a1;
    }

    [data-theme="solarized-dark"] {
      --bg-app: #002b36;
      --bg-card: #073642;
      --bg-bubble-user: #073642;
      --bg-bubble-ai: #002b36;
      --text-primary: #839496;
      --text-secondary: #586e75;
      --accent: #2ab7ca;
      --accent-light: #0d3b46;
      --border: #095264;
      --code-bg: #073642;
      --code-text: #93a1a1;
      --code-header-bg: #002b36;
      --scrollbar-thumb: #586e75;
    }

    [data-theme="catppuccin"] {
      --bg-app: #1e1e2e;
      --bg-card: #252538;
      --bg-bubble-user: #313244;
      --bg-bubble-ai: #252538;
      --text-primary: #cdd6f4;
      --text-secondary: #a6adc8;
      --accent: #b4befe;
      --accent-light: #313244;
      --border: #313244;
      --code-bg: #181825;
      --code-text: #cdd6f4;
      --code-header-bg: #1e1e2e;
      --scrollbar-thumb: #45475a;
    }

    [data-theme="monokai"] {
      --bg-app: #272822;
      --bg-card: #34352f;
      --bg-bubble-user: #3e3d32;
      --bg-bubble-ai: #34352f;
      --text-primary: #f8f8f2;
      --text-secondary: #75715e;
      --accent: #a6e22e;
      --accent-light: #3e3d32;
      --border: #49483e;
      --code-bg: #1e1f1c;
      --code-text: #f8f8f2;
      --code-header-bg: #272822;
      --scrollbar-thumb: #75715e;
    }

    [data-theme="synthwave"] {
      --bg-app: #262335;
      --bg-card: #34294f;
      --bg-bubble-user: #44356a;
      --bg-bubble-ai: #34294f;
      --text-primary: #f8f8f2;
      --text-secondary: #848bbd;
      --accent: #ff7edb;
      --accent-light: #44356a;
      --border: #493b67;
      --code-bg: #1e1a2b;
      --code-text: #36f9f6;
      --code-header-bg: #262335;
      --scrollbar-thumb: #614d85;
    }

    [data-theme="gruvbox"] {
      --bg-app: #282828;
      --bg-card: #3c3836;
      --bg-bubble-user: #504945;
      --bg-bubble-ai: #3c3836;
      --text-primary: #ebdbb2;
      --text-secondary: #a89984;
      --accent: #fe8019;
      --accent-light: #504945;
      --border: #504945;
      --code-bg: #1d2021;
      --code-text: #ebdbb2;
      --code-header-bg: #282828;
      --scrollbar-thumb: #665c54;
    }

    html, body {
      font-family: 'Inter', system-ui, -apple-system, sans-serif;
      background-color: var(--bg-app);
      color: var(--text-primary);
      margin: 0;
      padding: 0;
      min-height: 100vh;
      display: flex;
      flex-direction: column;
      align-items: center;
      transition: background-color 0.3s ease, color 0.3s ease;
    }

    .container {
      width: 100%;
      max-width: 800px;
      box-sizing: border-box;
      padding: 2rem 1.5rem;
    }

    header {
      display: flex;
      justify-content: space-between;
      align-items: center;
      margin-bottom: 2rem;
      padding-bottom: 1.5rem;
      border-bottom: 1px solid var(--border);
    }

    .header-title-section {
      display: flex;
      flex-direction: column;
      gap: 0.5rem;
    }

    h1 {
      font-family: 'Outfit', system-ui, -apple-system, sans-serif;
      font-size: 1.75rem;
      font-weight: 700;
      margin: 0;
    }

    .metadata {
      display: flex;
      flex-wrap: wrap;
      gap: 0.75rem;
      font-size: 0.85rem;
      color: var(--text-secondary);
    }

    .meta-item {
      display: flex;
      align-items: center;
      gap: 0.25rem;
    }

    .meta-warning {
      margin-top: 0.75rem;
      padding: 0.625rem 0.875rem;
      border-radius: 6px;
      border-left: 3px solid #f59e0b;
      background: rgba(245, 158, 11, 0.12);
      color: var(--text-primary);
      font-size: 0.875rem;
      line-height: 1.45;
    }

    .badge {
      background-color: var(--accent-light);
      color: var(--accent);
      padding: 0.15rem 0.5rem;
      border-radius: 9999px;
      font-weight: 500;
      font-size: 0.75rem;
    }

    .theme-switch-wrapper {
      display: flex;
      align-items: center;
      gap: 0.5rem;
    }

    .theme-switch {
      position: relative;
      display: inline-block;
      width: 48px;
      height: 24px;
    }

    .theme-switch input {
      opacity: 0;
      width: 0;
      height: 0;
    }

    .slider {
      position: absolute;
      cursor: pointer;
      top: 0;
      left: 0;
      right: 0;
      bottom: 0;
      background-color: #cbd5e1;
      transition: .3s;
      border-radius: 34px;
    }

    .slider:before {
      position: absolute;
      content: "";
      height: 18px;
      width: 18px;
      left: 3px;
      bottom: 3px;
      background-color: white;
      transition: .3s;
      border-radius: 50%;
      box-shadow: 0 1px 3px rgba(0,0,0,0.1);
    }

    input:checked + .slider {
      background-color: var(--accent);
    }

    input:checked + .slider:before {
      transform: translateX(24px);
    }

    .toc-card {
      background-color: var(--bg-card);
      border: 1px solid var(--border);
      border-radius: 12px;
      padding: 1.1rem 1.35rem;
      margin-bottom: 0.5rem;
      box-shadow: 0 1px 3px rgba(0, 0, 0, 0.03);
    }

    .toc-title {
      font-size: 0.95rem;
      font-weight: 700;
      color: var(--text-primary);
      margin-bottom: 0.6rem;
      display: flex;
      align-items: center;
      gap: 0.5rem;
    }

    .toc-list {
      margin: 0;
      padding-left: 1.25rem;
      list-style-type: decimal;
      display: flex;
      flex-direction: column;
      gap: 0.4rem;
    }

    .toc-list-numbered {
      list-style-type: none;
      padding-left: 0;
    }

    .toc-list li {
      font-size: 0.85rem;
      color: var(--text-secondary);
      line-height: 1.45;
    }

    .toc-list a {
      color: var(--accent);
      text-decoration: none;
      transition: color 0.15s ease;
    }

    .toc-list a:hover {
      text-decoration: underline;
    }

    .toc-date {
      color: var(--text-secondary);
      font-weight: 400;
      font-size: 0.78rem;
      white-space: nowrap;
    }

    .message-timestamp {
      font-weight: 400;
      font-size: 0.75rem;
      color: var(--text-secondary);
      white-space: nowrap;
    }

    .message-list {
      display: flex;
      flex-direction: column;
      gap: 1.5rem;
    }

    .message-card {
      display: flex;
      flex-direction: column;
      gap: 0.75rem;
      padding: 1.25rem 1.5rem;
      border-radius: 1rem;
      border: 1px solid var(--border);
      box-shadow: 0 1px 3px rgba(0, 0, 0, 0.02);
      transition: transform 0.2s ease, border-color 0.3s ease, background-color 0.3s ease;
    }

    .message-card:hover {
      transform: translateY(-2px);
    }

    .message-card.role-user {
      background-color: var(--bg-bubble-user);
      align-self: flex-end;
      max-width: 85%;
    }

    .message-card.role-assistant {
      background-color: var(--bg-bubble-ai);
      align-self: flex-start;
      width: 100%;
    }

    .message-header {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 0.5rem;
      font-size: 0.85rem;
      font-weight: 600;
      color: var(--text-secondary);
    }

    .message-header-info {
      display: flex;
      align-items: center;
      gap: 0.5rem;
    }

    .copy-msg-btn {
      background: none;
      border: 1px solid var(--border);
      color: var(--text-secondary);
      padding: 0.2rem 0.45rem;
      border-radius: 0.375rem;
      cursor: pointer;
      font-family: inherit;
      font-size: 0.75rem;
      display: inline-flex;
      align-items: center;
      gap: 0.25rem;
      transition: all 0.2s ease;
      opacity: 0.8;
    }

    .copy-msg-btn:hover {
      opacity: 1;
      border-color: var(--accent);
      color: var(--accent);
      background-color: var(--accent-light);
    }

    .message-avatar {
      width: 24px;
      height: 24px;
      border-radius: 50%;
      display: flex;
      align-items: center;
      justify-content: center;
      font-size: 0.75rem;
      font-weight: 700;
    }

    .message-card.role-user .message-avatar {
      background-color: var(--accent);
      color: white;
    }

    .message-card.role-assistant .message-avatar {
      background-color: #10b981;
      color: white;
    }

    .message-content {
      font-size: 0.95rem;
      line-height: 1.6;
      overflow-wrap: anywhere;
      word-break: break-word;
    }

    .message-content a,
    .article-card a {
      overflow-wrap: anywhere;
      word-break: break-word;
    }

    .message-content p:first-child {
      margin-top: 0;
    }

    .message-content p:last-child {
      margin-bottom: 0;
    }

    .message-content ul:not(.task-list),
    .message-content ol {
      margin: 0.5rem 0;
      padding-left: 1.5rem;
    }

    .message-content li > ul,
    .message-content li > ol {
      margin: 0.25rem 0;
    }

    .message-content ul:not(.task-list) {
      list-style-type: disc;
    }

    .message-content ul:not(.task-list) ul:not(.task-list) {
      list-style-type: circle;
    }

    .message-content ul:not(.task-list) ul:not(.task-list) ul:not(.task-list) {
      list-style-type: square;
    }

    .table-wrapper {
      overflow-x: auto;
      margin: 1rem 0;
      border: 1px solid var(--border);
      border-radius: 0.5rem;
    }

    table {
      width: 100%;
      border-collapse: collapse;
      text-align: left;
    }

    th, td {
      padding: 0.75rem 1rem;
      border-bottom: 1px solid var(--border);
    }

    th {
      background-color: var(--bg-app);
      font-weight: 600;
    }

    tr:last-child td {
      border-bottom: none;
    }

    .code-card {
      margin: 1rem 0;
      border-radius: 0.5rem;
      overflow: hidden;
      background-color: var(--code-bg);
      color: var(--code-text);
      border: 1px solid var(--border);
    }

    .code-card-header {
      display: flex;
      justify-content: space-between;
      align-items: center;
      padding: 0.5rem 1rem;
      background-color: var(--code-header-bg);
      border-bottom: 1px solid var(--border);
      font-family: 'Fira Code', monospace;
      font-size: 0.8rem;
      color: var(--code-text);
    }

    .code-lang {
      text-transform: lowercase;
    }

    .copy-code-btn {
      background: none;
      border: 1px solid var(--border);
      color: var(--code-text);
      padding: 0.25rem 0.5rem;
      border-radius: 0.25rem;
      cursor: pointer;
      font-family: inherit;
      font-size: 0.75rem;
      display: flex;
      align-items: center;
      gap: 0.25rem;
      transition: all 0.2s ease;
    }

    .copy-code-btn:hover {
      background-color: rgba(255, 255, 255, 0.05);
      color: var(--code-text);
    }

    .copy-icon {
      fill: currentColor;
    }

    pre {
      margin: 0;
      padding: 1rem;
      overflow-x: auto;
    }

    code {
      font-family: 'Fira Code', Consolas, Monaco, monospace;
      font-size: 0.875rem;
    }

    :not(pre) > code {
      background-color: var(--bg-bubble-user);
      color: var(--text-primary);
      padding: 0.15rem 0.3rem;
      border-radius: 0.25rem;
      font-size: 0.85em;
    }

    blockquote {
      margin: 1rem 0;
      padding-left: 1rem;
      border-left: 4px solid var(--accent);
      color: var(--text-secondary);
      font-style: italic;
    }

    .math-block {
      display: block;
      margin: 1rem 0;
      text-align: center;
      overflow-x: auto;
    }

    .math-inline {
      padding: 0 0.15rem;
    }

    /* ChatGPT DIL / GenUI layout components */
${DIL_STYLES}

    h2, h3, h4 {
      font-family: 'Outfit', system-ui, -apple-system, sans-serif;
      margin-top: 1.5rem;
      margin-bottom: 0.75rem;
    }

    ::-webkit-scrollbar {
      width: 8px;
      height: 8px;
    }

    ::-webkit-scrollbar-track {
      background: transparent;
    }

    ::-webkit-scrollbar-thumb {
      background: var(--scrollbar-thumb);
      border-radius: 4px;
    }

    ul.task-list {
      list-style: none;
      padding-left: 0.25rem;
    }

    .task-list-item {
      list-style: none;
      display: flex;
      flex-wrap: wrap;
      align-items: baseline;
      gap: 0.5rem;
      margin: 0.35rem 0;
    }

    .task-list-item > ul,
    .task-list-item > ol {
      flex-basis: 100%;
    }

    .task-checkbox {
      accent-color: var(--accent);
      width: 1rem;
      height: 1rem;
      cursor: default;
      margin: 0;
      flex-shrink: 0;
    }

    .thinking-block {
      margin: 1rem 0;
      border: 1px solid var(--border);
      border-radius: 0.5rem;
      background-color: rgba(79, 70, 229, 0.04);
      overflow: hidden;
      transition: background-color 0.2s ease;
    }

    [data-theme="dark"] .thinking-block {
      background-color: rgba(99, 102, 241, 0.06);
    }

    .thinking-summary {
      padding: 0.6rem 0.9rem;
      font-weight: 600;
      font-size: 0.85rem;
      color: var(--text-secondary);
      cursor: pointer;
      display: flex;
      align-items: center;
      gap: 0.4rem;
      user-select: none;
    }

    .thinking-summary:hover {
      color: var(--accent);
    }

    .thinking-icon {
      fill: currentColor;
      flex-shrink: 0;
    }

    .thinking-content {
      padding: 0.75rem 1rem;
      border-top: 1px solid var(--border);
      font-size: 0.9rem;
      color: var(--text-secondary);
      line-height: 1.5;
    }

    /* Prism Syntax Highlighting Tokens (Offline-ready) */
    .token.comment, .token.prolog, .token.doctype, .token.cdata { color: #64748b; font-style: italic; }
    .token.punctuation { color: #94a3b8; }
    .token.property, .token.tag, .token.boolean, .token.number, .token.constant, .token.symbol, .token.deleted { color: #f43f5e; }
    .token.selector, .token.attr-name, .token.string, .token.char, .token.builtin, .token.inserted { color: #10b981; }
    .token.operator, .token.entity, .token.url { color: #38bdf8; }
    .token.atrule, .token.attr-value, .token.keyword { color: #818cf8; font-weight: 600; }
    .token.function, .token.class-name { color: #fbbf24; }
    .token.regex, .token.important, .token.variable { color: #f59e0b; }

    .export-footer {
      margin-top: 3rem;
      padding-top: 1.5rem;
      border-top: 1px solid var(--border);
      text-align: center;
      font-size: 0.85rem;
      color: var(--text-secondary);
      width: 100%;
    }

    .export-footer a {
      color: var(--accent);
      text-decoration: none;
      font-weight: 600;
      transition: color 0.2s ease;
    }

    .export-footer a:hover {
      text-decoration: underline;
    }

    @media print {
      @page {
        margin: 12mm 15mm;
        size: auto;
        background: var(--bg-app);
      }
      html, body {
        background-color: var(--bg-app) !important;
        color: var(--text-primary) !important;
        width: 100% !important;
        margin: 0 !important;
        padding: 0 !important;
        -webkit-print-color-adjust: exact !important;
        print-color-adjust: exact !important;
      }
      .container {
        padding: 0 !important;
        max-width: 100% !important;
        width: 100% !important;
        box-sizing: border-box !important;
      }
      header {
        padding: 0 1.5rem 1.25rem 1.5rem !important;
        margin-bottom: 1.5rem !important;
        border-bottom: 1px solid var(--border) !important;
      }
      .header-title-section h1 {
        margin: 0.25rem 0 0 0 !important;
      }
      .copy-code-btn,
      .copy-msg-btn,
      .theme-switch-wrapper {
        display: none !important;
      }
      .message-card {
        max-width: 100% !important;
        width: 100% !important;
        box-sizing: border-box !important;
        page-break-inside: auto;
        break-inside: auto;
        box-shadow: none !important;
        border: 1px solid var(--border) !important;
      }
      .message-card.role-user {
        background-color: var(--bg-bubble-user) !important;
        color: var(--text-primary) !important;
      }
      ${
        options?.pageBreakPerPrompt
          ? `.message-card.page-break-before {
        page-break-before: always !important;
        break-before: page !important;
      }`
          : ''
      }
      .message-card.role-assistant {
        background-color: var(--bg-bubble-ai) !important;
        color: var(--text-primary) !important;
      }
      .article-card {
        background-color: var(--bg-card) !important;
        border: 1px solid var(--border) !important;
        color: var(--text-primary) !important;
        padding: 1.25rem 1.5rem !important;
        box-sizing: border-box !important;
        max-width: 100% !important;
        width: 100% !important;
      }
      .message-content,
      .message-content a,
      .article-card,
      .article-card a {
        overflow-wrap: anywhere !important;
        word-break: break-word !important;
      }
      .message-header,
      h1, h2, h3, h4, h5, h6 {
        page-break-after: avoid;
        break-after: avoid;
        color: var(--text-primary) !important;
      }
      .thinking-block {
        background-color: rgba(99, 102, 241, 0.08) !important;
        border-color: var(--border) !important;
      }
      .thinking-summary {
        color: var(--accent) !important;
      }
      .thinking-content {
        color: var(--text-secondary) !important;
        border-top-color: var(--border) !important;
        display: block !important;
      }
      details.thinking-block .thinking-content {
        display: block !important;
      }
      .code-card {
        max-width: 100% !important;
        box-sizing: border-box !important;
        page-break-inside: avoid;
        break-inside: avoid;
        background-color: var(--code-bg) !important;
        color: var(--code-text) !important;
        border-color: var(--border) !important;
      }
      .code-card-header {
        background-color: var(--code-header-bg) !important;
        color: var(--text-secondary) !important;
        border-bottom-color: var(--border) !important;
      }
      pre, code {
        white-space: pre-wrap !important;
        word-break: break-word !important;
        overflow-wrap: break-word !important;
      }
      .table-wrapper {
        overflow-x: visible !important;
      }
      table {
        width: 100% !important;
        table-layout: fixed !important;
        word-break: break-word !important;
      }
      thead {
        display: table-header-group;
      }
      tr {
        page-break-inside: avoid;
        break-inside: avoid;
      }
      th, td {
        word-break: break-word !important;
        border-color: var(--border) !important;
      }
      th {
        background-color: var(--bg-bubble-user) !important;
        color: var(--text-primary) !important;
      }
      img {
        max-width: 100% !important;
        height: auto !important;
        page-break-inside: avoid;
        break-inside: avoid;
      }
      .export-footer {
        margin-top: 1.5rem !important;
        padding: 0 1.5rem !important;
        border-top: none !important;
        color: var(--text-secondary) !important;
        box-sizing: border-box !important;
      }
      * {
        -webkit-print-color-adjust: exact !important;
        print-color-adjust: exact !important;
      }
    }

    /* Light themes: neutralize the bundled dark Prism palette so code blocks
       stay legible on light surfaces. */
    :is([data-theme='modern-light'], [data-theme='github-light'], [data-theme='solarized-light'])
      pre,
    :is([data-theme='modern-light'], [data-theme='github-light'], [data-theme='solarized-light'])
      pre[class*='language-'],
    :is([data-theme='modern-light'], [data-theme='github-light'], [data-theme='solarized-light'])
      pre code,
    :is([data-theme='modern-light'], [data-theme='github-light'], [data-theme='solarized-light'])
      code[class*='language-'],
    :is([data-theme='modern-light'], [data-theme='github-light'], [data-theme='solarized-light'])
      pre code[class*='language-'] {
      background-color: transparent !important;
      color: var(--code-text) !important;
      text-shadow: none !important;
    }

    :is([data-theme='modern-light'], [data-theme='github-light'], [data-theme='solarized-light'])
      .token.comment,
    :is([data-theme='modern-light'], [data-theme='github-light'], [data-theme='solarized-light'])
      .token.prolog,
    :is([data-theme='modern-light'], [data-theme='github-light'], [data-theme='solarized-light'])
      .token.doctype,
    :is([data-theme='modern-light'], [data-theme='github-light'], [data-theme='solarized-light'])
      .token.cdata {
      color: #6b7280;
      font-style: italic;
    }

    :is([data-theme='modern-light'], [data-theme='github-light'], [data-theme='solarized-light'])
      .token.punctuation {
      color: #57606a;
    }

    :is([data-theme='modern-light'], [data-theme='github-light'], [data-theme='solarized-light'])
      .token.property,
    :is([data-theme='modern-light'], [data-theme='github-light'], [data-theme='solarized-light'])
      .token.tag,
    :is([data-theme='modern-light'], [data-theme='github-light'], [data-theme='solarized-light'])
      .token.boolean,
    :is([data-theme='modern-light'], [data-theme='github-light'], [data-theme='solarized-light'])
      .token.number,
    :is([data-theme='modern-light'], [data-theme='github-light'], [data-theme='solarized-light'])
      .token.constant,
    :is([data-theme='modern-light'], [data-theme='github-light'], [data-theme='solarized-light'])
      .token.symbol,
    :is([data-theme='modern-light'], [data-theme='github-light'], [data-theme='solarized-light'])
      .token.deleted {
      color: #b91c1c;
    }

    :is([data-theme='modern-light'], [data-theme='github-light'], [data-theme='solarized-light'])
      .token.selector,
    :is([data-theme='modern-light'], [data-theme='github-light'], [data-theme='solarized-light'])
      .token.attr-name,
    :is([data-theme='modern-light'], [data-theme='github-light'], [data-theme='solarized-light'])
      .token.string,
    :is([data-theme='modern-light'], [data-theme='github-light'], [data-theme='solarized-light'])
      .token.char,
    :is([data-theme='modern-light'], [data-theme='github-light'], [data-theme='solarized-light'])
      .token.builtin,
    :is([data-theme='modern-light'], [data-theme='github-light'], [data-theme='solarized-light'])
      .token.inserted {
      color: #0f766e;
    }

    :is([data-theme='modern-light'], [data-theme='github-light'], [data-theme='solarized-light'])
      .token.operator,
    :is([data-theme='modern-light'], [data-theme='github-light'], [data-theme='solarized-light'])
      .token.entity,
    :is([data-theme='modern-light'], [data-theme='github-light'], [data-theme='solarized-light'])
      .token.url,
    :is([data-theme='modern-light'], [data-theme='github-light'], [data-theme='solarized-light'])
      .token.variable {
      color: #1d4ed8;
    }

    :is([data-theme='modern-light'], [data-theme='github-light'], [data-theme='solarized-light'])
      .token.atrule,
    :is([data-theme='modern-light'], [data-theme='github-light'], [data-theme='solarized-light'])
      .token.attr-value,
    :is([data-theme='modern-light'], [data-theme='github-light'], [data-theme='solarized-light'])
      .token.keyword {
      color: #7c3aed;
      font-weight: 600;
    }

    :is([data-theme='modern-light'], [data-theme='github-light'], [data-theme='solarized-light'])
      .token.function,
    :is([data-theme='modern-light'], [data-theme='github-light'], [data-theme='solarized-light'])
      .token.class-name {
      color: #b45309;
    }

    :is([data-theme='modern-light'], [data-theme='github-light'], [data-theme='solarized-light'])
      .token.regex,
    :is([data-theme='modern-light'], [data-theme='github-light'], [data-theme='solarized-light'])
      .token.important {
      color: #c2410c;
    }

    :is([data-theme='modern-light'], [data-theme='github-light'], [data-theme='solarized-light'])
      .token.bold,
    :is([data-theme='modern-light'], [data-theme='github-light'], [data-theme='solarized-light'])
      .token.italic {
      color: var(--text-primary);
    }
  </style>
  ${katexHeaders}
</head>
<body>
  <div class="container">
    <header>
      <div class="header-title-section">
        <div class="metadata">
          <span class="badge">${escapeHtml(platform)}</span>
          <span class="meta-item">Exported: ${formattedDate}</span>
          ${shouldIncludeAttribution(options) ? `<span class="meta-item"><a href="https://ace.covai.org/" target="_blank" style="color: inherit;">AI Chat Exporter</a></span>` : ''}
          ${link ? `<span class="meta-item"><a href="${escapeHtml(link)}" target="_blank" style="color: inherit;">Original Link</a></span>` : ''}
          ${model ? `<span class="meta-item">Model: ${escapeHtml(model)}</span>` : ''}
          ${method ? `<span class="meta-item">Method: ${escapeHtml(method)}</span>` : ''}
        </div>
        <h1>${escapeHtml(title || 'AI Chat Export')}</h1>
        ${warning ? `<div class="meta-warning" role="alert"><strong>Warning:</strong> ${escapeHtml(warning)}</div>` : ''}
      </div>
    </header>

    <main class="message-list">
      ${tocHtml}
      ${formattedMessages}
    </main>

    ${
      shouldIncludeAttribution(options)
        ? `
    <footer class="export-footer">
      <p>Exported with <a href="https://ace.covai.org/" target="_blank" rel="noopener noreferrer">AI Chat Exporter</a></p>
    </footer>`
        : ''
    }
  </div>

  <script>
    function applyDocumentTheme(theme) {
      if (theme && theme !== 'system') {
        document.documentElement.setAttribute('data-theme', theme);
      } else {
        const isDark = window.matchMedia('(prefers-color-scheme: dark)').matches;
        document.documentElement.setAttribute('data-theme', isDark ? 'modern-dark' : 'modern-light');
      }
    }

    window.addEventListener('message', (event) => {
      if (event.data && event.data.action === 'setTheme') {
        applyDocumentTheme(event.data.theme);
      }
    });

    document.addEventListener('click', (e) => {
      const codeBtn = e.target.closest('.copy-code-btn');
      if (codeBtn) {
        copyCode(codeBtn);
        return;
      }
      const msgBtn = e.target.closest('.copy-msg-btn');
      if (msgBtn) {
        copyMessage(msgBtn);
        return;
      }
    });

    async function copyCode(button) {
      const codeBlock = button.closest('.code-card').querySelector('code');
      const originalBtnText = button.querySelector('span').textContent;
      
      try {
        await navigator.clipboard.writeText(codeBlock.textContent);
        button.querySelector('span').textContent = 'Copied!';
        button.style.borderColor = '#10b981';
        button.style.color = '#10b981';
        
        setTimeout(() => {
          button.querySelector('span').textContent = originalBtnText;
          button.style.borderColor = '';
          button.style.color = '';
        }, 2000);
      } catch (err) {
        console.error('Failed to copy text: ', err);
      }
    }

    async function copyMessage(button) {
      const card = button.closest('.message-card');
      const content = card ? card.querySelector('.message-content') : null;
      if (!content) return;
      const text = content.innerText || content.textContent || '';
      const span = button.querySelector('span');
      const originalText = span ? span.textContent : 'Copy';
      
      try {
        await navigator.clipboard.writeText(text.trim());
        if (span) span.textContent = 'Copied!';
        button.style.borderColor = '#10b981';
        button.style.color = '#10b981';
        
        setTimeout(() => {
          if (span) span.textContent = originalText;
          button.style.borderColor = '';
          button.style.color = '';
        }, 2000);
      } catch (err) {
        console.error('Failed to copy message text: ', err);
      }
    }

    function highlightFallbackCode() {
      const kwRegex = new RegExp('\\b(const|let|var|function|return|if|else|for|while|import|export|from|class|extends|async|await|try|catch|def|self|print|public|private|static|void|int|string|boolean|type|interface|struct)\\b', 'g');
      const strRegex = new RegExp('("([^"\\\\]|\\\\.)*"|\x27([^\x27\\\\]|\\\\.)*\x27)', 'g');
      const comRegex = new RegExp('//[^\\n]*|/\\*[\\s\\S]*?\\*/|#[^\\n]*', 'g');
      const numRegex = new RegExp('\\b\\d+(\\.\\d+)?\\b', 'g');

      document.querySelectorAll('pre code').forEach((codeBlock) => {
        let html = codeBlock.innerHTML;
        if (html.includes('class="token')) return;
        html = html
          .replace(comRegex, '<span class="token comment">$1</span>')
          .replace(strRegex, (m) => (m.startsWith('<span') ? m : '<span class="token string">' + m + '</span>'))
          .replace(kwRegex, '<span class="token keyword">$1</span>')
          .replace(numRegex, '<span class="token number">$1</span>');
        codeBlock.innerHTML = html;
      });
    }

    window.addEventListener('DOMContentLoaded', () => {
      if (window.Prism) {
        Prism.highlightAll();
      } else {
        highlightFallbackCode();
      }
    });

    window.addEventListener('message', (event) => {
      if (event.data && event.data.action === 'print') {
        window.print();
      }
    });
  </script>
</body>
</html>`;
  }

  getFileExtension() {
    return 'html';
  }

  getMimeType() {
    return 'text/html';
  }
}

export function escapeHtml(str) {
  if (!str) return '';
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;');
}

export function sanitizeUrl(url, isImage = false) {
  if (!url || typeof url !== 'string') return '';
  let trimmed = url.trim().replace(/^<|>$/g, '');
  trimmed = trimmed.replace(/&amp;/g, '&');
  if (isImage) {
    if (/^(?:https?:|data:image(?:\/|\\\/)|blob:|\/|\.\/)/i.test(trimmed)) {
      return trimmed
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#039;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;');
    }
    return '';
  }
  if (/^(?:https?:|mailto:|tel:|#|\/|\.\/)/i.test(trimmed)) {
    return trimmed
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#039;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;');
  }
  return '';
}

function cleanLatexMath(latex) {
  if (!latex || typeof latex !== 'string') return '';
  return latex.replace(/\\\\([a-zA-Z]+)/g, '\\$1').replace(/\\([_\][*])/g, '$1');
}

function looksLikeLatexDisplayMath(latex) {
  if (!latex || typeof latex !== 'string') return false;
  const trimmed = latex.trim();
  if (!trimmed) return false;
  if (trimmed.includes('\n')) return true;
  // Require a LaTeX command, math operator, or standalone minus sign so escaped
  // literal prose like \[Bug\], \[source unavailable\], or \[read-only\] stays inline.
  return /\\[a-zA-Z]+|\\[{},;:!%&$#]|[=^_+*/<>|{}~]|(?:^|\s)-\s*[\w\\(]|[\w)\]}]\s+-/.test(trimmed);
}

function inlineParse(text, mathBlockPlaceholders = null, referenceDefs = null) {
  const placeholders = [];
  let tokenCounter = 0;

  // 1. Extract block math $$...$$ and \[...\]
  text = text.replace(/\\\[([\s\S]+?)\\\](?!\()/g, (match, math) => {
    if (!looksLikeLatexDisplayMath(math)) return match;
    const id = `{{MATHBLOCK${tokenCounter++}}}`;
    placeholders.push({
      id,
      html: `<span class="math-block">$$${cleanLatexMath(math)}$$</span>`,
    });
    return id;
  });

  text = text.replace(/\$\$([\s\S]+?)\$\$/g, (match, math) => {
    const id = `{{MATHBLOCK${tokenCounter++}}}`;
    placeholders.push({
      id,
      html: `<span class="math-block">$$${cleanLatexMath(math)}$$</span>`,
    });
    return id;
  });

  // 2. Extract inline math $...$ and \(...\)
  text = text.replace(/\\\(([\s\S]+?)\\\)(?!\()/g, (match, math) => {
    const id = `{{MATHINLINE${tokenCounter++}}}`;
    placeholders.push({
      id,
      html: `<span class="math-inline">$${cleanLatexMath(math)}$</span>`,
    });
    return id;
  });

  // Inline math $...$ (Pandoc-style delimiters): the opening $ must be
  // followed by a non-space, the closing $ must be preceded by a non-space
  // and not followed by a digit. This keeps currency like "$15 hasta $200"
  // or "$10-$20" as plain text.
  text = text.replace(/(?<!\\)\$(?!\$)([^\s$](?:[^$\n]*?[^\s$])?)\$(?!\d)/g, (match, math) => {
    const id = `{{MATHINLINE${tokenCounter++}}}`;
    placeholders.push({
      id,
      html: `<span class="math-inline">$${cleanLatexMath(math)}$</span>`,
    });
    return id;
  });

  // 3. Extract inline code `...`
  text = text.replace(/`([^`]+?)`/g, (match, code) => {
    const id = `{{INLINECODE${tokenCounter++}}}`;
    const escapedCode = escapeHtml(code);
    placeholders.push({
      id,
      html: `<code>${escapedCode}</code>`,
    });
    return id;
  });

  // 3.5. Extract backslash escapes to prevent them from being formatted as markdown
  const escapePlaceholders = [];
  text = text.replace(/\\([\\`*_#+[\]()!.-])/g, (match, char) => {
    const id = `{{ESCAPECHAR${tokenCounter++}}}`;
    escapePlaceholders.push({ id, char });
    return id;
  });

  // 4. HTML escape remaining text
  text = escapeHtml(text);

  // 5. Replace bold **...** or __...__ (and bold italic ___...___ first)
  text = text.replace(/\*\*(.*?)\*\*/g, '<strong>$1</strong>');
  text = text.replace(
    /(?<![\p{L}\p{N}_\\])___(?!\s)((?:[^_]|(?<!_)_(?!_)|(?<=[\p{L}\p{N}])__+(?=[\p{L}\p{N}]))+?)(?<!\s)___(?!_*[\p{L}\p{N}])/gu,
    '<strong><em>$1</em></strong>',
  );
  text = text.replace(
    /(?<![\p{L}\p{N}_\\])__(?!\s)((?:[^_]|(?<!_)_(?!_)|(?<=[\p{L}\p{N}])__+(?=[\p{L}\p{N}]))+?)(?<!\s)__(?!_*[\p{L}\p{N}])/gu,
    '<strong>$1</strong>',
  );

  // 6. Replace italic *...* or _..._
  // As in CommonMark, underscores inside a word (relatorio_final_v2.pdf, snake_case)
  // are not emphasis, and emphasis cannot span another delimiter that could open
  // one, so `_.html and _word_` only emphasises "word". The same applies to __ above,
  // which may still contain _italic_ words. The alternatives inside each pattern never
  // match the same text, so an unclosed delimiter fails fast instead of backtracking.
  text = text.replace(/\*(.*?)\*/g, '<em>$1</em>');
  text = text.replace(
    /(?<![\p{L}\p{N}_\\])_(?!\s)((?:[^_]|(?<=[\p{L}\p{N}])_(?!_)|(?<=[\p{L}\p{N}])__+(?=[\p{L}\p{N}]))+?)(?<!\s)_(?!_*[\p{L}\p{N}])/gu,
    '<em>$1</em>',
  );

  // 6.5 Replace images ![alt](url)
  text = text.replace(
    /!\[([^\]\n]*)\]\(([^)\s]+(?:\s+["'][^"']*["'])?)\)/g,
    (match, altText, url) => {
      const cleanUrl = url.replace(/\s+["'][^"']*["']$/, '').trim();
      const safeUrl = sanitizeUrl(cleanUrl, true);
      if (!safeUrl) return '';
      return `<img src="${safeUrl}" alt="${altText}" style="max-width: 350px; width: 100%; height: auto; border-radius: 8px; margin: 0.5rem 0; display: block;" />`;
    },
  );

  // Reference-style images ![alt][label]
  if (referenceDefs && referenceDefs.size > 0) {
    text = text.replace(/!\[([^\]\n]*)\]\[([^\]\n]*)\]/g, (match, altText, refId) => {
      const key = (refId || altText).trim().toLowerCase();
      const url = referenceDefs.get(key);
      if (url) {
        const safeUrl = sanitizeUrl(url, true);
        if (!safeUrl) return '';
        return `<img src="${safeUrl}" alt="${altText}" style="max-width: 350px; width: 100%; height: auto; border-radius: 8px; margin: 0.5rem 0; display: block;" />`;
      }
      return match;
    });
  }

  // 7. Replace links [text](url)
  text = text.replace(
    /\[([^\]\n]+)\]\(([^)\s]+(?:\s+["'][^"']*["'])?)\)/g,
    (match, linkText, url) => {
      const cleanUrl = url.replace(/\s+["'][^"']*["']$/, '').trim();
      const safeUrl = sanitizeUrl(cleanUrl, false);
      if (!safeUrl) return linkText;
      return `<a href="${safeUrl}" target="_blank" rel="noopener noreferrer">${linkText}</a>`;
    },
  );

  // Reference-style links [text][label]
  if (referenceDefs && referenceDefs.size > 0) {
    text = text.replace(/\[([^\]\n]+)\]\[([^\]\n]*)\]/g, (match, linkText, refId) => {
      const key = (refId || linkText).trim().toLowerCase();
      const url = referenceDefs.get(key);
      if (url) {
        const safeUrl = sanitizeUrl(url, false);
        if (!safeUrl) return linkText;
        return `<a href="${safeUrl}" target="_blank" rel="noopener noreferrer">${linkText}</a>`;
      }
      return match;
    });
  }

  // 8. Restore escape placeholders first
  escapePlaceholders.forEach(({ id, char }) => {
    text = text.replace(id, () => escapeHtml(char));
  });

  // 9. Restore placeholders
  placeholders.forEach(({ id, html }) => {
    text = text.replace(id, () => html);
  });

  // 10. Restore outer block math placeholders if present
  if (mathBlockPlaceholders && mathBlockPlaceholders.size > 0) {
    for (const [id, mathHtml] of mathBlockPlaceholders.entries()) {
      if (text.includes(id)) {
        text = text.replaceAll(id, mathHtml);
      }
    }
  }

  return text;
}

function renderTable(rows, mathBlockPlaceholders = null, referenceDefs = null) {
  if (rows.length === 0) return '';

  const isSeparator = (r) => /^[|\s:-]+$/.test(r);

  const splitTableRow = (row) => {
    const cells = [];
    let current = '';
    let backslashes = 0;
    for (const ch of row) {
      if (ch === '|' && backslashes % 2 === 1) {
        current = current.slice(0, -1) + '|';
        backslashes = 0;
      } else if (ch === '|' && backslashes % 2 === 0) {
        cells.push(current.trim());
        current = '';
        backslashes = 0;
      } else {
        current += ch;
        backslashes = ch === '\\' ? backslashes + 1 : 0;
      }
    }
    cells.push(current.trim());
    if (cells[0] === '') cells.shift();
    if (cells[cells.length - 1] === '') cells.pop();
    return cells;
  };

  const parsedRows = rows.map((r) => splitTableRow(r));

  const bodyRows = [];
  let headerCells = [];
  let alignments = [];

  for (let i = 0; i < parsedRows.length; i++) {
    const rawRow = rows[i];
    const cells = parsedRows[i];

    if (i === 0) {
      headerCells = cells;
    } else if (isSeparator(rawRow)) {
      alignments = cells.map((cell) => {
        const left = cell.startsWith(':');
        const right = cell.endsWith(':');
        if (left && right) return 'center';
        if (right) return 'right';
        return 'left';
      });
    } else {
      bodyRows.push(cells);
    }
  }

  let tableHtml = '<div class="table-wrapper"><table>\n';

  if (headerCells.length > 0) {
    tableHtml += '<thead><tr>\n';
    headerCells.forEach((cell, idx) => {
      const align = alignments[idx] ? ` style="text-align: ${alignments[idx]};"` : '';
      tableHtml += `  <th${align}>${inlineParse(cell, mathBlockPlaceholders, referenceDefs)}</th>\n`;
    });
    tableHtml += '</tr></thead>\n';
  }

  if (bodyRows.length > 0) {
    tableHtml += '<tbody>\n';
    bodyRows.forEach((row) => {
      tableHtml += '<tr>\n';
      row.forEach((cell, idx) => {
        const align = alignments[idx] ? ` style="text-align: ${alignments[idx]};"` : '';
        tableHtml += `  <td${align}>${inlineParse(cell, mathBlockPlaceholders, referenceDefs)}</td>\n`;
      });
      tableHtml += '</tr>\n';
    });
    tableHtml += '</tbody>\n';
  }

  tableHtml += '</table></div>\n';
  return tableHtml;
}

/**
 * Parse a Markdown fenced code block opener line (``` or ~~~, length >= 3).
 * @param {string} trimmedLine
 * @returns {{ char: string, length: number, lang: string } | null}
 */
function parseFenceOpen(trimmedLine) {
  const match = trimmedLine.match(/^(`{3,}|~{3,})(.*)$/);
  if (!match) return null;
  const fence = match[1];
  const rest = match[2];
  if (fence[0] === '`' && rest.includes('`')) return null;
  return { char: fence[0], length: fence.length, lang: rest.trim().toLowerCase() };
}

/**
 * Check if a trimmed line closes an active fenced code block.
 * @param {string} trimmedLine
 * @param {string} fenceChar
 * @param {number} fenceLen
 * @returns {boolean}
 */
function isFenceClose(trimmedLine, fenceChar, fenceLen) {
  if (!fenceChar || !trimmedLine.startsWith(fenceChar)) return false;
  let i = 0;
  while (i < trimmedLine.length && trimmedLine.charAt(i) === fenceChar) i++;
  return i === trimmedLine.length && i >= fenceLen;
}

/**
 * Replace fenced code blocks with placeholders while respecting fence char/length.
 * @param {string} mdText
 * @param {Array<{ id: string, content: string }>} codeBlockPlaceholders
 * @returns {string}
 */
function protectFencedCodeBlocks(mdText, codeBlockPlaceholders) {
  const lines = mdText.split(/\r?\n/);
  const out = [];
  let inFence = false;
  let fenceChar = '';
  let fenceLen = 0;
  let fenceLines = [];

  for (const line of lines) {
    const trimmed = line.trim();
    if (inFence) {
      fenceLines.push(line);
      if (isFenceClose(trimmed, fenceChar, fenceLen)) {
        const id = `@@HTML_CODE_BLOCK_${codeBlockPlaceholders.length}@@`;
        codeBlockPlaceholders.push({ id, content: fenceLines.join('\n') });
        out.push(id);
        inFence = false;
        fenceLines = [];
      }
      continue;
    }

    const open = parseFenceOpen(trimmed);
    if (open) {
      inFence = true;
      fenceChar = open.char;
      fenceLen = open.length;
      fenceLines = [line];
    } else {
      out.push(line);
    }
  }

  if (inFence) {
    const id = `@@HTML_CODE_BLOCK_${codeBlockPlaceholders.length}@@`;
    codeBlockPlaceholders.push({ id, content: fenceLines.join('\n') });
    out.push(id);
  }

  return out.join('\n');
}

export function markdownToHtml(mdText) {
  if (!mdText) return '';

  // Process <think>...</think> reasoning blocks into collapsible details
  mdText = mdText.replace(/<think>([\s\S]*?)<\/think>/gi, (match, thinkContent) => {
    return `\n\n<details class="thinking-block"><summary class="thinking-summary"><svg class="thinking-icon" viewBox="0 0 24 24" width="14" height="14"><path d="M12 2a10 10 0 1 0 10 10A10 10 0 0 0 12 2zm1 14.5h-2v-2h2zm0-4h-2V7h2z"/></svg> Thinking Process</summary><div class="thinking-content">\n\n${thinkContent.trim()}\n\n</div>\n</details>\n\n`;
  });

  // 1. Protect fenced code blocks (``` ... ``` or ~~~ ... ~~~, including 4+ char fences)
  const codeBlockPlaceholders = [];
  mdText = protectFencedCodeBlocks(mdText, codeBlockPlaceholders);

  // 2. Protect inline code (`...`)
  const inlineCodePlaceholders = [];
  let inlineCodeCounter = 0;
  mdText = mdText.replace(/`([^`\n]+?)`/g, (match) => {
    const id = `@@HTML_INLINE_CODE_${inlineCodeCounter++}@@`;
    inlineCodePlaceholders.push({ id, content: match });
    return id;
  });

  const restoreCodePlaceholders = (text) => {
    let restored = text;
    for (let i = inlineCodePlaceholders.length - 1; i >= 0; i--) {
      const { id, content } = inlineCodePlaceholders[i];
      restored = restored.replaceAll(id, () => content);
    }
    for (let i = codeBlockPlaceholders.length - 1; i >= 0; i--) {
      const { id, content } = codeBlockPlaceholders[i];
      restored = restored.replaceAll(id, () => content);
    }
    return restored;
  };

  // 2b. Preprocess ChatGPT DIL / GenUI blocks and inline <svg> before math/markdown
  const dilResult = preprocessDilMarkup(
    mdText,
    (inner) => markdownToHtml(restoreCodePlaceholders(inner)),
    (inner) => inlineParse(restoreCodePlaceholders(inner)),
  );
  mdText = dilResult.text;

  // Fallback: normalize XML-style <Image alt="..." caption="..." src="..."/> tags into markdown images
  // (Runs after code blocks are protected so code samples are not modified)
  mdText = mdText.replace(/<Image\s+([^>]*?)(?:\/>|>(?:\s*<\/Image>)?)/gi, (match, attrsStr) => {
    const altMatch = attrsStr.match(/alt="([^"]*)"/i) || attrsStr.match(/alt='([^']*)'/i);
    const captionMatch =
      attrsStr.match(/caption="([^"]*)"/i) || attrsStr.match(/caption='([^']*)'/i);
    const srcMatch = attrsStr.match(/src="([^"]*)"/i) || attrsStr.match(/src='([^']*)'/i);
    const src = srcMatch ? srcMatch[1] : '';
    const rawAlt = altMatch ? altMatch[1] : captionMatch ? captionMatch[1] : 'Image';
    const alt = rawAlt.replace(/\\/g, '\\\\').replace(/\[/g, '\\[').replace(/\]/g, '\\]');
    if (src && /^(?:https?:|data:image|blob:|\/|\.\/)/i.test(src)) {
      return `\n\n![${alt}](${src})\n\n`;
    }
    return '';
  });

  // 3. Convert multi-line or bracket display math \[ ... \] or \\[ ... \\] to $$ ... $$
  // Skip escaped literal prose brackets such as \[source unavailable\] or \[Bug\].
  mdText = mdText.replace(/(?:\\{1,2}\[)([\s\S]+?)(?:\\{1,2}\])(?!\()/g, (match, math) => {
    if (!looksLikeLatexDisplayMath(math)) return match;
    return `\n\n$$${math}$$\n\n`;
  });

  // 4-5. Pre-extract math blocks/explicit inline math as placeholders so
  // currency amounts are not misread as $...$ math and formatting cannot
  // mangle math content (e.g. * inside an expression).
  const mathBlockPlaceholders = new Map();
  let mathBlockCounter = 0;

  // Convert explicit inline math \( ... \) or \\( ... \\) to placeholders.
  mdText = mdText.replace(/(?:\\{1,2}\()([\s\S]+?)(?:\\{1,2}\))(?!\()/g, (match, math) => {
    const id = `@@HTML_MATH_INLINE_${mathBlockCounter++}@@`;
    mathBlockPlaceholders.set(
      id,
      `<span class="math-inline">$${cleanLatexMath(math.trim())}$</span>`,
    );
    return id;
  });

  // Pre-extract display math blocks ($$ ... $$) so multi-line equations are preserved as single blocks
  mdText = mdText.replace(/\$\$([\s\S]+?)\$\$/g, (match, math, offset, fullText) => {
    const isMultiLine = math.includes('\n');
    let isStandalone = isMultiLine;
    if (!isStandalone) {
      const lineStart = fullText.lastIndexOf('\n', offset - 1);
      const before = fullText.substring(lineStart + 1, offset);
      const end = offset + match.length;
      const lineEnd = fullText.indexOf('\n', end);
      const after = lineEnd === -1 ? fullText.substring(end) : fullText.substring(end, lineEnd);
      isStandalone = before.trim() === '' && after.trim() === '';
    }

    if (isStandalone) {
      const id = `@@HTML_MATH_BLOCK_${mathBlockCounter++}@@`;
      const cleanMath = isMultiLine ? cleanLatexMath(math).trim() : cleanLatexMath(math);
      mathBlockPlaceholders.set(id, `<span class="math-block">$$${cleanMath}$$</span>`);
      return `\n\n${id}\n\n`;
    }

    // Inline math: keep as a placeholder so formatting/currency rules cannot
    // break the expression or inject blank lines into surrounding prose.
    const id = `@@HTML_MATH_INLINE_${mathBlockCounter++}@@`;
    mathBlockPlaceholders.set(
      id,
      `<span class="math-inline">$${cleanLatexMath(math).trim()}$</span>`,
    );
    return id;
  });

  // 5b. Decode Markdown space character references (&#x20;, &#32;) in prose
  // while code blocks, inline code, and math blocks are protected.
  if (mdText.includes('&#')) {
    mdText = mdText.replace(/&#(?:x0*20|0*32);/gi, ' ');
  }

  // 6. Restore code blocks
  mdText = restoreCodePlaceholders(mdText);

  // 7. Extract reference link / image definitions: [label]: url or [label]: <url>
  const referenceDefs = new Map();
  mdText = mdText.replace(
    /^\s*\[([^\]]+)\]:\s*<?(\S+?)>?(?:\s+["'(].*?["')])?\s*$/gm,
    (match, label, url) => {
      referenceDefs.set(label.trim().toLowerCase(), url.trim());
      return '';
    },
  );

  const parseInline = (text) => inlineParse(text, mathBlockPlaceholders, referenceDefs);

  const lines = mdText.split(/\r?\n/);
  let html = '';

  let inCodeBlock = false;
  let codeLines = [];
  let codeLang = '';
  let codeFenceChar = '';
  let codeFenceLen = 0;

  const listStack = [];

  let inTable = false;
  let tableRows = [];

  let inBlockquote = false;
  let blockquoteContent = [];

  let inParagraph = false;
  let paragraphContent = [];

  function closeListLevels(minLength = 0) {
    while (listStack.length > minLength) {
      const frame = listStack.pop();
      if (frame.hasOpenLi) {
        html += '</li>\n';
      }
      html += `</${frame.type}>\n`;
    }
  }

  function closeNonListBlocks() {
    if (inCodeBlock) {
      const codeText = codeLines.join('\n');
      const escapedCode = escapeHtml(codeText);
      const displayLang = escapeHtml(codeLang || 'code');
      html += `<div class="code-card">
  <div class="code-card-header">
    <span class="code-lang">${displayLang}</span>
    <button class="copy-code-btn">
      <svg class="copy-icon" viewBox="0 0 24 24" width="14" height="14"><path d="M16 1H4c-1.1 0-2 .9-2 2v14h2V3h12V1zm3 4H8c-1.1 0-2 .9-2 2v14c0 1.1.9 2 2 2h11c1.1 0 2-.9 2-2V7c0-1.1-.9-2-2-2zm0 16H8V7h11v14z"/></svg>
      <span>Copy</span>
    </button>
  </div>
  <pre><code class="language-${displayLang}">${escapedCode}</code></pre>
</div>\n`;
      inCodeBlock = false;
      codeLines = [];
      codeLang = '';
      codeFenceChar = '';
      codeFenceLen = 0;
    }

    if (inTable) {
      html += renderTable(tableRows, mathBlockPlaceholders, referenceDefs);
      inTable = false;
      tableRows = [];
    }

    if (inBlockquote) {
      html += `<blockquote>${blockquoteContent.map((l) => parseInline(l)).join('<br>\n')}</blockquote>\n`;
      inBlockquote = false;
      blockquoteContent = [];
    }

    if (inParagraph) {
      html += `<p>${paragraphContent.map((l) => parseInline(l)).join('<br>\n')}</p>\n`;
      inParagraph = false;
      paragraphContent = [];
    }
  }

  function closeAllBlocks() {
    closeNonListBlocks();
    closeListLevels(0);
  }

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const trimmed = line.trim();

    if (inCodeBlock) {
      if (isFenceClose(trimmed, codeFenceChar, codeFenceLen)) {
        closeAllBlocks();
      } else {
        codeLines.push(line);
      }
      continue;
    }

    const fenceOpen = parseFenceOpen(trimmed);
    if (fenceOpen) {
      closeAllBlocks();
      inCodeBlock = true;
      codeFenceChar = fenceOpen.char;
      codeFenceLen = fenceOpen.length;
      codeLang = fenceOpen.lang;
      continue;
    }

    if (
      trimmed.startsWith('<details class="thinking-block">') ||
      trimmed.startsWith('<summary class="thinking-summary">') ||
      trimmed.startsWith('<div class="thinking-content">') ||
      trimmed === '</div>' ||
      trimmed === '</details>'
    ) {
      closeAllBlocks();
      html += line + '\n';
      continue;
    }

    if (mathBlockPlaceholders.has(trimmed)) {
      closeAllBlocks();
      html += `<p>${mathBlockPlaceholders.get(trimmed)}</p>\n`;
      continue;
    }

    if (trimmed === '') {
      closeAllBlocks();
      continue;
    }

    if (line.startsWith('>')) {
      if (!inBlockquote) {
        closeAllBlocks();
        inBlockquote = true;
      }
      const content = line.substring(1).replace(/^\s/, '');
      blockquoteContent.push(content);
      continue;
    }

    const headingMatch = line.match(/^(#{1,6})\s+(.*)$/);
    if (headingMatch) {
      closeAllBlocks();
      const level = headingMatch[1].length;
      const text = headingMatch[2];
      html += `<h${level}>${parseInline(text)}</h${level}>\n`;
      continue;
    }

    if (trimmed === '* * *' || trimmed === '***' || trimmed === '---' || trimmed === '___') {
      closeAllBlocks();
      html += `<hr>\n`;
      continue;
    }

    if (line.startsWith('|') && line.endsWith('|')) {
      if (!inTable) {
        closeAllBlocks();
        inTable = true;
      }
      tableRows.push(line);
      continue;
    } else if (inTable) {
      closeAllBlocks();
    }

    const ulMatch = line.match(/^([ \t]*)([*\-+])\s+(.*)$/);
    const olMatch = !ulMatch ? line.match(/^([ \t]*)(\d+)\.\s+(.*)$/) : null;

    if (ulMatch || olMatch) {
      const targetType = ulMatch ? 'ul' : 'ol';
      const rawIndent = (ulMatch || olMatch)[1];
      const indent = rawIndent.replace(/\t/g, '    ').length;
      let itemContent = (ulMatch || olMatch)[3];
      let isTask = false;
      let isChecked = false;

      if (targetType === 'ul') {
        const taskMatch = itemContent.match(/^\[([ xX])\]\s+(.*)$/);
        if (taskMatch) {
          isTask = true;
          isChecked = taskMatch[1].toLowerCase() === 'x';
          itemContent = taskMatch[2];
        }
      }

      closeNonListBlocks();

      while (listStack.length > 0 && indent < listStack[listStack.length - 1].indent) {
        closeListLevels(listStack.length - 1);
      }

      if (listStack.length === 0 || indent > listStack[listStack.length - 1].indent) {
        if (listStack.length > 0 && listStack[listStack.length - 1].hasOpenLi) {
          html += '\n';
        }
        listStack.push({ type: targetType, indent, hasOpenLi: false });
        html += `<${targetType}${isTask ? ' class="task-list"' : ''}>\n`;
      } else if (listStack[listStack.length - 1].type !== targetType) {
        closeListLevels(listStack.length - 1);
        listStack.push({ type: targetType, indent, hasOpenLi: false });
        html += `<${targetType}${isTask ? ' class="task-list"' : ''}>\n`;
      } else if (listStack[listStack.length - 1].hasOpenLi) {
        html += '</li>\n';
        listStack[listStack.length - 1].hasOpenLi = false;
      }

      if (isTask) {
        html += `<li class="task-list-item"><input type="checkbox" class="task-checkbox" disabled${isChecked ? ' checked' : ''}><span>${parseInline(itemContent)}</span>`;
      } else {
        html += `<li>${parseInline(itemContent)}`;
      }
      listStack[listStack.length - 1].hasOpenLi = true;
      continue;
    }

    if (listStack.length > 0 || inBlockquote || inTable) {
      closeAllBlocks();
    }

    if (!inParagraph) {
      inParagraph = true;
    }
    paragraphContent.push(trimmed);
  }

  closeAllBlocks();

  if (dilResult.placeholders.size > 0) {
    for (const [id, dilHtml] of dilResult.placeholders.entries()) {
      html = html.replace(`<p>${id}</p>`, () => dilHtml).replaceAll(id, () => dilHtml);
    }
  }

  return html;
}
