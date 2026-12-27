# RimBeam A-to-Z Vibe Coder Blueprint

## 1. File Tree
```text
src/
├── components/
│   ├── RimBeam.tsx
│   ├── RimBeam.jsx
│   ├── RimBeam.module.css
│   └── index.ts
└── styles/
    └── RimBeam.css
```

## 2. Exact npm Dependencies
```json
{
  "dependencies": {
    "motion": "^12.0.0"
  }
}
```

## 3. Design Tokens & Optics
- **Theme Palette**: Midnight Cobalt (`bg: #060913`, surface: `rgba(13, 19, 36, 0.72)`, optical rim: `1px solid rgba(255, 255, 255, 0.14)`, ink: `#F2F5FA`, accent: `#3B82F6`) or Glacier Mist (`bg: #F2F5F8`, surface: `rgba(255, 255, 255, 0.78)`, optical rim: `1px solid rgba(11, 18, 32, 0.10)`, ink: `#0B1220`, accent: `#0D9488`).
- **Squircle Radius**: `rounded-[24px]` (20px-28px optical band).
- **Specular Rim**: `1px` optical inset rim with `shadow-[inset_0_1px_0_rgba(255,255,255,0.22)]`.

## 4. Physics & Reduced Motion
- GPU-composited `offsetPath` and `offsetDistance` animation via `motion/react`.
- Linear infinite looping beam with configurable duration and initial offset.
- Full compliance with `prefers-reduced-motion: reduce` (hides beam element entirely).

## 5. Responsive Behavior
- Fluid scaling across viewports from 390px mobile up to 1440px+ ultra-wides.
- Container uses absolute positioning with `rounded-[inherit]` to perfectly match parent squircle geometry.

## 6. Reference Code Block
```tsx
"use client";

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
      style={{ borderWidth: `${borderWidth}px` } as React.CSSProperties}
    >
      <motion.div
        className={`absolute aspect-square motion-reduce:hidden bg-gradient-to-l from-(--color-from) via-(--color-to) to-transparent ${className || ""}`}
        style={{
          width: size,
          offsetPath: "rect(0 auto auto 0 round 24px)",
          filter: "blur(1px)",
          "--color-from": colorFrom,
          "--color-to": colorTo,
          ...style,
        } as MotionStyle}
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
```
