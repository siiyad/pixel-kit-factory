import { useState } from 'react';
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
              aria-label={`Schematic view for ${active.label}`}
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
