import { ChatParser } from "./base.js";
import { convertToMarkdown } from "../utils/html-to-markdown.js";

const MESSAGE_CHAIN_SELECTOR = ".lumo-message-chain";
const VIRTUAL_ROW_SELECTOR = ".lumo-message-chain__virtual-row[data-index]";
const VIRTUAL_LIST_SELECTOR = ".lumo-message-chain__virtual-list";
const VIRTUAL_GAP_CLASS = "lumo-message-chain__gap";
const MESSAGE_ITEM_SELECTOR = ".lumo-chat-item[data-message-role]";
const VIRTUAL_SCAN_DEADLINE_MS = 15_000;
const VIRTUAL_SETTLE_DELAY_MS = 75;
const VIRTUAL_UNFINISHED_RETRIES = 3;
const inFlightVirtualCollections = new WeakMap();

function extractMessage(el, fallbackDoc = document) {
  const roleAttr = el.getAttribute("data-message-role");

  if (roleAttr === "user") {
    const contentEl =
      el.querySelector(".lumo-markdown") ||
      el.querySelector(".user-msg-container") ||
      el;
    const text = convertToMarkdown(contentEl).trim();
    return text ? { role: "User", content: text } : null;
  }

  if (roleAttr === "assistant") {
    const contentEl =
      el.querySelector(".progressive-markdown-content") ||
      el.querySelector(".assistant-msg-container") ||
      el;

    const ownerDoc = el.ownerDocument || fallbackDoc;
    const contentElClone = contentEl.cloneNode(true);

    // Preprocess Lumo code blocks to standard <pre><code class="language-xyz">...</code></pre>
    contentElClone
      .querySelectorAll(".lumo-syntax-highlighter, .lumo-code-block")
      .forEach((codeBlock) => {
        const codeEl = codeBlock.querySelector("code");
        if (codeEl) {
          let language = "";
          const match = (codeEl.className || "").match(/language-([^\s]+)/);
          if (match) {
            language = match[1];
          }

          const codeText = codeEl.textContent || "";
          const pre = ownerDoc.createElement("pre");
          const code = ownerDoc.createElement("code");
          if (language) {
            code.className = `language-${language}`;
          }
          code.textContent = codeText;
          pre.appendChild(code);

          const parentToReplace =
            codeBlock.closest(".message-container") || codeBlock;
          if (parentToReplace && parentToReplace.parentNode) {
            parentToReplace.parentNode.replaceChild(pre, parentToReplace);
          }
        }
      });

    // Clean up UI toolbar and avatar elements from assistant clone
    contentElClone
      .querySelectorAll(".action-toolbar, .lumo-no-copy, .lumo-avatar, button")
      .forEach((noCopy) => {
        noCopy.remove();
      });

    const markdown = convertToMarkdown(contentElClone).trim();
    return markdown ? { role: "Lumo", content: markdown } : null;
  }

  return null;
}

function getExpectedTotal(chain) {
  const raw = Number.parseInt(
    chain.getAttribute("data-rendering-total") || "",
    10,
  );
  return Number.isSafeInteger(raw) && raw > 0 ? raw : null;
}

function hasGapAtEdge(chain, edge) {
  const list = chain.querySelector(VIRTUAL_LIST_SELECTOR);
  const el =
    edge === "start" ? list?.firstElementChild : list?.lastElementChild;
  return Boolean(el?.classList?.contains(VIRTUAL_GAP_CLASS));
}

function hasAnyGap(chain) {
  return Boolean(chain.querySelector(`.${VIRTUAL_GAP_CLASS}`));
}

function isVirtualChain(chain) {
  if (!chain) return false;
  return (
    chain.getAttribute("data-rendering-mode") === "virtual" ||
    chain.classList?.contains("lumo-message-chain--virtual") ||
    chain.querySelector(VIRTUAL_ROW_SELECTOR) !== null
  );
}

