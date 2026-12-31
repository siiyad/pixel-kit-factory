/**
 * @license MIT
 * Original inspiration: magicui/marquee (MIT License)
 * Upgraded by Pixel-Kit Factory for DriftMarquee Studio
 */

import React, { useState } from 'react';
import { motion, useReducedMotion } from 'motion/react';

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
  className,
  reverse = false,
  pauseOnHover = false,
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

  return (
    <div
      role="region"
      aria-label="Scrolling content container"
      onMouseEnter={handleMouseEnter}
      onMouseLeave={handleMouseLeave}
      className={`group relative flex overflow-hidden p-6 rounded-[24px] bg-[#060913]/80 backdrop-blur-xl border border-white/10 shadow-[inset_0_1px_0_rgba(255,255,255,0.15)] ${vertical ? 'flex-col h-[400px]' : 'flex-row w-full'} ${className || ''}`}
    >
      <div
        className={`absolute inset-0 pointer-events-none rounded-[24px] border border-[#3B82F6]/20 opacity-0 group-hover:opacity-100 shadow-[0_0_20px_rgba(59,130,246,0.15)]`}
      />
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
          className={`flex shrink-0 justify-around gap-6 ${vertical ? 'flex-col' : 'flex-row'} items-center min-w-full pl-6`}
        >
          {children}
        </motion.div>
      ))}
    </div>
  );
}

export default DriftMarquee;
