/**
 * Utility for building URI schemes for PKM & Note-taking apps
 * Supports Obsidian, Logseq, Bear, NotePlan, Drafts, and Apple Notes
 */

export const NOTE_APP_TARGETS = ['obsidian', 'logseq', 'bear', 'noteplan', 'drafts', 'apple-notes'];

// Apple Notes has no URL scheme for creating notes, so the user adds a shortcut with this name.
export const APPLE_NOTES_SHORTCUT = 'Save to Apple Notes';

export function cleanUriTitle(title) {
  if (!title) return 'AI Conversation';
  // Remove Obsidian/Markdown reserved characters (# | ^ [ ]) and OS invalid characters (/ \ : * ? " < > |)
  const cleaned = title
    .replace(/[#|^[\]]/g, '')
    .replace(/[/\\?%*:|"<>]/g, '')
    .trim();
  // Slice by Unicode code points so surrogate pairs (e.g. emoji) are never split
  return Array.from(cleaned).slice(0, 245).join('') || 'AI Conversation';
}

export function cleanObsidianTitle(title) {
  return cleanUriTitle(title);
}

function toWellFormedString(value) {
  const str = String(value);
  if (typeof str.toWellFormed === 'function') {
    return str.toWellFormed();
  }
  return str.replace(
    /[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/g,
    '\uFFFD',
  );
}

function serializeUriParams(entries) {
  return entries
    .filter(([, value]) => value !== undefined && value !== null && value !== '')
    .map(
      ([key, value]) =>
        `${encodeURIComponent(toWellFormedString(key))}=${encodeURIComponent(toWellFormedString(value))}`,
    )
    .join('&');
}

export function buildObsidianUri({ title, content, vault, useClipboard = false }) {
  const cleanTitle = cleanUriTitle(title);
  const entries = [['name', cleanTitle]];

  if (vault && vault.trim().length > 0) {
    entries.push(['vault', vault.trim()]);
  }

  if (useClipboard) {
    entries.push(['clipboard', 'true']);
  } else if (content) {
    entries.push(['content', content]);
  }

  return `obsidian://new?${serializeUriParams(entries)}`;
}

export function buildLogseqUri({ title, content }) {
  const cleanTitle = cleanUriTitle(title);
  return `logseq://x-callback-url/quickCapture?${serializeUriParams([
    ['page', cleanTitle],
    ['content', content],
  ])}`;
}

export function buildBearUri({ title, content }) {
  const cleanTitle = cleanUriTitle(title);
  return `bear://x-callback-url/create?${serializeUriParams([
    ['title', cleanTitle],
    ['text', content],
  ])}`;
}

export function buildNotePlanUri({ title, content }) {
  const cleanTitle = cleanUriTitle(title);
  return `noteplan://x-callback-url/addText?${serializeUriParams([
    ['noteTitle', cleanTitle],
    ['text', content],
  ])}`;
}

export function buildDraftsUri({ title, content }) {
  const cleanTitle = cleanUriTitle(title);
  const fullText = title ? `# ${cleanTitle}\n\n${content || ''}` : content || '';
  return `drafts://x-callback-url/create?${serializeUriParams([['text', fullText]])}`;
}

// Apple Notes shows HTML tags as text, so turn <think> blocks into quotes. Fenced code stays as it is.
function thinkingAsQuote(content) {
  return content?.replace(
    /```[\s\S]*?```|~~~[\s\S]*?~~~|^<think>\n([\s\S]*?)\n<\/think>$/gm,
    (match, thinking) =>
      thinking === undefined ? match : `**Thinking Process:**\n\n${thinking}`.replace(/^/gm, '> '),
  );
}

// Apple Notes takes no separate title: the first line, the export's title heading, names the note.
export function buildAppleNotesUri({ content }) {
  return `shortcuts://run-shortcut?${serializeUriParams([
    ['name', APPLE_NOTES_SHORTCUT],
    ['input', 'text'],
    ['text', thinkingAsQuote(content)],
  ])}`;
}

// Other note apps receive the title separately, so drop the heading the Markdown export starts with.
function withoutTitleHeading(content) {
  return content ? content.replace(/^# .*\n+/, '') : content;
}

export function buildAppUri(target, { title, content: markdown, vault }) {
  const content = withoutTitleHeading(markdown);
  switch (target) {
    case 'obsidian':
      return buildObsidianUri({ title, content, vault });
    case 'logseq':
      return buildLogseqUri({ title, content });
    case 'bear':
      return buildBearUri({ title, content });
    case 'noteplan':
      return buildNotePlanUri({ title, content });
    case 'drafts':
      return buildDraftsUri({ title, content });
    case 'apple-notes':
      return buildAppleNotesUri({ content: markdown });
    default:
      return null;
  }
}
