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

function formatCopilotReply(message) {
  const links = new Map();
  for (const ref of Object.values(message.references ?? {})) {
    if (!URL.canParse(ref?.targetLink)) continue;
    const url = new URL(ref.targetLink);
    if (url.protocol !== "https:" && url.protocol !== "http:") continue;
    const href = url.href.replaceAll("(", "%28").replaceAll(")", "%29");
    links.set(ref.citationRefId, `[${url.hostname}](${href})`);
  }
  return message.text.replace(/\uE200cite\uE202([^\uE201]+)\uE201/g, (_, ids) =>
    ids
      .split("\uE202")
      .map((id) => links.get(id) ?? "[source unavailable]")
      .join(" "),
  );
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

  // Pages arrive newest first, each in chronological order. Turns can span pages.
  const messages = [];
  const seen = new Set();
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
      }
      messages.push({
        role: user ? "User" : "Copilot",
        content: user ? message.text : formatCopilotReply(message),
      });
    }
  }
  const mounted = document.querySelectorAll(CONVERSATION_TURN_SELECTOR);
  if (
    !prompts ||
    [...mounted].some((row) => Number(row.dataset.messageIndex) >= prompts)
  )
    return null;
  if (
    messages.at(-1).role === "User" &&
    mounted[mounted.length - 1]?.querySelector('[data-testid="markdown-reply"]')
  )
    return null;
  return { title: first.chatName?.trim(), messages };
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
    for (const item of feed.querySelectorAll(VIRTUAL_TURN_SELECTOR)) {
      const row = item.querySelector(CONVERSATION_TURN_SELECTOR);
      if (!row) continue;
      const index = Number(row.getAttribute("data-message-index"));
      if (!Number.isSafeInteger(index) || index < 0) continue;
      const previous = turns.get(index);
      // A reply can finish rendering after its prompt comes into view.
      if (!previous || previous.length < 2) {
        const messages = readTurns(row);
        if (messages.length >= (previous?.length ?? 0))
          turns.set(index, messages);
      }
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
      collectWindow();
      if (Math.abs(feed.scrollTop - before) < 1) break;
    }
  }

  collectWindow();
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
      missingLater || ordered.some(([index], expected) => index !== expected),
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

export class CopilotParser extends ChatParser {
  name = "Copilot";
  isAvailable(url) {
    return isCopilotUrl(url);
  }

  async parse({ full = false, parserMode = "auto" } = {}) {
    const currentUrl =
      typeof window === "undefined" ? "" : window.location?.href || "";
    let title = "Copilot Conversation";
    if (document.title) {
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
        title = cleanTitle;
      }
    }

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
          title: history.title || title,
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

