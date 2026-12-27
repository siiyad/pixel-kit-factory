"use client";

/**
 * @license MIT
 * Original inspiration from magicui.design
 * Upgraded by RimBeam Architecture for Pixel-Kit Factory
 */

import { motion, type MotionStyle, type Transition } from "motion/react";

export interface RimBeamProps {
  size?: number;
  duration?: number;
  delay?: number;
  colorFrom?: string;
  colorTo?: string;
  transition?: Transition;
  className?: string;
  style?: React.CSSProperties;
  reverse?: boolean;
  initialOffset?: number;
  borderWidth?: number;
}

export function RimBeam({
  className,
  size = 60,
  delay = 0,
  duration = 6,
  colorFrom = "#3B82F6",
  colorTo = "#60A5FA",
  transition,
  style,
  reverse = false,
  initialOffset = 0,
  borderWidth = 1.5,
}: RimBeamProps) {
  return (
    <div
      className="pointer-events-none absolute inset-0 rounded-[inherit] border-transparent overflow-hidden"
      style={
        {
          borderWidth: `${borderWidth}px`,
        } as React.CSSProperties
      }
    >
      <motion.div
        key={`${duration}-${size}-${reverse}-${borderWidth}`}
        className={`absolute aspect-square motion-reduce:hidden bg-gradient-to-l from-(--color-from) via-(--color-to) to-transparent ${className || ""}`}
        style={
          {
            width: size,
            offsetPath: `rect(0 auto auto 0 round 24px)`,
            filter: "blur(1px)",
            "--color-from": colorFrom,
            "--color-to": colorTo,
            ...style,
          } as MotionStyle
        }
        initial={{ offsetDistance: `${initialOffset}%` }}
        animate={{
          offsetDistance: reverse
            ? [`${100 - initialOffset}%`, `${-initialOffset}%`]
            : [`${initialOffset}%`, `${100 + initialOffset}%`],
        }}
        transition={{
          repeat: Infinity,
          ease: "linear",
          duration,
          delay: -delay,
          ...transition,
        }}
      />
    </div>
  );
}

export default RimBeam;
