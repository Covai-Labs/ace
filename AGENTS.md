# AGENTS.md

## What this repo is

- ACE browser extension (WXT, Manifest V3, vanilla JS) + `packages/decant-core` parser engine + `web/` Astro marketing site.
- Root npm workspace covers only `packages/*`. `web/` is a separate npm project with its own `package-lock.json`; install/build it from inside `web/`.
- There is no static `manifest.json`. WXT generates it from `wxt.config.ts` (permissions, commands, side panel/sidebar, Firefox 143+ settings).

## Prerequisites

- Node >= 26 (`.node-version`, `engines`, CI). The "Node 20+" lines in `DEVELOPMENT.md` are stale.
- `npm install` at the root runs `wxt prepare` and configures git hooks (`.githooks`) via `core.hooksPath`.

## Commands

- `npm run dev` (Chromium) · `npm run dev -- -b firefox`
- `npm run build` -> `.output/chrome-mv3` · `npm run build:firefox` -> `.output/firefox-mv3` · `npm run build:edge`
- `npm test` runs unit suites only: root `tests/*.test.*`, then `packages/decant-core/tests/*.test.js`. No build needed; tests import source directly.
- Single test: `node --test tests/markdown-formatter.test.mjs` or `node --test packages/decant-core/tests/<name>.test.js`
- `npm run lint` · `npm run format:check` · `npm run format` (root + decant-core) · `npm run test:e2e`

## Verification order (matches CI)

`lint` -> `format:check` -> decant `lint` + `sync:check` + `sync:decant-lockfile:check` -> `build` + `build:firefox` -> `test` -> `lint:ext` -> e2e.

- `npm run lint:ext` needs a built `.output/firefox-mv3`.
- E2E needs a built `.output/chrome-mv3`; it does not build for you. Run `npm run test:e2e:install` once, then `npm run test:e2e`.
- Playwright launches the unpacked Chromium build and auto-starts `tests/fixtures-server.mjs` on port 3333. Set `HEADED=1` in the environment for a headed run; update snapshots with `npm run test:e2e:update-snapshots`.

## Architecture

- `entrypoints/content.js` — content script on `<all_urls>`, all frames; imports parsers from the `decant-core` barrel and wires formatters/transfer.
- `entrypoints/background.js` — service worker: commands, context menus, batch export, transfer tabs.
- `entrypoints/{popup,sidepanel,preview,options}/` — UI pages.
- `content/formatters/` — Markdown, JSON, HTML, DOC, image, text, OpenWebUI, continuation. `content/transfer/` — "Continue in..." targets and input injection.
- `packages/decant-core/` — parsers in `ai/<platform>.js`; registration in `detection/detect-platform.js` + `detection/domains.js`; `data/platforms.json` is the single source of platform metadata.
- `schemas/` is the export schema source; `public/schemas/` is the shipped copy exposed via `web_accessible_resources`.

## Gotchas

- `decant-core` is developed here and auto-mirrored to `Covai-Labs/decant` on push. It has its own `package-lock.json`; after editing its `package.json`, run `npm run sync:decant-lockfile` (CI runs `:check`).
- Adding a parser: create `ai/<x>.js` extending `ChatParser`, register it in `ai/index.js` and `detection/detect-platform.js` (plus `domains.js` for a new domain), add a `data/platforms.json` entry, then `npm run sync:platforms --workspace=packages/decant-core`, and add a fixture + test.
- decant-core tests are fixture-based: capture real HTML into `tests/fixtures/` rather than hand-writing DOM strings.
- Platform tables in decant-core docs are generated from `data/platforms.json`. Do not hand-edit them; CI `sync:check` fails on drift.
- Both schema files (`schemas/export-v1.schema.json`, `public/schemas/export-v1.schema.json`) must be updated together; they can drift independently.
- `content/lib/` is vendored (KaTeX, Prism, DOMPurify, html2canvas) and excluded from lint/format. KaTeX/Prism are inlined at build time via `define` in `wxt.config.ts`.
- Translations in `public/_locales/*` are managed through Weblate and may be overwritten by the sync workflow.
- Use Conventional Commits: release-please derives the version and `CHANGELOG.md`. Do not hand-bump them; `tests/version-check.test.mjs` also asserts built manifests match `package.json`.
- The pre-commit hook scans staged files with `tests/secrets.test.mjs`. Fixtures are third-party snapshots, not AGPL, and must never be bundled.

## More context

- `DEVELOPMENT.md` (extension), `packages/decant-core/DEVELOPMENT.md` (parser architecture), `.github/CONTRIBUTING.md` (PR/CLA, fixtures, translations).
