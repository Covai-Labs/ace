import { ChatParser } from "./base.js";
import { convertToMarkdown } from "../utils/html-to-markdown.js";

const COPILOT_APP_HOSTS = [
  "m365.cloud.microsoft",
  "m365.microsoft.com",
  "onenote.cloud.microsoft",
  "word.cloud.microsoft",
  "excel.cloud.microsoft",
  "powerpoint.cloud.microsoft",
  "outlook.cloud.microsoft",
  "teams.cloud.microsoft",
  "loop.cloud.microsoft",
];

const COPILOT_CHAT_PATHS = ["/chat", "/projects", "/copilot"];
const VIRTUAL_FEED_SELECTOR =
  '[data-testid="MessageListContainer"] [role="feed"]';
const VIRTUAL_TURN_SELECTOR = ":scope > [data-virtualizer-index]";
const CONVERSATION_TURN_SELECTOR =
  '[data-testid="m365-chat-llm-web-ui-chat-message"][data-message-index]';
const historyScans = new WeakMap();

function parseJsonObject(raw) {
  if (typeof raw !== "string" || !raw) return {};
  try {
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === "object" ? parsed : {};
  } catch {
    return {};
  }
}

function addCopilotSource(links, records, rawUrl, titleText, labelRaw, rawIds) {
  if (!URL.canParse(rawUrl)) return;
  const url = new URL(rawUrl);
  if (url.protocol !== "https:" && url.protocol !== "http:") return;
  const href = url.href.replaceAll("(", "%28").replaceAll(")", "%29");
  const ids = rawIds
    .filter((id) => typeof id === "string" && id.trim())
    .map((id) => id.trim());
  const entry = `[${url.hostname}](${href})`;
  for (const id of ids) {
    if (!links.has(id)) links.set(id, entry);
  }
  const labelNum =
    typeof labelRaw === "string" || typeof labelRaw === "number"
      ? Number.parseInt(String(labelRaw), 10)
      : Number.NaN;
  const title =
    (typeof titleText === "string" && titleText.trim()) || url.hostname;
  records.push({
    title,
    href,
    labelNum: Number.isFinite(labelNum) ? labelNum : null,
    ids,
  });
}

function formatCopilotReply(message) {
  const links = new Map();
  const records = [];
  for (const ref of Object.values(message.references ?? {})) {
    const display = parseJsonObject(ref?.displayData?.content);
    const meta = display.metadata ?? {};
    const title =
      (typeof display.Title === "string" && display.Title.trim()) ||
      (typeof display.providerDisplayName === "string" &&
        display.providerDisplayName.trim()) ||
      "";
    addCopilotSource(links, records, ref?.targetLink, title, display.label, [
      ref?.citationRefId,
      meta.citationRefId,
      meta.referenceId,
    ]);
  }
  for (const attr of message.sourceAttributions ?? []) {
    const meta = parseJsonObject(attr?.referenceMetadata);
    addCopilotSource(
      links,
      records,
      attr?.seeMoreUrl,
      attr?.providerDisplayName,
      attr?.label,
      [meta.citationRefId, meta.referenceId],
    );
  }

  const citedIds = new Set();
  const body = message.text.replace(
    /\uE200cite\uE202([^\uE201]+)\uE201/g,
    (_, rawIds) =>
      rawIds
        .split("\uE202")
        .map((rawId) => {
          const id = rawId.trim();
          citedIds.add(id);
          return links.get(id) ?? "[source unavailable]";
        })
        .join(" "),
  );

  // Deduplicate only after filtering to cited records so an uncited entry
  // cannot supply the title or label for a cited URL.
  const sourcesByUrl = new Map();
  for (const record of records) {
    if (!record.ids.some((id) => citedIds.has(id))) continue;
    const existing = sourcesByUrl.get(record.href);
    if (!existing || (existing.labelNum === null && record.labelNum !== null)) {
      sourcesByUrl.set(record.href, record);
    }
  }

  const citedSources = [...sourcesByUrl.values()].sort((a, b) => {
    if (a.labelNum !== null && b.labelNum !== null)
      return a.labelNum - b.labelNum;
    if (a.labelNum !== null) return -1;
    if (b.labelNum !== null) return 1;
    return 0;
  });

  if (!citedSources.length) return body;
  const lines = citedSources.map((s) => {
    // Collapse whitespace, double backslashes, and replace brackets so titles
    // stay valid Markdown links and never trigger \[...\] display math.
    const safeTitle = s.title
      .replace(/\s+/g, " ")
      .trim()
      .replaceAll("\\", "\\\\")
      .replaceAll("[", "(")
      .replaceAll("]", ")");
    const prefix = s.labelNum !== null ? `${s.labelNum}.` : "-";
    return `${prefix} [${safeTitle}](${s.href})`;
  });
  return `${body}\n\n### Sources\n\n${lines.join("\n")}`;
}

