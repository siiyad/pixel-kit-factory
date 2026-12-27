import React, { useState } from 'react';
import { motion } from 'motion/react';
import { Check, ArrowRight, Terminal } from 'lucide-react';
import { AuroraCaustics } from '@registry/components/Backgrounds/AuroraCaustics/TS-TW/AuroraCaustics';

interface PricingTier {
  name: string;
  description: string;
  monthlyPrice: string;
  annualPrice: string;
  features: string[];
  highlighted?: boolean;
  ctaText: string;
}

const tiers: PricingTier[] = [
  {
    name: 'Starter Node',
    description: 'Essential spatial audio DSP firmware and basic calibration utilities.',
    monthlyPrice: '$149',
    annualPrice: '$119',
    features: [
      'Up to 8 discrete spatial channels',
      'Standard acoustic profile library',
      'Core VST3 / AU plugin bridge',
      'Standard firmware updates',
    ],
    ctaText: 'Deploy Node',
  },
  {
    name: 'Studio Core',
    description: 'Advanced multi-channel acoustic synthesis for professional mixing environments.',
    monthlyPrice: '$499',
    annualPrice: '$399',
    features: [
      'Up to 64 discrete spatial channels',
      'Custom impulse response capture',
      'Low-latency Ravenna / Dante integration',
      'Direct hardware DSP offloading',
      'Priority architectural support',
    ],
    highlighted: true,
    ctaText: 'Configure Studio',
  },
  {
    name: 'Enterprise Array',
    description: 'Custom cluster infrastructure for large-scale installation venues and laboratories.',
    monthlyPrice: 'Custom',
    annualPrice: 'Custom',
    features: [
      'Unlimited spatial audio channels',
      'Multi-node cluster synchronization',
      'Dedicated hardware co-design',
      'Custom API & protocol bridging',
      '24/7 dedicated systems engineer',
    ],
    ctaText: 'Contact Engineering',
  },
];

