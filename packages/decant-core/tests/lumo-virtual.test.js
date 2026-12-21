import assert from "node:assert/strict";
import { test } from "node:test";
import { parseHTML } from "linkedom";
import { LumoParser } from "../ai/lumo.js";

function installDom(html, url = "https://lumo.proton.me/u/2/c/test-thread") {
  const { window, document, HTMLElement, Node, DOMParser } = parseHTML(html);
  Object.defineProperty(window, "location", {
    value: { href: url },
    configurable: true,
  });
  global.window = window;
  global.document = document;
  global.HTMLElement = HTMLElement;
  global.Node = Node;
  global.DOMParser = DOMParser;
  return { window, document };
}

function createRowElement(document, index, role, text) {
  const row = document.createElement("div");
  row.className = "lumo-message-chain__virtual-row";
  row.setAttribute("data-index", String(index));
  row.setAttribute("data-measured-at-width", "720");

  const item = document.createElement("div");
  item.className = "lumo-chat-item flex";
  item.setAttribute("data-message-role", role);

  const container = document.createElement("div");
  container.className =
    role === "user" ? "user-msg-container" : "assistant-msg-container";

  const content = document.createElement("div");
  content.className =
    role === "user" ? "lumo-markdown" : "progressive-markdown-content";

  const p = document.createElement("p");
  p.textContent = text;
  content.appendChild(p);
  container.appendChild(content);
  item.appendChild(container);
  row.appendChild(item);
  return row;
}

function createGapElement(document) {
  const gap = document.createElement("div");
  gap.className = "lumo-message-chain__gap";
  gap.setAttribute("aria-hidden", "true");
  const skel = document.createElement("div");
  skel.className =
    "lumo-chat-item conversation-message-skeleton conversation-message-skeleton--reserved";
  gap.appendChild(skel);
  return gap;
}

function mountVirtualChain(
  document,
  turns,
  initialStart,
  windowSize,
  opts = {},
) {
  const chain = document.querySelector(".lumo-message-chain");
  const list = chain.querySelector(".lumo-message-chain__virtual-list");
  const rowHeight = opts.rowHeight ?? 200;
  const clientHeight = opts.clientHeight ?? 400;
  const scrollHeight = turns.length * rowHeight;
  let scrollTop =
    opts.initialScrollTop ?? Math.max(0, initialStart * rowHeight);

  const renderRange = (start) => {
    const clampedStart = Math.max(
      0,
      Math.min(turns.length - windowSize, start),
    );
    const end = Math.min(turns.length, clampedStart + windowSize);
    const nodes = [];
    for (let i = 0; i < turns.length; i++) {
      if (i >= clampedStart && i < end) {
        nodes.push(createRowElement(document, i, turns[i].role, turns[i].text));
      } else {
        nodes.push(createGapElement(document));
      }
    }
    list.replaceChildren(...nodes);
    chain.setAttribute("data-rendering-mounted", String(end - clampedStart));
  };

  Object.defineProperty(chain, "clientHeight", {
    get: () => clientHeight,
    configurable: true,
  });
  Object.defineProperty(chain, "scrollHeight", {
    get: () => scrollHeight,
    configurable: true,
  });
  Object.defineProperty(chain, "scrollTop", {
    get: () => scrollTop,
    set: (v) => {
      scrollTop = Math.max(0, Math.min(scrollHeight - clientHeight, v));
    },
    configurable: true,
  });
  chain.scrollTo = ({ top }) => {
    scrollTop = Math.max(0, Math.min(scrollHeight - clientHeight, top));
    const start = Math.floor(scrollTop / rowHeight);
    renderRange(start);
    opts.onScroll?.(scrollTop);
  };

  renderRange(initialStart);
  return {
    chain,
    getScrollTop: () => scrollTop,
  };
}

