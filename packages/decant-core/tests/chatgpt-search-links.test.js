import assert from "node:assert/strict";
import fs from "node:fs";
import test from "node:test";

import {
  ChatGPTParser,
  linearize,
  linearizeMessagesArray,
} from "../ai/chatgpt.js";

const { title, messages } = JSON.parse(
  fs.readFileSync(
    new URL(
      "./fixtures/chatgpt-search-links-api-response.json",
      import.meta.url,
    ),
    "utf8",
  ),
);

const expected = [
  "1. [First Song – Example Band](https://music.example.com/album/first-song/1?i=2)",
  "2. [Second Song – Example Duo](https://music.example.com/song/12)",
  "3. Unknown Song",
  "4. [Third Song [Live]](https://music.example.com/song/12)",
  "5. Missing Song",
  "6. [`Song` (music)](https://wiki.example.com/Song_%28music%29)",
  "",
  "Inline `<Link url={turn100001search0.url.uri}>code</Link>` stays.",
  "",
  "```jsx",
  "<Link url={turn100001search0.url.uri}>code</Link>",
  "```",
  "",
  "````md",
  "```jsx",
  "<Link url={turn100001search0.url.uri}>code</Link>",
  "```",
  "[code]({turn100001search0.url.uri})",
  "````",
  "",
  "After ``code``: [First Song](https://music.example.com/album/first-song/1?i=2), then ``code``.",
  "",
  "```",
  "[unclosed]({turn100001search0.url.uri})",
].join("\n");

const render = (apiMessages) =>
  new ChatGPTParser().formatApiResult({ title }, apiMessages, title, {})
    .messages[0].content;

test("ChatGPT search result links are resolved (mapping shape)", () => {
  const mapping = {
    root: { id: "root", parent: null, children: ["a"] },
    a: { id: "a", parent: "root", children: ["b"], message: messages[0] },
    b: { id: "b", parent: "a", children: [], message: messages[1] },
  };
  assert.equal(render(linearize(mapping, false, "b")).trim(), expected);
});

test("ChatGPT search result links are resolved (messages shape)", () => {
  assert.equal(
    render(linearizeMessagesArray(messages, false)).trim(),
    expected,
  );
});

test("ChatGPT search links resolve when labels wrap across lines", () => {
  const wrapped = [
    messages[0],
    {
      author: { role: "assistant" },
      content: {
        content_type: "text",
        parts: [
          "<Link url={turn100001search0.url.uri}>First Song\n– Example Band</Link>",
        ],
      },
      metadata: { content_references: [], search_result_groups: [] },
    },
  ];
  assert.equal(
    render(linearizeMessagesArray(wrapped, false)).trim(),
    "[First Song – Example Band](https://music.example.com/album/first-song/1?i=2)",
  );
});

test("Indented literal fence does not hide later ChatGPT search links", () => {
  const withIndentedFence = [
    messages[0],
    {
      author: { role: "assistant" },
      content: {
        content_type: "text",
        parts: [
          "Example:\n\n    ```md\n\nLater: <Link url={turn100001search0.url.uri}>First Song</Link>",
        ],
      },
      metadata: { content_references: [], search_result_groups: [] },
    },
  ];
  assert.equal(
    render(linearizeMessagesArray(withIndentedFence, false)).trim(),
    "Example:\n\n    ```md\n\nLater: [First Song](https://music.example.com/album/first-song/1?i=2)",
  );
});
