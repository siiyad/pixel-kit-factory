import React from 'react';
import { GlassButton } from './TS-TW/GlassButton';
import { Sparkles, ArrowRight } from 'lucide-react';

export default function GlassButtonDemo() {
  return (
    <div className="w-full min-h-[450px] bg-[#060913] flex flex-col items-center justify-center gap-6 p-8">
      <div className="flex flex-wrap items-center justify-center gap-6">
        <GlassButton aria-label="Explore Liquid Glass System">
          <span className="flex items-center gap-2">
            <Sparkles className="size-4 text-[#3B82F6]" aria-hidden="true" />
            Explore System
          </span>
        </GlassButton>
        <GlassButton 
          background="rgba(59, 130, 246, 0.25)"
          shimmerColor="rgba(255, 255, 255, 0.7)"
          aria-label="Deploy workspace environment"
        >
          <span className="flex items-center gap-2">
            Deploy Workspace
            <ArrowRight className="size-4" aria-hidden="true" />
          </span>
        </GlassButton>
      </div>
    </div>
  );
}
