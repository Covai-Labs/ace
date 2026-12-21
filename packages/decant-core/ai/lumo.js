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

const NATIVE_EXPORT_HELPER_PATH = "content/lumo_export_helper.js";
const NATIVE_EXPORT_TIMEOUT_MS = 5_000;
const MENU_WAIT_TIMEOUT_MS = 500;
const MENU_POLL_INTERVAL_MS = 50;
let lumoExportHelperInjected = false;
let activeNativeExportPromise = null;

function extractConversationId(url) {
  if (!url || typeof url !== "string") return null;
  try {
    const parsed = new URL(url);
    if (parsed.pathname.startsWith("/guest")) return null;
    const match = parsed.pathname.match(/\/c\/([^/?#]+)/);
    return match ? decodeURIComponent(match[1]) : null;
  } catch {
    return null;
  }
}

export function parseLumoExportJson(data, currentUrl = "") {
  if (!data || typeof data !== "object" || !data.mapping) return null;
  if (typeof data.mapping !== "object") return null;

  const mapping = data.mapping;
  const startId = data.current_node;
  if (!startId || !mapping[startId]) return null;

  const chain = [];
  const visited = new Set();
  let nodeId = startId;

  while (nodeId && mapping[nodeId] && !visited.has(nodeId)) {
    visited.add(nodeId);
    const node = mapping[nodeId];
    if (node.message) {
      chain.push(node.message);
    }
    nodeId = node.parent;
  }

  chain.reverse();

  const messages = [];
  let model = "";

  for (const msg of chain) {
    const roleRaw = msg?.author?.role;
    if (roleRaw !== "user" && roleRaw !== "assistant") continue;

    let text = "";
    const content = msg?.content;
    if (typeof content === "string") {
      text = content.trim();
    } else if (Array.isArray(content?.parts)) {
      text = content.parts
        .filter((part) => typeof part === "string")
        .join("\n")
        .trim();
    }
    if (!text) continue;

    if (
      roleRaw === "assistant" &&
      typeof msg?.metadata?.model_slug === "string"
    ) {
      model = msg.metadata.model_slug;
    }

    messages.push({
      role: roleRaw === "user" ? "User" : "Lumo",
      content: text,
    });
  }

  if (!messages.length) return null;

  const metadata = {
    Source: "Lumo",
    Date: new Date().toLocaleString(),
    Link: currentUrl,
    Method: "Export",
  };
  if (model) {
    metadata.Model = model;
  }

  return {
    title:
      typeof data.title === "string" && data.title.trim()
        ? data.title.trim()
        : "Lumo Conversation",
    messages,
    url: currentUrl,
    metadata,
  };
}

function waitForElement(finder, timeoutMs = MENU_WAIT_TIMEOUT_MS) {
  const existing = finder();
  if (existing) return Promise.resolve(existing);

  const deadline = Date.now() + timeoutMs;
  return new Promise((resolve) => {
    const tick = () => {
      const found = finder();
      if (found || Date.now() >= deadline) {
        resolve(found || null);
        return;
      }
      setTimeout(tick, MENU_POLL_INTERVAL_MS);
    };
    setTimeout(tick, MENU_POLL_INTERVAL_MS);
  });
}

function findExportMenuButton() {
  for (const btn of document.querySelectorAll("button.chat-menu-item")) {
    const text = (btn.textContent || "").trim();
    if (
      /^export$/i.test(text) ||
      btn.querySelector("svg.lucide-square-arrow-right-exit")
    ) {
      return btn;
    }
  }
  return null;
}

function findRowMenuTrigger(row) {
  if (!row) return null;
  return (
    row.querySelector('button[aria-haspopup="menu"]') ||
    row.querySelector('button[aria-label*="more" i]') ||
    row.querySelector('button[aria-label*="option" i]') ||
    row.querySelector("button")
  );
}

function injectLumoExportHelper() {
  if (lumoExportHelperInjected) return Promise.resolve(true);
  if (
    typeof chrome === "undefined" ||
    !chrome.runtime ||
    typeof chrome.runtime.getURL !== "function"
  ) {
    return Promise.resolve(false);
  }

  return new Promise((resolve) => {
    const script = document.createElement("script");
    script.src = chrome.runtime.getURL(NATIVE_EXPORT_HELPER_PATH);
    script.onload = () => {
      lumoExportHelperInjected = true;
      script.remove();
      resolve(true);
    };
    script.onerror = () => {
      script.remove();
      resolve(false);
    };
    (document.head || document.documentElement).appendChild(script);
  });
}

function createCaptureToken() {
  if (
    typeof crypto !== "undefined" &&
    typeof crypto.randomUUID === "function"
  ) {
    return crypto.randomUUID();
  }
  return `lumo-${Date.now()}-${Math.random().toString(36).slice(2)}`;
}

async function runNativeExport(currentUrl) {
  const conversationId = extractConversationId(currentUrl);
  if (!conversationId) return null;

  const sidebarLink = Array.from(
    document.querySelectorAll('a[href*="/c/"]'),
  ).find((a) =>
    (a.getAttribute("href") || "").includes(`/c/${conversationId}`),
  );
  const row = sidebarLink?.closest("li");
  if (!row) return null;

  const helperReady = await injectLumoExportHelper();
  if (!helperReady) return null;

  const origin = window.location.origin;
  const token = createCaptureToken();
  let menuOpened = false;

  const cleanupRow = () => {
    if (menuOpened) {
      document.dispatchEvent(
        new KeyboardEvent("keydown", { key: "Escape", bubbles: true }),
      );
    }
    row.dispatchEvent(new MouseEvent("pointerleave", { bubbles: true }));
    row.dispatchEvent(new MouseEvent("mouseleave", { bubbles: true }));
  };

  try {
    // Reveal the row's hover-only menu button
    row.dispatchEvent(new MouseEvent("pointerenter", { bubbles: true }));
    row.dispatchEvent(new MouseEvent("mouseenter", { bubbles: true }));
    row.dispatchEvent(new MouseEvent("mouseover", { bubbles: true }));

    const menuTrigger = await waitForElement(() => findRowMenuTrigger(row));
    if (!menuTrigger) return null;

    menuTrigger.click();
    menuOpened = true;

    const exportBtn = await waitForElement(findExportMenuButton);
    if (!exportBtn) return null;

    const capturePromise = new Promise((resolve) => {
      let settled = false;
      let timer = null;

      const finish = (value) => {
        if (settled) return;
        settled = true;
        if (timer) clearTimeout(timer);
        window.removeEventListener("message", onMessage);
        resolve(value);
      };

      const onMessage = (event) => {
        if (event.origin !== origin || event.source !== window) return;
        const msg = event.data;
        if (!msg || typeof msg !== "object" || msg.token !== token) return;

        if (msg.type === "AckLumoExportCapture") {
          exportBtn.click();
        } else if (msg.type === "RspLumoExportCapture") {
          finish(msg.ok ? msg.jsonText : null);
        }
      };

      window.addEventListener("message", onMessage);
      timer = setTimeout(() => {
        window.postMessage({ type: "CancelLumoExportCapture", token }, origin);
        finish(null);
      }, NATIVE_EXPORT_TIMEOUT_MS);

      window.postMessage(
        {
          type: "ReqLumoExportCapture",
          token,
          timeoutMs: NATIVE_EXPORT_TIMEOUT_MS,
        },
        origin,
      );
    });

    const jsonText = await capturePromise;
    if (!jsonText) return null;

    const parsed = JSON.parse(jsonText);
    return parseLumoExportJson(parsed, currentUrl);
  } catch {
    return null;
  } finally {
    cleanupRow();
  }
}

function tryNativeExport(currentUrl) {
  if (activeNativeExportPromise) {
    return activeNativeExportPromise.then((res) =>
      res ? cloneCollectionResult(res) : null,
    );
  }

  const promise = runNativeExport(currentUrl).finally(() => {
    if (activeNativeExportPromise === promise) {
      activeNativeExportPromise = null;
    }
  });
  activeNativeExportPromise = promise;
  return promise.then((res) => (res ? cloneCollectionResult(res) : null));
}

export class LumoParser extends ChatParser {
  name = "Lumo";
  isAvailable(url) {
    return url.includes("lumo.proton.me");
  }

  async parse() {
    const currentUrl =
      typeof window !== "undefined" && window.location
        ? window.location.href || ""
        : "";

    const nativeResult = await tryNativeExport(currentUrl);
    if (nativeResult) {
      return nativeResult;
    }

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
