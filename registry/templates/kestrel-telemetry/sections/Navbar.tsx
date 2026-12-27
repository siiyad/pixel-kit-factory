import { useState } from 'react';
import { Menu, X } from 'lucide-react';

const NAV_LINKS = [
  { href: '#architecture', label: 'Architecture' },
  { href: '#workbench', label: 'Workbench' },
  { href: '#pricing', label: 'Pricing' },
  { href: '#specs', label: 'Docs' },
];

export function Navbar() {
  const [open, setOpen] = useState(false);

  return (
    <header className="sticky top-0 z-40 border-b border-[#f4f2f8]/10 bg-[#060010]/85 backdrop-blur-md">
      <div className="mx-auto flex w-full max-w-[1240px] items-center justify-between px-5 py-4 sm:px-8">
        <a
          href="#top"
          className="flex items-center gap-2.5 text-[#f4f2f8] focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#38f2c8]"
        >
          <svg width="24" height="24" viewBox="0 0 24 24" fill="none" aria-hidden="true">
            <rect x="2" y="2" width="20" height="20" rx="5" stroke="#38f2c8" strokeWidth="1.6" />
            <path d="M7 15.5L11.2 8.5L14 13L17 9" stroke="#f4f2f8" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
          <span className="text-base font-bold tracking-tight" style={{ fontFamily: '"Syne", system-ui, sans-serif' }}>
            Kestrel
          </span>
        </a>

        <nav aria-label="Primary" className="hidden items-center gap-7 md:flex">
          {NAV_LINKS.map((link) => (
            <a
              key={link.href}
              href={link.href}
              className="text-sm text-[#c4bdd6] transition-opacity hover:opacity-100 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#38f2c8]"
            >
              {link.label}
            </a>
          ))}
        </nav>

        <div className="hidden md:flex md:items-center md:gap-3">
          <a
            href="#pricing"
            className="inline-flex items-center rounded-md bg-[#38f2c8] px-4 py-2 text-sm font-semibold text-[#041512] transition-opacity hover:opacity-90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#38f2c8]"
          >
            Start build
          </a>
        </div>

        <button
          type="button"
          className="inline-flex items-center justify-center rounded-md border border-[#f4f2f8]/20 p-2 text-[#f4f2f8] md:hidden focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#38f2c8]"
          aria-expanded={open}
          aria-label={open ? 'Close navigation menu' : 'Open navigation menu'}
          onClick={() => setOpen((prev) => !prev)}
        >
          {open ? <X size={18} aria-hidden="true" /> : <Menu size={18} aria-hidden="true" />}
        </button>
      </div>

      {open && (
        <div className="border-t border-[#f4f2f8]/10 bg-[#0d0a16] px-5 py-4 md:hidden">
          <nav aria-label="Mobile" className="flex flex-col gap-3">
            {NAV_LINKS.map((link) => (
              <a
                key={link.href}
                href={link.href}
                className="py-1.5 text-sm text-[#e4e0ef]"
                onClick={() => setOpen(false)}
              >
                {link.label}
              </a>
            ))}
            <a
              href="#pricing"
              className="mt-2 inline-flex justify-center rounded-md bg-[#38f2c8] px-4 py-2.5 text-sm font-semibold text-[#041512]"
              onClick={() => setOpen(false)}
            >
              Start build
            </a>
          </nav>
        </div>
      )}
    </header>
  );
}

export default Navbar;
