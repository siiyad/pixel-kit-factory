import { useEffect, useMemo, useState, type ComponentType } from 'react';
import { ArrowLeft, RotateCcw, SlidersHorizontal } from 'lucide-react';
import { SANDBOX_COMPONENTS, type PropControlSpec } from '../generated/registry';
import { ErrorBoundary } from './ErrorBoundary';

interface ComponentStageProps {
  category: string;
  slug: string;
  onNavigate: (path: string) => void;
}

function buildInitialProps(schema: PropControlSpec[]): Record<string, unknown> {
  const initial: Record<string, unknown> = {};
  for (const field of schema) {
    initial[field.name] = field.defaultValue;
  }
  return initial;
}

export function ComponentStage({ category, slug, onNavigate }: ComponentStageProps) {
  const entry = useMemo(
    () =>
      SANDBOX_COMPONENTS.find(
        (item) =>
          item.category.toLowerCase() === category.toLowerCase() &&
          item.slug.toLowerCase() === slug.toLowerCase(),
      ),
    [category, slug],
  );

  const isCaptureMode = useMemo(
    () => new URLSearchParams(window.location.search).get('capture') === '1',
    [],
  );
  const [replayKey, setReplayKey] = useState(0);
  const [controlsOpen, setControlsOpen] = useState(false);
  const [propValues, setPropValues] = useState<Record<string, unknown>>(() =>
    entry ? buildInitialProps(entry.propsSchema) : {},
  );
  const [loaded, setLoaded] = useState<{
    key: string;
    component: ComponentType<Record<string, unknown>> | null;
    error: string | null;
  }>({ key: '', component: null, error: null });

  const entryKey = entry ? `${entry.category}/${entry.slug}` : '';

  useEffect(() => {
    if (!entry) return;
    let active = true;
    entry
      .loadDemo()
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
        <h1 className="font-display text-3xl font-bold">Component not found</h1>
        <p className="mt-2 text-sm" style={{ color: 'var(--pk-ink-muted)' }}>
          Could not locate <code className="font-mono-code">{category}/{slug}</code> in the synced
          sandbox registry.
        </p>
        <button type="button" className="pk-btn mt-6" onClick={() => onNavigate('/')}>
          <ArrowLeft size={14} aria-hidden="true" />
          Back to sandbox index
        </button>
      </main>
    );
  }

  const LoadedDemo = loaded.key === entryKey ? loaded.component : null;
  const loadError = loaded.key === entryKey ? loaded.error : null;

  const updateProp = (name: string, value: unknown) => {
    setPropValues((prev) => ({ ...prev, [name]: value }));
  };

  return (
    <div
      className="relative flex min-h-screen w-full flex-col"
      style={{ backgroundColor: 'var(--pk-bg)', color: 'var(--pk-ink)' }}
    >
      {!isCaptureMode && (
        <header
          className="sticky top-0 z-20 flex flex-wrap items-center justify-between gap-3 border-b px-4 py-3 sm:px-6"
          style={{
            borderColor: 'var(--pk-border)',
            backgroundColor: 'rgba(6, 0, 16, 0.88)',
            backdropFilter: 'blur(12px)',
          }}
        >
          <div className="flex min-w-0 items-center gap-3">
            <button
              type="button"
              className="pk-btn"
              aria-label="Back to sandbox index"
              onClick={() => onNavigate('/')}
            >
              <ArrowLeft size={14} aria-hidden="true" />
            </button>
            <div className="min-w-0">
              <h1 className="font-display truncate text-base font-semibold sm:text-lg">
                {entry.displayName}
              </h1>
              <p className="text-xs" style={{ color: 'var(--pk-ink-muted)' }}>
                {entry.category} · {entry.license}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              className="pk-btn"
              data-testid="replay-trigger"
              onClick={() => setReplayKey((k) => k + 1)}
            >
              <RotateCcw size={14} aria-hidden="true" />
              Replay
            </button>
            {entry.propsSchema.length > 0 && (
              <button
                type="button"
                className="pk-btn"
                aria-expanded={controlsOpen}
                aria-controls="pk-props-panel"
                onClick={() => setControlsOpen((open) => !open)}
              >
                <SlidersHorizontal size={14} aria-hidden="true" />
                Props
              </button>
            )}
          </div>
        </header>
      )}

      <div className="relative flex flex-1 flex-col lg:flex-row">
        <main
          data-testid="sandbox-stage"
          className={`pk-checker-stage relative flex ${isCaptureMode ? 'min-h-screen' : 'min-h-[calc(100vh-61px)]'} w-full flex-1 items-center justify-center overflow-hidden`}
        >
          {loadError ? (
            <div role="alert" className="p-6 text-sm" style={{ color: 'var(--pk-danger)' }}>
              Failed to load component: {loadError}
            </div>
          ) : !LoadedDemo ? (
            <div className="text-sm" style={{ color: 'var(--pk-ink-muted)' }}>
              Loading component stage...
            </div>
          ) : (
            <ErrorBoundary label={entryKey} key={replayKey}>
              <div className={`relative flex h-full ${isCaptureMode ? 'min-h-screen' : 'min-h-[calc(100vh-61px)]'} w-full items-center justify-center`}>
                <LoadedDemo {...propValues} />
              </div>
            </ErrorBoundary>
          )}
        </main>

        {!isCaptureMode && controlsOpen && entry.propsSchema.length > 0 && (
          <aside
            id="pk-props-panel"
            aria-label="Live prop controls"
            className="w-full shrink-0 border-t p-5 lg:w-80 lg:border-l lg:border-t-0"
            style={{
              borderColor: 'var(--pk-border)',
              backgroundColor: 'var(--pk-surface)',
            }}
          >
            <div className="mb-4 flex items-center justify-between">
              <h2 className="font-display text-sm font-semibold">Live props</h2>
              <button
                type="button"
                className="text-xs underline underline-offset-4"
                style={{ color: 'var(--pk-accent)' }}
                onClick={() => setPropValues(buildInitialProps(entry.propsSchema))}
              >
                Reset defaults
              </button>
            </div>
            <div className="flex flex-col gap-4">
              {entry.propsSchema.map((field) => {
                const rawValue = propValues[field.name] ?? field.defaultValue;
                return (
                  <label key={field.name} className="flex flex-col gap-1.5 text-sm">
                    <span className="flex items-center justify-between gap-2">
                      <span style={{ color: 'var(--pk-ink)' }}>{field.label}</span>
                      <span className="font-mono-code text-xs" style={{ color: 'var(--pk-ink-muted)' }}>
                        {String(rawValue)}
                      </span>
                    </span>
                    {field.type === 'number' && (
                      <input
                        type="range"
                        className="pk-range"
                        min={field.min ?? 0}
                        max={field.max ?? 10}
                        step={field.step ?? 0.1}
                        value={Number(rawValue)}
                        onChange={(e) => updateProp(field.name, Number(e.target.value))}
                      />
                    )}
                    {field.type === 'boolean' && (
                      <input
                        type="checkbox"
                        className="h-4 w-4 accent-[var(--pk-accent)]"
                        checked={Boolean(rawValue)}
                        onChange={(e) => updateProp(field.name, e.target.checked)}
                      />
                    )}
                    {field.type === 'color' && (
                      <input
                        type="color"
                        className="h-9 w-full cursor-pointer rounded border bg-transparent"
                        style={{ borderColor: 'var(--pk-border)' }}
                        value={String(rawValue)}
                        onChange={(e) => updateProp(field.name, e.target.value)}
                      />
                    )}
                    {field.type === 'string' && (
                      <input
                        type="text"
                        className="pk-input"
                        value={String(rawValue)}
                        onChange={(e) => updateProp(field.name, e.target.value)}
                      />
                    )}
                    {field.type === 'select' && (
                      <select
                        className="pk-input"
                        value={String(rawValue)}
                        onChange={(e) => updateProp(field.name, e.target.value)}
                      >
                        {(field.options ?? []).map((opt) => (
                          <option key={opt} value={opt}>
                            {opt}
                          </option>
                        ))}
                      </select>
                    )}
                  </label>
                );
              })}
            </div>
          </aside>
        )}
      </div>
    </div>
  );
}
