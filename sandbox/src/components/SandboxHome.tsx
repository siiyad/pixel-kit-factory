import { Boxes, Layers, Play } from 'lucide-react';
import {
  SANDBOX_COMPONENTS,
  SANDBOX_TEMPLATES,
} from '../generated/registry';

interface SandboxHomeProps {
  onNavigate: (path: string) => void;
}

export function SandboxHome({ onNavigate }: SandboxHomeProps) {
  return (
    <main
      className="mx-auto min-h-screen w-full px-6 py-12"
      style={{ maxWidth: 'var(--pk-max-width)' }}
    >
      <header
        className="flex flex-col gap-4 border-b pb-10 sm:flex-row sm:items-end sm:justify-between"
        style={{ borderColor: 'var(--pk-border)' }}
      >
        <div>
          <h1 className="font-display text-4xl font-bold tracking-tight sm:text-5xl">
            Pixel-Kit Factory Sandbox
          </h1>
          <p className="mt-3 max-w-xl text-base" style={{ color: 'var(--pk-ink-muted)' }}>
            Isolated dark-stage verification harness for autonomous WebGL shaders, kinetic
            components, and multi-section templates.
          </p>
        </div>
        <div
          className="flex items-center gap-6 text-sm"
          style={{ color: 'var(--pk-ink-muted)' }}
        >
          <span>{SANDBOX_COMPONENTS.length} components</span>
          <span>{SANDBOX_TEMPLATES.length} templates</span>
        </div>
      </header>

      <section className="mt-12" aria-labelledby="components-heading">
        <div className="mb-6 flex items-center gap-2.5">
          <Boxes size={18} style={{ color: 'var(--pk-accent)' }} aria-hidden="true" />
          <h2 id="components-heading" className="font-display text-2xl font-semibold">
            Components
          </h2>
        </div>

        {SANDBOX_COMPONENTS.length === 0 ? (
          <div
            className="border p-10 text-sm"
            style={{
              borderColor: 'var(--pk-border)',
              backgroundColor: 'var(--pk-surface)',
              borderRadius: 'var(--pk-radius-md)',
              color: 'var(--pk-ink-muted)',
            }}
          >
            No synced components yet. Run <code className="font-mono-code">npm run sync</code> after
            generating or adding a component under{' '}
            <code className="font-mono-code">registry/components/</code>.
          </div>
        ) : (
          <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {SANDBOX_COMPONENTS.map((item) => {
              const targetPath = `/sandbox/component/${item.category}/${item.slug}`;
              return (
                <article
                  key={`${item.category}-${item.slug}`}
                  className="flex flex-col justify-between border p-5"
                  style={{
                    borderColor: 'var(--pk-border)',
                    backgroundColor: 'var(--pk-surface)',
                    borderRadius: 'var(--pk-radius-md)',
                  }}
                >
                  <div>
                    <div className="flex items-start justify-between gap-3">
                      <h3 className="font-display text-lg font-semibold">{item.displayName}</h3>
                      <span className="text-xs" style={{ color: 'var(--pk-accent)' }}>
                        {item.category}
                      </span>
                    </div>
                    <p className="mt-2 text-sm leading-relaxed" style={{ color: 'var(--pk-ink-muted)' }}>
                      {item.description}
                    </p>
                  </div>
                  <div className="mt-5 flex items-center justify-between gap-3 pt-4" style={{ borderTop: '1px solid var(--pk-border)' }}>
                    <span className="text-xs" style={{ color: 'var(--pk-ink-subtle)' }}>
                      {item.license} · {item.bundleKB.toFixed(1)} KB
                    </span>
                    <button
                      type="button"
                      className="pk-btn pk-btn-primary"
                      onClick={() => onNavigate(targetPath)}
                    >
                      <Play size={14} aria-hidden="true" />
                      Inspect
                    </button>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </section>

      <section className="mt-16" aria-labelledby="templates-heading">
        <div className="mb-6 flex items-center gap-2.5">
          <Layers size={18} style={{ color: 'var(--pk-accent)' }} aria-hidden="true" />
          <h2 id="templates-heading" className="font-display text-2xl font-semibold">
            Templates
          </h2>
        </div>

        {SANDBOX_TEMPLATES.length === 0 ? (
          <div
            className="border p-10 text-sm"
            style={{
              borderColor: 'var(--pk-border)',
              backgroundColor: 'var(--pk-surface)',
              borderRadius: 'var(--pk-radius-md)',
              color: 'var(--pk-ink-muted)',
            }}
          >
            No synced templates yet. Run <code className="font-mono-code">npm run bot:site</code> to
            compose and verify a multi-section template.
          </div>
        ) : (
          <div className="grid gap-5 md:grid-cols-2">
            {SANDBOX_TEMPLATES.map((tpl) => {
              const targetPath = `/sandbox/template/${tpl.slug}`;
              return (
                <article
                  key={tpl.slug}
                  className="flex flex-col justify-between border p-6"
                  style={{
                    borderColor: 'var(--pk-border)',
                    backgroundColor: 'var(--pk-surface)',
                    borderRadius: 'var(--pk-radius-md)',
                  }}
                >
                  <div>
                    <div className="flex items-start justify-between gap-3">
                      <h3 className="font-display text-xl font-semibold">{tpl.displayName}</h3>
                      <span className="text-xs" style={{ color: 'var(--pk-accent)' }}>
                        {tpl.sections.length} sections
                      </span>
                    </div>
                    <p className="mt-2 text-sm leading-relaxed" style={{ color: 'var(--pk-ink-muted)' }}>
                      {tpl.description}
                    </p>
                  </div>
                  <div className="mt-5 flex items-center justify-between gap-3 pt-4" style={{ borderTop: '1px solid var(--pk-border)' }}>
                    <span className="text-xs" style={{ color: 'var(--pk-ink-subtle)' }}>
                      {tpl.license} · {tpl.usedComponents.length} composed components
                    </span>
                    <button
                      type="button"
                      className="pk-btn pk-btn-primary"
                      onClick={() => onNavigate(targetPath)}
                    >
                      <Play size={14} aria-hidden="true" />
                      Launch
                    </button>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </section>
    </main>
  );
}
