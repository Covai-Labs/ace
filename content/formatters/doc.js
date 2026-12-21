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
import { markdownToHtml, escapeHtml, sanitizeUrl } from './html.js';
import { sanitizeHtml } from '../utils/sanitizer.js';

export class DocFormatter extends ExportFormatter {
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

    const metaParts = [`Exported from ${escapeHtml(platform)}`, formattedDate];
    if (shouldIncludeAttribution(options)) {
      metaParts.push(
        '<a href="https://ace.covai.org/" style="color: #64748b;">AI Chat Exporter</a>',
      );
    }
    if (link) {
      const safeLink = sanitizeUrl(link, false);
      if (safeLink) {
        metaParts.push(`<a href="${safeLink}" style="color: #64748b;">Original Link</a>`);
      }
    }
    if (model) {
      metaParts.push(`Model: ${escapeHtml(model)}`);
    }
    if (method) {
      metaParts.push(`Method: ${escapeHtml(method)}`);
    }

    const isWebArticle = isArticleConversation(conversation);
    const messageNumbers = getMessageNumbers(messages, options?.messageNumbering);
    const includeTimestamps = shouldIncludeTimestamps(options);

    // Table of Contents (Word honors same-document #anchors on import)
    let tocHtml = '';
    if (options?.includeToc && !isWebArticle && messages && messages.length > 0) {
      const tocItems = getTocItems(messages, {
        messageNumbering: options?.messageNumbering,
        includeTimestamps,
        platform,
      })
        .map((item) => {
          const numberPrefix = item.number !== null ? `[${item.number}] ` : '';
          const dateSuffix = item.timestamp ? ` • ${escapeHtml(item.timestamp)}` : '';
          return `<li><a href="#msg-card-${item.index}">${escapeHtml(numberPrefix + item.label)}: ${escapeHtml(item.snippet)}${dateSuffix}</a></li>`;
        })
        .join('\n');
      tocHtml = `<div class="toc-card"><div class="toc-title">📑 Table of Contents</div><ol>${tocItems}</ol></div>\n`;
    }

