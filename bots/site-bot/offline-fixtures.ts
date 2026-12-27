import type { XraySection } from '../shared/index.js';

export interface OfflineTemplateBundle {
  slug: string;
  displayName: string;
  style: string;
  description: string;
  tags: string[];
  dependencies: string[];
  usedComponents: string[];
  sections: Array<Omit<XraySection, 'filePath'> & { fileName: string }>;
  templatePage: string;
  promptMd: string;
}

export function getOfflineSiteFixture(shaderImportPath: string, shaderComponentName: string): OfflineTemplateBundle {
  const navbarCode = `import { useState } from 'react';
import { Menu, X } from 'lucide-react';

const NAV_LINKS = [
  { href: '#architecture', label: 'Architecture' },
  { href: '#workbench', label: 'Workbench' },
  { href: '#pricing', label: 'Pricing' },
  { href: '#specs', label: 'Docs' },
];

export function Navbar() {
  const [open, setOpen] = useState(false);

  return (
    <header className="sticky top-0 z-40 border-b border-[#f4f2f8]/10 bg-[#060010]/85 backdrop-blur-md">
      <div className="mx-auto flex w-full max-w-[1240px] items-center justify-between px-5 py-4 sm:px-8">
        <a
          href="#top"
          className="flex items-center gap-2.5 text-[#f4f2f8] focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#38f2c8]"
        >
          <svg width="24" height="24" viewBox="0 0 24 24" fill="none" aria-hidden="true">
            <rect x="2" y="2" width="20" height="20" rx="5" stroke="#38f2c8" strokeWidth="1.6" />
            <path d="M7 15.5L11.2 8.5L14 13L17 9" stroke="#f4f2f8" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
          <span className="text-base font-bold tracking-tight" style={{ fontFamily: '"Syne", system-ui, sans-serif' }}>
            Kestrel
          </span>
        </a>

        <nav aria-label="Primary" className="hidden items-center gap-7 md:flex">
          {NAV_LINKS.map((link) => (
            <a
              key={link.href}
              href={link.href}
              className="text-sm text-[#c4bdd6] transition-opacity hover:opacity-100 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#38f2c8]"
            >
              {link.label}
            </a>
          ))}
        </nav>

        <div className="hidden md:flex md:items-center md:gap-3">
          <a
            href="#pricing"
            className="inline-flex items-center rounded-md bg-[#38f2c8] px-4 py-2 text-sm font-semibold text-[#041512] transition-opacity hover:opacity-90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#38f2c8]"
          >
            Start build
          </a>
        </div>

        <button
          type="button"
          className="inline-flex items-center justify-center rounded-md border border-[#f4f2f8]/20 p-2 text-[#f4f2f8] md:hidden focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#38f2c8]"
          aria-expanded={open}
          aria-label={open ? 'Close navigation menu' : 'Open navigation menu'}
          onClick={() => setOpen((prev) => !prev)}
        >
          {open ? <X size={18} aria-hidden="true" /> : <Menu size={18} aria-hidden="true" />}
        </button>
      </div>

      {open && (
        <div className="border-t border-[#f4f2f8]/10 bg-[#0d0a16] px-5 py-4 md:hidden">
          <nav aria-label="Mobile" className="flex flex-col gap-3">
            {NAV_LINKS.map((link) => (
              <a
                key={link.href}
                href={link.href}
                className="py-1.5 text-sm text-[#e4e0ef]"
                onClick={() => setOpen(false)}
              >
                {link.label}
              </a>
            ))}
            <a
              href="#pricing"
              className="mt-2 inline-flex justify-center rounded-md bg-[#38f2c8] px-4 py-2.5 text-sm font-semibold text-[#041512]"
              onClick={() => setOpen(false)}
            >
              Start build
            </a>
          </nav>
        </div>
      )}
    </header>
  );
}

export default Navbar;
`;

  const heroCode = `import { motion } from 'motion/react';
import { ${shaderComponentName} } from '${shaderImportPath}';

export function Hero() {
  return (
    <section
      id="top"
      className="relative flex min-h-[min(86vh,760px)] w-full items-center overflow-hidden border-b border-[#f4f2f8]/10 bg-[#060010]"
    >
      <div className="absolute inset-0">
        <${shaderComponentName}
          speed={0.9}
          intensity={1.15}
          warp={1.85}
          primaryColor="#38f2c8"
          secondaryColor="#2d6e82"
          interactive={true}
        />
        <div
          className="pointer-events-none absolute inset-0"
          style={{
            background:
              'linear-gradient(180deg, rgba(6,0,16,0.45) 0%, rgba(6,0,16,0.38) 55%, rgba(6,0,16,0.94) 100%)',
          }}
        />
      </div>

      <div className="relative z-10 mx-auto grid w-full max-w-[1240px] gap-10 px-5 py-20 sm:px-8 lg:grid-cols-12 lg:items-end">
        <motion.div
          className="min-w-0 lg:col-span-8"
          initial={{ opacity: 0, y: 18 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.55, ease: [0.22, 1, 0.36, 1] }}
        >
          <h1
            className="min-w-0 text-4xl font-bold leading-[1.06] tracking-tight text-[#f4f2f8] sm:text-6xl lg:text-[4.25rem]"
            style={{ fontFamily: '"Syne", system-ui, sans-serif', overflowWrap: 'break-word' }}
          >
            Frame-accurate GPU telemetry for edge runtimes.
          </h1>
          <p className="mt-6 max-w-xl text-base leading-relaxed text-[#d3cde2] sm:text-lg">
            Inspect WebGL2 frame timing, shader uniforms, and memory pressure without shipping heavy profiling agents.
          </p>
          <div className="mt-8 flex flex-wrap items-center gap-3">
            <a
              href="#workbench"
              className="inline-flex items-center rounded-md bg-[#38f2c8] px-5 py-3 text-sm font-semibold text-[#041512] transition-opacity hover:opacity-90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#38f2c8]"
            >
              Explore workbench
            </a>
            <a
              href="#architecture"
              className="inline-flex items-center rounded-md border border-[#f4f2f8]/25 bg-[#060010]/60 px-5 py-3 text-sm font-medium text-[#f4f2f8] backdrop-blur-sm transition-opacity hover:opacity-85 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#38f2c8]"
            >
              Read architecture
            </a>
          </div>
        </motion.div>

        <motion.div
          className="min-w-0 rounded-xl border border-[#f4f2f8]/15 bg-[#0d0a16]/85 p-5 backdrop-blur-md lg:col-span-4"
          initial={{ opacity: 0, y: 22 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.65, delay: 0.1, ease: [0.22, 1, 0.36, 1] }}
        >
          <p className="text-xs text-[#9e98ae]">Shader pipeline snapshot</p>
          <svg
            viewBox="0 0 280 112"
            className="mt-4 w-full"
            role="img"
            aria-label="Schematic diagram of shader uniform pass pipeline"
          >
            <rect x="4" y="16" width="76" height="44" rx="6" fill="#14111f" stroke="#f4f2f8" strokeOpacity="0.22" />
            <text x="42" y="42" textAnchor="middle" fill="#f4f2f8" fontSize="10" fontFamily="JetBrains Mono, monospace">uTime</text>
            <rect x="102" y="16" width="76" height="44" rx="6" fill="#14111f" stroke="#38f2c8" strokeOpacity="0.8" />
            <text x="140" y="42" textAnchor="middle" fill="#38f2c8" fontSize="10" fontFamily="JetBrains Mono, monospace">FBM Pass</text>
            <rect x="200" y="16" width="76" height="44" rx="6" fill="#14111f" stroke="#f4f2f8" strokeOpacity="0.22" />
            <text x="238" y="42" textAnchor="middle" fill="#f4f2f8" fontSize="10" fontFamily="JetBrains Mono, monospace">Compose</text>
            <line x1="80" y1="38" x2="102" y2="38" stroke="#38f2c8" strokeWidth="1.5" />
            <line x1="178" y1="38" x2="200" y2="38" stroke="#38f2c8" strokeWidth="1.5" />
            <path d="M12 88 Q70 72 140 84 T268 78" fill="none" stroke="#38f2c8" strokeOpacity="0.7" strokeWidth="1.6" />
          </svg>
          <p className="mt-3 text-xs text-[#c4bdd6]">
            Single full-screen triangle pass with DPR cap and clean context teardown.
          </p>
        </motion.div>
      </div>
    </section>
  );
}

export default Hero;
`;

  const logoStripCode = `const STACK_ITEMS = [
  { name: 'WebGL2', role: 'Shader target' },
  { name: 'OGL', role: 'Minimal renderer' },
  { name: 'React 19', role: 'Component runtime' },
  { name: 'TypeScript', role: 'Strict contracts' },
  { name: 'Tailwind v4', role: 'Token styling' },
  { name: 'Motion', role: 'Spring physics' },
];

export function LogoStrip() {
  return (
    <section
      id="specs"
      aria-label="Supported runtime stack"
      className="border-b border-[#f4f2f8]/10 bg-[#0d0a16]/60"
    >
      <div className="mx-auto w-full max-w-[1240px] px-5 py-8 sm:px-8">
        <p className="mb-5 text-xs text-[#9e98ae]">Built directly on open web standards and minimal libraries</p>
        <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-6">
          {STACK_ITEMS.map((item) => (
            <div
              key={item.name}
              className="flex min-w-0 items-center gap-2.5 rounded-md border border-[#f4f2f8]/10 bg-[#060010]/70 px-3.5 py-2.5"
            >
              <svg width="14" height="14" viewBox="0 0 14 14" fill="none" aria-hidden="true">
                <polygon points="7,1 13,4.5 13,9.5 7,13 1,9.5 1,4.5" stroke="#38f2c8" strokeWidth="1.2" />
              </svg>
              <div className="min-w-0">
                <div className="truncate text-sm font-medium text-[#f4f2f8]">{item.name}</div>
                <div className="truncate text-xs text-[#8f88a3]">{item.role}</div>
              </div>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}

export default LogoStrip;
`;

  const bentoFeaturesCode = `import { Cpu, Gauge, Layers, ShieldCheck } from 'lucide-react';

export function BentoFeatures() {
  return (
    <section id="architecture" className="border-b border-[#f4f2f8]/10 bg-[#060010]">
      <div className="mx-auto w-full max-w-[1240px] px-5 py-20 sm:px-8">
        <div className="max-w-2xl">
          <h2
            className="text-3xl font-bold tracking-tight text-[#f4f2f8] sm:text-4xl"
            style={{ fontFamily: '"Syne", system-ui, sans-serif' }}
          >
            Engineered to stay lean under load.
          </h2>
          <p className="mt-3 text-base leading-relaxed text-[#a7a2b5]">
            Every visual stage isolates rendering, resize tracking, and disposal boundaries so dashboards never leak GPU contexts.
          </p>
        </div>

        <div className="mt-12 grid gap-5 md:grid-cols-2 lg:grid-cols-12">
          <article className="min-w-0 rounded-xl border border-[#f4f2f8]/12 bg-[#0d0a16] p-6 lg:col-span-7">
            <Cpu size={20} className="text-[#38f2c8]" aria-hidden="true" />
            <h3 className="mt-4 text-xl font-semibold text-[#f4f2f8]" style={{ fontFamily: '"Syne", system-ui, sans-serif' }}>
              Bounded pixel budgets
            </h3>
            <p className="mt-2 max-w-lg text-sm leading-relaxed text-[#a7a2b5]">
              Caps devicePixelRatio at 2x and reacts cleanly to ResizeObserver callbacks without hammering layout reads inside requestAnimationFrame.
            </p>
            <svg
              viewBox="0 0 420 96"
              className="mt-6 w-full"
              role="img"
              aria-label="Frame budget allocation schematic"
            >
              <line x1="0" y1="80" x2="420" y2="80" stroke="#f4f2f8" strokeOpacity="0.16" />
              {[24, 52, 80, 108, 136, 164, 192, 220, 248, 276, 304, 332, 360, 388].map((x, idx) => {
                const barH = 22 + ((idx * 17) % 38);
                return (
                  <rect
                    key={x}
                    x={x}
                    y={80 - barH}
                    width="14"
                    height={barH}
                    rx="3"
                    fill={idx === 8 ? '#38f2c8' : '#2a243b'}
                  />
                );
              })}
            </svg>
          </article>

          <article className="min-w-0 rounded-xl border border-[#f4f2f8]/12 bg-[#0d0a16] p-6 lg:col-span-5">
            <ShieldCheck size={20} className="text-[#38f2c8]" aria-hidden="true" />
            <h3 className="mt-4 text-xl font-semibold text-[#f4f2f8]" style={{ fontFamily: '"Syne", system-ui, sans-serif' }}>
              Explicit context teardown
            </h3>
            <p className="mt-2 text-sm leading-relaxed text-[#a7a2b5]">
              Unmount hooks cancel pending frames, detach observers and pointer handlers, and release the WebGL context cleanly.
            </p>
          </article>

          <article className="min-w-0 rounded-xl border border-[#f4f2f8]/12 bg-[#0d0a16] p-6 lg:col-span-5">
            <Gauge size={20} className="text-[#38f2c8]" aria-hidden="true" />
            <h3 className="mt-4 text-xl font-semibold text-[#f4f2f8]" style={{ fontFamily: '"Syne", system-ui, sans-serif' }}>
              Reduced-motion parity
            </h3>
            <p className="mt-2 text-sm leading-relaxed text-[#a7a2b5]">
              Honors prefers-reduced-motion at mount by painting a single sharp static frame with zero continuous background draw loops.
            </p>
          </article>

          <article className="min-w-0 rounded-xl border border-[#f4f2f8]/12 bg-[#0d0a16] p-6 lg:col-span-7">
            <Layers size={20} className="text-[#38f2c8]" aria-hidden="true" />
            <h3 className="mt-4 text-xl font-semibold text-[#f4f2f8]" style={{ fontFamily: '"Syne", system-ui, sans-serif' }}>
              Drop-in modular sections
            </h3>
            <p className="mt-2 max-w-lg text-sm leading-relaxed text-[#a7a2b5]">
              Every block ships with strict TypeScript props, Tailwind v4 tokens, and an accompanying standalone starter archive ready for Vite.
            </p>
          </article>
        </div>
      </div>
    </section>
  );
}

export default BentoFeatures;
`;

  const interactiveShowcaseCode = `import { useState } from 'react';
import { motion } from 'motion/react';

const TABS = [
  {
    id: 'shaders',
    label: 'Shaders',
    heading: 'Live uniform inspection without recompiling',
    body: 'Update flow speed, warp frequency, and palette vectors directly against GPU uniform references without tearing down the WebGL program.',
    bars: [0.42, 0.78, 0.56, 0.9, 0.64, 0.72],
  },
  {
    id: 'motion',
    label: 'Motion',
    heading: 'Hardware-composited spring physics',
    body: 'Restrict interactive state changes to transform and opacity tracks wrapped in MotionConfig reducedMotion="user" for smooth frame pacing.',
    bars: [0.65, 0.52, 0.88, 0.44, 0.79, 0.61],
  },
  {
    id: 'export',
    label: 'Starter ZIP',
    heading: 'Standalone Vite + React 19 archives',
    body: 'Export modular sections and composed registry components together as a self-contained project ready to run offline.',
    bars: [0.58, 0.68, 0.74, 0.62, 0.84, 0.54],
  },
] as const;

export function InteractiveShowcase() {
  const [activeId, setActiveId] = useState<(typeof TABS)[number]['id']>('shaders');
  const active = TABS.find((tab) => tab.id === activeId) ?? TABS[0];

  return (
    <section id="workbench" className="border-b border-[#f4f2f8]/10 bg-[#0d0a16]/50">
      <div className="mx-auto w-full max-w-[1240px] px-5 py-20 sm:px-8">
        <div className="flex flex-col gap-6 md:flex-row md:items-end md:justify-between">
          <div>
            <h2
              className="text-3xl font-bold tracking-tight text-[#f4f2f8] sm:text-4xl"
              style={{ fontFamily: '"Syne", system-ui, sans-serif' }}
            >
              Inspect every stage before merge.
            </h2>
          </div>

          <div
            role="tablist"
            aria-label="Workbench inspection modes"
            className="inline-flex flex-wrap gap-1 rounded-lg border border-[#f4f2f8]/15 bg-[#060010] p-1"
          >
            {TABS.map((tab) => {
              const selected = tab.id === activeId;
              return (
                <button
                  key={tab.id}
                  type="button"
                  role="tab"
                  aria-selected={selected}
                  onClick={() => setActiveId(tab.id)}
                  className="relative rounded-md px-4 py-2 text-sm font-medium focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#38f2c8]"
                  style={{ color: selected ? '#041512' : '#c4bdd6' }}
                >
                  {selected && (
                    <motion.span
                      layoutId="kestrel-workbench-pill"
                      transition={{ type: 'spring', stiffness: 420, damping: 34 }}
                      className="absolute inset-0 rounded-md bg-[#38f2c8]"
                    />
                  )}
                  <span className="relative z-10">{tab.label}</span>
                </button>
              );
            })}
          </div>
        </div>

        <div className="mt-10 grid gap-8 rounded-xl border border-[#f4f2f8]/12 bg-[#060010] p-6 sm:p-8 lg:grid-cols-12 lg:items-center">
          <div className="min-w-0 lg:col-span-5">
            <h3
              className="text-2xl font-semibold text-[#f4f2f8]"
              style={{ fontFamily: '"Syne", system-ui, sans-serif' }}
            >
              {active.heading}
            </h3>
            <p className="mt-3 text-sm leading-relaxed text-[#a7a2b5] sm:text-base">
              {active.body}
            </p>
          </div>
          <div className="min-w-0 lg:col-span-7">
            <svg
              viewBox="0 0 420 180"
              className="w-full rounded-lg border border-[#f4f2f8]/10 bg-[#0d0a16]"
              role="img"
              aria-label={\`Schematic view for \${active.label}\`}
            >
              {[36, 72, 108, 144].map((y) => (
                <line key={y} x1="20" y1={y} x2="400" y2={y} stroke="#f4f2f8" strokeOpacity="0.08" />
              ))}
              {active.bars.map((ratio, idx) => {
                const h = Math.round(ratio * 116);
                const x = 36 + idx * 60;
                return (
                  <rect
                    key={idx}
                    x={x}
                    y={152 - h}
                    width="34"
                    height={h}
                    rx="5"
                    fill={idx % 2 === 0 ? '#38f2c8' : '#2d6e82'}
                    fillOpacity={idx % 2 === 0 ? 0.9 : 0.72}
                  />
                );
              })}
            </svg>
          </div>
        </div>
      </div>
    </section>
  );
}

export default InteractiveShowcase;
`;

  const pricingCode = `import { useState } from 'react';
import { Check } from 'lucide-react';

const TIERS = [
  {
    name: 'Starter',
    monthly: 0,
    annual: 0,
    summary: 'Open-source sandbox for local shader checks.',
    features: ['Single-repo CLI', 'All 4 component variants', 'Playwright local runner'],
    cta: 'Use free',
    featured: false,
  },
  {
    name: 'Studio',
    monthly: 29,
    annual: 24,
    summary: 'Scheduled verification pipelines for product teams.',
    features: ['Draft PR metadata bridge', 'Vision critique gating', 'Template starter archives'],
    cta: 'Choose Studio',
    featured: true,
  },
  {
    name: 'Enterprise',
    monthly: 99,
    annual: 79,
    summary: 'Private registry sync and custom license policies.',
    features: ['Dedicated runner policy', 'Cross-repo duplicate guard', 'Custom rubric controls'],
    cta: 'Contact team',
    featured: false,
  },
];

export function Pricing() {
  const [annual, setAnnual] = useState(true);

  return (
    <section id="pricing" className="border-b border-[#f4f2f8]/10 bg-[#060010]">
      <div className="mx-auto w-full max-w-[1240px] px-5 py-20 sm:px-8">
        <div className="flex flex-col gap-5 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <h2
              className="text-3xl font-bold tracking-tight text-[#f4f2f8] sm:text-4xl"
              style={{ fontFamily: '"Syne", system-ui, sans-serif' }}
            >
              Predictable tiers for every team.
            </h2>
            <p className="mt-2 text-sm text-[#a7a2b5]">Illustrative template pricing structure for starter reuse.</p>
          </div>

          <button
            type="button"
            role="switch"
            aria-checked={annual}
            onClick={() => setAnnual((prev) => !prev)}
            className="inline-flex w-fit items-center gap-3 rounded-md border border-[#f4f2f8]/20 bg-[#0d0a16] px-4 py-2 text-sm text-[#f4f2f8] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#38f2c8]"
          >
            <span>{annual ? 'Annual billing' : 'Monthly billing'}</span>
            <span
              className="inline-block h-2.5 w-2.5 rounded-full"
              style={{ backgroundColor: annual ? '#38f2c8' : '#6e687f' }}
              aria-hidden="true"
            />
          </button>
        </div>

        <div className="mt-12 grid gap-5 md:grid-cols-3">
          {TIERS.map((tier) => {
            const price = annual ? tier.annual : tier.monthly;
            return (
              <article
                key={tier.name}
                className="flex min-w-0 flex-col justify-between rounded-xl border p-6"
                style={{
                  borderColor: tier.featured ? '#38f2c8' : 'rgba(244,242,248,0.14)',
                  backgroundColor: tier.featured ? '#0d0a16' : '#090612',
                }}
              >
                <div>
                  <h3 className="text-xl font-semibold text-[#f4f2f8]" style={{ fontFamily: '"Syne", system-ui, sans-serif' }}>
                    {tier.name}
                  </h3>
                  <p className="mt-2 text-sm text-[#a7a2b5]">{tier.summary}</p>
                  <div className="mt-6 flex items-baseline gap-1">
                    <span className="text-4xl font-bold text-[#f4f2f8]">\${price}</span>
                    <span className="text-sm text-[#8f88a3]">/month</span>
                  </div>
                  <ul className="mt-6 flex flex-col gap-3 text-sm text-[#d3cde2]">
                    {tier.features.map((feat) => (
                      <li key={feat} className="flex items-start gap-2.5">
                        <Check size={16} className="mt-0.5 shrink-0 text-[#38f2c8]" aria-hidden="true" />
                        <span>{feat}</span>
                      </li>
                    ))}
                  </ul>
                </div>

                <a
                  href="#top"
                  className="mt-8 inline-flex w-full items-center justify-center rounded-md px-4 py-2.5 text-sm font-semibold transition-opacity hover:opacity-90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#38f2c8]"
                  style={{
                    backgroundColor: tier.featured ? '#38f2c8' : '#14111f',
                    color: tier.featured ? '#041512' : '#f4f2f8',
                    border: tier.featured ? '1px solid #38f2c8' : '1px solid rgba(244,242,248,0.2)',
                  }}
                >
                  {tier.cta}
                </a>
              </article>
            );
          })}
        </div>
      </div>
    </section>
  );
}

export default Pricing;
`;

  const footerCode = `export function Footer() {
  return (
    <footer className="bg-[#060010] text-[#a7a2b5]">
      <div className="mx-auto grid w-full max-w-[1240px] gap-10 px-5 py-14 sm:px-8 md:grid-cols-12">
        <div className="md:col-span-5">
          <div className="flex items-center gap-2.5 text-[#f4f2f8]">
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" aria-hidden="true">
              <rect x="2" y="2" width="20" height="20" rx="5" stroke="#38f2c8" strokeWidth="1.6" />
              <path d="M7 15.5L11.2 8.5L14 13L17 9" stroke="#f4f2f8" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
            <span className="text-base font-bold" style={{ fontFamily: '"Syne", system-ui, sans-serif' }}>
              Kestrel
            </span>
          </div>
          <p className="mt-3 max-w-sm text-sm leading-relaxed text-[#9e98ae]">
            Modular React 19 and WebGL2 template architecture generated and verified with Pixel-Kit Factory.
          </p>
        </div>

        <div className="grid grid-cols-2 gap-8 md:col-span-7 md:justify-items-end">
          <div>
            <h3 className="text-sm font-semibold text-[#f4f2f8]">Platform</h3>
            <ul className="mt-3 flex flex-col gap-2 text-sm">
              <li><a href="#architecture" className="hover:text-[#f4f2f8]">Architecture</a></li>
              <li><a href="#workbench" className="hover:text-[#f4f2f8]">Workbench</a></li>
              <li><a href="#pricing" className="hover:text-[#f4f2f8]">Pricing</a></li>
            </ul>
          </div>
          <div>
            <h3 className="text-sm font-semibold text-[#f4f2f8]">License</h3>
            <ul className="mt-3 flex flex-col gap-2 text-sm">
              <li>MIT Open Source</li>
              <li>React 19 + Vite</li>
              <li>Tailwind CSS v4</li>
            </ul>
          </div>
        </div>
      </div>
      <div className="border-t border-[#f4f2f8]/10">
        <div className="mx-auto flex w-full max-w-[1240px] flex-col gap-2 px-5 py-6 text-xs text-[#7d7690] sm:flex-row sm:items-center sm:justify-between sm:px-8">
          <span>Kestrel Telemetry Template</span>
          <span>Released under the MIT License</span>
        </div>
      </div>
    </footer>
  );
}

export default Footer;
`;

  const templatePage = `import { Navbar } from './sections/Navbar';
import { Hero } from './sections/Hero';
import { LogoStrip } from './sections/LogoStrip';
import { BentoFeatures } from './sections/BentoFeatures';
import { InteractiveShowcase } from './sections/InteractiveShowcase';
import { Pricing } from './sections/Pricing';
import { Footer } from './sections/Footer';

export function TemplatePage() {
  return (
    <div
      className="min-h-screen w-full bg-[#060010] text-[#f4f2f8]"
      style={{ overflowX: 'clip', fontFamily: '"Instrument Sans", system-ui, sans-serif' }}
    >
      <Navbar />
      <main>
        <Hero />
        <LogoStrip />
        <BentoFeatures />
        <InteractiveShowcase />
        <Pricing />
      </main>
      <Footer />
    </div>
  );
}

export default TemplatePage;
`;

  return {
    slug: 'kestrel-telemetry',
    displayName: 'Kestrel Telemetry',
    style: 'Dark atmospheric edge inference & WebGL shader observability platform',
    description:
      'Modular 7-section dark developer platform template integrating live AuroraCaustics WebGL2 hero shader, Motion layoutId workbench tabs, responsive bento architecture grid, and standalone Vite starter archive.',
    tags: ['devtools', 'webgl2', 'observability', 'dark', 'saas', 'motion'],
    dependencies: ['ogl', 'motion', 'lucide-react'],
    usedComponents: ['aurora-caustics'],
    sections: [
      {
        id: 'navbar',
        name: 'Navbar',
        fileName: 'Navbar.tsx',
        description: 'Sticky responsive navigation bar with geometric SVG mark and mobile drawer toggle.',
        usedComponents: [],
        code: navbarCode,
        aiPrompt: 'Create a sticky dark obsidian navbar (#060010/85) with an inline geometric SVG logo, 4 anchor links, mobile drawer button with aria-expanded, and a single #38f2c8 CTA.',
      },
      {
        id: 'hero',
        name: 'Hero',
        fileName: 'Hero.tsx',
        description: 'Full-viewport editorial hero composing the live AuroraCaustics OGL WebGL2 shader behind a crisp pipeline schematic.',
        usedComponents: ['aurora-caustics'],
        code: heroCode,
        aiPrompt: 'Build a dark editorial hero mounting the AuroraCaustics OGL WebGL2 shader as backdrop, with Syne display headline, concise subhead, two actions, and an inline SVG uniform pipeline card.',
      },
      {
        id: 'logo-strip',
        name: 'LogoStrip',
        fileName: 'LogoStrip.tsx',
        description: 'Clean runtime stack compatibility strip listing open web libraries without fake company logos.',
        usedComponents: [],
        code: logoStripCode,
        aiPrompt: 'Design a compact 6-column stack strip displaying WebGL2, OGL, React 19, TypeScript, Tailwind v4, and Motion with crisp monochrome hexagon SVG markers.',
      },
      {
        id: 'bento-features',
        name: 'BentoFeatures',
        fileName: 'BentoFeatures.tsx',
        description: 'Asymmetric 12-column bento capability matrix with inline SVG frame-budget bars and safe minmax tracks.',
        usedComponents: [],
        code: bentoFeaturesCode,
        aiPrompt: 'Create a responsive 4-card asymmetric bento section explaining pixel budgets, context teardown, reduced-motion parity, and modular sections with an inline SVG frame chart.',
      },
      {
        id: 'interactive-showcase',
        name: 'InteractiveShowcase',
        fileName: 'InteractiveShowcase.tsx',
        description: 'Keyboard-accessible tabbed showcase using Motion layoutId capsule transitions and SVG schematic views.',
        usedComponents: [],
        code: interactiveShowcaseCode,
        aiPrompt: 'Build an interactive 3-tab showcase (Shaders, Motion, Starter ZIP) using motion/react layoutId pill indicator, ARIA tablist roles, and dynamic inline SVG telemetry bars.',
      },
      {
        id: 'pricing',
        name: 'Pricing',
        fileName: 'Pricing.tsx',
        description: 'Three-tier pricing matrix with accessible annual/monthly billing switch and high-contrast featured tier.',
        usedComponents: [],
        code: pricingCode,
        aiPrompt: 'Create a dark 3-tier pricing section with an accessible role=switch annual/monthly toggle and clear visual emphasis on the Studio tier using a #38f2c8 hairline border.',
      },
      {
        id: 'footer',
        name: 'Footer',
        fileName: 'Footer.tsx',
        description: 'Structured multi-column footer with geometric brand mark and MIT licensing metadata.',
        usedComponents: [],
        code: footerCode,
        aiPrompt: 'Create a restrained dark footer with geometric SVG logo, two balanced link columns, and a bottom hairline metadata row.',
      },
    ],
    templatePage,
    promptMd: `# Kestrel Telemetry — Full-Site AI Blueprint

Build a responsive 7-section dark developer platform website in React 19 + TypeScript + Tailwind CSS v4 + OGL + Motion.

## Design System
- Background: \`#060010\`
- Elevated surface: \`#0d0a16\`
- Primary ink: \`#f4f2f8\` / Muted ink: \`#a7a2b5\`
- Accent: \`#38f2c8\`
- Display font: \`Syne\` / Body font: \`Instrument Sans\` / Mono: \`JetBrains Mono\`

## Sections
1. \`Navbar.tsx\` — Sticky top nav with geometric SVG mark + accessible mobile drawer.
2. \`Hero.tsx\` — Live \`AuroraCaustics\` OGL WebGL2 background + pipeline SVG card.
3. \`LogoStrip.tsx\` — Open runtime stack strip.
4. \`BentoFeatures.tsx\` — Asymmetric engineering bento grid.
5. \`InteractiveShowcase.tsx\` — Motion \`layoutId\` tabbed schematic switcher.
6. \`Pricing.tsx\` — Monthly/annual switch + 3 comparison tiers.
7. \`Footer.tsx\` — Multi-column footer with license note.
`,
  };
}
