import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { parseHTML } from "linkedom";
import { CopilotParser } from "../ai/copilot.js";
import { detectPlatform, isAiChatUrl } from "../detection/detect-platform.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));

function setupDom(fixtureFile, url = "https://m365.cloud.microsoft/chat") {
  const html = fs.readFileSync(
    path.join(__dirname, "fixtures", fixtureFile),
    "utf-8",
  );
  const dom = parseHTML(html);
  globalThis.document = dom.document;
  globalThis.window = dom.window;
  globalThis.window.location = { href: url };
  return dom;
}

test("CopilotParser isAvailable matches standard and M365 cloud.microsoft URLs", () => {
  const parser = new CopilotParser();

  const validUrls = [
    "https://copilot.microsoft.com/",
    "https://copilot.com/",
    "https://copilot.cloud.microsoft/",
    "https://m365.cloud.microsoft/chat",
    "https://m365.microsoft.com/chat",
    "https://onenote.cloud.microsoft/chat",
    "https://word.cloud.microsoft/chat",
    "https://excel.cloud.microsoft/chat",
    "https://powerpoint.cloud.microsoft/chat",
    "https://outlook.cloud.microsoft/chat",
    "https://teams.cloud.microsoft/chat",
    "https://loop.cloud.microsoft/chat",
    "https://www.bing.com/chat",
    "https://www.bing.com/chat/",
    "https://www.bing.com/chat/conversation/123",
    "https://www.bing.com/copilot",
    "https://www.bing.com/copilot/",
    "https://www.bing.com/copilotsearch",
    "https://www.bing.com/copilotsearch/",
    "https://edgeservices.bing.com/",
  ];

  for (const url of validUrls) {
    assert.equal(
      parser.isAvailable(url),
      true,
      `Expected isAvailable to be true for ${url}`,
    );
    assert.equal(
      isAiChatUrl(url),
      true,
      `Expected isAiChatUrl to be true for ${url}`,
    );
    const detected = detectPlatform(url);
    assert.ok(detected, `Expected detectPlatform for ${url}`);
    assert.equal(detected.platform, "Copilot");
  }

  const invalidUrls = [
    "https://chatgpt.com/",
    "https://claude.ai/",
    "https://example.com/onenote",
    "https://example.test/?next=https://onenote.cloud.microsoft/chat",
    "https://word.cloud.microsoft/",
    "https://word.cloud.microsoft/document.docx",
    "https://onenote.cloud.microsoft/notebook",
    "https://microsoft.com/en-us",
    "https://www.bing.com/search?q=copilot",
    "https://www.bing.com/chatting",
  ];

  for (const url of invalidUrls) {
    assert.equal(
      parser.isAvailable(url),
      false,
      `Expected isAvailable to be false for ${url}`,
    );
  }
});

test("CopilotParser DOM extracts 4 turns with cleaned title and citations", async () => {
  setupDom("copilot-chat.html", "https://m365.cloud.microsoft/chat");
  const parser = new CopilotParser();

  const result = await parser.parse();
  assert.equal(result.metadata.Source, "Copilot");
  assert.equal(result.metadata.Method, "DOM");
  assert.equal(result.title, "What are five cool things Copilot can do?");
  assert.equal(result.messages.length, 4);

  // Alternating user / assistant turns
  assert.equal(result.messages[0].role, "User");
  assert.equal(
    result.messages[0].content,
    "What are five cool things Copilot can do?",
  );

  assert.equal(result.messages[1].role, "Copilot");
  assert.ok(
    result.messages[1].content.includes(
      "five genuinely cool things Microsoft 365 Copilot can do",
    ),
  );

  assert.equal(result.messages[2].role, "User");
  assert.ok(
    result.messages[2].content.includes("Please review this FOSS project"),
  );

  assert.equal(result.messages[3].role, "Copilot");
  assert.ok(result.messages[3].content.includes("Executive Summary"));
  // Bebop citation buttons converted to markdown links
  assert.match(
    result.messages[3].content,
    /\[github\.com\]\(https:\/\/github\.com\/Covai-Labs\/ace\)/,
    "Expected citation links to be preserved",
  );
});