function extractCopilotDocumentTitle() {
  if (!document.title) return "Copilot Conversation";
  const cleanTitle = document.title
    .replace(/^Microsoft Copilot:\s*/i, "")
    .replace(/\s*-\s*Microsoft Copilot$/i, "")
    .replace(/\s*\|\s*Microsoft Copilot$/i, "")
    .replace(/^Copilot:\s*/i, "")
    .replace(/\s*-\s*Copilot$/i, "")
    .replace(/\s*\|\s*Copilot$/i, "")
    .replace(/Your AI companion/i, "")
    .trim();
  if (
    cleanTitle &&
    cleanTitle.toLowerCase() !== "microsoft copilot" &&
    cleanTitle.toLowerCase() !== "copilot"
  ) {
    return cleanTitle;
  }
  return "Copilot Conversation";
}

function resolveCopilotTitle(title, messages) {
  if (
    title !== "Copilot Conversation" ||
    !messages.length ||
    messages[0].role !== "User"
  ) {
    return title;
  }
  const firstPrompt = messages[0].content.split("\n")[0].trim();
  if (!firstPrompt) return title;
  return firstPrompt.length > 40
    ? `${firstPrompt.slice(0, 40)}...`
    : firstPrompt;
}

function collectCopilotHistoryMessages(pages, conversationId) {
  // Pages arrive newest first, each in chronological order. Turns can span pages.
  const messages = [];
  const seen = new Set();
  const turnsWithReply = new Set();
  let prompts = 0;
  for (const page of pages.reverse()) {
    if (page.result?.value && page.result.value !== "Success") return null;
    if (page.conversationId && page.conversationId !== conversationId)
      return null;
    for (const message of page.messages ?? []) {
      if (message.messageType || !["user", "bot"].includes(message.author))
        continue;
      if (!message.text?.trim()) return null;
      if (message.messageId && seen.has(message.messageId)) continue;
      seen.add(message.messageId);
      const user = message.author === "user";
      if (user) {
        prompts++;
        if (Number.isInteger(message.turnCount) && message.turnCount > prompts)
          return null;
      } else if (prompts > 0) {
        turnsWithReply.add(prompts - 1);
      }
      messages.push({
        role: user ? "User" : "Copilot",
        content: user ? message.text : formatCopilotReply(message),
      });
    }
  }
  return { messages, prompts, turnsWithReply };
}

function isHistoryConsistentWithDom(turnsWithReply, prompts) {
  if (!prompts) return false;
  const mounted = document.querySelectorAll(CONVERSATION_TURN_SELECTOR);
  for (const row of mounted) {
    const index = Number(row.dataset.messageIndex);
    if (index >= prompts) return false;
    if (
      row.querySelector('[data-testid="markdown-reply"]') &&
      !turnsWithReply.has(index)
    )
      return false;
  }
  return true;
}

async function fetchCopilotHistory(currentUrl) {
  const url = new URL(currentUrl);
  const conversationId = decodeURIComponent(url.pathname.split("/")[3]);
  url.hash = "";
  url.searchParams.delete("startTimeUtc");
  url.searchParams.delete("tanstack");
  url.searchParams.set("direction", "Backward");
  const response = await fetch(url.href, {
    credentials: "same-origin",
    redirect: "error",
    signal: AbortSignal.timeout(10_000),
    headers: {
      Accept: "application/x-ndjson,application/json",
      "X-Streaming": "true",
      "X-Session-Id": crypto.randomUUID(),
      "X-Rehydration-Id": crypto.randomUUID(),
      "x-host-context": JSON.stringify({
        clientPlatform: "web",
        hostName: "officeweb",
        appName: "SSR",
        appMode: "default",
      }),
    },
  });
  if (!response.ok) return null;
  const pages = (await response.text())
    .trim()
    .split(/\r?\n/)
    .filter(Boolean)
    .map((line) => JSON.parse(line));
  const first = pages[0];
  if (
    first?.conversationId !== conversationId ||
    pages.at(-1)?.isLastPage !== true
  )
    return null;

  const collected = collectCopilotHistoryMessages(pages, conversationId);
  if (
    !collected ||
    !isHistoryConsistentWithDom(collected.turnsWithReply, collected.prompts)
  )
    return null;
  return { title: first.chatName?.trim(), messages: collected.messages };
}