test("LumoParser scans upward through virtualized rows and restores scroll position", async () => {
  const turns = Array.from({ length: 10 }, (_, i) => ({
    role: i % 2 === 0 ? "user" : "assistant",
    text: `Turn ${i} content`,
  }));

  const html = `<!doctype html><html><head><title>Long Chat - Lumo</title></head><body>
    <div class="conversation-header-title-view"><button>Long Chat</button></div>
    <div class="lumo-message-chain lumo-message-chain--virtual" data-rendering-mode="virtual" data-rendering-total="${turns.length}" data-rendering-mounted="3">
      <div class="lumo-message-chain__virtual-list"></div>
    </div>
  </body></html>`;

  const { document } = installDom(html);
  const startTop = (turns.length - 2) * 200; // at bottom
  const { getScrollTop } = mountVirtualChain(document, turns, 7, 3, {
    rowHeight: 200,
    clientHeight: 400,
    initialScrollTop: startTop,
  });

  const parser = new LumoParser();
  const result = await parser.parse();

  assert.equal(result.title, "Long Chat");
  assert.equal(result.messages.length, turns.length);
  assert.equal(result.metadata.Warning, undefined);
  assert.deepEqual(
    result.messages.map((m) => m.content),
    turns.map((t) => t.text),
  );
  assert.deepEqual(
    result.messages.map((m) => m.role),
    turns.map((t) => (t.role === "user" ? "User" : "Lumo")),
  );
  assert.equal(getScrollTop(), startTop);
});

test("LumoParser scans both directions when starting in the middle of a virtualized thread", async () => {
  const turns = Array.from({ length: 10 }, (_, i) => ({
    role: i % 2 === 0 ? "user" : "assistant",
    text: `Middle turn ${i}`,
  }));

  const html = `<!doctype html><html><head><title>Middle Chat - Lumo</title></head><body>
    <div class="conversation-header-title-view"><button>Middle Chat</button></div>
    <div class="lumo-message-chain lumo-message-chain--virtual" data-rendering-mode="virtual" data-rendering-total="${turns.length}" data-rendering-mounted="3">
      <div class="lumo-message-chain__virtual-list"></div>
    </div>
  </body></html>`;

  const { document } = installDom(html);
  const middleTop = 4 * 200;
  const { getScrollTop } = mountVirtualChain(document, turns, 4, 3, {
    rowHeight: 200,
    clientHeight: 400,
    initialScrollTop: middleTop,
  });

  const parser = new LumoParser();
  const result = await parser.parse();

  assert.equal(result.messages.length, turns.length);
  assert.equal(result.metadata.Warning, undefined);
  assert.deepEqual(
    result.messages.map((m) => m.content),
    turns.map((t) => t.text),
  );
  assert.equal(getScrollTop(), middleTop);
});

test("LumoParser shares an in-flight virtual scan across concurrent parse calls without sharing mutable message objects", async () => {
  const turns = Array.from({ length: 8 }, (_, i) => ({
    role: i % 2 === 0 ? "user" : "assistant",
    text: `Concurrent turn ${i}`,
  }));

  const html = `<!doctype html><html><head><title>Concurrent Chat - Lumo</title></head><body>
    <div class="conversation-header-title-view"><button>Concurrent Chat</button></div>
    <div class="lumo-message-chain lumo-message-chain--virtual" data-rendering-mode="virtual" data-rendering-total="${turns.length}" data-rendering-mounted="3">
      <div class="lumo-message-chain__virtual-list"></div>
    </div>
  </body></html>`;

  const { document } = installDom(html);
  const startTop = (turns.length - 2) * 200;
  const { getScrollTop } = mountVirtualChain(document, turns, 5, 3, {
    rowHeight: 200,
    clientHeight: 400,
    initialScrollTop: startTop,
  });

  const parser = new LumoParser();
  const [first, second] = await Promise.all([parser.parse(), parser.parse()]);

  assert.equal(first.messages.length, turns.length);
  assert.equal(second.messages.length, turns.length);
  assert.notEqual(first.messages, second.messages);
  assert.notEqual(first.messages[0], second.messages[0]);
  first.messages[0].content = "mutated";
  assert.equal(second.messages[0].content, "Concurrent turn 0");
  assert.equal(getScrollTop(), startTop);
});

