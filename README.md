# pixel-kit-factory

Autonomous, license-safe, self-verifying **public monorepo** that discovers, architects, bug-fixes, performance-optimizes, visually verifies (3-step gate), and opens review-ready Draft Pull Requests for:

1. **High-craft animated React components** (`bots/component-bot`) — shipped in 4 variants (`TS-TW`, `JS-TW`, `TS-CSS`, `JS-CSS`) plus `demo.tsx`, `meta.json`, and `prompt.md`.
2. **Complete multi-section website templates** (`bots/site-bot`) — composed from 3–5 verified registry components with modular sections, `xray.json`, `prompt.md`, `meta.json`, and a standalone downloadable starter `.zip`.

This repository supplies open-source artifacts to the private `pixel-kit` platform repo, which pulls approved items from `pixel-kit-factory/main` at Cloudflare Pages build time and reviews pending Draft PRs via its `Ctrl + Shift + A` Super Admin Drawer. See [docs/private-pixel-kit-bridge.md](./docs/private-pixel-kit-bridge.md) and [RULES.md](./RULES.md).

---

## Architecture

```text
  seed-catalog.json / CLI (--mode mit | create | discover) / GitHub Actions
                                      │
                                      ▼
                     ┌─────────────────────────────────┐
                     │        duplicate-guard.ts       │
                     │  index.json + LIVE_REGISTRY_URL │
                     │  + open bot/* PRs + processed   │
                     │  (slug | canonical URL | >=0.72)│
                     └───────────────┬─────────────────┘
                                     │ unique
                                     ▼
                ┌──────────────────────────────────────────┐
                │   license-guard.ts  OR  ssrf-guard.ts    │
                │  (MIT/Apache/BSD/ISC)  (ref metrics only)│
                └────────────────────┬─────────────────────┘
                                     │
                                     ▼
          ┌──────────────────────────────────────────────────────┐
          │                    llm-router.ts                     │
          │  Tier A: NVIDIA NIM (Nemotron 3 Ultra, thinking)     │
          │          12 RPM token bucket + 1.5–3s jitter         │
          │  Tier B: TokenRouter -> NIM Qwen Coder -> Gemini Txt │
          └──────────────────────────┬───────────────────────────┘
                                     │ artifacts written to registry/
                                     ▼
   ╔══════════════════════ 3-STEP VERIFICATION GATE ══════════════════════╗
   ║ Step 1  static-guard.ts       License + sync-sandbox + tsc + eslint  ║
   ║                               + vite build + WebGL/hygiene scan      ║
   ║ Step 2  playwright-harness.ts Ephemeral preview + console/overflow   ║
   ║                               + t100/t900/hover pngjs pixel diffs    ║
   ║ Step 3  vision-judge.ts       Tier C: Gemini Vision rubric >= 8/10   ║
   ║         (up to 2 repair loops fed back to Tier A; else discard)      ║
   ╚═════════════════════════════════╤════════════════════════════════════╝
                                     │ PASS (>= 8/10)
                                     ▼
                     ┌─────────────────────────────────┐
                     │         pr-publisher.ts         │
                     │  branch: bot/<type>-<slug>      │
                     │  registry/previews/<slug>/*.png │
                     │  Draft PR + PIXEL_KIT_META JSON │
                     └───────────────┬─────────────────┘
                                     │
             ┌───────────────────────┴───────────────────────┐
             ▼                                               ▼
  Private pixel-kit Admin Drawer                  Cloudflare Pages prebuild
  (Ctrl+Shift+A reads Draft PRs,                  (fetches main/registry/*
   approves/merges via GITHUB_PAT)                 at build time, $0 DB)
```

---

## Multi-LLM Routing Table

