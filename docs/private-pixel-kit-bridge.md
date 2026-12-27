# Private `pixel-kit` Bridge Integration Guide

This guide connects the **public** `pixel-kit-factory` monorepo to your **private** `pixel-kit` Cloudflare Pages platform with:
- **$0/month database cost** (static JSON pulled directly from `pixel-kit-factory/main` at build time)
- **Human-in-the-loop review** inside the hidden `Ctrl + Shift + A` Super Admin Drawer
- **One-click Approve / Reject** backed by server-side Cloudflare Pages Functions and a Deploy Hook

---

## 1. Required Cloudflare Pages Environment Variables

Configure these in **Cloudflare Dashboard → Pages → `pixel-kit` → Settings → Environment variables** (encrypted secrets):

| Variable | Description |
| --- | --- |
| `FACTORY_REPO` | `your-org/pixel-kit-factory` |
| `GITHUB_PAT` | Fine-grained GitHub PAT scoped **only** to `pixel-kit-factory` (`Pull requests: Read & write`, `Contents: Read & write`) |
| `ADMIN_PASSCODE` | High-entropy admin secret for the `Ctrl + Shift + A` drawer login |
| `SESSION_SECRET` | Random 32+ byte HMAC key used to sign `HttpOnly` admin session cookies |
| `CLOUDFLARE_DEPLOY_HOOK` | Cloudflare Pages Build Hook URL triggered right after a PR is merged |

> **Security Note:** Never expose `GITHUB_PAT`, `ADMIN_PASSCODE`, `SESSION_SECRET`, or `CLOUDFLARE_DEPLOY_HOOK` to client-side `VITE_*` / `NEXT_PUBLIC_*` env vars, and never IP-whitelist API keys used by GitHub Actions runners.

---

## 2. Build-Time Registry Sync (`prebuild` Script)

Place this file at `scripts/fetch-factory-registry.mjs` inside the private `pixel-kit` repo, and wire `"prebuild": "node scripts/fetch-factory-registry.mjs"` in `package.json`:

```js
// scripts/fetch-factory-registry.mjs
import fs from 'node:fs';
import path from 'node:path';

const FACTORY_REPO = process.env.FACTORY_REPO || 'your-org/pixel-kit-factory';
const FACTORY_REF = process.env.FACTORY_REF || 'main';
const OUT_DIR = path.resolve(process.cwd(), 'public', 'factory-registry');
const RAW_BASE = `https://raw.githubusercontent.com/${FACTORY_REPO}/${FACTORY_REF}`;

async function fetchJson(relPath) {
  const url = `${RAW_BASE}/${relPath}`;
  const res = await fetch(url, { signal: AbortSignal.timeout(15_000) });
  if (!res.ok) throw new Error(`Failed to fetch ${url} (HTTP ${res.status})`);
  return res.json();
}

async function downloadFile(relPath, destPath) {
  const url = `${RAW_BASE}/${relPath}`;
  const res = await fetch(url, { signal: AbortSignal.timeout(20_000) });
  if (!res.ok) return false;
  fs.mkdirSync(path.dirname(destPath), { recursive: true });
  const buf = Buffer.from(await res.arrayBuffer());
  fs.writeFileSync(destPath, buf);
  return true;
}

