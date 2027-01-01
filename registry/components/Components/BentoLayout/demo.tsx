import React from 'react';
import { BentoGrid, BentoCard } from './TS-TW/BentoLayout';
import { Layers, Terminal, Globe } from 'lucide-react';

export default function BentoLayoutDemo({
  columns = 3,
  glassIntensity = 'medium',
}: {
  columns?: number;
  glassIntensity?: 'low' | 'medium' | 'high';
}) {
  return (
    <div className="min-h-screen bg-[#060913] text-[#F2F5FA] p-8 md:p-12 flex items-center justify-center">
      <div className="w-full max-w-6xl">
        <div className="mb-8">
          <h2 className="text-3xl font-bold tracking-tight text-[#F2F5FA]">Liquid Glass Bento</h2>
          <p className="text-[#F2F5FA]/70 text-sm mt-1">macOS inspired modular grid system with GPU caustics and optical specular rims.</p>
        </div>
        <BentoGrid columns={columns}>
          <BentoCard
            name="GPU Compositing"
            description="Hardware accelerated motion using advanced spring physics and crisp optical borders."
            href="#gpu"
            cta="Explore architecture"
            Icon={Terminal}
            glassIntensity={glassIntensity}
            background={<div className="absolute inset-0 bg-gradient-to-br from-[#3B82F6]/25 via-transparent to-transparent" />}
          />
          <BentoCard
            name="Spatial Depth"
            description="Multi-layered backdrop blur surfaces tuned for Midnight Cobalt optical rendering."
            href="#spatial"
            cta="View tokens"
            Icon={Layers}
            glassIntensity={glassIntensity}
            background={<div className="absolute inset-0 bg-gradient-to-tr from-[#0D9488]/20 via-transparent to-transparent" />}
          />
          <BentoCard
            name="Global Edge"
            description="Optimized distribution ensuring consistent high refresh rates across all viewports."
            href="#edge"
            cta="Check status"
            Icon={Globe}
            glassIntensity={glassIntensity}
            background={<div className="absolute inset-0 bg-gradient-to-bl from-[#3B82F6]/20 via-transparent to-[#0D9488]/15" />}
          />
        </BentoGrid>
      </div>
    </div>
  );
}
