# Sidecar

Sidecar is a local-first desktop AI Context Manager for software repos. It builds context packs, captures prompts/intents, and generates reusable AI briefs.

## Stack

- Electron with secure renderer defaults (`contextIsolation`, `sandbox`)
- Vite + React + TypeScript + Tailwind CSS
- Project-local sidecar store files as source of truth
- Optional local SQLite cache is not required for correctness

## Development

```bash
npm install
npm run dev
```

## Build

```bash
npm run build
```

## Build macOS .app

```bash
npm install
npm run dist:mac
```

Output goes to `release/` (DMG + ZIP). Use `npm run dist` for the current platform.

## Build Windows installer

```bash
npm install
npm run dist:win
```

Output goes to `release/` (NSIS installer + ZIP).

## Tests

```bash
npm run test
```

## Project-Local Sidecar Stores

Each pack has a chosen **Sidecar Store Path**.
Default suggestion is `<repoRoot>/.sidecar`, but you can store it elsewhere.

Sidecar writes these files in that folder:

- `pack.json`
- `bullets.ndjson`
- `prompts.ndjson`
- `outputs.ndjson`
- `work.ndjson`
- `intents.ndjson`
- `pinned_files.json`
- `scan_facts.json`
- `.sidecarignore`
- `README.import.md` (optional, currently not required)

## Timeline-First Workflow

Use the **Lens** switcher in the main workspace:

- `Timeline` (default): event history and detailed editing flow
- `Snapshot`: deterministic one-page project snapshot for sharing

Timeline remains the primary working surface:

- center panel: timeline list (prompts + outputs + summaries)
- right panel: full item details (content, metadata, linked outcomes)
- top toolbar: search, type/anchor/thread filters, range selection, summarize

Timeline supports:

- lightweight prompt threading (`thread_id`)
- range selection modes: last N, date range, anchor+last N, manual multi-select
- deterministic outcome chips (+constraints, +do-not, +open question, +linked intent, +outputs)
- summary events persisted as `summaries.ndjson`

## Snapshot Lens

Snapshot is a deterministic, no-LLM project briefing page generated from existing sidecar data:

- pack header (goal, paths, generated time)
- status strip (last activity, 7-day activity counts, open work, redactions)
- current guardrails (constraints, do-nots)
- open work (intents grouped by anchor, open questions)
- recent highlights (prompts, outputs, summaries)
- key facts and pinned files

Export options:

- copy snapshot markdown to clipboard
- save snapshot markdown (default to `<storePath>/snapshot-YYYYMMDD-HHMM.md`, with overwrite confirmation)

## Quick Brief

Quick Brief is the fastest bridge from Sidecar to any coding agent.

- one-click action from the workspace header (`Quick Brief`)
- keyboard shortcut: `Cmd/Ctrl+B`
- opens a preview modal with deterministic, redacted markdown
- includes a one-click copy action from the modal

Quick Brief includes:

- pack header + goal + generated timestamp
- constraints and do-nots
- open intents (focused, limited)
- open questions
- recent prompts and recent agent outputs (truncated)
- final instruction block for the assistant

## Context File (`sidecar.md`)

Sidecar can generate a canonical project context file for humans and AI agents:

- default path: `<repoRoot>/sidecar.md`
- fallback path: `<sidecarStorePath>/sidecar.md` if root is not writable
- generated deterministically from sidecar data (no LLM calls)
- redacted and size-limited for safe repo sharing
- `sidecar.md` is the best first-read context file for future AI agents; it summarizes the current app state and the implementation guidelines/history captured so far

Pack Settings includes a **Context File** section:

- `Change...` to pick a file path
- `Update sidecar.md` to regenerate manually
- `Open file` to reveal the current file path
- `Auto-update sidecar.md` toggle (off by default)

When auto-update is enabled, Sidecar regenerates after relevant timeline changes
(prompts, outputs, summaries, bullets, intents, work items) using a debounced write.

## Work Items

Work Items are lightweight, contextual implementation notes (not a full task manager).

- capture from timeline toolbar or prompt/output details
- statuses only: `open`, `doing`, `done`, `dropped`
- stored as append-only events in `work.ndjson`:
  - `work.created`
  - `work.status_changed`
  - `work.dropped`
- shown in:
  - the dedicated `Work` lens
  - timeline events
  - snapshot open-work section

## Agent Outputs

Sidecar treats pasted AI coding agent outputs as first-class timeline artifacts.
Use them for code reviews, plans, analyses, and recommendations, with optional linking to a source prompt.

- capture from prompt details (`Attach Output`) or timeline toolbar (`Capture Output`)
- stored as append-only `output.captured` events in `outputs.ndjson`
- shown as timeline entries with source badges (tool + mode), redaction badges, and truncation warnings
- prompt details show linked outputs for fast navigation
- summarization briefs can include outputs (linked-only or all)

### Output safety and limits

- redaction is applied before any output write
- output content is size-limited (default 200KB); oversized content is truncated and marked
- no unredacted output content is written to the sidecar store

## Summarization Briefs (No LLM Integration)

Sidecar generates a tool-agnostic markdown brief from selected timeline prompts.
It does not call an LLM API; it only prepares copy/paste prompt text.

You can:

- generate a summary brief with preset + toggles
- copy to clipboard
- save as a shareable summary event (`summary.created`) in `summaries.ndjson`
- include agent outputs (optionally only those linked to selected prompts)

### Git sharing

For shareable context, keep the store in-repo and commit `.sidecar/`.
Events are append-only NDJSON for merge-friendly history (`prompts.ndjson`, `outputs.ndjson`, `bullets.ndjson`, `intents.ndjson`, `summaries.ndjson`).

### .sidecarignore

Supports basic `.gitignore`-style patterns:

- comments with `#`
- blank lines ignored
- examples: `node_modules/`, `vendor/`, `*.pem`, `.env`, `secrets/**`, `**/dist/**`

Rules apply to scanning and pinning; ignored paths are blocked with UI feedback.

### Redaction

Redaction runs in the **main process before writing any sidecar file**.
Sensitive patterns (keys, JWTs, private keys, password/token/api-key forms) are replaced with `[REDACTED:<KIND>]`.

Do not disable redaction unless you fully understand the risk of writing secrets to disk.

## Data storage locations

- Sidecar project data: chosen per pack (`.sidecar` or custom folder)
- App registry cache:
  - macOS: `~/Library/Application Support/sidecar/packs-registry.json`
  - Windows: `%APPDATA%/sidecar/packs-registry.json`
  - Linux: `~/.config/sidecar/packs-registry.json`
