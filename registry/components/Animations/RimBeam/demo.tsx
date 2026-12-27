"use client";

import React from "react";
import { RimBeam } from "./TS-TW/RimBeam";
import { Layers, ArrowUpRight } from "lucide-react";

interface RimBeamDemoProps {
  duration?: number;
  size?: number;
  borderWidth?: number;
  reverse?: boolean;
}

export default function RimBeamDemo({
  duration = 6,
  size = 60,
  borderWidth = 1.5,
  reverse = false,
}: RimBeamDemoProps) {
  return (
    <div className="relative flex min-h-[420px] w-full items-center justify-center bg-[#060913] p-8">
      <div className="relative flex h-[240px] w-[380px] flex-col justify-between rounded-[24px] bg-[rgba(13,19,36,0.72)] p-6 backdrop-blur-xl border border-white/14 shadow-[inset_0_1px_0_rgba(255,255,255,0.22)] transition-transform duration-300 hover:scale-[1.02]">
        <RimBeam 
          duration={duration} 
          size={size} 
          borderWidth={borderWidth}
          reverse={reverse}
          colorFrom="#3B82F6" 
          colorTo="#60A5FA" 
        />
        
        <div className="flex items-center justify-between">
          <div className="flex h-10 w-10 items-center justify-center rounded-[14px] bg-white/5 border border-white/10 text-[#F2F5FA]">
            <Layers className="h-5 w-5 text-[#3B82F6]" aria-hidden="true" />
          </div>
          <span className="inline-flex items-center gap-1 rounded-full bg-[#3B82F6]/10 px-3 py-1 text-xs font-medium text-[#3B82F6] border border-[#3B82F6]/25">
            {reverse ? "Reverse Beam" : "Active Beam"}
          </span>
        </div>

        <div className="space-y-1">
          <h3 className="text-lg font-semibold tracking-tight text-[#F2F5FA]">
            Cobalt Card Optics
          </h3>
          <p className="text-sm text-[#F2F5FA]/60">
            macOS Liquid Glass surface with high-performance motion boundary lighting.
          </p>
        </div>

        <div className="pt-2 flex items-center justify-between">
          <span className="text-xs text-[#F2F5FA]/40 font-mono">duration: {duration}s</span>
          <button 
            type="button"
            aria-label="Explore RimBeam documentation"
            className="flex items-center gap-1.5 rounded-[12px] bg-[#3B82F6] px-4 py-2 text-xs font-medium text-white shadow-sm hover:bg-[#2563EB] transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#3B82F6]"
          >
            <span>Inspect</span>
            <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        </div>
      </div>
    </div>
  );
}
