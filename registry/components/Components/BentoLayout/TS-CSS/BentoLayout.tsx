/**
 * @license MIT
 * Upgraded by BentoLayout Architecture Team.
 */

import React, { type ReactNode, type ElementType } from 'react';
import { motion, type HTMLMotionProps } from 'motion/react';
import { ArrowRight } from 'lucide-react';
import './BentoLayout.css';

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
    columns === 1 ? 'bento-cols-1' :
    columns === 2 ? 'bento-cols-2' :
    columns === 4 ? 'bento-cols-4' :
    'bento-cols-3';

  return (
    <div
      className={`bento-grid ${gridColsClass} ${className}`}
      style={{ '--row-height': rowHeight } as React.CSSProperties}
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
  return (
    <motion.div
      initial={{ opacity: 0, y: 24, scale: 0.96 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      transition={{ type: 'spring', stiffness: 320, damping: 28 }}
      whileHover={{ scale: 1.02, y: -6 }}
      className={`bento-card bento-blur-${glassIntensity} ${className}`}
      {...props}
    >
      <div className="bento-bg">
        {background}
      </div>
      
      <div className="bento-content">
        <div className="bento-header">
          <div className="bento-icon">
            <Icon aria-hidden="true" className="bento-icon-svg" />
          </div>
          <h3 className="bento-title">{name}</h3>
          <p className="bento-desc">{description}</p>
        </div>

        <div className="bento-footer">
          <a href={href} className="bento-cta">
            <span>{cta}</span>
            <ArrowRight aria-hidden="true" className="bento-arrow" />
          </a>
        </div>
      </div>

      <div className="bento-overlay" />
    </motion.div>
  );
};

export { BentoCard, BentoGrid };
export default BentoGrid;