function hasHiddenLaterTurns(feed) {
  const spacer = feed.lastElementChild;
  return (
    spacer?.matches('[role="none"]') &&
    Number.parseFloat(spacer.style.height) > 0
  );
}

async function collectVirtualHistory(feed, readTurns, url) {
  const turns = new Map();
  const originalScrollTop = feed.scrollTop;
  let scrolled = false;
  let missingLater = hasHiddenLaterTurns(feed);
  const startedAtBottom =
    feed.scrollHeight - feed.clientHeight - originalScrollTop <= 1;
  const deadline = Date.now() + 10_000;
  const isCurrent = () => feed.isConnected && window.location.href === url;

  function collectWindow() {
    let hasUnfinished = false;
    for (const item of feed.querySelectorAll(VIRTUAL_TURN_SELECTOR)) {
      const row = item.querySelector(CONVERSATION_TURN_SELECTOR);
      if (!row) continue;
      const index = Number(row.dataset.messageIndex);
      if (!Number.isSafeInteger(index) || index < 0) continue;
      const previous = turns.get(index);
      // A reply can finish rendering after its prompt comes into view.
      if (!previous || previous.length < 2) {
        const messages = readTurns(row);
        if (messages.length >= (previous?.length ?? 0))
          turns.set(index, messages);
        if ((turns.get(index)?.length ?? 0) < 2) hasUnfinished = true;
      }
    }
    return hasUnfinished;
  }

  async function waitForUnfinishedRows() {
    for (let attempt = 0; attempt < 3 && Date.now() < deadline; attempt++) {
      await new Promise((resolve) => setTimeout(resolve, 75));
      if (!isCurrent() || !collectWindow()) break;
    }
  }

  async function scan(direction, needsMore) {
    while (isCurrent() && needsMore() && Date.now() < deadline) {
      const before = feed.scrollTop;
      const step = Math.max(1, Math.floor(feed.clientHeight * 0.8));
      scrolled = true;
      feed.scrollTo({ top: before + direction * step, behavior: "instant" });
      // Let Copilot's virtualizer mount the rows for the new scroll position.
      await new Promise((resolve) => setTimeout(resolve, 75));
      if (!isCurrent()) break;
      if (collectWindow()) await waitForUnfinishedRows();
      if (Math.abs(feed.scrollTop - before) < 1) break;
    }
  }

  if (
    collectWindow() &&
    feed.clientHeight > 0 &&
    typeof feed.scrollTo === "function"
  ) {
    await waitForUnfinishedRows();
  }
  if (!turns.size) return null;
  try {
    if (feed.clientHeight > 0 && typeof feed.scrollTo === "function") {
      await scan(-1, () => !turns.has(0));
      if (missingLater) {
        await scan(1, () => hasHiddenLaterTurns(feed));
        missingLater = hasHiddenLaterTurns(feed);
      }
    }
  } finally {
    if (scrolled && isCurrent()) {
      feed.scrollTo({
        top: startedAtBottom ? feed.scrollHeight : originalScrollTop,
        behavior: "instant",
      });
    }
  }

  if (!isCurrent())
    throw new Error("Copilot conversation changed during export");
  const ordered = [...turns.entries()].sort(([a], [b]) => a - b);
  return {
    messages: ordered.flatMap(([, messages]) => messages),
    incomplete:
      missingLater ||
      ordered.some(
        ([index, msgs], expected) => index !== expected || msgs.length < 2,
      ),
  };
}

