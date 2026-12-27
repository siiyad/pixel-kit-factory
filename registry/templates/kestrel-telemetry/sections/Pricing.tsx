import { useState } from 'react';
import { Check } from 'lucide-react';

const TIERS = [
  {
    name: 'Starter',
    monthly: 0,
    annual: 0,
    summary: 'Open-source sandbox for local shader checks.',
    features: ['Single-repo CLI', 'All 4 component variants', 'Playwright local runner'],
    cta: 'Use free',
    featured: false,
  },
  {
    name: 'Studio',
    monthly: 29,
    annual: 24,
    summary: 'Scheduled verification pipelines for product teams.',
    features: ['Draft PR metadata bridge', 'Vision critique gating', 'Template starter archives'],
    cta: 'Choose Studio',
    featured: true,
  },
  {
    name: 'Enterprise',
    monthly: 99,
    annual: 79,
    summary: 'Private registry sync and custom license policies.',
    features: ['Dedicated runner policy', 'Cross-repo duplicate guard', 'Custom rubric controls'],
    cta: 'Contact team',
    featured: false,
  },
];

export function Pricing() {
  const [annual, setAnnual] = useState(true);

  return (
    <section id="pricing" className="border-b border-[#f4f2f8]/10 bg-[#060010]">
      <div className="mx-auto w-full max-w-[1240px] px-5 py-20 sm:px-8">
        <div className="flex flex-col gap-5 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <h2
              className="text-3xl font-bold tracking-tight text-[#f4f2f8] sm:text-4xl"
              style={{ fontFamily: '"Syne", system-ui, sans-serif' }}
            >
              Predictable tiers for every team.
            </h2>
            <p className="mt-2 text-sm text-[#a7a2b5]">Illustrative template pricing structure for starter reuse.</p>
          </div>

          <button
            type="button"
            role="switch"
            aria-checked={annual}
            onClick={() => setAnnual((prev) => !prev)}
            className="inline-flex w-fit items-center gap-3 rounded-md border border-[#f4f2f8]/20 bg-[#0d0a16] px-4 py-2 text-sm text-[#f4f2f8] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#38f2c8]"
          >
            <span>{annual ? 'Annual billing' : 'Monthly billing'}</span>
            <span
              className="inline-block h-2.5 w-2.5 rounded-full"
              style={{ backgroundColor: annual ? '#38f2c8' : '#6e687f' }}
              aria-hidden="true"
            />
          </button>
        </div>

        <div className="mt-12 grid gap-5 md:grid-cols-3">
          {TIERS.map((tier) => {
            const price = annual ? tier.annual : tier.monthly;
            return (
              <article
                key={tier.name}
                className="flex min-w-0 flex-col justify-between rounded-xl border p-6"
                style={{
                  borderColor: tier.featured ? '#38f2c8' : 'rgba(244,242,248,0.14)',
                  backgroundColor: tier.featured ? '#0d0a16' : '#090612',
                }}
              >
                <div>
                  <h3 className="text-xl font-semibold text-[#f4f2f8]" style={{ fontFamily: '"Syne", system-ui, sans-serif' }}>
                    {tier.name}
                  </h3>
                  <p className="mt-2 text-sm text-[#a7a2b5]">{tier.summary}</p>
                  <div className="mt-6 flex items-baseline gap-1">
                    <span className="text-4xl font-bold text-[#f4f2f8]">${price}</span>
                    <span className="text-sm text-[#8f88a3]">/month</span>
                  </div>
                  <ul className="mt-6 flex flex-col gap-3 text-sm text-[#d3cde2]">
                    {tier.features.map((feat) => (
                      <li key={feat} className="flex items-start gap-2.5">
                        <Check size={16} className="mt-0.5 shrink-0 text-[#38f2c8]" aria-hidden="true" />
                        <span>{feat}</span>
                      </li>
                    ))}
                  </ul>
                </div>

                <a
                  href="#top"
                  className="mt-8 inline-flex w-full items-center justify-center rounded-md px-4 py-2.5 text-sm font-semibold transition-opacity hover:opacity-90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#38f2c8]"
                  style={{
                    backgroundColor: tier.featured ? '#38f2c8' : '#14111f',
                    color: tier.featured ? '#041512' : '#f4f2f8',
                    border: tier.featured ? '1px solid #38f2c8' : '1px solid rgba(244,242,248,0.2)',
                  }}
                >
                  {tier.cta}
                </a>
              </article>
            );
          })}
        </div>
      </div>
    </section>
  );
}

export default Pricing;