test("CopilotParser sanitizes pipe and hyphen brand title suffixes", async () => {
  const dom = parseHTML(
    "<html><head><title>Notebooks | Microsoft Copilot</title></head><body></body></html>",
  );
  globalThis.document = dom.document;
  globalThis.window = dom.window;
  globalThis.window.location = {
    href: "https://m365.cloud.microsoft/projects",
  };

  const parser = new CopilotParser();
  const result = await parser.parse();
  assert.equal(result.title, "Notebooks");

  dom.document.title = "Architecture - Copilot";
  const result2 = await parser.parse();
  assert.equal(result2.title, "Architecture");

  dom.document.title = "Microsoft Copilot: Fast Search";
  const result3 = await parser.parse();
  assert.equal(result3.title, "Fast Search");
});

test("CopilotParser falls back to first prompt when title is generic or absent", async () => {
  const dom = parseHTML(`
    <html>
      <head><title>Microsoft Copilot</title></head>
      <body>
        <div class="fai-UserMessage" data-testid="chatQuestion">
          <div data-testid="chatOutput">Tell me a joke about programming</div>
        </div>
        <div class="fai-CopilotMessage" data-testid="copilot-message-div">
          <div class="fai-CopilotMessage__content">Why do programmers prefer dark mode? Because light attracts bugs.</div>
        </div>
      </body>
    </html>
  `);
  globalThis.document = dom.document;
  globalThis.window = dom.window;
  globalThis.window.location = { href: "https://onenote.cloud.microsoft/chat" };

  const parser = new CopilotParser();
  const result = await parser.parse();
  assert.equal(result.title, "Tell me a joke about programming");
  assert.equal(result.messages.length, 2);
  assert.equal(result.messages[0].role, "User");
  assert.equal(result.messages[0].content, "Tell me a joke about programming");
  assert.equal(result.messages[1].role, "Copilot");
  assert.ok(result.messages[1].content.includes("dark mode"));
});

test("CopilotParser transforms relative and protocol-relative data-url spans to anchors", async () => {
  const dom = parseHTML(`
    <html>
      <head><title>Copilot</title></head>
      <body>
        <div class="fai-UserMessage" data-testid="chatQuestion">
          <div data-testid="chatOutput">Where are the docs?</div>
        </div>
        <div class="fai-CopilotMessage" data-testid="copilot-message-div">
          <div class="fai-CopilotMessage__content">
            Check <span data-url="/docs/guide">Documentation</span> and <span data-url="//example.com/api">API Reference</span>.
          </div>
        </div>
      </body>
    </html>
  `);
  globalThis.document = dom.document;
  globalThis.window = dom.window;
  globalThis.window.location = { href: "https://copilot.microsoft.com/chat" };

  const parser = new CopilotParser();
  const result = await parser.parse();
  assert.equal(result.messages.length, 2);
  assert.match(
    result.messages[1].content,
    /\[Documentation\]\(https:\/\/copilot\.microsoft\.com\/docs\/guide\)/,
  );
  assert.match(
    result.messages[1].content,
    /\[API Reference\]\(https:\/\/example\.com\/api\)/,
  );
});

test("CopilotParser preserves visible text when Bebop citation metadata is missing or invalid", async () => {
  const dom = parseHTML(`
    <html>
      <head><title>Copilot</title></head>
      <body>
        <div class="fai-UserMessage" data-testid="chatQuestion">
          <div data-testid="chatOutput">Tell me a fact</div>
        </div>
        <div class="fai-CopilotMessage" data-testid="copilot-message-div">
          <div class="fai-CopilotMessage__content">
            Earth orbits the Sun <button class="fai-BebopCitation">NASA</button> and <button class="fai-BebopCitation" data-grouped-citations="invalid-json">ESA</button>.
          </div>
        </div>
      </body>
    </html>
  `);
  globalThis.document = dom.document;
  globalThis.window = dom.window;
  globalThis.window.location = { href: "https://copilot.microsoft.com/chat" };

  const parser = new CopilotParser();
  const result = await parser.parse();
  assert.equal(result.messages.length, 2);
  assert.ok(result.messages[1].content.includes("NASA"));
  assert.ok(result.messages[1].content.includes("ESA"));
});