    const formattedMessages = isWebArticle
      ? messages
          .map((msg) => {
            const rawHtmlContent = sanitizeHtml(markdownToHtml(msg.content));
            const htmlContent = rawHtmlContent
              .replace(/<button[^>]*>[\s\S]*?<\/button>/gi, '')
              .replace(/<svg[^>]*>[\s\S]*?<\/svg>/gi, '');

            return `
        <div class="message-card role-assistant">
          <div class="message-content">
            ${htmlContent}
          </div>
        </div>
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
            const dateSuffix = timestamp ? ` • ${escapeHtml(timestamp)}` : '';
            const rawHtmlContent = sanitizeHtml(markdownToHtml(msg.content));
            // Strip copy buttons and inline SVGs which cause LibreOffice HTML import filter errors
            const htmlContent = rawHtmlContent
              .replace(/<button[^>]*>[\s\S]*?<\/button>/gi, '')
              .replace(/<svg[^>]*>[\s\S]*?<\/svg>/gi, '');

            return `
        <div id="msg-card-${idx}" class="message-card ${roleClass}"${promptBreaks.has(idx) ? ' style="page-break-before: always;"' : ''}>
          <div class="message-header">
            <span class="message-avatar">${avatarText}</span>
            <span>${escapeHtml(displayName)}${dateSuffix}</span>
          </div>
          <div class="message-content">
            ${htmlContent}
          </div>
        </div>
      `;
          })
          .join('\n');

    return `<html xmlns:o='urn:schemas-microsoft-com:office:office' xmlns:w='urn:schemas-microsoft-com:office:word' xmlns='http://www.w3.org/TR/REC-html40'>
<head>
  <meta charset="utf-8">
  <title>${escapeHtml(title || 'AI Chat Export')}</title>
  <!--[if gte mso 9]>
  <xml>
    <w:WordDocument>
      <w:View>Normal</w:View>
      <w:Zoom>100</w:Zoom>
      <w:DoNotOptimizeForBrowser/>
    </w:WordDocument>
  </xml>
  <![endif]-->
  <style>
    body {
      font-family: 'Calibri', 'Arial', sans-serif;
      font-size: 11pt;
      line-height: 1.5;
      color: #0f172a;
      margin: 1in;
    }
    h1, h2, h3, h4, h5, h6 {
      color: #1e293b;
      font-family: 'Calibri', 'Arial', sans-serif;
      margin-top: 1em;
      margin-bottom: 0.5em;
    }
    .header-box {
      border-bottom: 2pt solid #4f46e5;
      padding-bottom: 12px;
      margin-bottom: 24px;
    }
    .chat-title {
      font-size: 20pt;
      font-weight: bold;
      color: #1e293b;
      margin: 0 0 6px 0;
    }
    .meta-info {
      font-size: 9.5pt;
      color: #64748b;
    }
    .message-card {
      margin-bottom: 16px;
      padding: 12px 16px;
      border: 1pt solid #cbd5e1;
      background-color: #ffffff;
    }
    .role-user {
      background-color: #f8fafc;
      border-left: 4pt solid #4f46e5;
    }
    .role-assistant {
      background-color: #ffffff;
      border-left: 4pt solid #10b981;
    }
    .message-header {
      font-weight: bold;
      font-size: 11pt;
      color: #334155;
      margin-bottom: 8px;
    }
    .message-avatar {
      display: inline-block;
      width: 18px;
      height: 18px;
      background-color: #4f46e5;
      color: #ffffff;
      text-align: center;
      font-weight: bold;
      margin-right: 6px;
    }
    .toc-card {
      margin-bottom: 16px;
      padding: 12px 16px;
      border: 1pt solid #cbd5e1;
      background-color: #f8fafc;
    }
    .toc-title {
      font-weight: bold;
      font-size: 11pt;
      color: #1e293b;
      margin-bottom: 8px;
    }
    .message-content {
      font-size: 10.5pt;
      color: #1e293b;
    }
    img {
      max-width: 100%;
      height: auto;
      display: block;
      margin: 8px 0;
    }
    pre, code {
      font-family: 'Consolas', 'Courier New', monospace;
      font-size: 9.5pt;
    }
    code {
      background-color: #f1f5f9;
      color: #0f172a;
      padding: 2px 4px;
    }
    pre {
      padding: 10px;
      border: 1pt solid #cbd5e1;
      background-color: #f1f5f9;
      color: #0f172a;
      white-space: pre-wrap;
      word-wrap: break-word;
    }
    table {
      border-collapse: collapse;
      width: 100%;
      margin: 12px 0;
    }
    th, td {
      border: 1pt solid #cbd5e1;
      padding: 6px 10px;
      text-align: left;
      vertical-align: top;
    }
    th {
      background-color: #f1f5f9;
      font-weight: bold;
    }
    blockquote {
      border-left: 3pt solid #6366f1;
      margin: 10px 0;
      padding: 8px 12px;
      background-color: #f8fafc;
      color: #475569;
      font-style: italic;
    }
    .copy-code-btn,
    .copy-msg-btn {
      display: none !important;
    }
    .code-card {
      margin: 12px 0;
      border: 1pt solid #cbd5e1;
      background-color: #0f172a;
      color: #f8fafc;
    }
    .code-card-header {
      background-color: #1e293b;
      color: #94a3b8;
      padding: 6px 12px;
      font-family: 'Consolas', 'Courier New', monospace;
      font-size: 9pt;
      font-weight: bold;
      border-bottom: 1pt solid #334155;
    }
    .code-card pre {
      background-color: #0f172a;
      color: #f8fafc;
      border: none;
      margin: 0;
      padding: 10px 12px;
    }
    .code-card code {
      background-color: #0f172a;
      color: #f8fafc;
      padding: 0;
    }
    .code-lang {
      text-transform: lowercase;
    }
    .thinking-block {
      margin: 12px 0;
      border: 1pt solid #cbd5e1;
      border-left: 3pt solid #6366f1;
      background-color: #f8fafc;
      padding: 10px 14px;
    }
    .thinking-summary {
      font-weight: bold;
      color: #4f46e5;
      font-size: 10pt;
      margin-bottom: 4px;
    }
    .thinking-icon {
      display: none;
    }
    .thinking-content {
      color: #475569;
      font-size: 10pt;
    }
    ul.task-list {
      list-style-type: none;
      padding-left: 0;
    }
    .task-list-item {
      list-style-type: none;
      margin: 4px 0;
    }
    .task-checkbox {
      margin-right: 6px;
    }
  </style>
</head>
<body>
  <div class="header-box">
    <div class="chat-title">${escapeHtml(title || 'AI Chat Export')}</div>
    <div class="meta-info">${metaParts.join(' • ')}</div>
    ${warning ? `<div style="margin-top: 8pt; padding: 6pt 10pt; border-left: 3pt solid #f59e0b; background-color: #fef3c7; color: #92400e; font-size: 9.5pt;"><strong>Warning:</strong> ${escapeHtml(warning)}</div>` : ''}
  </div>
  ${tocHtml}${formattedMessages}
</body>
</html>`;
  }

  getFileExtension() {
    return 'doc';
  }

  getMimeType() {
    return 'application/msword';
  }
}