async function main() {
  fs.rmSync(OUT_DIR, { recursive: true, force: true });
  fs.mkdirSync(OUT_DIR, { recursive: true });

  const index = await fetchJson('registry/index.json');
  fs.writeFileSync(path.join(OUT_DIR, 'registry.json'), JSON.stringify(index, null, 2) + '\n');

  // Pull verified preview screenshots + template metadata/xray/zip
  for (const comp of index.components || []) {
    for (const preview of comp.previews || []) {
      await downloadFile(preview, path.join(OUT_DIR, preview.replace(/^registry\//, '')));
    }
    const base = comp.entryPath?.replace(/\/demo\.tsx$/, '');
    if (base) {
      await downloadFile(`${base}/meta.json`, path.join(OUT_DIR, base.replace(/^registry\//, ''), 'meta.json'));
      await downloadFile(`${base}/prompt.md`, path.join(OUT_DIR, base.replace(/^registry\//, ''), 'prompt.md'));
    }
  }

  for (const tpl of index.templates || []) {
    for (const preview of tpl.previews || []) {
      await downloadFile(preview, path.join(OUT_DIR, preview.replace(/^registry\//, '')));
    }
    const base = `registry/templates/${tpl.slug}`;
    await downloadFile(`${base}/meta.json`, path.join(OUT_DIR, `templates/${tpl.slug}/meta.json`));
    await downloadFile(`${base}/xray.json`, path.join(OUT_DIR, `templates/${tpl.slug}/xray.json`));
    await downloadFile(`${base}/prompt.md`, path.join(OUT_DIR, `templates/${tpl.slug}/prompt.md`));
    // NOTE: Binary .zip archives are NOT committed to Git history in pixel-kit-factory.
    // Generate downloadable /public/downloads/<slug>.zip inside pixel-kit's build step
    // from each template's source files (meta.json, xray.json, sections/, TemplatePage.tsx).
  }

  console.log(
    `[fetch-factory-registry] Synced ${index.components?.length ?? 0} components & ${index.templates?.length ?? 0} templates.`,
  );
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
```

---

## 3. Shared Admin Session Helper (`functions/api/admin/_session.ts`)

```ts
// functions/api/admin/_session.ts
export interface Env {
  FACTORY_REPO: string;
  GITHUB_PAT: string;
  ADMIN_PASSCODE: string;
  SESSION_SECRET: string;
  CLOUDFLARE_DEPLOY_HOOK?: string;
}

const COOKIE_NAME = 'pk_admin_session';

async function hmacSign(payload: string, secret: string): Promise<string> {
  const key = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign'],
  );
  const sig = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(payload));
  return btoa(String.fromCharCode(...new Uint8Array(sig)))
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');
}

export function timingSafeEqualStr(a: string, b: string): boolean {
  const enc = new TextEncoder();
  const ab = enc.encode(a);
  const bb = enc.encode(b);
  if (ab.length !== bb.length) return false;
  let diff = 0;
  for (let i = 0; i < ab.length; i++) diff |= ab[i]! ^ bb[i]!;
  return diff === 0;
}

export async function createSessionCookie(secret: string): Promise<string> {
  const exp = Date.now() + 1000 * 60 * 60 * 8;
  const payload = `admin.${exp}`;
  const sig = await hmacSign(payload, secret);
  return `${COOKIE_NAME}=${payload}.${sig}; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=28800`;
}

export async function verifyAdminRequest(request: Request, secret: string): Promise<boolean> {
  const cookieHeader = request.headers.get('cookie') || '';
  const match = cookieHeader.match(new RegExp(`${COOKIE_NAME}=([^;]+)`));
  if (!match?.[1]) return false;
  const parts = match[1].split('.');
  if (parts.length !== 3) return false;
  const [role, expStr, providedSig] = parts;
  if (role !== 'admin') return false;
  const exp = Number(expStr);
  if (!Number.isFinite(exp) || exp < Date.now()) return false;
  const expectedSig = await hmacSign(`${role}.${expStr}`, secret);
  return timingSafeEqualStr(providedSig!, expectedSig);
}
```

---

## 4. Cloudflare Pages Functions

### `functions/api/admin/auth.ts`
```ts
import { createSessionCookie, timingSafeEqualStr, type Env } from './_session';

export const onRequestPost: PagesFunction<Env> = async ({ request, env }) => {
  const body = (await request.json().catch(() => ({}))) as { passcode?: string };
  if (!body.passcode || !timingSafeEqualStr(body.passcode, env.ADMIN_PASSCODE)) {
    return Response.json({ error: 'Unauthorized' }, { status: 401 });
  }
  const cookie = await createSessionCookie(env.SESSION_SECRET);
  return Response.json({ ok: true }, { headers: { 'Set-Cookie': cookie } });
};
```

### `functions/api/admin/queue.ts`
```ts
import { verifyAdminRequest, type Env } from './_session';

function parsePixelKitMeta(body: string | null) {
  if (!body) return null;
  const match = body.match(/<!--\s*PIXEL_KIT_META\s+([\s\S]*?)\s*-->/);
  if (!match?.[1]) return null;
  try {
    return JSON.parse(match[1]);
  } catch {
    return null;
  }
}

export const onRequestGet: PagesFunction<Env> = async ({ request, env }) => {
  if (!(await verifyAdminRequest(request, env.SESSION_SECRET))) {
    return Response.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const res = await fetch(
    `https://api.github.com/repos/${env.FACTORY_REPO}/pulls?state=open&per_page=50`,
    {
      headers: {
        Accept: 'application/vnd.github+json',
        Authorization: `Bearer ${env.GITHUB_PAT}`,
        'User-Agent': 'pixel-kit-admin/1.0',
      },
    },
  );
  if (!res.ok) {
    return Response.json({ error: `GitHub API HTTP ${res.status}` }, { status: 502 });
  }

  const pulls = (await res.json()) as Array<{
    number: number;
    node_id: string;
    title: string;
    draft: boolean;
    html_url: string;
    body: string | null;
    created_at: string;
    head: { ref: string };
  }>;

  const queue = pulls
    .filter((pr) => pr.head.ref.startsWith('bot/'))
    .map((pr) => ({
      number: pr.number,
      nodeId: pr.node_id,
      title: pr.title,
      draft: pr.draft,
      branch: pr.head.ref,
      url: pr.html_url,
      createdAt: pr.created_at,
      meta: parsePixelKitMeta(pr.body),
    }));

  return Response.json({ queue });
};
```

### `functions/api/admin/approve.ts`
```ts
import { verifyAdminRequest, type Env } from './_session';

export const onRequestPost: PagesFunction<Env> = async ({ request, env }) => {
  if (!(await verifyAdminRequest(request, env.SESSION_SECRET))) {
    return Response.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const { pullNumber, nodeId, branch } = (await request.json()) as {
    pullNumber: number;
    nodeId?: string;
    branch?: string;
  };
  if (!Number.isInteger(pullNumber) || pullNumber <= 0) {
    return Response.json({ error: 'Invalid pullNumber' }, { status: 400 });
  }

  const headers = {
    Accept: 'application/vnd.github+json',
    Authorization: `Bearer ${env.GITHUB_PAT}`,
    'Content-Type': 'application/json',
    'User-Agent': 'pixel-kit-admin/1.0',
  };

  // 1. Convert Draft PR to Ready for Review via GitHub GraphQL if nodeId supplied
  if (nodeId) {
    await fetch('https://api.github.com/graphql', {
      method: 'POST',
      headers,
      body: JSON.stringify({
        query: 'mutation($id:ID!){ markPullRequestReadyForReview(input:{pullRequestId:$id}){ pullRequest { isDraft } } }',
        variables: { id: nodeId },
      }),
    });
  }

  // 2. Squash merge into main
  const mergeRes = await fetch(
    `https://api.github.com/repos/${env.FACTORY_REPO}/pulls/${pullNumber}/merge`,
    {
      method: 'PUT',
      headers,
      body: JSON.stringify({ merge_method: 'squash' }),
    },
  );
  if (!mergeRes.ok) {
    const detail = await mergeRes.text();
    return Response.json({ error: `Merge failed: ${detail}` }, { status: 502 });
  }

  // 3. Delete bot branch best-effort
  if (branch?.startsWith('bot/')) {
    await fetch(
      `https://api.github.com/repos/${env.FACTORY_REPO}/git/refs/heads/${encodeURIComponent(branch)}`,
      { method: 'DELETE', headers },
    );
  }

  // 4. Trigger Cloudflare Pages production rebuild
  if (env.CLOUDFLARE_DEPLOY_HOOK) {
    await fetch(env.CLOUDFLARE_DEPLOY_HOOK, { method: 'POST' });
  }

  return Response.json({ ok: true, merged: pullNumber });
};
```

### `functions/api/admin/reject.ts`
```ts
import { verifyAdminRequest, type Env } from './_session';

export const onRequestPost: PagesFunction<Env> = async ({ request, env }) => {
  if (!(await verifyAdminRequest(request, env.SESSION_SECRET))) {
    return Response.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const { pullNumber, branch, reason } = (await request.json()) as {
    pullNumber: number;
    branch?: string;
    reason?: string;
  };
  if (!Number.isInteger(pullNumber) || pullNumber <= 0) {
    return Response.json({ error: 'Invalid pullNumber' }, { status: 400 });
  }

  const headers = {
    Accept: 'application/vnd.github+json',
    Authorization: `Bearer ${env.GITHUB_PAT}`,
    'Content-Type': 'application/json',
    'User-Agent': 'pixel-kit-admin/1.0',
  };

  if (reason?.trim()) {
    await fetch(
      `https://api.github.com/repos/${env.FACTORY_REPO}/issues/${pullNumber}/comments`,
      {
        method: 'POST',
        headers,
        body: JSON.stringify({ body: `Rejected via Pixel-Kit Admin Drawer: ${reason.trim()}` }),
      },
    );
  }

  const closeRes = await fetch(
    `https://api.github.com/repos/${env.FACTORY_REPO}/pulls/${pullNumber}`,
    {
      method: 'PATCH',
      headers,
      body: JSON.stringify({ state: 'closed' }),
    },
  );
  if (!closeRes.ok) {
    return Response.json({ error: `Close failed (HTTP ${closeRes.status})` }, { status: 502 });
  }

  if (branch?.startsWith('bot/')) {
    await fetch(
      `https://api.github.com/repos/${env.FACTORY_REPO}/git/refs/heads/${encodeURIComponent(branch)}`,
      { method: 'DELETE', headers },
    );
  }

  return Response.json({ ok: true, rejected: pullNumber });
};
```

---

## 5. `Ctrl + Shift + A` Super Admin Drawer Hook

```tsx
import { useEffect, useState } from 'react';

export function useAdminDrawerShortcut() {
  const [open, setOpen] = useState(false);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.ctrlKey && event.shiftKey && event.key.toLowerCase() === 'a') {
        event.preventDefault();
        setOpen((prev) => !prev);
      }
      if (event.key === 'Escape') {
        setOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  return { open, setOpen };
}
```

Inside the drawer component:
1. Authenticate against `POST /api/admin/auth` with `{ passcode }`.
2. Load pending queue from `GET /api/admin/queue` — render each PR's `meta.screenshots`, `meta.verification.step3VisionScore`, `step2PixelDiff`, `license`, and `bundleKB`.
3. Wire **Approve & Merge** to `POST /api/admin/approve` and **Reject** to `POST /api/admin/reject`.