| Tier | Role | Provider | Default Model | Env Override | Notes |
| --- | --- | --- | --- | --- | --- |
| **A** | Primary heavy codegen, GLSL shaders, motion architecture, bug-fixing & repairs | NVIDIA NIM | `nvidia/nemotron-3-ultra-550b-a55b` | `NVIDIA_PRIMARY_MODEL` | Sends `chat_template_kwargs: { enable_thinking: true }`, `reasoning_effort: "high"` for architecture/audit and `"medium"` for variant conversion/repairs. Capped at **12 RPM** with `1500–3000ms` jitter. |
| **B1** | Fallback 1 (on 429 / 5xx / timeout) | TokenRouter (optional) | `deepseek-chat` (or `deepseek-reasoner`) | `TOKENROUTER_BASE_URL`, `TOKENROUTER_API_KEY`, `TOKENROUTER_MODEL` | Cleanly skipped if env vars are unset. |
| **B2** | Fallback 2 | NVIDIA NIM secondary coder | `qwen/qwen3-coder-480b-a35b-instruct` | `NVIDIA_FALLBACK_MODEL` | Shares the NVIDIA NIM token bucket. |
| **B3** | Fallback 3 | Google Gemini Text (`@google/genai`) | `gemini-3.8-flash` | `GEMINI_TEXT_MODEL` | Last text fallback before failing the item cleanly. |
| **C** | Multimodal Vision Judge (Step 3 screenshots **only**) | Google Gemini AI Studio (`@google/genai`) | `gemini-3.8-flash` | `GEMINI_VISION_MODEL` | Never used for bulk codegen; independent evaluator because Nemotron 3 Ultra is text-only. |

### Safety Valves
- `MAX_LLM_CALLS_PER_RUN` (default `25`) — hard global cap per run.
- `MAX_RETRIES_PER_ITEM` (`2`) — hard cap on automated repair passes.
- Automatic secret redaction across all stdout/stderr logs.
- Strict Zod schema validation + malformed JSON repair on all structured LLM outputs.

---

## Local Setup

```bash
# 1. Install root + sandbox workspace dependencies
npm install

# 2. Configure environment variables (never commit .env)
cp .env.example .env

# 3. Install Playwright Chromium if not already cached
npx playwright install chromium

# 4. Sync registry into sandbox & rebuild registry/index.json
npm run sync

# 5. Run unit tests
npm test

# 6. Typecheck, lint, and build sandbox
npm run typecheck
npm run lint
npm run build:sandbox

# 7. Launch sandbox locally
npm run dev:sandbox
```

### Sandbox Routes
- `/` — Index of all synced components and templates
- `/sandbox/component/:category/:slug` — `#060010` dark stage with live `propsSchema` controls and Replay trigger
- `/sandbox/template/:slug` — Full-viewport template preview

---

## CLI Reference

### Component Bot (`bots/component-bot`)
```bash
# Audit, optimize, and import a verified MIT/Apache-2.0/BSD-3-Clause/ISC component
npm run bot:component -- --mode mit --repo <owner/repo> --path <file> --category <Category> [--name <CustomName>]

# Architect an original flagship component from scratch
npm run bot:component -- --mode create --category <Backgrounds|Text|Animations|Components|Micro> --concept "<detailed concept>" [--ref "<optional inspiration URL>"]

# Discover up to 1-3 unprocessed items from bots/component-bot/seed-catalog.json
npm run bot:component -- --mode discover --limit <1-3>

# Local dry run (no git branch / push / PR)
npm run bot:component -- --mode create --category Backgrounds --concept "..." --no-push

# Local offline harness smoke test (verifies full 4-variant + 3-step pipeline without LLM API keys)
npm run bot:component -- --offline-smoke --no-push
```

### Site Bot (`bots/site-bot`)
```bash
# Build a multi-section template composing 3-5 verified registry components
npm run bot:site -- --name <slug> --style "<aesthetic & industry>" [--ref "<optional inspiration URL>"]

# Import & upgrade a verified MIT/Apache-2.0/BSD-3-Clause/ISC site repo
npm run bot:site -- --mode mit-import --repo <owner/repo>

# Discover an unprocessed template concept from bots/site-bot/seed-catalog.json
npm run bot:site -- --mode discover --limit 1

# Local offline harness smoke test (composes real template + .zip from verified registry components)
npm run bot:site -- --offline-smoke --no-push
```