export function isCopilotUrl(url) {
  if (!url || typeof url !== "string") return false;

  let parsed;
  try {
    parsed = new URL(url);
  } catch {
    return false;
  }

  const host = parsed.hostname.toLowerCase();
  const cleanHost = host.startsWith("www.") ? host.slice(4) : host;

  if (
    cleanHost === "copilot.microsoft.com" ||
    cleanHost === "copilot.com" ||
    cleanHost === "copilot.cloud.microsoft" ||
    cleanHost === "edgeservices.bing.com"
  ) {
    return true;
  }

  if (cleanHost === "bing.com") {
    return (
      parsed.pathname === "/chat" ||
      parsed.pathname.startsWith("/chat/") ||
      parsed.pathname === "/copilot" ||
      parsed.pathname.startsWith("/copilot/") ||
      parsed.pathname === "/copilotsearch" ||
      parsed.pathname.startsWith("/copilotsearch/")
    );
  }

  if (COPILOT_APP_HOSTS.includes(cleanHost)) {
    return COPILOT_CHAT_PATHS.some(
      (path) =>
        parsed.pathname === path || parsed.pathname.startsWith(`${path}/`),
    );
  }

  return false;
}

const COPILOT_NOISE_SELECTORS = [
  '[data-testid="message-item-reactions"]',
  '[data-testid="user-message-reactions"]',
  '[data-testid="copy-ai-message-button"]',
  '[data-testid="copy-user-message-button"]',
  '[data-testid="CopyButtonContainerTestId"]',
  '[data-testid="CopyButtonTestId"]',
  '[data-testid="FeedbackContainerTestId"]',
  '[data-testid="feedback-button-testid"]',
  '[data-testid="overflow-menu-button"]',
  '[data-testid="share-message-button"]',
  '[data-testid="message-thumbs-up-button"]',
  '[data-testid="message-thumbs-down-button"]',
  '[data-testid="message-read-aloud-button"]',
  '[data-testid="regenerate-message-button-popover"]',
  '[data-testid="chat-suggestion"]',
  '[data-testid="loading-message"]',
  ".fai-CopilotMessage__actions",
  ".fai-SuggestionList",
  ".fai-UserMessage__accessibleHeading",
  ".fai-CopilotMessage__accessibleHeading",
  '[class*="suggestedReplies"]',
  '[class*="workingCard"]',
  '[class*="WorkingCard"]',
  '[class*="disclaimerText"]',
  "cib-action-bar",
  "cib-feedback-buttons",
  "cib-message-actions",
  ".sr-only",
];

function resolveHttpHref(rawUrl, baseUrl) {
  try {
    const parsed = new URL(rawUrl, baseUrl);
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:")
      return null;
    let finalHref = parsed.href;
    if (
      (rawUrl.startsWith("http://") || rawUrl.startsWith("https://")) &&
      !rawUrl.endsWith("/") &&
      finalHref.endsWith("/")
    ) {
      finalHref = finalHref.slice(0, -1);
    }
    return finalHref;
  } catch {
    return null;
  }
}

function replaceDataUrlSpans(clone, ownerDoc, baseUrl) {
  clone.querySelectorAll("span[data-url]").forEach((span) => {
    const rawUrl = span.dataset.url;
    if (!rawUrl || rawUrl.startsWith("ca://")) return;
    const finalHref = resolveHttpHref(rawUrl, baseUrl);
    if (!finalHref) return;
    const a = ownerDoc.createElement("a");
    a.href = finalHref;
    a.textContent = span.textContent;
    span.replaceWith(a);
  });
}

function buildCitationLinks(rawJson, ownerDoc, baseUrl) {
  if (!rawJson) return [];
  try {
    const citations = JSON.parse(rawJson);
    if (!Array.isArray(citations)) return [];
    const links = [];
    for (const c of citations) {
      if (!c || typeof c.url !== "string") continue;
      const finalHref = resolveHttpHref(c.url, baseUrl);
      if (!finalHref) continue;
      const a = ownerDoc.createElement("a");
      a.href = finalHref;
      a.textContent = c.name || "source";
      links.push(a);
    }
    return links;
  } catch {
    return [];
  }
}

function replaceBebopCitations(clone, ownerDoc, baseUrl) {
  clone
    .querySelectorAll('.fai-BebopCitation, [class*="BebopCitation"]')
    .forEach((btn) => {
      const links = buildCitationLinks(
        btn.dataset.groupedCitations,
        ownerDoc,
        baseUrl,
      );
      if (links.length > 0) {
        const span = ownerDoc.createElement("span");
        links.forEach((link, idx) => {
          if (idx > 0) span.appendChild(ownerDoc.createTextNode(" "));
          span.appendChild(link);
        });
        btn.replaceWith(span);
        return;
      }

      const fallbackText = btn.textContent.trim();
      if (fallbackText) {
        const span = ownerDoc.createElement("span");
        span.textContent = fallbackText;
        btn.replaceWith(span);
      } else {
        btn.remove();
      }
    });
}

