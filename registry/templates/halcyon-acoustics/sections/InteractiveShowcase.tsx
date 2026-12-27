import React, { useState } from 'react';
import { motion } from 'motion/react';
import { Terminal, Cpu, Radio, ShieldCheck, Waves } from 'lucide-react';
import type { LucideIcon } from 'lucide-react';

interface PresetView {
  id: string;
  name: string;
  tagline: string;
  icon: LucideIcon;
  frequency: string;
  latency: string;
  snr: string;
  description: string;
  svgSchematic: React.ReactNode;
}

export function InteractiveShowcase() {
  const [activeTab, setActiveTab] = useState<string>('spatial');

  const views: PresetView[] = [
    {
      id: 'spatial',
      name: 'Spatial Matrix',
      tagline: 'Multi-Channel Waveform Synthesis',
      icon: Waves,
      frequency: '96kHz / 24-bit',
      latency: '0.42ms',
      snr: '124dB',
      description: 'Real-time acoustic ray tracing with sub-millisecond group delay across 64 discrete spatial nodes.',
      svgSchematic: (
        <svg className="w-full h-full text-blue-500" viewBox="0 0 400 240" fill="none" aria-hidden="true">
          <rect width="400" height="240" rx="16" fill="#0A0F1D" />
          <path d="M50 120 C 150 40, 250 200, 350 120" stroke="currentColor" strokeWidth="2" strokeOpacity="0.4" strokeDasharray="4 4" />
          <path d="M50 120 C 150 200, 250 40, 350 120" stroke="#3B82F6" strokeWidth="2" />
          <circle cx="200" cy="120" r="48" stroke="#3B82F6" strokeWidth="1" strokeOpacity="0.3" />
          <circle cx="200" cy="120" r="24" fill="#3B82F6" fillOpacity="0.15" stroke="#3B82F6" strokeWidth="1.5" />
          <circle cx="200" cy="120" r="4" fill="#F2F5FA" />
          <path d="M180 120 H220" stroke="#3B82F6" strokeWidth="1.5" />
          <path d="M200 100 V140" stroke="#3B82F6" strokeWidth="1.5" />
        </svg>
      ),
    },
    {
      id: 'dsp',
      name: 'DSP Core',
      tagline: 'FPGA Floating-Point Engine',
      icon: Cpu,
      frequency: '500MHz Dual',
      latency: '0.18ms',
      snr: '131dB',
      description: 'Zero-latency convolver supporting true impulse response modeling without algorithmic coloration.',
      svgSchematic: (
        <svg className="w-full h-full text-blue-500" viewBox="0 0 400 240" fill="none" aria-hidden="true">
          <rect width="400" height="240" rx="16" fill="#0A0F1D" />
          <rect x="140" y="60" width="120" height="120" rx="8" stroke="#3B82F6" strokeWidth="1.5" fill="#060913" />
          <path d="M100 90 H140 M100 120 H140 M100 150 H140 M260 90 H300 M260 120 H300 M260 150 H300" stroke="currentColor" strokeWidth="1.5" strokeOpacity="0.6" />
          <circle cx="200" cy="120" r="20" stroke="#3B82F6" strokeWidth="1" strokeDasharray="2 2" />
          <text x="200" y="124" fill="#F2F5FA" fontSize="10" fontFamily="monospace" textAnchor="middle">FPGA-01</text>
        </svg>
      ),
    },
    {
      id: 'telemetry',
      name: 'Optical Telemetry',
      tagline: 'Galvanic Isolation Bus',
      icon: Terminal,
      frequency: '10 Gbps Link',
      latency: '0.05ms',
      snr: '140dB',
      description: 'Completely isolated optical transport layer preventing ground loops and electromagnetic interference.',
      svgSchematic: (
        <svg className="w-full h-full text-blue-500" viewBox="0 0 400 240" fill="none" aria-hidden="true">
          <rect width="400" height="240" rx="16" fill="#0A0F1D" />
          <path d="M60 120 H340" stroke="currentColor" strokeWidth="1" strokeOpacity="0.3" />
          <rect x="180" y="80" width="40" height="80" rx="6" fill="#3B82F6" fillOpacity="0.2" stroke="#3B82F6" strokeWidth="1.5" />
          <path d="M80 100 L120 140 M120 100 L80 140" stroke="#3B82F6" strokeWidth="1.5" />
          <path d="M280 100 L320 140 M320 100 L280 140" stroke="#3B82F6" strokeWidth="1.5" />
        </svg>
      ),
    },
  ];

  const activeView = views.find((v) => v.id === activeTab) || views[0];

  return (
    <section className="relative bg-[#060913] text-[#F2F5FA] py-24 px-4 sm:px-6 lg:px-8 overflow-x-clip">
      <div className="max-w-7xl mx-auto">
        
        {/* Section Header */}
        <div className="flex flex-col md:flex-row md:items-end justify-between mb-12 gap-6">
          <div className="max-w-2xl">
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-[#3B82F6]/10 border border-[#3B82F6]/20 text-[#3B82F6] text-xs font-mono mb-4">
              <Radio className="w-3.5 h-3.5" />
              <span>Architectural Telemetry & Control</span>
            </div>
            <h2 className="text-3xl sm:text-4xl font-light tracking-tight text-[#F2F5FA]">
              Precision hardware control, engineered for uncompromising spaces.
            </h2>
          </div>
          <p className="text-[#F2F5FA]/60 text-sm max-w-sm">
            Interact with the core synthesis modes of Halcyon hardware in real time. Built on open SMPTE and AES67 standards.
          </p>
        </div>

        {/* Main Interactive Container */}
        <div className="rounded-[28px] bg-[#0A0F1D]/80 border border-white/10 p-6 sm:p-8 backdrop-blur-xl shadow-2xl">
          
          {/* Tablist */}
          <div role="tablist" aria-label="Architectural Views" className="flex flex-wrap gap-2 p-1.5 rounded-[20px] bg-[#060913] border border-white/5 mb-8">
            {views.map((view) => {
              const Icon = view.icon;
              const isActive = activeTab === view.id;
              return (
                <button
                  key={view.id}
                  role="tab"
                  aria-selected={isActive}
                  aria-controls={`panel-${view.id}`}
                  id={`tab-${view.id}`}
                  onClick={() => setActiveTab(view.id)}
                  className={`relative flex items-center gap-2 px-5 py-3 rounded-[16px] text-sm font-medium focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#3B82F6] ${
                    isActive ? 'text-[#F2F5FA]' : 'text-[#F2F5FA]/60 hover:text-[#F2F5FA]'
                  }`}
                >
                  {isActive && (
                    <motion.div
                      layoutId="activeTabIndicator"
                      className="absolute inset-0 rounded-[16px] bg-[#3B82F6]/20 border border-[#3B82F6]/40"
                      transition={{ type: 'spring', stiffness: 400, damping: 30 }}
                    />
                  )}
                  <Icon className="w-4 h-4 relative z-10 text-[#3B82F6]" />
                  <span className="relative z-10">{view.name}</span>
                </button>
              );
            })}
          </div>

          {/* Panel Display */}
          <div
            role="tabpanel"
            id={`panel-${activeView.id}`}
            aria-labelledby={`tab-${activeView.id}`}
            className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-center"
          >
            {/* Left Column: Details & Specs */}
            <div className="lg:col-span-5 flex flex-col justify-between space-y-6">
              <div>
                <div className="text-xs font-mono text-[#3B82F6] uppercase tracking-wider mb-2">
                  {activeView.tagline}
                </div>
                <h3 className="text-2xl font-medium text-[#F2F5FA] mb-4">
                  {activeView.name}
                </h3>
                <p className="text-[#F2F5FA]/70 text-sm leading-relaxed mb-6">
                  {activeView.description}
                </p>
              </div>

              {/* Metric Grid */}
              <div className="grid grid-cols-3 gap-4 p-4 rounded-[20px] bg-[#060913] border border-white/5">
                <div>
                  <div className="text-[10px] font-mono text-[#F2F5FA]/40 uppercase">Sample Rate</div>
                  <div className="text-sm font-mono text-[#F2F5FA] mt-1">{activeView.frequency}</div>
                </div>
                <div>
                  <div className="text-[10px] font-mono text-[#F2F5FA]/40 uppercase">Group Delay</div>
                  <div className="text-sm font-mono text-[#3B82F6] mt-1">{activeView.latency}</div>
                </div>
                <div>
                  <div className="text-[10px] font-mono text-[#F2F5FA]/40 uppercase">Dynamic Range</div>
                  <div className="text-sm font-mono text-[#F2F5FA] mt-1">{activeView.snr}</div>
                </div>
              </div>

              {/* Standard Compliance badge */}
              <div className="flex items-center gap-3 text-xs text-[#F2F5FA]/60 font-mono">
                <ShieldCheck className="w-4 h-4 text-[#3B82F6]" />
                <span>AES67 / SMPTE ST 2110-30 Compliant Core</span>
              </div>
            </div>

            {/* Right Column: Schematic Preview */}
            <div className="lg:col-span-7">
              <div className="relative rounded-[24px] overflow-hidden border border-white/10 bg-[#060913] shadow-inner aspect-[16/10] flex items-center justify-center p-4">
                <div className="absolute inset-0 bg-gradient-to-tr from-[#3B82F6]/5 via-transparent to-transparent pointer-events-none" />
                {activeView.svgSchematic}
              </div>
            </div>

          </div>

        </div>

      </div>
    </section>
  );
}

export default InteractiveShowcase;