---

## GitHub Actions Secrets & Variables

Configure these under **Settings → Secrets and variables → Actions** in `pixel-kit-factory`:

| Secret / Variable | Required | Purpose |
| --- | --- | --- |
| `NVIDIA_API_KEY` | Yes (for live runs) | Tier A (`nvidia/nemotron-3-ultra-550b-a55b`) and Tier B2 (`qwen/qwen3-coder-480b-a35b-instruct`) |
| `GEMINI_API_KEY` | Yes (for Step 3 & Tier B3) | Tier C Vision Judge + Tier B3 fallback via `@google/genai` |
| `TOKENROUTER_BASE_URL` | Optional | Base URL for TokenRouter OpenAI-compatible endpoint (Tier B1) |
| `TOKENROUTER_API_KEY` | Optional | API key for TokenRouter (Tier B1 skipped cleanly if unset) |
| `TOKENROUTER_MODEL` | Optional | Override default `deepseek-chat` (e.g. `deepseek-reasoner`) |
| `NVIDIA_PRIMARY_MODEL` | Optional | Override `nvidia/nemotron-3-ultra-550b-a55b` |
| `NVIDIA_FALLBACK_MODEL` | Optional | Override `qwen/qwen3-coder-480b-a35b-instruct` |
| `GEMINI_TEXT_MODEL` | Optional | Override `gemini-3.8-flash` |
| `GEMINI_VISION_MODEL` | Optional | Override `gemini-3.8-flash` |
| `LIVE_REGISTRY_URL` | Optional | Public URL of live `pixel-kit` `registry.json` for cross-repo duplicate blocking |
| `MAX_LLM_CALLS_PER_RUN` | Optional | Hard per-run cap (default `25`) |
| `GITHUB_TOKEN` | Built-in | Automatically provided by Actions with `contents: write` and `pull-requests: write` |

> **CRITICAL SECURITY WARNING — NEVER IP-WHITELIST CI API KEYS:**
> Ephemeral GitHub Actions runners (`ubuntu-latest`) execute on dynamically assigned cloud IP addresses that change on every workflow run. **NEVER enable IP allowlisting / IP whitelisting** on `NVIDIA_API_KEY`, `GEMINI_API_KEY`, `TOKENROUTER_API_KEY`, or any other secret consumed by GitHub Actions — doing so will cause intermittent or total `401`/`403` authentication failures. Use scoped project keys, hard spending/quota caps, and log redaction instead.

---

## Project Layout

```text
pixel-kit-factory/
├── RULES.md                        # License, craft, 3-step gate, and anti-duplicate rules
├── README.md                       # Architecture, routing table, setup, and CLI reference
├── scripts/sync-sandbox.mjs        # Rebuilds registry/index.json & sandbox dynamic imports
├── bots/
│   ├── shared/                     # Router, limiter, guards, Playwright harness, Vision judge, PR publisher
│   ├── component-bot/              # MIT importer, original creator, catalog discovery CLI
│   └── site-bot/                   # Multi-section composer, xray.json, starter .zip bundler CLI
├── sandbox/                        # Vite + React 19 + TS + Tailwind v4 verification stage
├── registry/                       # index.json, processed-sources.json, components/, templates/, previews/
├── docs/private-pixel-kit-bridge.md# Cloudflare Pages prebuild + Ctrl+Shift+A Admin API bridge
├── tests/                          # Vitest unit tests
└── .github/workflows/              # Throttled component-factory.yml & site-factory.yml
```

## License

Original factory infrastructure and bot-created artifacts are released under the **MIT License**. Imported third-party components retain their original permissive license attribution inside each item's `meta.json`.
