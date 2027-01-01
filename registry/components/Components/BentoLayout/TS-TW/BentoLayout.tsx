/**
 * @license MIT
 * Original inspiration: magicui/apps/www/registry/magicui/bento-grid.tsx
 * Upgraded by BentoLayout Architecture Team.
 */

import React, { type ReactNode, type ElementType } from 'react';
import { motion, type HTMLMotionProps } from 'motion/react';
import { ArrowRight } from 'lucide-react';

export interface BentoGridProps extends React.HTMLAttributes<HTMLDivElement> {
  children: ReactNode;
  className?: string;
  columns?: number;
  rowHeight?: string;
}

export interface BentoCardProps extends Omit<HTMLMotionProps<'div'>, 'children'> {
  name: string;
  className?: string;
  background: ReactNode;
  Icon: ElementType;
  description: string;
  href: string;
  cta: string;
  glassIntensity?: 'low' | 'medium' | 'high';
}

const BentoGrid = ({ children, className = '', columns = 3, rowHeight = '22rem', ...props }: BentoGridProps) => {
  const gridColsClass = 
    columns === 1 ? 'grid-cols-1' :
    columns === 2 ? 'grid-cols-1 md:grid-cols-2' :
    columns === 4 ? 'grid-cols-1 md:grid-cols-2 lg:grid-cols-4' :
    'grid-cols-1 md:grid-cols-3';

  return (
    <div
      className={`grid w-full auto-rows-[${rowHeight}] gap-6 ${gridColsClass} ${className}`}
      {...props}
    >
      {children}
    </div>
  );
};

const BentoCard = ({
  name,
  className = '',
  background,
  Icon,
  description,
  href,
  cta,
  glassIntensity = 'medium',
  ...props
}: BentoCardProps) => {
  const blurMap = {
    low: 'backdrop-blur-md',
    medium: 'backdrop-blur-xl',
    high: 'backdrop-blur-2xl',
  };

  return (
    <motion.div
      initial={{ opacity: 0, y: 24, scale: 0.96 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      transition={{ type: 'spring', stiffness: 320, damping: 28 }}
      whileHover={{ scale: 1.02, y: -6 }}
      className={`group relative col-span-1 flex flex-col justify-between overflow-hidden rounded-[24px] bg-[#0D1324]/72 ${blurMap[glassIntensity]} border border-white/14 hover:border-[#3B82F6]/50 shadow-[0_12px_40px_rgba(0,0,0,0.48),inset_0_1px_0_rgba(255,255,255,0.24)] hover:shadow-[0_20px_50px_rgba(59,130,246,0.25),inset_0_1px_0_rgba(255,255,255,0.4)] transform-gpu transition-shadow duration-300 ${className}`}
      {...props}
    >
      <div className="absolute inset-0 z-0 overflow-hidden opacity-70 transition-opacity duration-300 group-hover:opacity-100">
        {background}
      </div>
      
      <div className="relative z-10 flex flex-col justify-between h-full p-6">
        <div className="flex flex-col gap-2 transform-gpu transition-transform duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] group-hover:-translate-y-1 motion-reduce:transform-none">
          <div className="w-10 h-10 rounded-xl bg-white/10 border border-white/20 flex items-center justify-center text-[#3B82F6] backdrop-blur-md shadow-[inset_0_1px_0_rgba(255,255,255,0.3)]">
            <Icon aria-hidden="true" className="h-5 w-5" />
          </div>
          <h3 className="text-xl font-semibold text-[#F2F5FA] tracking-tight">
            {name}
          </h3>
          <p className="text-sm text-[#F2F5FA]/70 max-w-sm leading-relaxed">
            {description}
          </p>
        </div>

        <div className="pt-4 flex items-center">
          <a
            href={href}
            className="inline-flex items-center gap-2 text-sm font-medium text-[#3B82F6] hover:text-[#60A5FA] transition-colors duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#3B82F6] rounded-md px-1 py-0.5"
          >
            <span>{cta}</span>
            <ArrowRight aria-hidden="true" className="h-4 w-4 rtl:rotate-180 transform-gpu transition-transform duration-200 group-hover:translate-x-1.5" />
          </a>
        </div>
      </div>

      <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-[#060913]/70 via-transparent to-transparent opacity-60" />
    </motion.div>
  );
};

export { BentoCard, BentoGrid };
export default BentoGrid;
