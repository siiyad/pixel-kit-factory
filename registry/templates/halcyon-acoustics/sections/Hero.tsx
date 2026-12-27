import React from 'react';
import { motion } from 'motion/react';
import { ArrowRight, Terminal, Layers, Globe } from 'lucide-react';
import { AuroraCaustics } from '@registry/components/Backgrounds/AuroraCaustics/TS-TW/AuroraCaustics';

export function Hero(): React.JSX.Element {
  return (
    <section className="relative min-h-[90vh] lg:min-h-screen w-full flex flex-col justify-center items-center overflow-x-clip bg-[#060913] text-[#F2F5FA] px-4 sm:px-6 lg:px-8 py-24">
      {/* Aurora Caustics Background with Dark Scrim */}
      <div className="absolute inset-0 z-0 opacity-40 pointer-events-none">
        <AuroraCaustics />
      </div>
      <div className="absolute inset-0 z-0 bg-[#060913]/70 pointer-events-none" />

      {/* Main Container */}
      <div className="relative z-10 max-w-7xl w-full mx-auto grid grid-cols-1 lg:grid-cols-12 gap-12 lg:gap-8 items-center minmax(0, 1fr)">
        
        {/* Left Column: Editorial Copy */}
        <div className="lg:col-span-7 flex flex-col items-start text-left space-y-6">
          
          {/* Studio Tag */}
          <div className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-[#3B82F6]/10 border border-[#3B82F6]/30 text-[#3B82F6] text-xs font-mono tracking-wider uppercase">
            <span className="w-1.5 h-1.5 rounded-full bg-[#3B82F6] animate-pulse" />
            Halcyon Acoustics — Flagship Architecture
          </div>

          {/* Headline */}
          <h1 className="text-4xl sm:text-6xl lg:text-7xl font-semibold tracking-tight text-[#F2F5FA] leading-[1.08] max-w-2xl">
            Precision spatial audio synthesis for acoustic architects.
          </h1>

          {/* Short Sentence */}
          <p className="text-base sm:text-lg text-[#F2F5FA]/70 font-normal max-w-xl leading-relaxed">
            Engineered for uncompromising fidelity, our modular hardware surfaces deliver pristine sub-millisecond impulse response across multi-channel environments.
          </p>

          {/* Actions */}
          <div className="flex flex-wrap items-center gap-4 pt-4">
            <motion.a
              href="#hardware"
              className="inline-flex items-center justify-center gap-2 px-6 py-3.5 rounded-[20px] bg-[#3B82F6] text-white font-medium text-sm tracking-wide shadow-lg shadow-[#3B82F6]/20 border border-[rgba(255,255,255,0.14)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#3B82F6]"
              whileHover={{ scale: 1.02, opacity: 0.95 }}
              whileTap={{ scale: 0.98 }}
            >
              Explore Hardware
              <ArrowRight className="w-4 h-4" />
            </motion.a>

            <motion.a
              href="#specs"
              className="inline-flex items-center justify-center gap-2 px-6 py-3.5 rounded-[20px] bg-[#060913]/60 backdrop-blur-md text-[#F2F5FA] font-medium text-sm tracking-wide border border-[rgba(255,255,255,0.14)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#3B82F6]"
              whileHover={{ scale: 1.02, backgroundColor: 'rgba(255,255,255,0.05)' }}
              whileTap={{ scale: 0.98 }}
            >
              <Terminal className="w-4 h-4 text-[#3B82F6]" />
              Architecture Specs
            </motion.a>
          </div>
        </div>

        {/* Right Column: Inline SVG Hardware Schematic Blueprint */}
        <div className="lg:col-span-5 w-full flex justify-center">
          <motion.div
            className="relative w-full max-w-md aspect-square rounded-[28px] bg-[#060913]/80 backdrop-blur-xl border border-[rgba(255,255,255,0.14)] p-6 flex flex-col justify-between shadow-2xl"
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.8, ease: "easeOut" }}
          >
            {/* Top Bar of Schematic */}
            <div className="flex items-center justify-between text-xs font-mono text-[#F2F5FA]/50">
              <span className="flex items-center gap-1.5">
                <Layers className="w-3.5 h-3.5 text-[#3B82F6]" />
                SYS_CORE_MKIV
              </span>
              <span className="text-[#3B82F6]">LIVE_DSP</span>
            </div>

            {/* Center Inline SVG Schematic */}
            <div className="my-auto flex items-center justify-center py-6">
              <svg
                viewBox="0 0 320 320"
                className="w-full h-auto text-[#3B82F6] drop-shadow-[0_0_15px_rgba(59,130,246,0.3)]"
                fill="none"
                xmlns="http://www.w3.org/2000/svg"
              >
                <circle cx="160" cy="160" r="140" stroke="currentColor" strokeWidth="1" strokeDasharray="4 4" opacity="0.3" />
                <circle cx="160" cy="160" r="100" stroke="currentColor" strokeWidth="1.5" opacity="0.6" />
                <circle cx="160" cy="160" r="60" fill="currentColor" fillOpacity="0.1" stroke="currentColor" strokeWidth="2" />
                
                {/* Waveform Nodes */}
                <path
                  d="M 40 160 Q 100 100, 160 160 T 280 160"
                  stroke="#F2F5FA"
                  strokeWidth="2"
                  strokeLinecap="round"
                  opacity="0.8"
                />
                <circle cx="100" cy="130" r="4" fill="#F2F5FA" />
                <circle cx="220" cy="190" r="4" fill="#3B82F6" />

                {/* Crosshairs */}
                <line x1="160" y1="10" x2="160" y2="310" stroke="currentColor" strokeWidth="0.5" strokeDasharray="2 2" opacity="0.3" />
                <line x1="10" y1="160" x2="310" y2="160" stroke="currentColor" strokeWidth="0.5" strokeDasharray="2 2" opacity="0.3" />
              </svg>
            </div>

            {/* Bottom Status */}
            <div className="pt-4 border-t border-[rgba(255,255,255,0.08)] flex items-center justify-between text-xs font-mono text-[#F2F5FA]/70">
              <span>IMPULSE_RESP: 0.12ms</span>
              <span className="flex items-center gap-1 text-emerald-400">
                <Globe className="w-3 h-3" /> 96kHz / 24-bit
              </span>
            </div>
          </motion.div>
        </div>

      </div>
    </section>
  );
}

export default Hero;
