/**
 * @license MIT
 * Original inspiration: magicui/marquee (MIT License)
 * Upgraded by Pixel-Kit Factory for DriftMarquee Studio
 */

import React, { useState } from 'react';
import { motion, useReducedMotion } from 'motion/react';
import './DriftMarquee.css';

export interface DriftMarqueeProps {
  className?: string;
  reverse?: boolean;
  pauseOnHover?: boolean;
  children: React.ReactNode;
  vertical?: boolean;
  repeat?: number;
  speed?: number;
}

export function DriftMarquee({
  className = '',
  reverse = false,
  pauseOnHover = true,
  children,
  vertical = false,
  repeat = 4,
  speed = 1,
}: DriftMarqueeProps) {
  const repeatCount = Math.max(1, Math.floor(repeat));
  const [isPaused, setIsPaused] = useState(false);
  const shouldReduceMotion = useReducedMotion();

  const duration = Math.max(5, 40 / Math.max(0.1, speed));

  const handleMouseEnter = () => {
    if (pauseOnHover) setIsPaused(true);
  };

  const handleMouseLeave = () => {
    if (pauseOnHover) setIsPaused(false);
  };

  const containerClassName = [
    'drift-marquee-container',
    vertical ? 'drift-marquee-vertical' : 'drift-marquee-horizontal',
    className,
  ].filter(Boolean);

  return (
    <div
      role="region"
      aria-label="Scrolling content container"
      onMouseEnter={handleMouseEnter}
      onMouseLeave={handleMouseLeave}
      className={containerClassName.join(' ')}
    >
      <div className="drift-marquee-glow" />
      {Array.from({ length: repeatCount }, (_, i) => (
        <motion.div
          key={i}
          aria-hidden={i > 0 ? 'true' : undefined}
          initial={shouldReduceMotion ? false : { x: vertical ? 0 : reverse ? '-100%' : '0%', y: vertical ? (reverse ? '-100%' : '0%') : 0 }}
          animate={
            shouldReduceMotion || isPaused
              ? undefined
              : vertical
              ? {
                  y: reverse ? ['0%', '-100%'] : ['-100%', '0%'],
                }
              : {
                  x: reverse ? ['0%', '-100%'] : ['-100%', '0%'],
                }
          }
          transition={
            shouldReduceMotion || isPaused
              ? undefined
              : {
                  repeat: Infinity,
                  ease: 'linear',
                  duration: duration,
                }
          }
          className={`drift-marquee-track ${vertical ? 'drift-marquee-track-vertical' : 'drift-marquee-track-horizontal'}`}
        >
          {children}
        </motion.div>
      ))}
    </div>
  );
}

export default DriftMarquee;
