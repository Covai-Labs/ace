import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { parseHTML } from "linkedom";

const __dirname = path.dirname(fileURLToPath(import.meta.url));

test("ChatGPTParser extracts alternating turns from Dec 2026 transcript DOM fixture", async () => {
  const fixturePath = path.join(
    __dirname,
    "fixtures/chatgpt-chat-2026-12.html",
  );
  const rawHtml = fs.readFileSync(fixturePath, "utf-8");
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
