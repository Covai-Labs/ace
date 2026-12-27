# AI Chat Exporter - Development Guide

This guide covers setting up, building, and contributing to the AI Chat Exporter extension.

## Prerequisites

- **Node.js 20+** with npm

## Development

### Install dependencies

```bash
npm install
```

### Run in development mode with auto-reload

```bash
npm run dev
```

Opens a Chromium browser with the extension loaded and hot-reload.

### Build production bundles

```bash
npm run build          # Chromium (Chrome, Edge, Brave) -> .output/chrome-mv3
npm run build:firefox  # Firefox MV3 -> .output/firefox-mv3
npm run build:safari   # Safari MV3, experimental -> .output/safari-mv3
```

To create distributable `.zip` archives:

```bash
npm run zip         # .output/*.zip for Chromium targets
npm run zip:firefox # .output/*.zip for Firefox
npm run zip:safari  # .output/*.zip for Safari
```

### Load the unpacked build

- **Chromium:** Load the `.output/chrome-mv3` folder at `chrome://extensions/`.
- **Firefox:** Load `.output/firefox-mv3/manifest.json` at `about:debugging#/runtime/this-firefox`.
- **Safari:** Load the `.output/safari-mv3` folder in Settings → Developer → Add Temporary Extension.

### Run tests, lint, and formatting

```bash
npm test
npm run lint
npm run format:check
```

### Add or update a platform parser

Platform parsers live directly in `packages/decant-core/ai/`. If an AI chat interface
changes its DOM or you want to add support for a new platform:

1. Locate or create the parser file in `packages/decant-core/ai/<platform>.js`.
2. Add or update test fixtures in `packages/decant-core/tests/fixtures/` and add test coverage in `packages/decant-core/tests/`.
3. If adding a new platform, register metadata in `packages/decant-core/data/platforms.json` and run `npm run sync:platforms --workspace=packages/decant-core`.
4. Run `npm test && npm run lint && npm run format:check` to verify all tests and style checks pass before committing.

## Website & Platform Guides (`ace.covai.org`)

The official documentation and guide site is located in `web/` and built with [Astro](https://astro.build):

- **Dynamic Guide Pages (`web/src/pages/[slug].astro`)**: Generates individual platform export guides and step-by-step export instructions for all supported AI platforms that don't have dedicated hand-crafted pages.
- **Platform Metadata (`web/src/data/platform-details.ts`)**: Defines platform-specific copy, key features, and tailored FAQs.
- **Guides Index (`web/src/data/guides.ts`)**: Feeds `guides.html` with links to every platform guide and export format walkthrough.
- **Local Dev**: Run `cd web && npm run dev` to start the Astro development server at `http://localhost:4321`.
- **Static Build**: Run `cd web && npm run build` to compile the static site into `web/dist/`.

## Project Structure

```
├── entrypoints/          # WXT entry points (background, content script, popup, sidepanel)
├── content/              # Content-script logic
│   ├── parsers/          # Platform-specific AI chat parsers
│   ├── formatters/       # Markdown, JSON, HTML, Image, Doc formatters
│   ├── utils/            # Parser & DOM helpers
│   └── lib/              # Third-party libraries (Turndown, Prism, KaTeX)
├── popup/                # Extension popup UI
├── sidepanel/            # Browser side panel UI (Chromium)
├── options/              # Extension preferences page UI
├── schemas/              # JSON export schemas (v1)
├── tests/                # Node test suite + DOM fixtures
├── public/               # Static assets copied into the build
├── wxt.config.ts         # WXT extension configuration
└── web/                  # Marketing site source (Astro, builds to web/dist/)
```

For general information about the extension, installation, and usage, see [README.md](./README.md).
For contribution guidelines and licensing terms, see [CONTRIBUTING.md](./.github/CONTRIBUTING.md).