    // Helper to process code blocks and links before HTML-to-markdown conversion
    const processAiElement = (element) => {
      const clone = element.cloneNode(true);

      // Remove UI noise elements
      const noiseSelectors = [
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
      noiseSelectors.forEach((sel) => {
        clone.querySelectorAll(sel).forEach((el) => el.remove());
      });

      const ownerDoc = clone.ownerDocument || document;
      const baseUrl =
        (ownerDoc && ownerDoc.baseURI) ||
        (typeof window !== "undefined" && window.location?.href) ||
        "https://copilot.microsoft.com";

      // Transform data-url span buttons into standard anchor tags
      clone.querySelectorAll("span[data-url]").forEach((span) => {
        const rawUrl = span.getAttribute("data-url");
        if (rawUrl && !rawUrl.startsWith("ca://")) {
          try {
            const parsed = new URL(rawUrl, baseUrl);
            if (parsed.protocol === "http:" || parsed.protocol === "https:") {
              let finalHref = parsed.href;
              if (
                (rawUrl.startsWith("http://") ||
                  rawUrl.startsWith("https://")) &&
                !rawUrl.endsWith("/") &&
                finalHref.endsWith("/")
              ) {
                finalHref = finalHref.slice(0, -1);
              }
              const a = ownerDoc.createElement("a");
              a.href = finalHref;
              a.textContent = span.textContent;
              span.replaceWith(a);
            }
          } catch {
            // Ignore malformed URL
          }
        }
      });

      // Transform Bebop / Fluent citation buttons into standard anchor links
      clone
        .querySelectorAll('.fai-BebopCitation, [class*="BebopCitation"]')
        .forEach((btn) => {
          const rawJson = btn.getAttribute("data-grouped-citations");
          if (rawJson) {
            try {
              const citations = JSON.parse(rawJson);
              if (Array.isArray(citations) && citations.length > 0) {
                const links = [];
                for (const c of citations) {
                  if (c && typeof c.url === "string") {
                    try {
                      const parsed = new URL(c.url, baseUrl);
                      if (
                        parsed.protocol === "http:" ||
                        parsed.protocol === "https:"
                      ) {
                        let finalHref = parsed.href;
                        if (
                          (c.url.startsWith("http://") ||
                            c.url.startsWith("https://")) &&
                          !c.url.endsWith("/") &&
                          finalHref.endsWith("/")
                        ) {
                          finalHref = finalHref.slice(0, -1);
                        }
                        const a = ownerDoc.createElement("a");
                        a.href = finalHref;
                        a.textContent = c.name || "source";
                        links.push(a);
                      }
                    } catch {
                      // Skip invalid citation URL
                    }
                  }
                }
                if (links.length > 0) {
                  const span = ownerDoc.createElement("span");
                  links.forEach((link, idx) => {
                    if (idx > 0) span.appendChild(ownerDoc.createTextNode(" "));
                    span.appendChild(link);
                  });
                  btn.replaceWith(span);
                  return;
                }
              }
            } catch {
              // Ignore malformed citation JSON
            }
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

      // Standardize code blocks with language labels
      clone
        .querySelectorAll('div.rounded-xl, div[class*="code-block"]')
        .forEach((block) => {
          const langEl = block.querySelector(
            'span.capitalize, [class*="language-"]',
          );
          const codeEl = block.querySelector("code, pre");
          if (codeEl) {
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
          }
        });

      return clone;
    };

    // Multi-tier DOM extraction strategy

    // Tier 1: Modern M365 Copilot / Bebop layout & data-content markers
    let turnElements = Array.from(
      document.querySelectorAll(
        '[data-testid="chatQuestion"], [data-testid="copilot-message-div"], [data-content="user-message"], [data-content="ai-message"], [data-content="assistant-message"], [data-message-author-role="user"], [data-message-author-role="assistant"], [data-testid="chat-turn-user"], [data-testid="chat-turn-bot"], [data-testid="chat-turn-assistant"], [data-testid="user-turn"], [data-testid="copilot-turn"], .fai-UserMessage, .fai-CopilotMessage',
      ),
    );

    // Filter out nested matches
    if (turnElements.length) {
      turnElements = turnElements.filter(
        (el) =>
          !turnElements.some((other) => other !== el && other.contains(el)),
      );
    }

    // Tier 2: Tailwind group classes if direct markers are absent
    if (!turnElements.length) {
      turnElements = Array.from(
        document.querySelectorAll(
          '[class*="group/user-message"], [class*="group/ai-message"], [class*="group/assistant-message"]',
        ),
      );
    }

    // Tier 3: testid attributes
    if (!turnElements.length) {
      turnElements = Array.from(
        document.querySelectorAll(
          '[data-testid="user-message"], [data-testid="ai-message"], [data-testid="assistant-message"]',
        ),
      );
    }

    const readTurns = (nodes) => {
      const results = [];
      nodes.forEach((node) => {
        const dataContent = node.getAttribute("data-content") || "";
        const dataAuthor = (
          node.getAttribute("data-message-author-role") || ""
        ).toLowerCase();
        const className =
          typeof node.className === "string" ? node.className : "";
        const testId = node.getAttribute("data-testid") || "";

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
          const html = processAiElement(targetNode);
          const markdown = convertToMarkdown(html);
          if (markdown && markdown.trim()) {
            results.push({ role: "Copilot", content: markdown });
          }
        }
      });
      return results;
    };

    const feed =
      full && savedChat ? document.querySelector(VIRTUAL_FEED_SELECTOR) : null;
    if (feed) {
      let scan = historyScans.get(feed);
      if (scan?.url !== currentUrl) {
        const promise = collectVirtualHistory(
          feed,
          (row) =>
            readTurns(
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
      const history = await scan.promise;
      if (history) {
        messages = history.messages;
        incompleteHistory = history.incomplete;
      }
    }
    if (!messages.length) messages = readTurns(turnElements);

    // Helper to extract messages from Shadow DOM cib-serp components (Classic Bing Chat / Copilot)
    const extractFromCibSerp = (rootDoc = document) => {
      try {
        const cibSerp = rootDoc.querySelector("cib-serp");
        if (!cibSerp || !cibSerp.shadowRoot) return [];
        const cibConversation =
          cibSerp.shadowRoot.querySelector("cib-conversation");
        if (!cibConversation || !cibConversation.shadowRoot) return [];
        const cibTurns =
          cibConversation.shadowRoot.querySelectorAll("cib-chat-turn");
        const results = [];

        cibTurns.forEach((turn) => {
          const turnRoot = turn.shadowRoot || turn;
          const msgGroups = turnRoot.querySelectorAll("cib-message-group");
          msgGroups.forEach((group) => {
            const source = (group.getAttribute("source") || "").toLowerCase();
            const role = source === "user" ? "User" : "Copilot";
            const groupRoot = group.shadowRoot || group;
            const cibMessages = groupRoot.querySelectorAll("cib-message");

            cibMessages.forEach((msg) => {
              const msgRoot = msg.shadowRoot || msg;
              if (role === "User") {
                const text = msgRoot.textContent?.trim();
                if (text) results.push({ role: "User", content: text });
              } else {
                const shared = msgRoot.querySelector("cib-shared") || msgRoot;
                const html = processAiElement(shared);
                const md = convertToMarkdown(html);
                if (md && md.trim())
                  results.push({ role: "Copilot", content: md.trim() });
              }
            });
          });
        });
        return results;
      } catch (err) {
        console.warn(
          "[AI Exporter] Shadow DOM cib-serp extraction error:",
          err,
        );
        return [];
      }
    };

    // Tier 4: Shadow DOM cib-serp components
    if (!messages.length) {
      const cibMessages = extractFromCibSerp(document);
      if (cibMessages.length) {
        messages.push(...cibMessages);
      }
    }

    // Tier 5: Web components in light DOM (cib-chat-turn / cib-message-group)
    if (!messages.length) {
      const cibTurns = document.querySelectorAll("cib-chat-turn");
      if (cibTurns.length) {
        cibTurns.forEach((turn) => {
          const source = (turn.getAttribute("source") || "").toLowerCase();
          const role = source === "user" ? "User" : "Copilot";
          if (role === "User") {
            const text = turn.innerText || turn.textContent;
            if (text && text.trim()) {
              messages.push({ role: "User", content: text.trim() });
            }
          } else {
            const html = processAiElement(turn);
            const markdown = convertToMarkdown(html);
            if (markdown && markdown.trim()) {
              messages.push({ role: "Copilot", content: markdown });
            }
          }
        });
      }
    }

    // Tier 6: React [data-turn-id] layout
    if (!messages.length) {
      const turnNodes = document.querySelectorAll("[data-turn-id]");
      turnNodes.forEach((node) => {
        const roleAttr = (
          node.getAttribute("data-turn-role") ||
          node.getAttribute("data-author") ||
          ""
        ).toLowerCase();
        const role = roleAttr.includes("user") ? "User" : "Copilot";

        if (role === "User") {
          const text = node.innerText || node.textContent;
          if (text && text.trim()) {
            messages.push({ role: "User", content: text.trim() });
          }
        } else {
          const html = processAiElement(node);
          const markdown = convertToMarkdown(html);
          if (markdown && markdown.trim()) {
            messages.push({ role: "Copilot", content: markdown });
          }
        }
      });
    }

    // Tier 7: Universal role="article" scanner for Copilot
    if (!messages.length) {
      const articles = Array.from(
        document.querySelectorAll('[role="article"]'),
      );
      articles.forEach((art) => {
        const headingText = (
          art.querySelector("h1, h2, h3, h4, h5, h6")?.textContent || ""
        ).toLowerCase();
        const ariaLabel = (
          art.getAttribute("aria-label") ||
          art.getAttribute("aria-labelledby") ||
          ""
        ).toLowerCase();
        const className =
          typeof art.className === "string" ? art.className : "";

        const isUser =
          headingText.includes("you said") ||
          ariaLabel.includes("user-message") ||
          ariaLabel.includes("you said") ||
          className.includes("UserMessage") ||
          art.matches(
            '[data-testid="chatQuestion"], [data-testid="user-message"]',
          );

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
          if (text && text.trim()) {
            messages.push({ role: "User", content: text.trim() });
          }
        } else if (isCopilot) {
          const targetNode =
            art.querySelector('[data-testid="markdown-reply"]') ||
            art.querySelector(".fai-CopilotMessage__content") ||
            art.querySelector('[data-testid="ai-message-body"]') ||
            art;
          const html = processAiElement(targetNode);
          const markdown = convertToMarkdown(html);
          if (markdown && markdown.trim()) {
            messages.push({ role: "Copilot", content: markdown });
          }
        }
      });
    }

    // Tier 8: Check embedded iframe documents (e.g. Edge Sidebar panel iframe)
    if (!messages.length) {
      const iframes = Array.from(document.querySelectorAll("iframe"));
      for (const iframe of iframes) {
        try {
          const iframeDoc =
            iframe.contentDocument || iframe.contentWindow?.document;
          if (iframeDoc) {
            const iframeCib = extractFromCibSerp(iframeDoc);
            if (iframeCib.length) {
              messages.push(...iframeCib);
              break;
            }
            const iframeTurns = Array.from(
              iframeDoc.querySelectorAll(
                '[data-testid="chatQuestion"], [data-testid="copilot-message-div"], [data-content="user-message"], [data-content="ai-message"]',
              ),
            );
            if (iframeTurns.length) {
              iframeTurns.forEach((node) => {
                const dataContent = node.getAttribute("data-content") || "";
                const testId = node.getAttribute("data-testid") || "";
                const isUser =
                  testId === "chatQuestion" ||
                  dataContent === "user-message" ||
                  testId === "user-message";
                if (isUser) {
                  const targetNode =
                    node.querySelector(
                      '[data-testid="chatOutput"], .fai-UserMessage__message, [data-content="user-message"]',
                    ) || node;
                  const text = targetNode.innerText || targetNode.textContent;
                  if (text && text.trim())
                    messages.push({ role: "User", content: text.trim() });
                } else {
                  const targetNode =
                    node.querySelector('[data-testid="markdown-reply"]') ||
                    node.querySelector('[data-testid="ai-message-body"]') ||
                    node;
                  const html = processAiElement(targetNode);
                  const markdown = convertToMarkdown(html);
                  if (markdown && markdown.trim()) {
                    messages.push({ role: "Copilot", content: markdown });
                  }
                }
              });
              if (messages.length) break;
            }
          }
        } catch {
          // Ignore cross-origin iframe security restrictions
        }
      }
    }

    // Fallback title generation if default title is generic
    if (
      title === "Copilot Conversation" &&
      messages.length > 0 &&
      messages[0].role === "User"
    ) {
      const firstPrompt = messages[0].content.split("\n")[0].trim();
      if (firstPrompt) {
        title =
          firstPrompt.length > 40
            ? `${firstPrompt.slice(0, 40)}...`
            : firstPrompt;
      }
    }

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
