import React from 'react';
import { DriftMarquee } from './TS-TW/DriftMarquee';
import { Terminal, Globe, Code2, Layers } from 'lucide-react';

export default function DriftMarqueeDemo() {
  return (
    <div className="w-full min-h-[500px] bg-[#060913] text-[#F2F5FA] p-8 flex flex-col items-center justify-center gap-8">
      <div className="max-w-xl text-center space-y-2">
        <h2 className="text-2xl font-semibold tracking-tight text-white">DriftMarquee Showcase</h2>
        <p className="text-sm text-white/60">macOS Liquid Glass marquee component powered by motion/react with pause-on-hover physics.</p>
      </div>
      <div className="w-full max-w-3xl">
        <DriftMarquee pauseOnHover={true} speed={1.2}>
          <div className="flex items-center gap-3 px-5 py-3 rounded-[20px] bg-[#0D1324]/72 border border-white/14 shadow-[inset_0_1px_0_rgba(255,255,255,0.22)] hover:border-[#3B82F6]/50">
            <Terminal className="w-4 h-4 text-[#3B82F6]" aria-hidden="true" />
            <span className="text-sm font-medium">GPU Composited</span>
          </div>
          <div className="flex items-center gap-3 px-5 py-3 rounded-[20px] bg-[#0D1324]/72 border border-white/14 shadow-[inset_0_1px_0_rgba(255,255,255,0.22)] hover:border-[#3B82F6]/50">
            <Globe className="w-4 h-4 text-[#3B82F6]" aria-hidden="true" />
            <span className="text-sm font-medium">macOS Liquid Glass</span>
          </div>
          <div className="flex items-center gap-3 px-5 py-3 rounded-[20px] bg-[#0D1324]/72 border border-white/14 shadow-[inset_0_1px_0_rgba(255,255,255,0.22)] hover:border-[#3B82F6]/50">
            <Code2 className="w-4 h-4 text-[#3B82F6]" aria-hidden="true" />
            <span className="text-sm font-medium">Strict TypeScript</span>
          </div>
          <div className="flex items-center gap-3 px-5 py-3 rounded-[20px] bg-[#0D1324]/72 border border-white/14 shadow-[inset_0_1px_0_rgba(255,255,255,0.22)] hover:border-[#3B82F6]/50">
            <Layers className="w-4 h-4 text-[#3B82F6]" aria-hidden="true" />
            <span className="text-sm font-medium">Zero Slop Policy</span>
          </div>
        </DriftMarquee>
      </div>
    </div>
  );
}