test("CopilotParser preserves absolute data-url without unwanted trailing slash", async () => {
  const dom = parseHTML(`
    <html>
      <head><title>Copilot</title></head>
      <body>
        <div class="fai-UserMessage" data-testid="chatQuestion">
          <div data-testid="chatOutput">Check this website</div>
        </div>
        <div class="fai-CopilotMessage" data-testid="copilot-message-div">
          <div class="fai-CopilotMessage__content">
            Visit <span data-url="https://deadrat.in">deadrat.in</span>.
          </div>
        </div>
      </body>
    </html>
  `);
  globalThis.document = dom.document;
  globalThis.window = dom.window;
  globalThis.window.location = { href: "https://copilot.microsoft.com/chat" };

  const parser = new CopilotParser();
  const result = await parser.parse();
  assert.equal(result.messages.length, 2);
  assert.ok(
    result.messages[1].content.includes("[deadrat.in](https://deadrat.in)"),
    "Expected exact bare-domain markdown link without trailing slash",
  );
});

function setupVirtualConversation(initialIndex) {
  const { document, window } = parseHTML(`
    <html>
      <head><title>Copilot</title></head>
      <body><div data-testid="MessageListContainer"><div role="feed"></div></div></body>
    </html>
  `);
  globalThis.document = document;
  globalThis.window = window;
  window.location = { href: "https://copilot.com/chat/conversation/test" };
  const feed = document.querySelector('[role="feed"]');

  function createSpacer(heightPx) {
    const spacer = document.createElement("div");
    spacer.setAttribute("role", "none");
    spacer.style.height = `${heightPx}px`;
    return spacer;
  }

  function createVirtualTurn(turn, includeReply = true) {
    const wrapper = document.createElement("div");
    wrapper.dataset.virtualizerIndex = String(turn);

    const row = document.createElement("div");
    row.dataset.testid = "m365-chat-llm-web-ui-chat-message";
    row.dataset.messageIndex = String(turn);

    const question = document.createElement("div");
    question.dataset.testid = "chatQuestion";
    const output = document.createElement("div");
    output.dataset.testid = "chatOutput";
    output.textContent = `Prompt ${turn + 1}`;
    question.appendChild(output);
    row.appendChild(question);

    if (includeReply) {
      const replyWrap = document.createElement("div");
      replyWrap.dataset.testid = "copilot-message-div";
      const replyBody = document.createElement("div");
      replyBody.dataset.testid = "markdown-reply";
      const p = document.createElement("p");
      const strong = document.createElement("strong");
      strong.textContent = `Reply ${turn + 1}`;
      p.appendChild(strong);
      replyBody.appendChild(p);
      replyWrap.appendChild(replyBody);
      row.appendChild(replyWrap);
    }

    wrapper.appendChild(row);
    return wrapper;
  }

  function render(index) {
    feed.replaceChildren(
      createSpacer(index * 80),
      createVirtualTurn(index),
      createVirtualTurn(index + 1),
      createSpacer((3 - index) * 80),
    );
  }

  render(initialIndex);
  Object.defineProperties(feed, {
    clientHeight: { value: 100 },
    scrollHeight: { value: 340 },
  });
  feed.scrollTop = 80 * initialIndex;
  feed.scrollTo = ({ top }) => {
    feed.scrollTop = Math.min(240, Math.max(0, top));
    render(Math.floor(feed.scrollTop / 80));
  };
  return feed;
}

