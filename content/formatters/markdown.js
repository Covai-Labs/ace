import {
  ExportFormatter,
  getMessageNumbers,
  getTocItems,
  isArticleConversation,
  resolveConversationLink,
  resolveMessageNumbering,
  shouldIncludeAttribution,
  shouldIncludeTimestamps,
  formatMessageTimestamp,
  slugifyHeading,
  getOmittedAttachmentsSuffix,
} from './base.js';

function cleanLatexMath(latex) {
  if (!latex || typeof latex !== 'string') return '';
  return latex.replace(/\\\\([a-zA-Z]+)/g, '\\$1').replace(/\\([_\][*])/g, '$1');
}

export function normalizeLatexMath(text) {
  if (!text || typeof text !== 'string') return '';

  const placeholders = [];
  let tokenCounter = 0;

  // 1. Protect fenced code blocks (``` ... ``` or ~~~ ... ~~~)
  let processed = text.replace(/(```[\s\S]*?```|~~~[\s\S]*?~~~)/g, (match) => {
    const id = `@@MATH_CODE_BLOCK_${tokenCounter++}@@`;
    placeholders.push({ id, content: match });
    return id;
  });

  // 2. Protect inline code (`...`)
  processed = processed.replace(/`([^`\n]+?)`/g, (match) => {
    const id = `@@MATH_INLINE_CODE_${tokenCounter++}@@`;
    placeholders.push({ id, content: match });
    return id;
  });

  // 3. Protect existing display math ($$ ... $$) and clean any escaped LaTeX syntax
  processed = processed.replace(/\$\$([\s\S]*?)\$\$/g, (match, math) => {
    const id = `@@MATH_DISPLAY_${tokenCounter++}@@`;
    placeholders.push({ id, content: `$$${cleanLatexMath(math)}$$` });
    return id;
  });

  // 4. Protect existing inline math ($ ... $) and clean any escaped LaTeX syntax.
  // Pandoc-style delimiters: opening $ followed by a non-space, closing $
  // preceded by a non-space and not followed by a digit, so currency amounts
  // such as "$15 hasta $200" or "$10-$20" are left as plain text.
  processed = processed.replace(
    /(?<!\\)\$(?!\$)([^\s$](?:[^$\n]*?[^\s$])?)\$(?!\d)/g,
    (match, math) => {
      const id = `@@MATH_INLINE_${tokenCounter++}@@`;
      placeholders.push({ id, content: `$${cleanLatexMath(math)}$` });
      return id;
    },
  );

  // 5. Convert display math: \[ ... \] or \\[ ... \\]
  processed = processed.replace(/(?:\\{1,2}\[)([\s\S]+?)(?:\\{1,2}\])/g, (match, math) => {
    return `$$${cleanLatexMath(math).trim()}$$`;
  });

  // 6. Convert inline math: \( ... \) or \\( ... \\)
  processed = processed.replace(/(?:\\{1,2}\()([\s\S]+?)(?:\\{1,2}\))/g, (match, math) => {
    return `$${cleanLatexMath(math).trim()}$`;
  });

  // 7. Collapse excessive blank lines outside protected code
  processed = processed.replace(/\n{3,}/g, '\n\n');

  // 8. Restore protected items in reverse order
  for (let i = placeholders.length - 1; i >= 0; i--) {
    const { id, content } = placeholders[i];
    processed = processed.replace(id, () => content);
  }

  return processed;
}

export function extractBase64ImagesToReference(
  text,
  imageCounter = { count: 1 },
  definitions = [],
  occupiedLabels = new Set(),
) {
  if (!text || typeof text !== 'string') return { text: '', definitions };

  // Collect existing reference labels from text to avoid collisions
  const labelMatches = text.match(/\[([^\]]+)\]/g);
  if (labelMatches) {
    labelMatches.forEach((m) => {
      occupiedLabels.add(m.slice(1, -1).trim().toLowerCase());
    });
  }

  // Match markdown images with data:image/ URIs (including escaped slashes or line breaks in base64)
  const processed = text.replace(
    /!\[([\s\S]*?)\]\((data:image(?:\/|\\\/)[a-zA-Z0-9+.-]+;base64,[A-Za-z0-9+/=\s\\]+)\)/gi,
    (match, alt, dataUri) => {
      while (occupiedLabels.has(`image-${imageCounter.count}`.toLowerCase())) {
        imageCounter.count++;
      }
      const label = `image-${imageCounter.count++}`;
      occupiedLabels.add(label.toLowerCase());
      const cleanUri = dataUri.replace(/\\\//g, '/').replace(/\s+/g, '');
      definitions.push(`[${label}]: ${cleanUri}`);
      return `![${alt}][${label}]`;
    },
  );

  return { text: processed, definitions };
}

/**
 * Extracts ATX heading text from markdown content, ignoring lines inside
 * fenced code blocks and supporting CommonMark 0-3 space indentation.
 * @param {string} content
 * @returns {string[]}
 */
export function extractContentHeadings(content) {
  const headings = [];
  const lines = String(content || '').split(/\r?\n/);
  let inFence = false;
  let fenceChar = '';
  let fenceLen = 0;

  for (const line of lines) {
    const trimmedLead = line.replace(/^[ ]{0,3}/, '');
    const fenceMatch = trimmedLead.match(/^(`{3,}|~{3,})/);
    if (fenceMatch) {
      const char = fenceMatch[1][0];
      const len = fenceMatch[1].length;
      if (!inFence) {
        inFence = true;
        fenceChar = char;
        fenceLen = len;
        continue;
      } else if (char === fenceChar && len >= fenceLen) {
        inFence = false;
        continue;
      }
    }
    if (inFence) continue;

    const headingMatch = line.match(/^[ ]{0,3}#{1,6}[ \t]+(.+?)(?:[ \t]+#+[ \t]*)?$/);
    if (headingMatch) {
      headings.push(headingMatch[1].trim());
    }
  }
  return headings;
}

