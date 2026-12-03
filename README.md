# DiffLens — Private Text, Code & JSON Diff Checker

A completely free, privacy-first, zero-backend side-by-side and unified diff tool running 100% locally inside your browser — safe for confidential source code, API responses, and `.env` configurations.

## Features
- **Side-by-Side & Unified Views**: Aligned split view with line numbers and GitHub-style unified view.
- **Inline Word-Level Highlighting**: Highlights the exact changed words/values inside modified lines.
- **JSON Smart Mode**: Recursively sorts JSON keys and formats both sides before diffing so key-order noise disappears.
- **Smart Filters & Hunk Navigation**: Ignore whitespace, ignore case, collapse unchanged lines (`Only Changes`), and jump directly between changes (`↑ Prev` / `↓ Next`).
- **Drag-and-Drop Files & Exports**: Drop or browse local files on either side, swap sides, copy/download Git-compatible `.diff` patches, or export a standalone printable HTML report.

## Development & Build
```bash
npm install
npm run dev            # Local dev server (http://localhost:4202)
npm test               # Run Vitest unit suite
npm run build          # Production build -> dist/
npm run build:gh-pages # Production build for https://halim-azizi.github.io/difflens/
```

## License
MIT ([LICENSE](LICENSE))