test("CopilotParser defaults to complete backward history for saved chat exports", async (t) => {
  const feed = setupVirtualConversation(0);
  const reply = {
    author: "bot",
    messageId: "b1",
    text: "**One** \uE200cite\uE202ref1\uE201",
    references: {
      key: { citationRefId: "ref1", targetLink: "https://example.org/docs" },
    },
  };
  const pages = [
    {
      conversationId: "test",
      chatName: "Full chat",
      messages: [
        reply,
        {
          author: "user",
          messageType: "InternalEditableBlocksStoredState",
          text: "hidden",
        },
        { author: "user", messageId: "u2", text: "Again", turnCount: 2 },
        { author: "bot", messageType: "Progress", text: "searching" },
        { author: "bot", messageId: "b2", text: "Two" },
      ],
    },
    {
      messages: [
        { author: "user", messageId: "u1", text: "Again", turnCount: 1 },
        reply,
      ],
    },
    { isLastPage: true },
  ];
  const request = t.mock.method(
    globalThis,
    "fetch",
    async () =>
      new Response(pages.map((page) => JSON.stringify(page)).join("\n")),
  );
  const parser = new CopilotParser();
  await parser.parse({ full: false });
  assert.equal(request.mock.callCount(), 0);
  const result = await parser.parse({ full: true });
  const [url, options] = request.mock.calls[0].arguments;
  assert.equal(
    url,
    "https://copilot.com/chat/conversation/test?direction=Backward",
  );
  assert.equal(options.headers["X-Streaming"], "true");
  assert.equal(options.credentials, "same-origin");
  assert.equal(result.metadata.Method, "API");
  assert.equal(result.title, "Full chat");
  assert.deepEqual(result.messages, [
    { role: "User", content: "Again" },
    {
      role: "Copilot",
      content:
        "**One** [example.org](https://example.org/docs)\n\n### Sources\n\n- [example.org](https://example.org/docs)",
    },
    { role: "User", content: "Again" },
    { role: "Copilot", content: "Two" },
  ]);
  assert.equal(feed.scrollTop, 0);
});

test("CopilotParser collects virtualized turns in order only for full exports", async (t) => {
  const request = t.mock.method(
    globalThis,
    "fetch",
    async () => new Response("", { status: 403 }),
  );
  const feed = setupVirtualConversation(2);
  const parser = new CopilotParser();
  const mounted = await parser.parse({ full: false });
  assert.deepEqual(
    mounted.messages.map((message) => message.content),
    ["Prompt 3", "**Reply 3**", "Prompt 4", "**Reply 4**"],
  );
  assert.equal(feed.scrollTop, 160);

  // Two exports of the same page can share a scroll pass.
  const [full, concurrent] = await Promise.all([
    parser.parse({ full: true, parserMode: "prefer_dom" }),
    parser.parse({ full: true }),
  ]);
  assert.equal(request.mock.callCount(), 1);
  assert.deepEqual(
    full.messages.map((message) => message.content),
    [
      "Prompt 1",
      "**Reply 1**",
      "Prompt 2",
      "**Reply 2**",
      "Prompt 3",
      "**Reply 3**",
      "Prompt 4",
      "**Reply 4**",
      "Prompt 5",
      "**Reply 5**",
    ],
  );
  assert.deepEqual(concurrent.messages, full.messages);
  assert.equal(full.title, "Prompt 1");
  assert.equal(full.metadata.Warning, undefined);
  assert.equal(feed.scrollTop, 160);
});

test("CopilotParser rejects truncated API history and flags an incomplete DOM fallback", async (t) => {
  t.mock.method(
    globalThis,
    "fetch",
    async () =>
      new Response(
        JSON.stringify({
          conversationId: "test",
          messages: [{ author: "user", text: "Partial" }],
        }),
      ),
  );
  const feed = setupVirtualConversation(3);
  feed.scrollTo = () => {};
  const result = await new CopilotParser().parse({ full: true });
  assert.equal(result.messages.length, 4);
  assert.match(result.metadata.Warning, /export may be incomplete/);
  assert.equal(feed.scrollTop, 240);
});

test("CopilotParser API mode falls back to first prompt title when chatName is missing", async (t) => {
  setupVirtualConversation(0);
  const pages = [
    {
      conversationId: "test",
      messages: [
        {
          author: "user",
          messageId: "u1",
          text: "Explain quantum entanglement",
          turnCount: 1,
        },
        { author: "bot", messageId: "b1", text: "It is a phenomenon." },
        { author: "user", messageId: "u2", text: "Follow up", turnCount: 2 },
        { author: "bot", messageId: "b2", text: "More details." },
      ],
    },
    { isLastPage: true },
  ];
  t.mock.method(
    globalThis,
    "fetch",
    async () =>
      new Response(pages.map((page) => JSON.stringify(page)).join("\n")),
  );
  const result = await new CopilotParser().parse({ full: true });
  assert.equal(result.metadata.Method, "API");
  assert.equal(result.title, "Explain quantum entanglement");
});

test("CopilotParser concurrent full DOM exports receive independent message copies", async (t) => {
  t.mock.method(
    globalThis,
    "fetch",
    async () => new Response("", { status: 403 }),
  );
  setupVirtualConversation(2);
  const parser = new CopilotParser();
  const [first, second] = await Promise.all([
    parser.parse({ full: true, parserMode: "prefer_dom" }),
    parser.parse({ full: true }),
  ]);
  first.messages[0].content = "MUTATED";
  assert.equal(second.messages[0].content, "Prompt 1");
});

