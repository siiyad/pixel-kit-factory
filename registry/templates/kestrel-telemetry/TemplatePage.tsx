import { Navbar } from './sections/Navbar';
import { Hero } from './sections/Hero';
import { LogoStrip } from './sections/LogoStrip';
import { BentoFeatures } from './sections/BentoFeatures';
import { InteractiveShowcase } from './sections/InteractiveShowcase';
import { Pricing } from './sections/Pricing';
import { Footer } from './sections/Footer';

export function TemplatePage() {
  return (
    <div
      className="min-h-screen w-full bg-[#060010] text-[#f4f2f8]"
      style={{ overflowX: 'clip', fontFamily: '"Instrument Sans", system-ui, sans-serif' }}
    >
      <Navbar />
      <main>
        <Hero />
        <LogoStrip />
        <BentoFeatures />
        <InteractiveShowcase />
        <Pricing />
      </main>
      <Footer />
    </div>
  );
}

export default TemplatePage;