function standardizeCopilotCodeBlocks(clone) {
  clone
    .querySelectorAll('div.rounded-xl, div[class*="code-block"]')
    .forEach((block) => {
      const langEl = block.querySelector(
        'span.capitalize, [class*="language-"]',
      );
      const codeEl = block.querySelector("code, pre");
      if (!codeEl) return;
      const lang = langEl ? langEl.innerText.trim().toLowerCase() : "";
      const codeText = codeEl.innerText || codeEl.textContent;
      const newPre = document.createElement("pre");
      const newCode = document.createElement("code");
      if (lang) {
        newCode.className = `language-${lang}`;
      }
      newCode.textContent = codeText;
      newPre.appendChild(newCode);
      block.replaceWith(newPre);
    });
}

function processCopilotAiElement(element) {
  const clone = element.cloneNode(true);
  COPILOT_NOISE_SELECTORS.forEach((sel) => {
    clone.querySelectorAll(sel).forEach((el) => el.remove());
  });

  const ownerDoc = clone.ownerDocument || document;
  const baseUrl =
    (ownerDoc && ownerDoc.baseURI) ||
    (typeof window !== "undefined" && window.location?.href) ||
    "https://copilot.microsoft.com";

  replaceDataUrlSpans(clone, ownerDoc, baseUrl);
  replaceBebopCitations(clone, ownerDoc, baseUrl);
  standardizeCopilotCodeBlocks(clone);
  return clone;
}

function readCopilotTurns(nodes) {
  const results = [];
  nodes.forEach((node) => {
    const dataContent = node.dataset?.content || "";
    const dataAuthor = (node.dataset?.messageAuthorRole || "").toLowerCase();
    const className = typeof node.className === "string" ? node.className : "";
    const testId = node.dataset?.testid || "";

    const isUser =
      dataAuthor === "user" ||
      testId === "chatQuestion" ||
      testId === "chat-turn-user" ||
      testId === "user-turn" ||
      className.includes("UserMessage") ||
      dataContent === "user-message" ||
      className.includes("user-message") ||
      testId === "user-message";

    if (isUser) {
      const targetNode =
        node.querySelector(
          '[data-testid="chatOutput"], [data-testid="user-message-content"], .fai-UserMessage__message, [data-content="user-message"]',
        ) || node;
      const clone = targetNode.cloneNode(true);
      clone
        .querySelectorAll(
          ".fai-UserMessage__accessibleHeading, .sr-only, button",
        )
        .forEach((el) => el.remove());
      const text = clone.innerText || clone.textContent;
      if (text && text.trim()) {
        results.push({ role: "User", content: text.trim() });
      }
    } else {
      const targetNode =
        node.querySelector('[data-testid="markdown-reply"]') ||
        node.querySelector('[data-testid="ai-message-body"]') ||
        node.querySelector('[data-testid="copilot-message-content"]') ||
        node.querySelector(".fai-CopilotMessage__content") ||
        node.querySelector('[class*="group/ai-message-item"]') ||
        node;
      const html = processCopilotAiElement(targetNode);
      const markdown = convertToMarkdown(html);
      if (markdown && markdown.trim()) {
        results.push({ role: "Copilot", content: markdown });
      }
    }
  });
  return results;
}

function findTieredTurnElements() {
  let turnElements = Array.from(
    document.querySelectorAll(
      '[data-testid="chatQuestion"], [data-testid="copilot-message-div"], [data-content="user-message"], [data-content="ai-message"], [data-content="assistant-message"], [data-message-author-role="user"], [data-message-author-role="assistant"], [data-testid="chat-turn-user"], [data-testid="chat-turn-bot"], [data-testid="chat-turn-assistant"], [data-testid="user-turn"], [data-testid="copilot-turn"], .fai-UserMessage, .fai-CopilotMessage',
    ),
  );
  if (turnElements.length) {
    return turnElements.filter(
      (el) => !turnElements.some((other) => other !== el && other.contains(el)),
    );
  }

  turnElements = Array.from(
    document.querySelectorAll(
      '[class*="group/user-message"], [class*="group/ai-message"], [class*="group/assistant-message"]',
    ),
  );
  if (turnElements.length) return turnElements;

  return Array.from(
    document.querySelectorAll(
      '[data-testid="user-message"], [data-testid="ai-message"], [data-testid="assistant-message"]',
    ),
  );
}

