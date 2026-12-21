import assert from "node:assert/strict";
import { test } from "node:test";
import { parseLumoExportJson, mergeLumoHybridMedia } from "../ai/lumo.js";

test("parseLumoExportJson walks current_node parent chain and ignores unlinked branches", () => {
  const payload = {
    conversation_id: "072cded1-52ab-4c7c-af90-07198bddc7f4",
    title: "Sample Lumo Chat",
    current_node: "msg-4",
    mapping: {
      "client-created-root": {
        id: "client-created-root",
        message: null,
        parent: null,
      },
      "msg-1": {
        id: "msg-1",
        parent: "client-created-root",
        message: {
          author: { role: "user" },
          content: { content_type: "text", parts: ["First prompt"] },
          metadata: {},
        },
      },
      "msg-2": {
        id: "msg-2",
        parent: "msg-1",
        message: {
          author: { role: "assistant" },
          content: { content_type: "text", parts: ["First **reply**"] },
          metadata: { model_slug: "apertus-15 (fast)" },
        },
      },
      "msg-alt": {
        id: "msg-alt",
        parent: "msg-1",
        message: {
          author: { role: "assistant" },
          content: { content_type: "text", parts: ["Abandoned branch"] },
          metadata: {},
        },
      },
      "msg-3": {
        id: "msg-3",
        parent: "msg-2",
        message: {
          author: { role: "user" },
          content: { content_type: "text", parts: ["Follow-up"] },
          metadata: {},
        },
      },
      "msg-4": {
        id: "msg-4",
        parent: "msg-3",
        message: {
          author: { role: "assistant" },
          content: { content_type: "text", parts: ["Second reply"] },
          metadata: { model_slug: "lumo-max" },
        },
      },
    },
  };

  const url =
    "https://lumo.proton.me/u/2/c/072cded1-52ab-4c7c-af90-07198bddc7f4";
  const result = parseLumoExportJson(payload, url);

  assert.equal(result.title, "Sample Lumo Chat");
  assert.equal(result.url, url);
  assert.equal(result.metadata.Source, "Lumo");
  assert.equal(result.metadata.Method, "Export");
  assert.equal(result.metadata.Model, "lumo-max");
  assert.equal(result.metadata.Warning, undefined);
  assert.deepEqual(result.messages, [
    { role: "User", content: "First prompt" },
    { role: "Lumo", content: "First **reply**" },
    { role: "User", content: "Follow-up" },
    { role: "Lumo", content: "Second reply" },
  ]);
});

test("parseLumoExportJson handles cycles and invalid payloads safely", () => {
  assert.equal(parseLumoExportJson(null), null);
  assert.equal(parseLumoExportJson({}), null);
  assert.equal(
    parseLumoExportJson({ current_node: "missing", mapping: {} }),
    null,
  );

  const cyclic = {
    title: "Cyclic",
    current_node: "a",
    mapping: {
      a: {
        id: "a",
        parent: "b",
        message: {
          author: { role: "assistant" },
          content: { content_type: "text", parts: ["Reply A"] },
        },
      },
      b: {
        id: "b",
        parent: "a",
        message: {
          author: { role: "user" },
          content: { content_type: "text", parts: ["Prompt B"] },
        },
      },
    },
  };

  const result = parseLumoExportJson(cyclic);
  assert.deepEqual(result.messages, [
    { role: "User", content: "Prompt B" },
    { role: "Lumo", content: "Reply A" },
  ]);
});

test("mergeLumoHybridMedia merges DOM images into attachment placeholders and empty user turns", () => {
  const jsonResult = {
    title: "With Images",
    url: "https://lumo.proton.me/u/2/c/abc",
    metadata: { Source: "Lumo", Method: "Export", Model: "lumo-lite (fast)" },
    messages: [
      { role: "User", content: "u know this place ?" },
      { role: "Lumo", content: "I cannot see it." },
      { role: "User", content: "" },
      {
        role: "Lumo",
        content: "Here it is:\n\n![Generated image](attachment:7bf2ea35-1234)",
      },
    ],
  };

  const domMessages = [
    {
      role: "User",
      content:
        "![upload.png](blob:https://lumo.proton.me/111)\n\nu know this place ?",
    },
    { role: "Lumo", content: "I cannot see it." },
    {
      role: "User",
      content: "![second.png](blob:https://lumo.proton.me/222)",
    },
    {
      role: "Lumo",
      content:
        "Here it is:\n\n![Generated image](blob:https://lumo.proton.me/333)",
    },
  ];

  const merged = mergeLumoHybridMedia(jsonResult, domMessages);
  assert.equal(merged.metadata.Method, "Hybrid");
  assert.equal(merged.metadata.Warning, undefined);
  assert.match(
    merged.messages[0].content,
    /blob:https:\/\/lumo\.proton\.me\/111/,
  );
  assert.match(
    merged.messages[2].content,
    /blob:https:\/\/lumo\.proton\.me\/222/,
  );
  assert.equal(
    merged.messages[3].content,
    "Here it is:\n\n![Generated image](blob:https://lumo.proton.me/333)",
  );
});

test("mergeLumoHybridMedia warns when attachment placeholder cannot be resolved from DOM", () => {
  const jsonResult = {
    title: "Partial Media",
    url: "https://lumo.proton.me/u/2/c/abc",
    metadata: { Source: "Lumo", Method: "Export" },
    messages: [
      {
        role: "Lumo",
        content: "![Generated image](attachment:7bf2ea35-missing)",
      },
    ],
  };

  const merged = mergeLumoHybridMedia(jsonResult, []);
  assert.equal(merged.metadata.Method, "Export");
  assert.match(merged.metadata.Warning, /images or attachments/i);
  assert.match(merged.messages[0].content, /attachment:7bf2ea35-missing/);
});

test("mergeLumoHybridMedia aligns sparse DOM Maps by original data-index instead of array position", () => {
  const jsonResult = {
    title: "Sparse Virtual",
    url: "https://lumo.proton.me/u/2/c/abc",
    metadata: { Source: "Lumo", Method: "Export" },
    messages: [
      { role: "User", content: "" },
      {
        role: "Lumo",
        content: "Earlier reply\n\n![Early image](attachment:early)",
      },
      { role: "User", content: "Later prompt" },
      {
        role: "Lumo",
        content: "Later reply\n\n![Late image](attachment:late)",
      },
    ],
  };

  // Simulate partial virtualized DOM where only indices 2 and 3 were rendered
  const sparseDom = new Map([
    [2, { role: "User", content: "Later prompt" }],
    [
      3,
      {
        role: "Lumo",
        content:
          "Later reply\n\n![Late image](blob:https://lumo.proton.me/late)",
      },
    ],
  ]);

  const merged = mergeLumoHybridMedia(jsonResult, sparseDom);
  assert.equal(merged.metadata.Method, "Hybrid");
  assert.equal(merged.messages[0].content, "");
  assert.match(merged.messages[1].content, /attachment:early/);
  assert.match(
    merged.messages[3].content,
    /blob:https:\/\/lumo\.proton\.me\/late/,
  );
  assert.match(merged.metadata.Warning, /images or attachments/i);
});
