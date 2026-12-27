"use client";

/**
 * @license MIT
 * Original inspiration from magicui.design
 * Upgraded by RimBeam Architecture for Pixel-Kit Factory
 */

import React from "react";
import { motion } from "motion/react";
import "./RimBeam.css";

export function RimBeam({
  className = "",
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
}) {
  return (
    <div
      className="rim-beam-container"
      style={{
        borderWidth: `${borderWidth}px`,
      }}
    >
      <motion.div
        key={`${duration}-${size}-${reverse}-${borderWidth}`}
        className={`rim-beam-element ${className}`}
        style={{
          width: size,
          offsetPath: "rect(0 auto auto 0 round 24px)",
          filter: "blur(1px)",
          "--rim-color-from": colorFrom,
          "--rim-color-to": colorTo,
          ...style,
        }}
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