function extractFromCibSerp(rootDoc = document) {
  try {
    const cibSerp = rootDoc.querySelector("cib-serp");
    const cibConversation =
      cibSerp?.shadowRoot?.querySelector("cib-conversation");
    if (!cibConversation?.shadowRoot) return [];
    const results = [];
    cibConversation.shadowRoot
      .querySelectorAll("cib-chat-turn")
      .forEach((turn) => {
        const turnRoot = turn.shadowRoot || turn;
        turnRoot.querySelectorAll("cib-message-group").forEach((group) => {
          const source = (group.getAttribute("source") || "").toLowerCase();
          const role = source === "user" ? "User" : "Copilot";
          const groupRoot = group.shadowRoot || group;
          groupRoot.querySelectorAll("cib-message").forEach((msg) => {
            const msgRoot = msg.shadowRoot || msg;
            if (role === "User") {
              const text = msgRoot.textContent?.trim();
              if (text) results.push({ role: "User", content: text });
            } else {
              const shared = msgRoot.querySelector("cib-shared") || msgRoot;
              const md = convertToMarkdown(processCopilotAiElement(shared));
              if (md && md.trim())
                results.push({ role: "Copilot", content: md.trim() });
            }
          });
        });
      });
    return results;
  } catch (err) {
    console.warn("[AI Exporter] Shadow DOM cib-serp extraction error:", err);
    return [];
  }
}

function extractFromCibLightDom() {
  const results = [];
  document.querySelectorAll("cib-chat-turn").forEach((turn) => {
    const source = (turn.getAttribute("source") || "").toLowerCase();
    const role = source === "user" ? "User" : "Copilot";
    if (role === "User") {
      const text = turn.innerText || turn.textContent;
      if (text && text.trim())
        results.push({ role: "User", content: text.trim() });
    } else {
      const markdown = convertToMarkdown(processCopilotAiElement(turn));
      if (markdown && markdown.trim())
        results.push({ role: "Copilot", content: markdown });
    }
  });
  return results;
}

function extractFromDataTurnId() {
  const results = [];
  document.querySelectorAll("[data-turn-id]").forEach((node) => {
    const roleAttr = (
      node.dataset?.turnRole ||
      node.dataset?.author ||
      ""
    ).toLowerCase();
    const role = roleAttr.includes("user") ? "User" : "Copilot";
    if (role === "User") {
      const text = node.innerText || node.textContent;
      if (text && text.trim())
        results.push({ role: "User", content: text.trim() });
    } else {
      const markdown = convertToMarkdown(processCopilotAiElement(node));
      if (markdown && markdown.trim())
        results.push({ role: "Copilot", content: markdown });
    }
  });
  return results;
}

function extractFromRoleArticles() {
  const results = [];
  document.querySelectorAll('[role="article"]').forEach((art) => {
    const headingText = (
      art.querySelector("h1, h2, h3, h4, h5, h6")?.textContent || ""
    ).toLowerCase();
    const ariaLabel = (
      art.getAttribute("aria-label") ||
      art.getAttribute("aria-labelledby") ||
      ""
    ).toLowerCase();
    const className = typeof art.className === "string" ? art.className : "";

    const isUser =
      headingText.includes("you said") ||
      ariaLabel.includes("user-message") ||
      ariaLabel.includes("you said") ||
      className.includes("UserMessage") ||
      art.matches('[data-testid="chatQuestion"], [data-testid="user-message"]');

    const isCopilot =
      headingText.includes("copilot said") ||
      ariaLabel.includes("copilot-message") ||
      ariaLabel.includes("copilot said") ||
      className.includes("CopilotMessage") ||
      art.matches(
        '[data-testid="copilot-message-div"], [data-testid="ai-message"]',
      );

    if (isUser) {
      const clone = art.cloneNode(true);
      clone
        .querySelectorAll("h1, h2, h3, h4, h5, h6, .sr-only, button")
        .forEach((el) => el.remove());
      const text = clone.innerText || clone.textContent;
      if (text && text.trim())
        results.push({ role: "User", content: text.trim() });
    } else if (isCopilot) {
      const targetNode =
        art.querySelector('[data-testid="markdown-reply"]') ||
        art.querySelector(".fai-CopilotMessage__content") ||
        art.querySelector('[data-testid="ai-message-body"]') ||
        art;
      const markdown = convertToMarkdown(processCopilotAiElement(targetNode));
      if (markdown && markdown.trim())
        results.push({ role: "Copilot", content: markdown });
    }
  });
  return results;
}

