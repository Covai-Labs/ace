import { ChatParser } from "./base.js";
import { convertToMarkdown } from "../utils/html-to-markdown.js";

function cleanAriaLabel(label) {
  if (!label) return "";
  return label
    .replace(/\s*\.\s*Opens in new tab\.?\s*$/i, "")
    .replace(/\s*\.\s*Related results\s*$/i, "")
    .replace(/\s*,\s*Video,\s*watch on YouTube\s*$/i, "")
    .trim();
}

export function extractSourcesFromRhs(turnEl) {
  if (!turnEl || typeof turnEl.querySelector !== "function") return [];
  const rhs = turnEl.querySelector('[data-container-id="rhs-col"]');
  if (!rhs) return [];

  const cards = rhs.querySelectorAll(".cRH23c, [data-src-id]");
  const sources = [];
  const seenUrls = new Set();

  for (const card of cards) {
    const link = card.querySelector("a[href]");
    if (!link) continue;
    let url = link.getAttribute("href") || "";
    if (url.startsWith("/goto?") || url.startsWith("/url?")) {
      try {
        const parsed = new URL(url, "https://www.google.com");
        url =
          parsed.searchParams.get("url") || parsed.searchParams.get("q") || url;
      } catch {
        // Keep original url
      }
    }
    if (!url || seenUrls.has(url)) continue;
    seenUrls.add(url);

    let title = cleanAriaLabel(link.getAttribute("aria-label"));
    if (!title) {
      title = card.textContent.trim().split("\n")[0].trim() || url;
    }
    sources.push({ title, url });
  }
  return sources;
}

export function sanitizeResponseContainer(container) {
  if (!container) return container;
  const clone =
    typeof container.cloneNode === "function"
      ? container.cloneNode(true)
      : container;

  // 1. Remove script, style, noscript, and screen-reader-only highlight boundary elements
  // (.iMqumd, [data-skip-highlighting], .sr-only, .visually-hidden) to prevent leakage
  const unwanted = clone.querySelectorAll
    ? clone.querySelectorAll(
        "script, style, noscript, .iMqumd, [data-skip-highlighting], .sr-only, .visually-hidden",
      )
    : [];
  unwanted.forEach((el) => el.remove());

  // 1b. Unwrap <mark> highlight containers while preserving their inner formatting/nodes
  const marks = clone.querySelectorAll ? clone.querySelectorAll("mark") : [];
  marks.forEach((el) => {
    if (el.parentNode) {
      el.replaceWith(...el.childNodes);
    }
  });

  // 2. Remove base64 inline images to prevent megabyte-scale text walls in markdown exports,
  // while preserving math LaTeX equation images marked with data-xpm-latex
  const images = clone.querySelectorAll ? clone.querySelectorAll("img") : [];
  images.forEach((img) => {
    const src = img.getAttribute("src") || "";
    if (src.startsWith("data:image/") && !img.hasAttribute("data-xpm-latex")) {
      img.remove();
    }
  });

  // 3. Process citation chips (.NMq1me) so anchors retain valid link text instead of being purged
  const citationChips = clone.querySelectorAll
    ? clone.querySelectorAll("span.NMq1me")
    : [];
  citationChips.forEach((chip) => {
    const a = chip.querySelector("a[href]");
    const btn = chip.querySelector("button");
    if (a && !a.textContent.trim()) {
      let label =
        a.getAttribute("aria-label") || btn?.getAttribute("aria-label") || "";
      label = cleanAriaLabel(label)
        .replace(/\s*–.*$/, "")
        .trim();
      if (!label && chip.textContent.trim()) {
        label = chip.textContent.trim();
      }
      if (label) {
        a.textContent = label;
      }
    }
    if (btn) {
      btn.remove();
    }
  });

  // 3b. Preserve inline Knowledge Graph entity highlights wrapped in span[role="button"]
  // inside formatted text (e.g. <strong><span><u>...<span data-sfc-cp role="button">...</span></u></span></strong>)
  // so html-to-markdown does not strip them as UI action buttons.
  const entityButtons = clone.querySelectorAll
    ? clone.querySelectorAll(
        'u [data-sfc-cp][role="button"], strong [data-sfc-cp][role="button"], em [data-sfc-cp][role="button"], b [data-sfc-cp][role="button"], i [data-sfc-cp][role="button"], span.jAOkJc[role="button"]',
      )
    : [];
  entityButtons.forEach((el) => {
    if (el.textContent && el.textContent.trim()) {
      el.removeAttribute("role");
    }
  });

  // 4. Unwrap Google tracking redirects (/goto?url=..., /url?q=...) to direct URLs
  const links = clone.querySelectorAll ? clone.querySelectorAll("a[href]") : [];
  links.forEach((a) => {
    const href = a.getAttribute("href") || "";
    if (
      href.startsWith("/goto?") ||
      href.startsWith("/url?") ||
      href.includes("google.com/url?") ||
      href.includes("google.com/goto?")
    ) {
      try {
        const parsed = new URL(href, "https://www.google.com");
        const target =
          parsed.searchParams.get("url") || parsed.searchParams.get("q");
        if (
          target &&
          (target.startsWith("http://") || target.startsWith("https://"))
        ) {
          a.setAttribute("href", target);
        }
      } catch {
        // Keep original href if URL parsing fails
      }
    }

    // 5. If link text is empty and contains no image/svg, check aria-label before treating as an empty link shell
    if (!a.textContent.trim() && !a.querySelector("img, svg")) {
      const aria = a.getAttribute("aria-label");
      if (aria) {
        const label = cleanAriaLabel(aria)
          .replace(/\s*–.*$/, "")
          .trim();
        if (label) {
          a.textContent = label;
        }
      }
    }

    // 6. Remove empty link shells left behind by stripped images/tracking icons
    if (!a.textContent.trim() && !a.querySelector("img, svg")) {
      a.remove();
    }
  });

  return clone;
}

