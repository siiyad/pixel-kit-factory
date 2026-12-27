import React from 'react';
import { motion, HTMLMotionProps } from 'motion/react';
import { Terminal, Cpu, Sliders, Activity, ArrowUpRight } from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import { AuroraCaustics } from '@registry/components/Backgrounds/AuroraCaustics/TS-TW/AuroraCaustics';

interface BentoItem {
  readonly title: string;
  readonly subtitle: string;
  readonly description: string;
  readonly icon: LucideIcon;
  readonly span: string;
  readonly diagramType: 'waveform' | 'matrix' | 'spectrum' | 'latency';
}

const BENTO_FEATURES: readonly BentoItem[] = [
  {
    title: 'Sub-Millisecond Spatial Routing',
    subtitle: 'Ultra-low jitter core',
    description: 'Hardware-level sample clock synchronization ensuring phase-coherent multi-channel acoustic projection without phase cancellation.',
    icon: Cpu,
    span: 'col-span-1 lg:col-span-8',
    diagramType: 'latency'
  },
  {
    title: 'Optically Isolated DAC Arrays',
    subtitle: 'Zero noise floor',
    description: 'Fully isolated discrete ladder converters delivering 132dB dynamic range for ultra-quiet acoustic reference monitoring.',
    icon: Sliders,
    span: 'col-span-1 lg:col-span-4',
    diagramType: 'spectrum'
  },
  {
    title: 'Adaptive Wavefield Synthesis',
    subtitle: 'Real-time ray tracing',
    description: 'Onboard DSP matrix calculating direct, early reflections and reverberant tails simultaneously across 64 discrete outputs.',
    icon: Activity,
    span: 'col-span-1 lg:col-span-4',
    diagramType: 'waveform'
  },
  {
    title: 'Deterministic Firmware Core',
    subtitle: 'Bare-metal architecture',
    description: 'Deterministic RTOS kernel built for live acoustic environments where dropouts or latency spikes are structurally impossible.',
    icon: Terminal,
    span: 'col-span-1 lg:col-span-8',
    diagramType: 'matrix'
  }
];

interface CardProps extends HTMLMotionProps<'div'> {
  readonly item: BentoItem;
}