function extractFromIframes() {
  for (const iframe of document.querySelectorAll("iframe")) {
    try {
      const iframeDoc =
        iframe.contentDocument || iframe.contentWindow?.document;
      if (!iframeDoc) continue;
      const iframeCib = extractFromCibSerp(iframeDoc);
      if (iframeCib.length) return iframeCib;
      const iframeTurns = Array.from(
        iframeDoc.querySelectorAll(
          '[data-testid="chatQuestion"], [data-testid="copilot-message-div"], [data-content="user-message"], [data-content="ai-message"]',
        ),
      );
      if (iframeTurns.length) {
        const results = readCopilotTurns(iframeTurns);
        if (results.length) return results;
      }
    } catch {
      // Ignore cross-origin iframe security restrictions
    }
  }
  return [];
}

function extractDomFallbackMessages() {
  const extractors = [
    () => readCopilotTurns(findTieredTurnElements()),
    () => extractFromCibSerp(document),
    extractFromCibLightDom,
    extractFromDataTurnId,
    extractFromRoleArticles,
    extractFromIframes,
  ];
  for (const extract of extractors) {
    const messages = extract();
    if (messages.length) return messages;
  }
  return [];
}

async function scanVirtualFeed(feed, currentUrl) {
  let scan = historyScans.get(feed);
  if (scan?.url !== currentUrl) {
    const promise = collectVirtualHistory(
      feed,
      (row) =>
        readCopilotTurns(
          row.querySelectorAll(
            '[data-testid="chatQuestion"], [data-testid="copilot-message-div"]',
          ),
        ),
      currentUrl,
    ).finally(() => {
      if (historyScans.get(feed)?.promise === promise)
        historyScans.delete(feed);
    });
    scan = { url: currentUrl, promise };
    historyScans.set(feed, scan);
  }
  return scan.promise;
}

export class CopilotParser extends ChatParser {
  name = "Copilot";
  isAvailable(url) {
    return isCopilotUrl(url);
  }

  async parse({ full = false, parserMode = "auto" } = {}) {
    const currentUrl =
      typeof window === "undefined" ? "" : window.location?.href || "";
    let title = extractCopilotDocumentTitle();

    const savedChat =
      /^https:\/\/(?:www\.)?copilot\.com\/chat\/conversation\/[^/?#]+\/?(?:[?#]|$)/i.test(
        currentUrl,
      );
    if (full && savedChat && parserMode !== "prefer_dom") {
      const history = await fetchCopilotHistory(currentUrl).catch(() => null);
      if (window.location.href !== currentUrl)
        throw new Error("Copilot conversation changed during export");
      if (history) {
        return {
          title: resolveCopilotTitle(history.title || title, history.messages),
          messages: history.messages,
          url: currentUrl,
          metadata: {
            Source: "Copilot",
            Date: new Date().toLocaleString(),
            Link: currentUrl,
            Method: "API",
          },
        };
      }
    }

    let messages = [];
    let incompleteHistory = false;
    const feed =
      full && savedChat ? document.querySelector(VIRTUAL_FEED_SELECTOR) : null;
    if (feed) {
      const history = await scanVirtualFeed(feed, currentUrl);
      if (history) {
        messages = history.messages.map((msg) => ({ ...msg }));
        incompleteHistory = history.incomplete;
      } else {
        incompleteHistory = true;
      }
    }
    if (!messages.length) messages = extractDomFallbackMessages();

    title = resolveCopilotTitle(title, messages);
    const metadata = {
      Source: "Copilot",
      Date: new Date().toLocaleString(),
      Link: currentUrl,
      Method: "DOM",
    };
    if (incompleteHistory) {
      metadata.Warning =
        "Copilot did not render every turn. This export may be incomplete.";
    }

    return { title, messages, url: currentUrl, metadata };
  }
}