export function cleanMarkdownSpacing(markdown) {
  if (!markdown) return "";
  return markdown
    .replace(
      /(?:google|sn)\.\\?_setImageSrc\s*\(\s*['"][^'"]*['"]\s*,\s*['"][^'"]*['"]\s*\);?/gi,
      "",
    )
    .replace(
      /data:image(?:\\)?\/[a-zA-Z0-9+.-]+;base64,[A-Za-z0-9+/=\\]+/gi,
      "",
    )
    .replace(/[ \t]+$/gm, "")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

function getInitialQueryFallback() {
  let userQuery = "";
  if (typeof document === "undefined") return "";

  const uqEl = document.querySelector("[data-uq]");
  if (uqEl) {
    userQuery = uqEl.getAttribute("data-uq") || "";
  }
  if (!userQuery) {
    const qEl = document.querySelector("[data-q]");
    if (qEl) {
      userQuery = qEl.getAttribute("data-q") || "";
    }
  }
  if (!userQuery && typeof window !== "undefined" && window.location) {
    try {
      const url = new URL(window.location.href);
      userQuery = url.searchParams.get("q") || "";
    } catch {
      // Ignore invalid URLs
    }
  }
  if (!userQuery) {
    const textarea =
      document.querySelector("textarea.gLFyf") ||
      document.querySelector("textarea.ITIRGe") ||
      document.querySelector('input[name="q"]');
    if (textarea) {
      userQuery = textarea.value || textarea.textContent || "";
    }
  }
  if (!userQuery && typeof document !== "undefined" && document.title) {
    const titleMatch = document.title.match(/^(.*?)\s*-\s*Google\s*Search$/i);
    if (titleMatch && titleMatch[1]) {
      userQuery = titleMatch[1];
    }
  }
  return userQuery.trim();
}

function extractQueryText(el) {
  if (!el) return "";
  // Clone the element to avoid mutating the live DOM
  const clone = typeof el.cloneNode === "function" ? el.cloneNode(true) : el;
  const prefixEl = clone.querySelector?.(".iMqumd");
  if (prefixEl) {
    prefixEl.remove();
  }
  let text = clone.textContent || "";
  // Fallback regex cleanup if needed
  text = text.replace(/^\s*You\s+said:\s*/i, "").trim();
  return text;
}

function extractResponseMarkdown(resEl, turnEl) {
  if (!resEl) return "";
  const cleanContainer = sanitizeResponseContainer(resEl);
  let text = cleanMarkdownSpacing(convertToMarkdown(cleanContainer));

  // Append Sources list if rhs-col sources exist for this turn
  const sources = turnEl ? extractSourcesFromRhs(turnEl) : [];
  if (sources.length > 0) {
    const sourcesMd =
      "\n\n**Sources:**\n" +
      sources.map((s) => `- [${s.title}](${s.url})`).join("\n");
    text += sourcesMd;
  }

  return text;
}

function getConversationTitle() {
  if (typeof document === "undefined") return "Google Search AI Overview";
  const activeThread = document.querySelector(
    'button[data-thread-id][aria-current="true"], [data-thread-id][aria-current="true"]',
  );
  const titleAttr = (activeThread?.getAttribute?.("title") || "").trim();
  const sidebarTitle = titleAttr || (activeThread?.textContent || "").trim();
  if (sidebarTitle) return sidebarTitle;
  return document.title || "Google Search AI Overview";
}

export class GoogleSearchAIParser extends ChatParser {
  name = "Google Search AI";
  isAvailable(url) {
    return /google\.[a-z.]+\/search/.test(url);
  }

  async parse() {
    const title = getConversationTitle();
    const messages = [];
    const initialQuery = getInitialQueryFallback();

    // 1. Walk user queries (.sUKAcb) and assistant turns ([data-scope-id="turn"])
    // in DOM document order so consecutive assistant replies, regenerations, or
    // unpaired prompts never shift or drop later turns.
    const nodes = Array.from(
      document.querySelectorAll('.sUKAcb, [data-scope-id="turn"]'),
    );
    const hasTurns = nodes.some(
      (el) => el.getAttribute?.("data-scope-id") === "turn",
    );

    if (hasTurns) {
      let sawUserQuery = false;
      for (const el of nodes) {
        const isTurn = el.getAttribute?.("data-scope-id") === "turn";

        if (!isTurn) {
          // If nested inside a turn container, handle it when visiting the turn
          // (or before the turn's response) to avoid duplicate entries.
          if (el.closest?.('[data-scope-id="turn"]')) {
            continue;
          }
          const queryText = extractQueryText(el);
          if (queryText) {
            messages.push({ role: "User", content: queryText });
            sawUserQuery = true;
          }
          continue;
        }

        // If this turn contains nested .sUKAcb query elements, emit them first
        const nestedQueries = el.querySelectorAll?.(".sUKAcb") || [];
        nestedQueries.forEach((qEl) => {
          const queryText = extractQueryText(qEl);
          if (queryText) {
            messages.push({ role: "User", content: queryText });
            sawUserQuery = true;
          }
        });

        // If the very first turn has no preceding or nested .sUKAcb query in
        // the DOM, recover the initial prompt before checking response text so
        // an empty first response cannot displace it onto a later turn.
        if (!sawUserQuery && initialQuery) {
          messages.push({ role: "User", content: initialQuery });
          sawUserQuery = true;
        }

        const resEl =
          el.querySelector?.('[data-container-id="main-col"]') ||
          el.querySelector?.(
            '[data-container-id="model-response-placeholder"]',
          );
        if (!resEl) continue;

        const text = extractResponseMarkdown(resEl, el);
        if (text) {
          messages.push({ role: "Model", content: text });
        }
      }
    } else {
      // Fallback for pages without data-scope-id="turn"
      let sawUserQuery = false;
      nodes.forEach((el) => {
        const queryText = extractQueryText(el);
        if (queryText) {
          messages.push({ role: "User", content: queryText });
          sawUserQuery = true;
        }
      });
      if (!sawUserQuery && initialQuery) {
        messages.push({ role: "User", content: initialQuery });
      }

      const resEl =
        document.querySelector('[data-container-id="main-col"]') ||
        document.querySelector(
          '[data-container-id="model-response-placeholder"]',
        );
      if (resEl) {
        const text = extractResponseMarkdown(resEl, null);
        if (text) {
          messages.push({ role: "Model", content: text });
        }
      }
    }

    const currentUrl =
      typeof window !== "undefined" && window.location
        ? window.location.href || ""
        : "";
    const metadata = {
      Source: "Google Search AI",
      Date: new Date().toLocaleString(),
      Link: currentUrl,
      Method: "DOM",
    };

    return { title, messages, url: currentUrl, metadata };
  }
}