test("CopilotParser DOM fallback waits briefly for late replies and warns if still missing", async (t) => {
  t.mock.method(
    globalThis,
    "fetch",
    async () => new Response("", { status: 403 }),
  );
  const feed = setupVirtualConversation(0);
  // Remove reply from turn 0 and prevent scrollTo from re-rendering it
  const firstReply = feed.querySelector(
    '[data-message-index="0"] [data-testid="copilot-message-div"]',
  );
  firstReply.remove();
  feed.scrollTo = () => {};

  const missingResult = await new CopilotParser().parse({
    full: true,
    parserMode: "prefer_dom",
  });
  assert.match(missingResult.metadata.Warning, /export may be incomplete/);

  // Now simulate a late-rendering reply arriving on the next tick
  const liveFeed = setupVirtualConversation(0);
  liveFeed
    .querySelector(
      '[data-message-index="0"] [data-testid="copilot-message-div"]',
    )
    .remove();
  setTimeout(() => {
    const row0 = liveFeed.querySelector('[data-message-index="0"]');
    if (row0) {
      const replyWrap = document.createElement("div");
      replyWrap.dataset.testid = "copilot-message-div";
      const replyBody = document.createElement("div");
      replyBody.dataset.testid = "markdown-reply";
      replyBody.textContent = "Late reply";
      replyWrap.appendChild(replyBody);
      row0.appendChild(replyWrap);
    }
  }, 30);

  const recoveredResult = await new CopilotParser().parse({
    full: true,
    parserMode: "prefer_dom",
  });
  assert.equal(recoveredResult.metadata.Warning, undefined);
  assert.equal(recoveredResult.messages[1].content, "Late reply");
});

test("CopilotParser rejects API history that omits a mounted reply from an earlier turn", async (t) => {
  setupVirtualConversation(0);
  const pages = [
    {
      conversationId: "test",
      messages: [
        { author: "user", messageId: "u1", text: "Prompt 1", turnCount: 1 },
        { author: "user", messageId: "u2", text: "Prompt 2", turnCount: 2 },
        { author: "bot", messageId: "b2", text: "Reply 2" },
      ],
    },
    { isLastPage: true },
  ];
  t.mock.method(
    globalThis,
    "fetch",
    async () =>
      new Response(pages.map((page) => JSON.stringify(page)).join("\n")),
  );
  const result = await new CopilotParser().parse({ full: true });
  assert.equal(result.metadata.Method, "DOM");
  assert.equal(result.messages[1].content, "**Reply 1**");
});

test("CopilotParser warns when virtual feed scan returns null on full saved chat export", async (t) => {
  t.mock.method(
    globalThis,
    "fetch",
    async () => new Response("", { status: 403 }),
  );
  const feed = setupVirtualConversation(0);
  // Wrap turns in an extra nested container so direct :scope > [data-virtualizer-index] finds nothing
  const nested = document.createElement("div");
  while (feed.firstChild) nested.appendChild(feed.firstChild);
  feed.appendChild(nested);

  const result = await new CopilotParser().parse({
    full: true,
    parserMode: "prefer_dom",
  });
  assert.equal(result.metadata.Method, "DOM");
  assert.equal(result.messages.length, 4);
  assert.match(result.metadata.Warning, /export may be incomplete/);
});

