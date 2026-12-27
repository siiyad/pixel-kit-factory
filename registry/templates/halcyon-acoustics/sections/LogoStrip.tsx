import React from 'react';
import type { LucideIcon } from 'lucide-react';
import { Cpu, Layers, Terminal, Globe, Shield, Zap } from 'lucide-react';
import { AuroraCaustics } from '@registry/components/Backgrounds/AuroraCaustics/TS-TW/AuroraCaustics';

export interface TechItem {
  name: string;
  version: string;
  icon: LucideIcon;
  description: string;
}

const technologies: TechItem[] = [
  {
    name: 'WebGL2 Core',
    version: 'v2.0',
    icon: Globe,
    description: 'Hardware-accelerated spatial rendering'
  },
  {
    name: 'React',
    version: 'v19.0',
    icon: Layers,
    description: 'Concurrent UI architecture'
  },
  {
    name: 'TypeScript',
    version: 'v5.7',
    icon: Terminal,
    description: 'Strict type safety layer'
  },
  {
    name: 'Tailwind CSS',
    version: 'v4.0',
    icon: Zap,
    description: 'Utility-first style engine'
  },
  {
    name: 'OGL Shaders',
    version: 'v1.1',
    icon: Cpu,
    description: 'Lightweight WebGL wrapper'
  },
  {
    name: 'Wasm Audio',
    version: 'SIMD',
    icon: Shield,
    description: 'Low-latency DSP workers'
  }
];

export function LogoStrip() {
  return (
    <section className="relative w-full bg-[#060913] py-20 px-4 sm:px-6 lg:px-8 overflow-x-clip">
      {/* Background atmosphere */}
      <div className="absolute inset-0 opacity-40 pointer-events-none">
        <AuroraCaustics />
      </div>

      <div className="max-w-7xl mx-auto relative z-10">
        {/* Section Header */}
        <div className="text-center max-w-2xl mx-auto mb-14">
          <p className="text-xs font-mono uppercase tracking-widest text-[#3B82F6] mb-3">
            System Architecture & Standards
          </p>
          <h2 className="text-2xl sm:text-3xl font-semibold text-[#F2F5FA] tracking-tight">
            Engineered on uncompromising open web standards.
          </h2>
        </div>

        {/* Grid Container */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5 sm:gap-6 minmax(0, 1fr)">
          {technologies.map((tech) => {
            const IconComponent = tech.icon;
            return (
              <div
                key={tech.name}
                className="group relative rounded-[24px] bg-[#060913]/60 backdrop-blur-xl p-6 sm:p-8 \
                           border border-white/10 shadow-[0_8px_32px_rgba(0,0,0,0.3)] \
                           hover:border-[#3B82F6]/40 \
                           transform-gpu transition-transform duration-300 ease-out \
                           hover:-translate-y-1"
              >
                {/* Inner specular highlight line */}
                <div className="absolute inset-0 rounded-[24px] border border-white/5 pointer-events-none" />

                <div className="flex items-center justify-between mb-4">
                  <div className="w-12 h-12 rounded-[16px] bg-[#3B82F6]/10 border border-[#3B82F6]/20 \
                                  flex items-center justify-center text-[#3B82F6] \
                                  transform-gpu transition-transform duration-300 ease-out group-hover:scale-105">
                    <IconComponent className="w-6 h-6" aria-hidden="true" />
                  </div>
                  <span className="px-2.5 py-1 rounded-full text-xs font-mono bg-white/5 text-[#F2F5FA]/70 border border-white/10">
                    {tech.version}
                  </span>
                </div>

                <h3 className="text-lg font-medium text-[#F2F5FA] mb-1 tracking-tight">
                  {tech.name}
                </h3>
                <p className="text-sm text-[#F2F5FA]/60 leading-relaxed">
                  {tech.description}
                </p>
              </div>
            );
          })}
        </div>
      </div>
    </section>
  );
}

export default LogoStrip;