async function runVirtualCollection(chain, url) {
  const collected = new Map();
  const emptyConfirmed = new Set();
  const unresolved = new Set();
  const expectedTotal = getExpectedTotal(chain);
  const originalScrollTop = chain.scrollTop;
  const maxInitialScroll = Math.max(0, chain.scrollHeight - chain.clientHeight);
  const startedAtBottom = maxInitialScroll - originalScrollTop <= 1;
  const canScroll =
    chain.clientHeight > 0 && typeof chain.scrollTo === "function";
  const deadline = Date.now() + VIRTUAL_SCAN_DEADLINE_MS;
  let scrolled = false;
  let sawGapAfter = hasGapAtEdge(chain, "end");
  const isCurrent = () =>
    chain.isConnected &&
    (typeof window !== "undefined" && window.location
      ? window.location.href || ""
      : "") === url;

  const hasIndex = (index) => collected.has(index) || emptyConfirmed.has(index);
  const coveredCount = () => collected.size + emptyConfirmed.size;

  function collectWindow(allowFinalizeEmpty = false) {
    let hasUnfinished = false;
    for (const row of chain.querySelectorAll(VIRTUAL_ROW_SELECTOR)) {
      const index = Number.parseInt(row.getAttribute("data-index") || "", 10);
      if (!Number.isSafeInteger(index) || index < 0) continue;
      if (hasIndex(index)) continue;

      const item = row.querySelector(MESSAGE_ITEM_SELECTOR);
      if (!item) {
        unresolved.add(index);
        hasUnfinished = true;
        continue;
      }

      const message = extractMessage(item, chain.ownerDocument || document);
      if (message) {
        collected.set(index, message);
        unresolved.delete(index);
      } else if (allowFinalizeEmpty) {
        const roleAttr = item.getAttribute("data-message-role");
        const isKnownRole = roleAttr === "user" || roleAttr === "assistant";
        if (isKnownRole) {
          // Keep slow-hydrating known-role items flagged as unresolved rather
          // than silently omitting a message that may finish rendering later.
          unresolved.add(index);
        } else {
          emptyConfirmed.add(index);
          unresolved.delete(index);
        }
      } else {
        unresolved.add(index);
        hasUnfinished = true;
      }
    }
    return hasUnfinished;
  }

  async function waitForUnfinishedRows() {
    for (
      let attempt = 0;
      attempt < VIRTUAL_UNFINISHED_RETRIES && Date.now() < deadline;
      attempt++
    ) {
      await new Promise((resolve) =>
        setTimeout(resolve, VIRTUAL_SETTLE_DELAY_MS),
      );
      if (!isCurrent() || !collectWindow(false)) return;
    }
    if (isCurrent()) {
      collectWindow(true);
    }
  }

  function hasAllExpectedRows() {
    if (unresolved.size > 0) return false;
    if (expectedTotal !== null) {
      return (
        coveredCount() >= expectedTotal &&
        hasIndex(0) &&
        hasIndex(expectedTotal - 1)
      );
    }
    return (
      hasIndex(0) &&
      !hasGapAtEdge(chain, "start") &&
      !hasGapAtEdge(chain, "end")
    );
  }

  async function scan(direction, needsMore) {
    while (isCurrent() && needsMore() && Date.now() < deadline) {
      const before = chain.scrollTop;
      const maxScroll = Math.max(0, chain.scrollHeight - chain.clientHeight);
      const step = Math.max(1, Math.floor(chain.clientHeight * 0.75));
      const target = Math.max(
        0,
        Math.min(maxScroll, before + direction * step),
      );

      scrolled = true;
      chain.scrollTo({ top: target, behavior: "instant" });
      await new Promise((resolve) =>
        setTimeout(resolve, VIRTUAL_SETTLE_DELAY_MS),
      );
      if (!isCurrent()) break;
      if (collectWindow(false)) await waitForUnfinishedRows();
      if (Math.abs(chain.scrollTop - before) < 1) break;
    }
  }

  if (collectWindow(false) && canScroll) {
    await waitForUnfinishedRows();
  }

  try {
    if (canScroll && !hasAllExpectedRows()) {
      await scan(-1, () => !hasIndex(0));
      sawGapAfter = sawGapAfter || hasGapAtEdge(chain, "end");
      if (
        sawGapAfter ||
        (expectedTotal !== null && coveredCount() < expectedTotal)
      ) {
        await scan(
          1,
          () =>
            hasGapAtEdge(chain, "end") ||
            (expectedTotal !== null && coveredCount() < expectedTotal),
        );
        sawGapAfter = hasGapAtEdge(chain, "end");
      }
    }
  } finally {
    if (scrolled && isCurrent()) {
      chain.scrollTo({
        top: startedAtBottom ? chain.scrollHeight : originalScrollTop,
        behavior: "instant",
      });
    }
  }

  if (!isCurrent()) {
    throw new Error("Lumo conversation changed during export");
  }

  const ordered = [...collected.entries()].sort(([a], [b]) => a - b);
  const messages = ordered.map(([, msg]) => msg);
  const coveredIndices = [
    ...new Set([...collected.keys(), ...emptyConfirmed.values()]),
  ].sort((a, b) => a - b);
  const hasIndexGap = coveredIndices.some((index, pos) => index !== pos);
  const incomplete =
    unresolved.size > 0 ||
    (expectedTotal !== null
      ? coveredIndices.length < expectedTotal || hasIndexGap
      : coveredIndices.length === 0 ||
        !hasIndex(0) ||
        hasIndexGap ||
        sawGapAfter ||
        (!canScroll && hasAnyGap(chain)));

  return { messages, incomplete, expectedTotal };
}

