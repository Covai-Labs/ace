import assert from "node:assert/strict";
import { test } from "node:test";
import { parseLumoExportJson } from "../ai/lumo.js";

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
