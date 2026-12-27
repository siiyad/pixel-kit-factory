import { Cpu, Gauge, Layers, ShieldCheck } from 'lucide-react';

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