function cloneCollectionResult(result) {
  return {
    ...result,
    messages: result.messages.map((msg) => ({ ...msg })),
  };
}

function collectVirtualMessages(chain, url) {
  const existing = inFlightVirtualCollections.get(chain);
  if (existing && existing.url === url) {
    return existing.promise.then(cloneCollectionResult);
  }

  const promise = runVirtualCollection(chain, url).finally(() => {
    if (inFlightVirtualCollections.get(chain)?.promise === promise) {
      inFlightVirtualCollections.delete(chain);
    }
  });
  inFlightVirtualCollections.set(chain, { url, promise });
  return promise.then(cloneCollectionResult);
}

export class LumoParser extends ChatParser {
  name = "Lumo";
  isAvailable(url) {
    return url.includes("lumo.proton.me");
  }

  async parse() {
    // Extract Title
    let title = "";
    const titleBtn = document.querySelector(
      ".conversation-header-title-view button",
    );
    if (titleBtn && titleBtn.textContent) {
      title = titleBtn.textContent.trim();
    } else if (document.title) {
      title = document.title.replace(/\s*-\s*Lumo.*$/i, "").trim();
    }
    title = title || "Lumo Conversation";

    const currentUrl =
      typeof window !== "undefined" && window.location
        ? window.location.href || ""
        : "";

    let messages = [];
    let incomplete = false;
    let expectedTotal = null;

    const chain = document.querySelector(MESSAGE_CHAIN_SELECTOR);
    if (isVirtualChain(chain)) {
      const result = await collectVirtualMessages(chain, currentUrl);
      messages = result.messages;
      incomplete = result.incomplete;
      expectedTotal = result.expectedTotal;
    } else {
      const messageElements = document.querySelectorAll(MESSAGE_ITEM_SELECTOR);
      for (const el of messageElements) {
        const msg = extractMessage(el);
        if (msg) messages.push(msg);
      }
    }

    const metadata = {
      Source: "Lumo",
      Date: new Date().toLocaleString(),
      Link: currentUrl,
      Method: "DOM",
    };
    if (incomplete) {
      metadata.Warning =
        expectedTotal !== null
          ? `Lumo only rendered ${messages.length} of ${expectedTotal} turns. This export may be incomplete.`
          : "Lumo did not render every turn. This export may be incomplete.";
    }

    return { title, messages, url: currentUrl, metadata };
  }
}
