import { useEffect, useMemo, useState, type ComponentType } from 'react';
import { ArrowLeft } from 'lucide-react';
import { SANDBOX_TEMPLATES } from '../generated/registry';
import { ErrorBoundary } from './ErrorBoundary';

interface TemplateStageProps {
  slug: string;
  onNavigate: (path: string) => void;
}

export function TemplateStage({ slug, onNavigate }: TemplateStageProps) {
  const entry = useMemo(
    () => SANDBOX_TEMPLATES.find((item) => item.slug.toLowerCase() === slug.toLowerCase()),
    [slug],
  );

  const [loaded, setLoaded] = useState<{
    key: string;
    component: ComponentType | null;
    error: string | null;
  }>({ key: '', component: null, error: null });

  const entryKey = entry?.slug ?? '';

  useEffect(() => {
    if (!entry) return;
    let active = true;
    entry
      .loadTemplate()
      .then((mod) => {
        if (!active) return;
        setLoaded({ key: entryKey, component: mod.default, error: null });
      })
      .catch((err: unknown) => {
        if (!active) return;
        setLoaded({
          key: entryKey,
          component: null,
          error: err instanceof Error ? err.message : String(err),
        });
      });
    return () => {
      active = false;
    };
  }, [entry, entryKey]);

  if (!entry) {
    return (
      <main
        className="mx-auto flex min-h-screen flex-col items-start justify-center px-6"
        style={{ maxWidth: 'var(--pk-max-width)' }}
      >
        <h1 className="font-display text-3xl font-bold">Template not found</h1>
        <p className="mt-2 text-sm" style={{ color: 'var(--pk-ink-muted)' }}>
          Could not locate template <code className="font-mono-code">{slug}</code> in the synced
          sandbox registry.
        </p>
        <button type="button" className="pk-btn mt-6" onClick={() => onNavigate('/')}>
          <ArrowLeft size={14} aria-hidden="true" />
          Back to sandbox index
        </button>
      </main>
    );
  }

  const LoadedTemplate = loaded.key === entryKey ? loaded.component : null;
  const loadError = loaded.key === entryKey ? loaded.error : null;

  return (
    <div data-testid="template-stage" className="min-h-screen w-full" style={{ overflowX: 'clip' }}>
      {loadError ? (
        <div role="alert" className="p-8 text-sm" style={{ color: 'var(--pk-danger)' }}>
          Failed to load template: {loadError}
        </div>
      ) : !LoadedTemplate ? (
        <div
          className="flex min-h-screen items-center justify-center text-sm"
          style={{ backgroundColor: 'var(--pk-bg)', color: 'var(--pk-ink-muted)' }}
        >
          Loading template...
        </div>
      ) : (
        <ErrorBoundary label={`template/${entry.slug}`}>
          <LoadedTemplate />
        </ErrorBoundary>
      )}
    </div>
  );
}
