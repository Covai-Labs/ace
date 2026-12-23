import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import vm from "node:vm";
import { fileURLToPath } from "node:url";
import { parseHTML } from "linkedom";

const __dirname = path.dirname(fileURLToPath(import.meta.url));

test("ChatGPTParser extracts alternating turns from Dec 2026 transcript DOM fixture", async (t) => {
  const fixturePath = path.join(
    __dirname,
    "fixtures/chatgpt-chat-2026-12.html",
  );
  const rawHtml = fs.readFileSync(fixturePath, "utf-8");
  const prevGlobals = {
    window: global.window,
    document: global.document,
    HTMLElement: global.HTMLElement,
    Node: global.Node,
    DOMParser: global.DOMParser,
  };
  t.after(() => {
    for (const [key, value] of Object.entries(prevGlobals)) {
      if (value === undefined) delete global[key];
      else global[key] = value;
    }
  });

  const { window, document, HTMLElement, Node, DOMParser } = parseHTML(rawHtml);
  global.window = window;
  global.document = document;
  global.HTMLElement = HTMLElement;
  global.Node = Node;
  global.DOMParser = DOMParser;

  const { ChatGPTParser } = await import("../ai/chatgpt.js");
  const parser = new ChatGPTParser();

  const messages = parser.extractMountedMessages();
  assert.equal(
    messages.length,
    6,
    "Should extract all 6 rendered user/assistant messages",
  );

  // Exact alternating turn order
  assert.deepEqual(
    messages.map((m) => m.role),
    ["User", "ChatGPT", "User", "ChatGPT", "User", "ChatGPT"],
  );

  // Content sanity and no screen-reader role prefixes
  assert.ok(messages[0].content.includes("Vega Junior Buds"));
  assert.ok(messages[1].content.includes("For The Kid (almost 6)"));
  assert.ok(messages[1].content.includes("| Equipment | Needed? |"));
  assert.ok(messages[3].content.includes("rich Markdown test fixture"));
  assert.ok(
    messages[5].content.includes("actual HTML/CSS-style rich responses"),
  );

  for (const msg of messages) {
    assert.doesNotMatch(msg.content, /^You said:/);
    assert.doesNotMatch(msg.content, /^ChatGPT said:/);
  }
});

test("ChatGPTParser linearizes Dec 2026 paginated API fixtures in chronological order", async () => {
  const page1 = JSON.parse(
    fs.readFileSync(
      path.join(
        __dirname,
        "fixtures/chatgpt-paginated-api-response-2026-12.json",
      ),
      "utf-8",
    ),
  );
  const page2 = JSON.parse(
    fs.readFileSync(
      path.join(
        __dirname,
        "fixtures/chatgpt-paginated-messages-page-2026-12.json",
      ),
      "utf-8",
    ),
  );

  assert.equal(page1.page_info.has_previous_page, true);
  assert.equal(page1.page_info.has_next_page, false);
  assert.equal(page2.page_info.has_previous_page, true);
  assert.equal(page2.page_info.has_next_page, true);

  const { ChatGPTParser, linearizeMessagesArray } =
    await import("../ai/chatgpt.js");
  const parser = new ChatGPTParser();

  // Combined order: older page (page2) prepended before newer page (page1)
  const combined = [...page2.messages, ...page1.messages];
  const apiMessages = linearizeMessagesArray(combined, false);
  assert.equal(apiMessages.length, 20, "Should extract 20 combined messages");

  const result = parser.formatApiResult(
    page1,
    apiMessages,
    "Fallback title",
    {},
    "API",
  );
  assert.equal(result.title, "Greeting exchange");
  assert.equal(result.messages.length, 20);
  assert.equal(result.messages[0].role, "User");
  assert.ok(result.messages[0].content.includes("hardly pedal"));
  assert.equal(result.messages[19].role, "ChatGPT");
  assert.ok(
    result.messages[19].content.includes("HTML/CSS-style rich responses"),
  );
});

async function runHelperRequest(mockFetch) {
  const helperCode = fs.readFileSync(
    path.join(__dirname, "../ai/chatgpt_helper.js"),
    "utf-8",
  );
  const listeners = [];
  const posted = [];
  const mockWindow = {
    location: { origin: "https://chatgpt.com" },
    fetch: mockFetch,
    addEventListener(type, fn) {
      if (type === "message") listeners.push(fn);
    },
    postMessage(msg) {
      posted.push(msg);
    },
  };
  const sandbox = {
    window: mockWindow,
    document: { cookie: "" },
    fetch: mockFetch,
    Headers,
    URL,
    console,
  };
  vm.runInNewContext(helperCode, sandbox);
  assert.equal(listeners.length, 1);

  await listeners[0]({
    origin: "https://chatgpt.com",
    data: {
      source: "chatgpt-exporter-ext",
      type: "fetch_conversation",
      convId: "conv-123",
      token: "test-token",
      requestId: "req-1",
      includeImages: false,
    },
  });

  return posted.filter((msg) => !msg.ack);
}

test("chatgpt_helper falls back to paginated endpoint and prepends older pages", async () => {
  const requestedUrls = [];
  const mockFetch = async (url) => {
    requestedUrls.push(url);
    if (url === "https://chatgpt.com/backend-api/conversation/conv-123") {
      return { ok: false, status: 404, json: async () => ({}) };
    }
    if (
      url ===
      "https://chatgpt.com/backend-api/conversations/conv-123?num_turns=10&include_has_versions=true"
    ) {
      return {
        ok: true,
        status: 200,
        json: async () => ({
          title: "Paginated",
          messages: [{ id: "m2" }, { id: "m3" }],
          page_info: { has_previous_page: true, start_cursor: "cursor-1" },
        }),
      };
    }
    if (
      url ===
      "https://chatgpt.com/backend-api/conversations/conv-123/messages?before=cursor-1&num_turns=10&include_has_versions=true"
    ) {
      return {
        ok: true,
        status: 200,
        json: async () => ({
          messages: [{ id: "m1" }],
          page_info: { has_previous_page: false, start_cursor: null },
        }),
      };
    }
    throw new Error(`Unexpected URL: ${url}`);
  };

  const responses = await runHelperRequest(mockFetch);
  assert.equal(responses.length, 1);
  assert.equal(responses[0].error, undefined);
  assert.deepEqual(
    Array.from(responses[0].data.messages, (m) => m.id),
    ["m1", "m2", "m3"],
  );
  assert.equal(requestedUrls.length, 3);
});

test("chatgpt_helper surfaces error when an earlier paginated page fails", async () => {
  const mockFetch = async (url) => {
    if (url === "https://chatgpt.com/backend-api/conversation/conv-123") {
      return { ok: false, status: 404, json: async () => ({}) };
    }
    if (url.includes("/conversations/conv-123?")) {
      return {
        ok: true,
        status: 200,
        json: async () => ({
          messages: [{ id: "m2" }],
          page_info: { has_previous_page: true, start_cursor: "cursor-1" },
        }),
      };
    }
    return { ok: false, status: 429, json: async () => ({}) };
  };

  const responses = await runHelperRequest(mockFetch);
  assert.equal(responses.length, 1);
  assert.match(responses[0].error, /429/);
});
