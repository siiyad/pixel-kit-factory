import { useCallback, useEffect, useState } from 'react';
import { SandboxHome } from './components/SandboxHome';
import { ComponentStage } from './components/ComponentStage';
import { TemplateStage } from './components/TemplateStage';

type RouteMatch =
  | { kind: 'home' }
  | { kind: 'component'; category: string; slug: string }
  | { kind: 'template'; slug: string };

function matchRoute(pathname: string): RouteMatch {
  const clean = pathname.replace(/\/+$/, '') || '/';
  const compMatch = clean.match(/^\/sandbox\/component\/([^/]+)\/([^/]+)$/);
  if (compMatch && compMatch[1] && compMatch[2]) {
    return {
      kind: 'component',
      category: decodeURIComponent(compMatch[1]),
      slug: decodeURIComponent(compMatch[2]),
    };
  }
  const tplMatch = clean.match(/^\/sandbox\/template\/([^/]+)$/);
  if (tplMatch && tplMatch[1]) {
    return {
      kind: 'template',
      slug: decodeURIComponent(tplMatch[1]),
    };
  }
  return { kind: 'home' };
}

export function App() {
  const [pathname, setPathname] = useState<string>(() => window.location.pathname);

  useEffect(() => {
    const onPopState = () => setPathname(window.location.pathname);
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  const navigate = useCallback((nextPath: string) => {
    if (window.location.pathname !== nextPath) {
      window.history.pushState({}, '', nextPath);
      setPathname(nextPath);
      window.scrollTo({ top: 0, behavior: 'auto' });
    }
  }, []);

  const route = matchRoute(pathname);

  if (route.kind === 'component') {
    return (
      <ComponentStage
        category={route.category}
        slug={route.slug}
        onNavigate={navigate}
      />
    );
  }
  if (route.kind === 'template') {
    return <TemplateStage slug={route.slug} onNavigate={navigate} />;
  }
  return <SandboxHome onNavigate={navigate} />;
}