export function Pricing() {
  const [isAnnual, setIsAnnual] = useState<boolean>(true);

  return (
    <section className="relative w-full bg-[#060913] text-[#F2F5FA] py-24 px-6 md:px-12 overflow-x-clip">
      {/* Background Atmosphere */}
      <div className="absolute inset-0 pointer-events-none opacity-40">
        <AuroraCaustics />
      </div>

      <div className="relative max-w-7xl mx-auto z-10">
        {/* Section Header */}
        <div className="text-center max-w-3xl mx-auto mb-16">
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-[#3B82F6]/10 border border-[#3B82F6]/20 text-[#3B82F6] text-xs font-mono tracking-wider uppercase mb-4">
            <Terminal className="w-3.5 h-3.5" />
            <span>Licensing & Deployment</span>
          </div>
          <h2 className="text-3xl md:text-5xl font-bold tracking-tight mb-6">
            Precision pricing for acoustic architectures.
          </h2>
          <p className="text-[#F2F5FA]/70 text-base md:text-lg leading-relaxed">
            Scale your spatial audio synthesis pipeline with predictable, transparent tiering designed for modern studios and enterprise acoustic venues.
          </p>

          {/* Billing Toggle */}
          <div className="mt-8 inline-flex items-center p-1 rounded-full bg-[#0B1220] border border-white/10">
            <button
              type="button"
              onClick={() => setIsAnnual(false)}
              className={`px-5 py-2 rounded-full text-xs font-medium tracking-wide cursor-pointer transition-transform duration-200 ${!isAnnual ? 'bg-[#3B82F6] text-white shadow-lg' : 'text-[#F2F5FA]/70 hover:text-white'}`}
              aria-label="Select monthly billing"
            >
              Monthly Billing
            </button>
            <button
              type="button"
              onClick={() => setIsAnnual(true)}
              className={`px-5 py-2 rounded-full text-xs font-medium tracking-wide cursor-pointer transition-transform duration-200 ${isAnnual ? 'bg-[#3B82F6] text-white shadow-lg' : 'text-[#F2F5FA]/70 hover:text-white'}`}
              aria-label="Select annual billing"
            >
              Annual <span className="opacity-75">(Save 20%)</span>
            </button>
          </div>
        </div>

        {/* Pricing Grid */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-8 items-stretch">
          {tiers.map((tier, index) => (
            <motion.div
              key={tier.name}
              initial={{ opacity: 0, y: 20 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true }}
              transition={{ duration: 0.4, delay: index * 0.1 }}
              className={`relative flex flex-col justify-between rounded-[24px] p-8 backdrop-blur-xl ${
                tier.highlighted
                  ? 'bg-[#0B1220]/90 border-2 border-[#3B82F6] shadow-[0_0_40px_rgba(59,130,246,0.15)]'
                  : 'bg-[#0B1220]/60 border border-white/10'
              }`}
            >
              {/* Specular Rim Highlight */}
              <div className="absolute inset-0 rounded-[24px] pointer-events-none border border-white/14" />

              <div>
                <div className="flex items-center justify-between mb-4">
                  <h3 className="text-xl font-bold tracking-tight">{tier.name}</h3>
                  {tier.highlighted && (
                    <span className="px-2.5 py-0.5 rounded-full bg-[#3B82F6]/20 text-[#3B82F6] text-[10px] font-mono uppercase tracking-wider">
                      Recommended
                    </span>
                  )}
                </div>
                <p className="text-sm text-[#F2F5FA]/70 mb-6 leading-relaxed">
                  {tier.description}
                </p>
                <div className="flex items-baseline gap-2 mb-8">
                  <span className="text-4xl md:text-5xl font-bold tracking-tight">
                    {isAnnual ? tier.annualPrice : tier.monthlyPrice}
                  </span>
                  {tier.monthlyPrice !== 'Custom' && (
                    <span className="text-xs text-[#F2F5FA]/50 font-mono">
                      / node {isAnnual ? 'billed annually' : 'billed monthly'}
                    </span>
                  )}
                </div>

                <div className="space-y-3 mb-8">
                  <div className="text-xs font-mono uppercase tracking-wider text-[#F2F5FA]/40 mb-3">
                    Included capabilities:
                  </div>
                  {tier.features.map((feature, fIdx) => (
                    <div key={fIdx} className="flex items-start gap-3 text-sm text-[#F2F5FA]/90">
                      <div className="mt-1 w-4 h-4 rounded-full bg-[#3B82F6]/20 flex items-center justify-center shrink-0">
                        <Check className="w-3 h-3 text-[#3B82F6]" />
                      </div>
                      <span>{feature}</span>
                    </div>
                  ))}
                </div>
              </div>

              <motion.button
                type="button"
                whileHover={{ scale: 1.02 }}
                whileTap={{ scale: 0.98 }}
                className={`w-full py-3.5 px-6 rounded-xl font-medium text-sm inline-flex items-center justify-center gap-2 cursor-pointer transition-transform duration-200 ${
                  tier.highlighted
                    ? 'bg-[#3B82F6] text-white hover:bg-[#3B82F6]/90 shadow-[0_4px_20px_rgba(59,130,246,0.4)]'
                    : 'bg-white/10 text-white hover:bg-white/20'
                }`}
                aria-label={`Select ${tier.name} plan`}
              >
                <span>{tier.ctaText}</span>
                <ArrowRight className="w-4 h-4" />
              </motion.button>
            </motion.div>
          ))}
        </div>

        {/* Bottom Hardware Assurance Note */}
        <div className="mt-16 text-center text-xs font-mono text-[#F2F5FA]/50 flex items-center justify-center gap-6">
          <span>• 14-day hardware & software evaluation</span>
          <span>• Zero dependency lock-in</span>
          <span>• Direct engineering SLA support</span>
        </div>
      </div>
    </section>
  );
}

export default Pricing;
