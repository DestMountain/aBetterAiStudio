# Repository Guidelines

## Project Structure & Module Organization

- `manifest.json`: Chrome Extension (Manifest V3) entry.
- `contentScript.js`: Runs in pages/iframes to power hover/select and the in-page bottom-right toolbar.
- `popup.html` / `popup.js` / `popup.css`: Extension Popup (settings + injection/status hints).
- `docs/`: Usage notes and design rationale (start with `docs/chrome-extension.md`).

## Build, Test, and Development Commands

- `npm test`: Runs lightweight checks (syntax validation).
- `npm run check`: Same as above; uses `node --check` on `contentScript.js` and `popup.js`.
- Load locally: `chrome://extensions/` → enable Developer mode → “Load unpacked” → select the repo root (the folder containing `manifest.json`).

## Coding Style & Naming Conventions

- JavaScript: 2-space indentation; prefer `const`/`let`; avoid new dependencies unless necessary for extension runtime.
- Messaging: keep `postMessage` payloads explicit and backward-tolerant (add fields without breaking old ones).
- UI strings: prefer Chinese copy for end-user UI; keep internal identifiers in English.

## Testing Guidelines

- No automated browser harness yet. Before submitting changes, manually verify:
  - Element selection (hover highlight + click select).
  - Selection persistence + clear (`ESC` and “清除”).
  - Cross-frame selection on pages that render content in iframes (e.g., Google AI Studio preview).

## Commit & Pull Request Guidelines

- Commits: use `scope: summary` (e.g., `extension: support iframe selection`); keep messages action-oriented.
- PRs: include a short description, verification steps, and screenshots/GIFs for UI changes; link related issues when applicable.

## Security & Configuration Tips

- The extension requires broad URL access and frame injection; keep permissions minimal and document any permission changes in the PR.
- Do not add telemetry or background data collection; prompts should only reflect what the user selected.