test("CopilotParser API appends deduplicated Sources list and falls back to metadata.referenceId", async (t) => {
  setupVirtualConversation(0);
  const pages = [
    {
      conversationId: "test",
      messages: [
        { author: "user", messageId: "u1", text: "Compare", turnCount: 1 },
        {
          author: "bot",
          messageId: "b1",
          text: "Answer \uE200cite\uE202turn1search1\uE202turn1search2\uE201.",
          references: {
            "2-def": {
              citationRefId: "turn1search2",
              targetLink: "https://nodejs.org/en/blog/release/v22.24.0",
              displayData: {
                type: "text/json",
                renderType: "CITATION",
                content: JSON.stringify({
                  metadata: {
                    type: "Web",
                    referenceId: "turn1search2",
                    citationRefId: "turn1search2",
                  },
                  label: "2",
                  Title: "Node.js 22.24.0 (LTS)",
                  providerDisplayName: "nodejs.org",
                }),
              },
            },
            "1-abc": {
              targetLink:
                "https://www.python.org/downloads/release/python-31318/",
              displayData: {
                type: "text/json",
                renderType: "CITATION",
                content: JSON.stringify({
                  metadata: { type: "Web", referenceId: "turn1search1" },
                  label: "1",
                  Title: "Python Release 3.13.18",
                  providerDisplayName: "python.org",
                }),
              },
            },
            "uncite-xyz": {
              citationRefId: "turn1search9",
              targetLink: "https://example.com/uncited",
              displayData: {
                type: "text/json",
                renderType: "CITATION",
                content: JSON.stringify({
                  metadata: { type: "Web", referenceId: "turn1search9" },
                  Title: "Uncited Source",
                }),
              },
            },
          },
        },
        { author: "user", messageId: "u2", text: "More", turnCount: 2 },
        { author: "bot", messageId: "b2", text: "Reply 2" },
      ],
    },
    { isLastPage: true },
  ];
  t.mock.method(
    globalThis,
    "fetch",
    async () =>
      new Response(pages.map((page) => JSON.stringify(page)).join("\n")),
  );

  const result = await new CopilotParser().parse({ full: true });
  assert.equal(result.metadata.Method, "API");
  const content = result.messages[1].content;
  assert.ok(
    content.includes(
      "[www.python.org](https://www.python.org/downloads/release/python-31318/)",
    ),
    content,
  );
  assert.ok(
    content.includes(
      "[nodejs.org](https://nodejs.org/en/blog/release/v22.24.0)",
    ),
    content,
  );
  assert.ok(!content.includes("[source unavailable]"), content);
  assert.ok(content.includes("### Sources"), content);
  assert.ok(
    content.includes(
      "1. [Python Release 3.13.18](https://www.python.org/downloads/release/python-31318/)\n2. [Node.js 22.24.0 (LTS)](https://nodejs.org/en/blog/release/v22.24.0)",
    ),
    content,
  );
  assert.ok(!content.includes("Uncited Source"), content);
});

test("CopilotParser API deduplicates cited duplicate-URLs, ignores uncited refs, and sanitizes titles", async (t) => {
  setupVirtualConversation(0);
  const pages = [
    {
      conversationId: "test",
      messages: [
        { author: "user", messageId: "u1", text: "Check", turnCount: 1 },
        {
          author: "bot",
          messageId: "b1",
          text: "See \uE200cite\uE202dup1\uE202dup2\uE202path1\uE201.",
          references: {
            "a-uncited-same-url": {
              citationRefId: "unusedSameUrl",
              targetLink: "https://example.org/guide",
              displayData: {
                type: "text/json",
                renderType: "CITATION",
                content: JSON.stringify({
                  metadata: { type: "Web", referenceId: "unusedSameUrl" },
                  label: "3",
                  Title: "Old Uncited Title",
                }),
              },
            },
            "b-first": {
              citationRefId: "dup1",
              targetLink: "https://example.org/guide",
              displayData: {
                type: "text/json",
                renderType: "CITATION",
                content: JSON.stringify({
                  metadata: { type: "Web", referenceId: "dup1" },
                  Title: "[PDF]\n\nGuide",
                }),
              },
            },
            "c-second": {
              citationRefId: "dup2",
              targetLink: "https://example.org/guide",
              displayData: {
                type: "text/json",
                renderType: "CITATION",
                content: JSON.stringify({
                  metadata: { type: "Web", referenceId: "dup2" },
                  Title: "[PDF] Guide",
                }),
              },
            },
            "d-backslash": {
              citationRefId: "path1",
              targetLink: "https://example.org/path",
              displayData: {
                type: "text/json",
                renderType: "CITATION",
                content: JSON.stringify({
                  metadata: { type: "Web", referenceId: "path1" },
                  Title: "C:\\",
                }),
              },
            },
            "e-labelled-uncited": {
              citationRefId: "unused99",
              targetLink: "https://example.org/unused",
              displayData: {
                type: "text/json",
                renderType: "CITATION",
                content: JSON.stringify({
                  metadata: { type: "Web", referenceId: "unused99" },
                  label: "9",
                  Title: "Unused Labelled Ref",
                }),
              },
            },
          },
        },
        { author: "user", messageId: "u2", text: "Next", turnCount: 2 },
        { author: "bot", messageId: "b2", text: "Reply 2" },
      ],
    },
    { isLastPage: true },
  ];
  t.mock.method(
    globalThis,
    "fetch",
    async () =>
      new Response(pages.map((page) => JSON.stringify(page)).join("\n")),
  );

  const result = await new CopilotParser().parse({ full: true });
  const content = result.messages[1].content;
  const sourcesSection = content.split("### Sources\n\n")[1];
  assert.ok(sourcesSection, content);
  assert.equal(
    (sourcesSection.match(/\(PDF\) Guide/g) || []).length,
    1,
    sourcesSection,
  );
  assert.ok(
    sourcesSection.includes("- [C:\\\\](https://example.org/path)"),
    sourcesSection,
  );
  assert.ok(!sourcesSection.includes("Old Uncited Title"), sourcesSection);
  assert.ok(!sourcesSection.includes("3. ["), sourcesSection);
  assert.ok(!sourcesSection.includes("\\[PDF\\]"), sourcesSection);
  assert.ok(!sourcesSection.includes("Unused Labelled Ref"), sourcesSection);
});

