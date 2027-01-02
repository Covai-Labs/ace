# PKM & Note-Taking Apps

ACE can send any extracted AI conversation directly to your note-taking app using 1-click URI schemes (no cloud sync, no API keys).

Open **Transfer** in ACE, pick your app, and click **Transfer**. Your browser may ask for permission to open the desktop app.

> **Note:** For Obsidian, Logseq, Bear, and NotePlan, the conversation title is passed separately, so the duplicate top-level `# Title` heading is removed from the body. Drafts receives the cleaned title as a `# Title` heading inside `text`. Characters invalid in filenames or note links are stripped from the title.

---

## Obsidian

- **Website:** [obsidian.md](https://obsidian.md)
- **URI scheme:** `obsidian://new`
- **How it works:** Creates a new note using the cleaned conversation title as `name` and the Markdown body as `content`.
- **Optional vault:** If you configure a vault name in ACE settings, it is passed via the `vault` parameter; otherwise Obsidian opens your active vault.
- **Web guide:** [ace.covai.org/obsidian-export.html](https://ace.covai.org/obsidian-export.html)

## Logseq

- **Website:** [logseq.com](https://logseq.com)
- **URI scheme:** `logseq://x-callback-url/quickCapture`
- **How it works:** Opens Logseq Quick Capture with the cleaned conversation title as `page` and the Markdown conversation as `content`.

## Bear

- **Website:** [bear.app](https://bear.app)
- **URI scheme:** `bear://x-callback-url/create`
- **How it works:** Creates a new Bear note with the cleaned conversation title as `title` and the Markdown conversation as `text`.

## NotePlan

- **Website:** [noteplan.co](https://noteplan.co)
- **URI scheme:** `noteplan://x-callback-url/addText`
- **How it works:** Adds the Markdown conversation (`text`) to a note named after the cleaned conversation title (`noteTitle`).

## Drafts

- **Website:** [getdrafts.com](https://getdrafts.com)
- **URI scheme:** `drafts://x-callback-url/create`
- **How it works:** Creates a new draft with `# <title>` followed by the Markdown conversation in `text`.

## Apple Notes

Apple Notes has no link for creating notes, so ACE uses a one-time macOS Shortcut instead. See the setup guide:

- **Repo guide:** [docs/apple-notes.md](apple-notes.md)
- **Web guide:** [ace.covai.org/apple-notes.html](https://ace.covai.org/apple-notes.html)

---

## Troubleshooting & Quirks

- **Desktop app required:** The target app must be installed and registered to handle its URI scheme (for example, `obsidian://` or `bear://`).
- **Browser confirmation prompts:** Chromium and Firefox may ask to confirm opening the external app the first time.
- **Very long conversations:** Operating systems and browsers enforce URL length limits on custom URI schemes. If a long chat is truncated or fails to open, try exporting to Markdown or using clipboard transfer instead.
- **Platform availability:** Some apps (such as Bear and Apple Notes Shortcuts) are Apple-platform specific.

Running into trouble or a browser/OS quirk? [Open an issue on GitHub](https://github.com/Covai-Labs/ace/issues) with your OS, browser, and target app.
