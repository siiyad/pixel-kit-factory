import React from 'react';
import { ArrowRight } from 'lucide-react';
import { AuroraCaustics } from '@registry/components/Backgrounds/AuroraCaustics/TS-TW/AuroraCaustics';

export function Footer() {
  return (
    <footer className="relative w-full bg-[#060913] text-[#F2F5FA] overflow-x-clip border-t border-white/[0.08] pt-20 pb-12">
      <div className="absolute inset-0 pointer-events-none opacity-40">
        <AuroraCaustics />
      </div>
      
      <div className="max-w-7xl mx-auto px-6 sm:px-8 relative z-10">
        <div className="grid grid-cols-1 md:grid-cols-12 gap-12 lg:gap-16 pb-16 border-b border-white/[0.08]">
          
          <div className="md:col-span-5 space-y-6">
            <div className="flex items-center gap-3">
              <div className="w-8 h-8 rounded-[10px] bg-[#3B82F6]/20 border border-[#3B82F6]/40 flex items-center justify-center">
                <svg className="w-4 h-4 text-[#3B82F6]" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                  <path d="M12 2v20M17 5H9.5a3.5 3.5 0 0 0 0 7h5a3.5 3.5 0 0 1 0 7H6" />
                </svg>
              </div>
              <span className="font-mono tracking-wider text-sm font-semibold uppercase">Halcyon Acoustics</span>
            </div>
            <p className="text-sm text-white/60 max-w-sm leading-relaxed">
              Precision spatial audio synthesis for acoustic architects. Designed, engineered, and calibrated in Midnight Cobalt specs.
            </p>
            <div className="flex items-center gap-4 text-xs font-mono text-white/40">
              <span className="flex items-center gap-1.5">
                <span className="w-2 h-2 rounded-full bg-[#3B82F6] animate-pulse" />
                SYSTEM v4.2 ONLINE
              </span>
              <span>•</span>
              <span>LATENCY &lt; 0.4MS</span>
            </div>
          </div>

          <div className="md:col-span-2 space-y-4">
            <h4 className="font-mono text-xs uppercase tracking-widest text-[#3B82F6]">Hardware</h4>
            <ul className="space-y-2.5 text-sm text-white/70 font-mono">
              <li><a href="#core" className="hover:text-white transition-opacity duration-150">Core Synth</a></li>
              <li><a href="#modules" className="hover:text-white transition-opacity duration-150">Spatial Racks</a></li>
              <li><a href="#firmware" className="hover:text-white transition-opacity duration-150">Firmware 2.4</a></li>
              <li><a href="#calibration" className="hover:text-white transition-opacity duration-150">Optical Probes</a></li>
            </ul>
          </div>

          <div className="md:col-span-2 space-y-4">
            <h4 className="font-mono text-xs uppercase tracking-widest text-[#3B82F6]">Documentation</h4>
            <ul className="space-y-2.5 text-sm text-white/70 font-mono">
              <li><a href="#api" className="hover:text-white transition-opacity duration-150">API Specs</a></li>
              <li><a href="#schematics" className="hover:text-white transition-opacity duration-150">CAD Blueprints</a></li>
              <li><a href="#standards" className="hover:text-white transition-opacity duration-150">AES-67 Audio</a></li>
              <li><a href="#compliance" className="hover:text-white transition-opacity duration-150">ISO Compliance</a></li>
            </ul>
          </div>

          <div className="md:col-span-3 space-y-4">
            <h4 className="font-mono text-xs uppercase tracking-widest text-[#3B82F6]">Telemetry Dispatch</h4>
            <p className="text-xs text-white/60 leading-relaxed">
              Receive direct kernel patches and architectural telemetry updates.
            </p>
            <form onSubmit={(e) => e.preventDefault()} className="flex gap-2">
              <input 
                type="email" 
                placeholder="architect@studio.internal" 
                aria-label="Email address for dispatch"
                className="bg-white/[0.04] border border-white/[0.12] rounded-[14px] px-4 py-2.5 text-xs text-white placeholder-white/30 focus:outline-none focus:border-[#3B82F6] transition-opacity duration-150 w-full"
              />
              <button 
                type="submit"
                aria-label="Subscribe to telemetry"
                className="bg-[#3B82F6] hover:bg-[#3B82F6]/90 text-white rounded-[14px] px-4 py-2.5 flex items-center justify-center transition-opacity duration-150 shrink-0"
              >
                <ArrowRight className="w-4 h-4" />
              </button>
            </form>
          </div>

        </div>

        <div className="pt-8 flex flex-col sm:flex-row items-center justify-between gap-4 text-xs font-mono text-white/40">
          <p>© {new Date().getFullYear()} Halcyon Acoustics. All spatial rights reserved.</p>
          <div className="flex items-center gap-6">
            <a href="#privacy" className="hover:text-white transition-opacity duration-150">Privacy Policy</a>
            <a href="#terms" className="hover:text-white transition-opacity duration-150">Terms of Service</a>
            <a href="#security" className="hover:text-white transition-opacity duration-150">Security Log</a>
          </div>
        </div>
      </div>
    </footer>
  );
}

export default Footer;