test("LumoParser skips unknown-role rows but warns on unresolved empty known-role rows", async () => {
  const turns = [
    { role: "user", text: "Hello" },
    { role: "system", text: "   " },
    { role: "assistant", text: "Actual reply" },
  ];

  const html = `<!doctype html><html><head><title>Empty Row Chat - Lumo</title></head><body>
    <div class="conversation-header-title-view"><button>Empty Row Chat</button></div>
    <div class="lumo-message-chain lumo-message-chain--virtual" data-rendering-mode="virtual" data-rendering-total="${turns.length}" data-rendering-mounted="3">
      <div class="lumo-message-chain__virtual-list"></div>
    </div>
  </body></html>`;

  const { document } = installDom(html);
  mountVirtualChain(document, turns, 0, 3, {
    rowHeight: 200,
    clientHeight: 400,
    initialScrollTop: 0,
  });

  const parser = new LumoParser();
  const result = await parser.parse();

  assert.equal(result.messages.length, 2);
  assert.equal(result.metadata.Warning, undefined);
  assert.deepEqual(
    result.messages.map((m) => m.content),
    ["Hello", "Actual reply"],
  );

  // Now test an empty assistant row — must warn rather than silently drop
  const slowTurns = [
    { role: "user", text: "Hello" },
    { role: "assistant", text: "   " },
    { role: "assistant", text: "Actual reply" },
  ];
  mountVirtualChain(document, slowTurns, 0, 3, {
    rowHeight: 200,
    clientHeight: 400,
    initialScrollTop: 0,
  });
  const slowResult = await parser.parse();
  assert.equal(slowResult.messages.length, 2);
  assert.match(slowResult.metadata.Warning, /only rendered 2 of 3 turns/i);
});

test("LumoParser warns when virtualized rows cannot be scrolled into view", async () => {
  const html = `<!doctype html><html><head><title>Partial Chat - Lumo</title></head><body>
    <div class="conversation-header-title-view"><button>Partial Chat</button></div>
    <div class="lumo-message-chain lumo-message-chain--virtual" data-rendering-mode="virtual" data-rendering-total="64" data-rendering-mounted="2">
      <div class="lumo-message-chain__virtual-list"></div>
    </div>
  </body></html>`;

  const { document } = installDom(html);
  const list = document.querySelector(".lumo-message-chain__virtual-list");
  list.replaceChildren(
    createGapElement(document),
    createRowElement(document, 62, "user", "Last question"),
    createRowElement(document, 63, "assistant", "Last answer"),
  );

  const parser = new LumoParser();
  const result = await parser.parse();

  assert.equal(result.messages.length, 2);
  assert.equal(result.messages[0].content, "Last question");
  assert.equal(result.messages[1].content, "Last answer");
  assert.match(result.metadata.Warning, /only rendered 2 of 64 turns/i);
});

test("LumoParser works without data-rendering-total and warns if gaps remain", async () => {
  const html = `<!doctype html><html><head><title>No Total - Lumo</title></head><body>
    <div class="lumo-message-chain lumo-message-chain--virtual" data-rendering-mode="virtual">
      <div class="lumo-message-chain__virtual-list"></div>
    </div>
  </body></html>`;

  const { document } = installDom(html);
  const list = document.querySelector(".lumo-message-chain__virtual-list");
  list.replaceChildren(
    createGapElement(document),
    createRowElement(document, 5, "user", "Prompt 5"),
    createRowElement(document, 6, "assistant", "Reply 6"),
  );

  const parser = new LumoParser();
  const result = await parser.parse();

  assert.equal(result.messages.length, 2);
  assert.match(result.metadata.Warning, /did not render every turn/i);
});