export class MarkdownFormatter extends ExportFormatter {
  format(conversation, options = {}) {
    const { title, messages } = conversation;
    const now = new Date();
    const formattedDate = `${now.getMonth() + 1}/${now.getDate()}/${now.getFullYear()} ${now.toLocaleTimeString('en-US', { hour12: false })}`;

    let output = `# ${title || 'AI Chat Export'}\n\n`;

    if (shouldIncludeAttribution(options)) {
      output += `**Exported with:** [AI Chat Exporter](https://ace.covai.org)  \n`;
    }

    const metadata = conversation.metadata || {};
    const platform = metadata.Source || 'AI';
    const date = metadata.Date || formattedDate;
    const link = resolveConversationLink(conversation, options, '');
    const model = metadata.Model;
    const method = metadata.Method;

    output += `**Source:** ${platform}  \n`;
    output += `**Date:** ${date}  \n`;

    if (link) {
      output += `**Link:** [${link}](${link})  \n`;
    }

    if (model) {
      output += `**Model:** ${model}  \n`;
    }

    if (method) {
      output += `**Method:** ${method}  \n`;
    }

    const standardKeys = new Set(['Source', 'Date', 'Link', 'Model', 'Method']);
    Object.entries(metadata).forEach(([key, value]) => {
      if (!standardKeys.has(key) && value) {
        if (typeof value === 'string' && value.startsWith('http')) {
          output += `**${key}:** [${value}](${value})  \n`;
        } else {
          output += `**${key}:** ${value}  \n`;
        }
      }
    });

    output += `\n`;

    const isWebArticle = isArticleConversation(conversation);
    const showToc = Boolean(options?.includeToc) && !isWebArticle && messages.length > 0;
    const effectiveNumbering = resolveMessageNumbering(options.messageNumbering, showToc);
    const messageNumbers = getMessageNumbers(messages, effectiveNumbering);
    const tocItems = showToc
      ? getTocItems(messages, {
          messageNumbering: effectiveNumbering,
          includeTimestamps: shouldIncludeTimestamps(options),
          platform,
        })
      : [];

    const headingTextFor = (msg, msgIndex) => {
      const msgNumber = messageNumbers[msgIndex];
      const numberSuffix = msgNumber !== null ? ` [${msgNumber}]` : '';
      const timestamp = shouldIncludeTimestamps(options)
        ? formatMessageTimestamp(msg?.timestamp)
        : null;
      const dateSuffix = timestamp ? ` — ${timestamp}` : '';
      return msg?.role === 'User'
        ? `Prompt${numberSuffix}${getOmittedAttachmentsSuffix(msg)}${dateSuffix}`
        : `Response${numberSuffix}${dateSuffix}`;
    };

    const headingTexts = messages.map((msg, msgIndex) => headingTextFor(msg, msgIndex));
    if (showToc) {
      // Disambiguate duplicate message headings (e.g., consecutive assistant
      // responses inside one turn) so non-GFM renderers still match ToC links.
      const seenHeadings = new Map();
      for (let i = 0; i < headingTexts.length; i++) {
        const base = headingTexts[i];
        const count = (seenHeadings.get(base) || 0) + 1;
        seenHeadings.set(base, count);
        if (count > 1) {
          headingTexts[i] = `${base} (${count})`;
        }
      }
    }

    if (showToc) {
      // Unique anchors, GitHub-style: first use bare, repeats get -1, -2.
      // Content headings consume slugs too (renderers number every heading
      // in document order), so register them interleaved with ours.
      const slugCounts = new Map();
      const uniqueSlug = (text) => {
        const base = slugifyHeading(text);
        const seen = slugCounts.get(base) || 0;
        slugCounts.set(base, seen + 1);
        return seen === 0 ? base : `${base}-${seen}`;
      };
      uniqueSlug(title || 'AI Chat Export');
      uniqueSlug('Table of Contents');
      const anchors = tocItems.map((item) => {
        const anchor = uniqueSlug(headingTexts[item.index]);
        const content = messages[item.index]?.content || '';
        for (const heading of extractContentHeadings(content)) {
          uniqueSlug(heading);
        }
        return anchor;
      });
      output += `## Table of Contents\n\n`;
      tocItems.forEach((item, tocIdx) => {
        const numberPrefix = item.number !== null ? `[${item.number}] ` : '';
        const dateSuffix = item.timestamp ? ` — ${item.timestamp}` : '';
        const linkText = `${numberPrefix}${item.label}: ${item.snippet}${dateSuffix}`
          .replace(/\s+/g, ' ')
          .replace(/[\\[\]]/g, '\\$&');
        output += `- [${linkText}](#${anchors[tocIdx]})\n`;
      });
      output += `\n`;
    }
    const imageCounter = { count: 1 };
    const imageDefinitions = [];
    const occupiedLabels = new Set();

    // Pre-collect existing reference labels across all messages
    messages.forEach((msg) => {
      if (msg.content && typeof msg.content === 'string') {
        const matches = msg.content.match(/\[([^\]]+)\]/g);
        if (matches) {
          matches.forEach((m) => {
            occupiedLabels.add(m.slice(1, -1).trim().toLowerCase());
          });
        }
      }
    });

    let seenPrompt = false;
    messages.forEach((msg, msgIndex) => {
      const isArticleRole = msg.role === 'Article' || msg.role === 'Web Article';
      const normalized = normalizeLatexMath(msg.content);
      const { text: processedContent } = extractBase64ImagesToReference(
        normalized,
        imageCounter,
        imageDefinitions,
        occupiedLabels,
      );

      if (isWebArticle || isArticleRole) {
        output += `${processedContent}\n\n`;
      } else {
        if (options.pageBreakPerPrompt && msg.role === 'User' && seenPrompt) {
          output += '-----\n\n';
        }
        if (msg.role === 'User') seenPrompt = true;
        output += `## ${headingTexts[msgIndex]}:\n`;
        output += `${processedContent}\n\n`;
      }
    });

    if (imageDefinitions.length > 0) {
      output += `<!-- Image References -->\n\n${imageDefinitions.join('\n\n')}\n\n`;
    }

    return output;
  }

  getFileExtension() {
    return 'md';
  }

  getMimeType() {
    return 'text/markdown';
  }
}
