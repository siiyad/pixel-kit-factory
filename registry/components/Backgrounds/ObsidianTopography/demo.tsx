import React from 'react';
import { ObsidianTopography } from './TS-TW/ObsidianTopography';

export const Demo = () => (
  <div className="relative w-screen h-screen bg-[#060010] flex items-center justify-center">
    <ObsidianTopography
      speed={1.2}
      lineThickness={0.015}
      lineColor="#38f2c8"
      elevationScale={0.5}
      cursorEffect={true}
    />
    <div className="z-10 text-center pointer-events-none select-none">
      <h1 className="text-4xl md:text-6xl font-black tracking-tighter text-white mb-2">
        OBSIDIAN TOPOGRAPHY
      </h1>
      <p className="text-sm md:text-base text-neutral-400 font-mono tracking-widest uppercase">
        WebGL2 Generative Elevation Fields
      </p>
    </div>
  </div>
);

export default Demo;