function BentoCard({ item, ...props }: CardProps) {
  const IconComponent = item.icon;

  return (
    <motion.div
      whileHover={{ y: -4, opacity: 1 }}
      transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
      className={`relative overflow-hidden rounded-[24px] bg-[#060913]/80 p-8 backdrop-blur-xl border border-white/10 ${item.span}`}
      {...props}
    >
      <div className="absolute inset-0 bg-gradient-to-b from-white/[0.04] to-transparent pointer-events-none" />
      
      <div className="relative z-10 flex flex-col h-full justify-between gap-8">
        <div className="flex items-start justify-between">
          <div className="flex items-center gap-3">
            <div className="flex items-center justify-center w-10 h-10 rounded-[14px] bg-[#3B82F6]/10 border border-[#3B82F6]/30 text-[#3B82F6]">
              <IconComponent className="w-5 h-5" aria-hidden="true" />
            </div>
            <div>
              <span className="text-xs font-mono tracking-wider uppercase text-[#3B82F6] block">{item.subtitle}</span>
              <h3 className="text-xl font-medium text-[#F2F5FA] tracking-tight">{item.title}</h3>
            </div>
          </div>
          <div className="text-white/40 hover:text-white transition-colors">
            <ArrowUpRight className="w-5 h-5" aria-hidden="true" />
          </div>
        </div>

        {/* Crisp Inline SVG Diagram */}
        <div className="w-full h-36 rounded-[16px] bg-[#03050a]/60 border border-white/5 p-4 flex items-center justify-center relative overflow-hidden">
          {item.diagramType === 'latency' && (
            <svg className="w-full h-full text-[#3B82F6]" viewBox="0 0 300 100" fill="none">
              <path d="M0 50 H80 L100 20 L120 80 L140 50 H300" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" opacity="0.8" />
              <circle cx="100" cy="20" r="3" fill="currentColor" />
              <circle cx="120" cy="80" r="3" fill="currentColor" />
              <text x="10" y="30" fill="currentColor" fontSize="10" fontFamily="monospace" opacity="0.5">0.12ms JITTER</text>
            </svg>
          )}
          {item.diagramType === 'spectrum' && (
            <svg className="w-full h-full text-[#3B82F6]" viewBox="0 0 300 100" fill="none">
              <path d="M10 90 Q 50 20, 90 90 T 170 90 T 250 90" stroke="currentColor" strokeWidth="1.5" opacity="0.4" />
              <path d="M10 90 Q 70 10, 130 90 T 250 90" stroke="currentColor" strokeWidth="2" opacity="0.9" />
              <line x1="130" y1="10" x2="130" y2="90" stroke="currentColor" strokeDasharray="4 4" opacity="0.3" />
              <text x="15" y="20" fill="currentColor" fontSize="10" fontFamily="monospace" opacity="0.5">132dB SNR</text>
            </svg>
          )}
          {item.diagramType === 'waveform' && (
            <svg className="w-full h-full text-[#3B82F6]" viewBox="0 0 300 100" fill="none">
              <g opacity="0.8">
                <rect x="10" y="40" width="8" height="20" rx="4" fill="currentColor" />
                <rect x="26" y="25" width="8" height="50" rx="4" fill="currentColor" />
                <rect x="42" y="10" width="8" height="80" rx="4" fill="currentColor" />
                <rect x="58" y="30" width="8" height="40" rx="4" fill="currentColor" />
                <rect x="74" y="15" width="8" height="70" rx="4" fill="currentColor" />
                <rect x="90" y="45" width="8" height="10" rx="4" fill="currentColor" />
                <rect x="106" y="20" width="8" height="60" rx="4" fill="currentColor" />
              </g>
              <text x="130" y="55" fill="currentColor" fontSize="10" fontFamily="monospace" opacity="0.5">64-CH MAPPED</text>
            </svg>
          )}
          {item.diagramType === 'matrix' && (
            <svg className="w-full h-full text-[#3B82F6]" viewBox="0 0 300 100" fill="none">
              <circle cx="50" cy="50" r="30" stroke="currentColor" strokeWidth="1" strokeDasharray="2 2" opacity="0.4" />
              <circle cx="50" cy="50" r="15" stroke="currentColor" strokeWidth="1.5" opacity="0.7" />
              <circle cx="50" cy="50" r="3" fill="currentColor" />
              <line x1="80" y1="50" x2="280" y2="50" stroke="currentColor" strokeWidth="1" opacity="0.3" />
              <line x1="80" y1="30" x2="250" y2="30" stroke="currentColor" strokeWidth="1" opacity="0.2" />
              <line x1="80" y1="70" x2="250" y2="70" stroke="currentColor" strokeWidth="1" opacity="0.2" />
              <text x="90" y="22" fill="currentColor" fontSize="10" fontFamily="monospace" opacity="0.5">BARE-METAL KERNEL</text>
            </svg>
          )}
        </div>

        <p className="text-sm text-[#F2F5FA]/70 font-light leading-relaxed">{item.description}</p>
      </div>
    </motion.div>
  );
}

export function BentoFeatures() {
  return (
    <section className="relative py-32 bg-[#060913] text-[#F2F5FA] overflow-x-clip">
      <AuroraCaustics />
      
      <div className="max-w-7xl mx-auto px-6 lg:px-8 relative z-10">
        <div className="max-w-2xl mb-16">
          <span className="text-xs font-mono uppercase tracking-widest text-[#3B82F6] block mb-3">
            Hardware Architecture
          </span>
          <h2 className="text-3xl lg:text-5xl font-light tracking-tight text-[#F2F5FA] mb-6">
            Precision spatial audio synthesis for acoustic architects.
          </h2>
          <p className="text-base text-[#F2F5FA]/70 font-light leading-relaxed">
            Engineered from the silicon up for zero compromise in professional spatial monitoring environments.
          </p>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          {BENTO_FEATURES.map((item) => (
            <BentoCard key={item.title} item={item} />
          ))}
        </div>
      </div>
    </section>
  );
}

export default BentoFeatures;
