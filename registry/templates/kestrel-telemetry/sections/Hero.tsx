import { motion } from 'motion/react';
import { AuroraCaustics } from '@registry/components/Backgrounds/AuroraCaustics/TS-TW/AuroraCaustics';

export function Hero() {
  return (
    <section
      id="top"
      className="relative flex min-h-[min(86vh,760px)] w-full items-center overflow-hidden border-b border-[#f4f2f8]/10 bg-[#060010]"
    >
      <div className="absolute inset-0">
        <AuroraCaustics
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
