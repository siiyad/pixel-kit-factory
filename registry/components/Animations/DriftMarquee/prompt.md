# DriftMarquee - A-to-Z Vibe Coder Blueprint

## 1. Complete File Tree
```text
├── DriftMarquee.tsx (or .jsx)
├── DriftMarquee.css (for CSS module / plain CSS versions)
└── meta.json
```

## 2. Exact npm Dependencies
- `motion` (^12.0.0 or compatible motion/react)
- `react` (^19.0.0)

## 3. Design Tokens & macOS Liquid Glass System
- **Palette**: Midnight Cobalt (`bg: #060913`, `surface: rgba(13, 19, 36, 0.72)`, `rim: 1px solid rgba(255, 255, 255, 0.14)`, `ink: #F2F5FA`, `accent: #3B82F6`)
- **Squircle Radius**: `24px` (`rounded-[24px]`)
- **Optical Specular Rim**: `border border-white/10 shadow-[inset_0_1px_0_rgba(255,255,255,0.15)]`
- **Backdrop Blur**: `backdrop-blur-xl`

## 4. Physics & Accessibility
- **Motion**: Linear infinite keyframe translation driven by `motion/react` with dynamic speed scaling.
- **Reduced Motion**: Automatically honors `useReducedMotion()`, halting continuous keyframe loops.
- **Pause on Hover**: Smooth interaction state toggles without jank.

## 5. Responsive Behavior
- Adapts fluidly from mobile viewport widths (390px) to ultra-wide screens (1440px+). Supports horizontal and vertical flex orientations.

## 6. Reference Usage
```tsx
<DriftMarquee speed={1.2} pauseOnHover={true}>
  <span>Pixel-Kit Factory</span>
  <span>macOS Liquid Glass</span>
  <span>GPU Accelerated</span>
</DriftMarquee>
```
