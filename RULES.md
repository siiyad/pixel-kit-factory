# PIXEL-KIT-FACTORY — Governance Rules & Engineering Contracts

Every human contributor, autonomous bot, and automated workflow operating in `pixel-kit-factory` MUST comply with the four non-negotiable contracts defined in this document. No Draft Pull Request may be opened unless every rule below is satisfied and machine-verified.

---

## 1. License Safety Contract

### Allowed Permissive Licenses (Allowlist Only)
Direct source download, refactoring, bug-fixing, optimization, and redistribution are permitted **only** when the repository passes automated license verification via GitHub's `LICENSE` API **and** raw license-text scanning against one of these four exact SPDX identifiers:

| SPDX Identifier | Status | Requirement |
| --- | --- | --- |
| `MIT` | Allowed | Preserve full copyright notice & license attribution in `meta.json` (`attribution`) |
| `Apache-2.0` | Allowed | Preserve copyright, NOTICE references, and license attribution in `meta.json` |
| `BSD-3-Clause` | Allowed | Preserve copyright, conditions, and disclaimer in `meta.json` |
| `ISC` | Allowed | Preserve copyright & permission notice in `meta.json` |

### Hard-Rejected Licenses & Clauses (Zero Exceptions)
Any candidate repository or file is **immediately rejected before LLM processing** if:
- No `LICENSE` file exists, the GitHub API returns `404`, or SPDX reports `NOASSERTION` / `null` / `unknown`.
- The SPDX ID is not in the allowlist above.
- The raw license text (case-insensitive normalized scan) contains any restrictive or copyleft clause, including:
  - `Commons Clause`
  - `Non-Commercial` / `NonCommercial` / `non-commercial`
  - `GPL` (`GPL-2.0`, `GPL-3.0`, `GNU General Public License`)
  - `AGPL` (`AGPL-3.0`, `Affero General Public License`)
  - `LGPL` (`LGPL-2.1`, `LGPL-3.0`, `Lesser General Public License`)
  - `SSPL` (`Server Side Public License`)
  - `BUSL` (`Business Source License`, `BSL-1.1`)
  - `CC-BY-NC`, `PolyForm`, `Fair Source`, `Prosperity Public License`
  - Any "personal use only", "do not redistribute", or commercial-use restriction clause.

### Clean-Room Rule for Non-Permissive Inspiration Sources
For inspiring non-MIT websites, showcases, or libraries (e.g., React Bits, Awwwards, Codrops experiments with restrictive licenses, commercial component kits):
- **NEVER** fetch, copy, paste, translate, or paraphrase their source code.
- When `--ref <url>` is passed, `ssrf-guard.ts` enforces strict SSRF protection (public `http`/`https` only, private/loopback/metadata IP blocking, bounded body size, redirect checks) and extracts **only** high-level behavioral and visual metadata (dominant color palette hints, layout rhythm, typography scale, motion feel).
- Bots must architect and implement **100% original code from scratch**.

---

## 2. Anti-Slop Craft Standard

Basic CSS opacity/translate wrappers, cookie-cutter SaaS cards, stock-image placeholders, and generic purple-blue AI gradients are hard-rejected. Every artifact must satisfy its category's engineering tier:

### Category Engineering Tiers
| Category | Mandatory Stack & Craft Floor |
| --- | --- |
| `Backgrounds` | Real **`ogl`** WebGL2/GLSL shaders (`Triangle` + `Program` + `Mesh`). Must define `uTime`, `uResolution`, and `uMouse` uniforms, cap DPR (`Math.min(window.devicePixelRatio, 2)`), observe container size via `ResizeObserver`, cancel `requestAnimationFrame` on unmount, remove event listeners, and explicitly dispose the WebGL context (`WEBGL_lose_context`). |
| `Text` | **`gsap`** / **`@gsap/react`** (`useGSAP` with scoped container ref and automatic revert cleanup) for kinetic typography, staggered reveals, mask/clip motion, or split-character choreography. |
| `Animations` | **`motion`** (`motion/react`) using real physics hooks (`useMotionValue`, `useSpring`, `useTransform`, `layoutId`) or `gsap` timelines — never static CSS keyframe fades alone. |
| `Components` | Interactive multi-state UI systems with **`motion`** physics, crisp keyboard focus (`:focus-visible`), accessible ARIA semantics, and responsive layout integrity. |
| `Micro` | High-craft tactile micro-interactions (`motion` springs, pointer-reactive magnetic/tilt/ripple mechanics, crisp SVG geometry, zero layout-thrashing animations). |

### Universal Hygiene Rules (Enforced Automatically)
- **GPU-composited motion only:** Animate `transform` and `opacity`; never use `transition: all` or animate layout dimensions (`width`, `height`, `top`, `left`).
- **Reduced motion:** Every animated component and template MUST respect `prefers-reduced-motion: reduce` (via `matchMedia` / `MotionConfig reducedMotion="user"` / CSS `@media (prefers-reduced-motion: reduce)`), stopping continuous shader loops or falling back cleanly to a high-craft static frame.
- **No external broken media:** Zero broken `<img>` tags, zero unverified hotlinked stock URLs, zero `lorem ipsum` filler copy, and zero fake hardcoded testimonials/metrics disguised as live customer data. Use crisp inline SVG UI graphics and real code-driven visuals.
- **Dark-stage precision:** Components showcase cleanly on Pixel-Kit's `#060010` dark stage with readable contrast (WCAG AA minimum), restrained color accents, and zero horizontal overflow (`overflow-x: clip` — never `100vw` hacks).
- **Security hygiene:** Zero `eval`, `new Function`, `dangerouslySetInnerHTML`, unsanitized URLs, hardcoded API keys, or secret leakage in logs.
- **Complete 4-variant artifact set (components):** Every component ships `TS-TW/<Slug>.tsx`, `JS-TW/<Slug>.jsx`, `TS-CSS/<Slug>.tsx` + non-empty `TS-CSS/<Slug>.css`, `JS-CSS/<Slug>.jsx` + non-empty `JS-CSS/<Slug>.css`, `demo.tsx`, `meta.json` (with 4–6 interactive `propsSchema` controls), and `prompt.md`.
- **Complete modular artifact set (templates):** Every site template genuinely imports **3–5 verified components** from `registry/components/`, ships modular sections (`Navbar`, `Hero`, `LogoStrip`, `BentoFeatures`, `InteractiveShowcase`, `Pricing`, `Footer`, `TemplatePage`), `xray.json`, `prompt.md`, `meta.json`, and a valid standalone `<slug>.zip` starter bundle.