test("CopilotParser API resolves consumer sourceAttributions citations when references is absent", async (t) => {
  setupVirtualConversation(0);
  const pages = [
    {
      conversationId: "test",
      isLegacyWebChat: true,
      messages: [
        { author: "user", messageId: "u1", text: "Ollama?", turnCount: 1 },
        {
          author: "bot",
          messageId: "b1",
          contentOrigin: "DeepLeo",
          text: "Tools \uE200cite\uE202turn1search1\uE202turn1search2\uE201.",
          sourceAttributions: [
            {
              sourceType: "CITATION",
              providerDisplayName: "Tool calling - Ollama",
              referenceMetadata: JSON.stringify({
                type: "Web",
                referenceId: "turn1search1",
                citationRefId: "turn1search1",
              }),
              isCitedInResponse: "True",
              seeMoreUrl: "https://docs.ollama.com/capabilities/tool-calling",
            },
            {
              sourceType: "CITATION",
              providerDisplayName: "Structured Outputs - Ollama",
              referenceMetadata: JSON.stringify({
                type: "Web",
                referenceId: "turn1search2",
                citationRefId: "turn1search2",
              }),
              isCitedInResponse: "True",
              seeMoreUrl:
                "https://docs.ollama.com/capabilities/structured-outputs",
            },
            {
              sourceType: "CITATION",
              providerDisplayName: "Generate a response - Ollama",
              referenceMetadata: JSON.stringify({
                type: "Web",
                referenceId: "turn1search3",
                citationRefId: "turn1search3",
              }),
              isCitedInResponse: "False",
              seeMoreUrl: "https://docs.ollama.com/api/generate",
            },
          ],
        },
        { author: "user", messageId: "u2", text: "More?", turnCount: 2 },
        { author: "bot", messageId: "b2", text: "Reply 2" },
      ],
    },
    { isLastPage: true },
  ];
  t.mock.method(
    globalThis,
    "fetch",
    async () =>
      new Response(pages.map((page) => JSON.stringify(page)).join("\n")),
  );

  const result = await new CopilotParser().parse({ full: true });
  const content = result.messages[1].content;
  assert.ok(
    content.includes(
      "[docs.ollama.com](https://docs.ollama.com/capabilities/tool-calling)",
    ),
    content,
  );
  assert.ok(
    content.includes(
      "[docs.ollama.com](https://docs.ollama.com/capabilities/structured-outputs)",
    ),
    content,
  );
  assert.ok(!content.includes("[source unavailable]"), content);
  assert.ok(
    content.includes(
      "- [Tool calling - Ollama](https://docs.ollama.com/capabilities/tool-calling)",
    ),
    content,
  );
  assert.ok(
    content.includes(
      "- [Structured Outputs - Ollama](https://docs.ollama.com/capabilities/structured-outputs)",
    ),
    content,
  );
  assert.ok(!content.includes("Generate a response - Ollama"), content);
});
