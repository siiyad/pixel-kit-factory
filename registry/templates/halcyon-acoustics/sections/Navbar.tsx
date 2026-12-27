"use client";

import React, { useState, useEffect } from 'react';
import { motion, HTMLMotionProps, AnimatePresence } from 'motion/react';
import { Menu, X, ArrowUpRight } from 'lucide-react';
import { AuroraCaustics } from '@registry/components/Backgrounds/AuroraCaustics/TS-TW/AuroraCaustics';

export interface NavbarProps extends HTMLMotionProps<'header'> {
  brandName?: string;
  onCtaClick?: () => void;
}

const navLinks = [
  { label: 'Synthesizers', href: '#synthesizers' },
  { label: 'Acoustics', href: '#acoustics' },
  { label: 'Architecture', href: '#architecture' },
  { label: 'Telemetry', href: '#telemetry' },
];

export function Navbar({ brandName: _brandName = 'Halcyon Acoustics', onCtaClick, ...props }: NavbarProps) {
  const [isScrolled, setIsScrolled] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  useEffect(() => {
    const handleScroll = () => {
      setIsScrolled(window.scrollY > 20);
    };
    window.addEventListener('scroll', handleScroll, { passive: true });
    return () => window.removeEventListener('scroll', handleScroll);
  }, []);

  return (
    <motion.header
      role="banner"
      initial={{ y: -20, opacity: 0 }}
      animate={{ y: 0, opacity: 1 }}
      transition={{ duration: 0.6, ease: [0.16, 1, 0.3, 1] }}
      className={`fixed top-0 left-0 right-0 z-50 transition-transform duration-300 w-full overflow-x-clip px-4 sm:px-6 lg:px-12 py-4 ${
        isScrolled ? 'backdrop-blur-xl bg-[#060913]/80 border-b border-white/10 shadow-2xl' : 'bg-transparent'
      }`}
      {...props}
    >
      <div className="max-w-7xl mx-auto flex items-center justify-between">
        {/* Brand Logo & Wordmark */}
        <a
          href="#top"
          className="group flex items-center gap-3 text-[#F2F5FA] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#3B82F6] rounded-xl p-1"
          aria-label="Halcyon Acoustics Home"
        >
          <div className="relative w-9 h-9 rounded-xl bg-[#060913] border border-white/14 flex items-center justify-center overflow-hidden shadow-inner group-hover:border-[#3B82F6] group-hover:scale-105 duration-300">
            <div className="absolute inset-0 opacity-20">
              <AuroraCaustics />
            </div>
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" className="text-[#3B82F6] relative z-10">
              <circle cx="12" cy="12" r="9" stroke="currentColor" strokeWidth="2" strokeDasharray="4 2" />
              <circle cx="12" cy="12" r="4" fill="currentColor" />
            </svg>
          </div>
          <div className="flex flex-col">
            <span className="font-semibold text-sm tracking-tight text-[#F2F5FA] group-hover:text-[#3B82F6] duration-200">
              Halcyon
            </span>
            <span className="text-[10px] tracking-widest text-[#F2F5FA]/60 uppercase font-mono">
              Acoustics
            </span>
          </div>
        </a>

        {/* Desktop Navigation Links */}
        <nav className="hidden md:flex items-center gap-1 bg-[#060913]/60 border border-white/10 rounded-full px-4 py-1.5 backdrop-blur-md shadow-lg">
          {navLinks.map((link) => (
            <a
              key={link.label}
              href={link.href}
              className="px-4 py-1.5 text-xs font-medium text-[#F2F5FA]/80 hover:text-[#F2F5FA] hover:bg-white/5 rounded-full duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#3B82F6]"
            >
              {link.label}
            </a>
          ))}
        </nav>

        {/* Action Button & Mobile Menu Toggle */}
        <div className="flex items-center gap-3">
          <motion.button
            whileHover={{ scale: 1.02 }}
            whileTap={{ scale: 0.98 }}
            onClick={onCtaClick}
            className="hidden sm:inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-medium text-[#F2F5FA] bg-[#3B82F6]/20 border border-[#3B82F6]/40 hover:bg-[#3B82F6]/30 hover:border-[#3B82F6] shadow-lg duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#3B82F6]"
          >
            <span>Request Spec</span>
            <ArrowUpRight className="w-3.5 h-3.5 text-[#3B82F6]" aria-hidden="true" />
          </motion.button>

          <button
            type="button"
            onClick={() => setMobileMenuOpen(!mobileMenuOpen)}
            className="md:hidden relative w-10 h-10 rounded-xl bg-[#060913] border border-white/14 flex items-center justify-center text-[#F2F5FA] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#3B82F6]"
            aria-expanded={mobileMenuOpen}
            aria-label="Toggle navigation menu"
          >
            {mobileMenuOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
          </button>
        </div>
      </div>

      {/* Mobile Drawer */}
      <AnimatePresence>
        {mobileMenuOpen && (
          <motion.div
            initial={{ opacity: 0, height: 0 }}
            animate={{ opacity: 1, height: 'auto' }}
            exit={{ opacity: 0, height: 0 }}
            transition={{ duration: 0.3, ease: [0.16, 1, 0.3, 1] }}
            className="md:hidden absolute top-full left-0 right-0 bg-[#060913]/95 backdrop-blur-2xl border-b border-white/10 px-6 py-6 shadow-2xl overflow-hidden"
          >
            <div className="flex flex-col gap-3">
              {navLinks.map((link) => (
                <a
                  key={link.label}
                  href={link.href}
                  onClick={() => setMobileMenuOpen(false)}
                  className="flex items-center justify-between px-4 py-3 rounded-xl text-sm font-medium text-[#F2F5FA] bg-white/5 border border-white/10 hover:bg-[#3B82F6]/20 hover:border-[#3B82F6]/40 duration-200"
                >
                  <span>{link.label}</span>
                  <ArrowUpRight className="w-4 h-4 text-[#3B82F6]" aria-hidden="true" />
                </a>
              ))}
              <button
                onClick={() => {
                  setMobileMenuOpen(false);
                  onCtaClick?.();
                }}
                className="w-full mt-2 flex items-center justify-center gap-2 px-4 py-3 rounded-xl text-xs font-semibold text-[#F2F5FA] bg-[#3B82F6] hover:bg-[#3B82F6]/90 duration-200 shadow-lg shadow-[#3B82F6]/30"
              >
                <span>Request Spec</span>
                <ArrowUpRight className="w-4 h-4 text-white" aria-hidden="true" />
              </button>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </motion.header>
  );
}

export default Navbar;