---

## 3. Three-Step Verification Mandate

No Draft PR may be created unless all three sequential gates pass with recorded evidence:

1. **Step 1 — Static, License, Build & Hygiene Gate (`static-guard.ts`)**
   - License allowlist + raw clause scan (for `mit` / `mit-import` modes).
   - `node scripts/sync-sandbox.mjs` regenerates typed imports and `registry/index.json`.
   - `tsc --noEmit` passes with zero TypeScript errors.
   - `eslint` passes with zero errors on generated and repository code.
   - `sandbox/` Vite production build passes with zero errors.
   - Automated hygiene scan verifies: no `eval`/`new Function`, no `dangerouslySetInnerHTML`, no broken/forbidden remote URLs, no `transition: all`, `prefers-reduced-motion` present, non-empty `.css` variants, and for `Backgrounds`: `ogl` imports, `uTime`, `uResolution`, `uMouse`, DPR cap `<= 2`, `ResizeObserver`, `cancelAnimationFrame`, and `WEBGL_lose_context`.

2. **Step 2 — Playwright Runtime & Motion Proof Gate (`playwright-harness.ts`)**
   - Serves the built `sandbox/` app on an ephemeral localhost port (`127.0.0.1:0` / random free port).
   - **Components:** Tests `/sandbox/component/<category>/<slug>` at `1280×800` and `390×844`. Fails immediately on any `console.error`, `pageerror`, broken `<img>`, zero-area root bounding box, or horizontal overflow. Captures `t100.png` (100 ms), `t900.png` (900 ms), and `hover.png` (after smooth synthetic mouse sweep + click across the canvas). Computes real PNG pixel-diff percentages (`pngjs`) proving non-blank visual variance and real temporal/hover motion delta above threshold.
   - **Templates:** Tests `/sandbox/template/<slug>` at `1440×900` (desktop) and `390×844` (mobile) full-page screenshots (`desktop.png`, `mobile.png`). Asserts `document.documentElement.scrollWidth <= window.innerWidth` on both viewports, zero console/page errors, zero broken images, and verifies interactive sections mount cleanly.

3. **Step 3 — Independent Gemini Vision Critique Gate (`vision-judge.ts`)**
   - Because the primary coder (Nemotron 3 Ultra) is text-only, screenshots and metadata are judged independently by Google Gemini Vision (`@google/genai`).
   - Rubric (1–10 each):
     1. Visual Craft & Polish
     2. Motion / Interactivity Evidence (`t100` -> `t900` -> `hover`)
     3. Typography, Contrast & Dark-Theme Restraint
     4. Responsiveness & Layout Integrity
   - **Pass threshold:** `overallScore >= 8` (and no hard-fail defects).
   - **Repair loop:** Failing items receive `concreteFixInstructions` fed back to Nemotron 3 Ultra (up to `MAX_RETRIES_PER_ITEM = 2` repair passes), re-running Steps 1–3 each time.
   - **Discard rule:** If an item still scores `< 8` after 2 repair loops, it is **discarded completely** — never opened as a PR.

---

## 4. Anti-Duplicate Mandate

Before making **any** expensive LLM call, every candidate must pass `duplicate-guard.ts`, which merges four live registries:
1. Local `registry/index.json`
2. Optional remote `LIVE_REGISTRY_URL` (private `pixel-kit` production `registry.json`)
3. Open `bot/*` Pull Requests on this GitHub repository (via GitHub REST API)
4. Local `registry/processed-sources.json` (tracks previously approved, rejected, or discarded candidates)

A candidate is rejected immediately if **any** of the following matches:
- Exact normalized slug match
- Canonical source URL or `owner/repo` + file path match
- Normalized name / concept / tag trigram **Dice coefficient >= `0.72`** (with abbreviation normalization so pairs like `MagneticButton` vs `MagnetBtn` are reliably caught)

---

## 5. Automation Safety & Cost Controls

- Hard per-run LLM request cap (`MAX_LLM_CALLS_PER_RUN`, default `25`).
- Hard per-item repair cap (`MAX_RETRIES_PER_ITEM = 2`).
- Local token-bucket rate limiter capped at **12 RPM** for NVIDIA NIM (below the 40 RPM free tier), with `1500–3000ms` random jitter and `Retry-After` honoring.
- Throttled GitHub Actions schedules (every 48 hours for components with `limit: 2`; weekly for sites with `limit: 1`). Never configure aggressive infinite loops.
- All API keys and auth headers are automatically redacted from logs. Never IP-whitelist keys used in ephemeral GitHub Actions runners.
