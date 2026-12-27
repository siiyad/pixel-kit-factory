# CobaltLens GlassButton Blueprint

## 1. Complete File Tree
```text
├── package.json
├── tsconfig.json
└── src/
    └── components/
        └── GlassButton/
            ├── GlassButton.tsx
            ├── GlassButton.jsx
            ├── GlassButton.css
            └── meta.json
```

## 2. Exact npm Dependencies
- `react`: `^19.0.0`
- `react-dom`: `^19.0.0`
- `motion`: `^12.0.0`

## 3. Design Tokens (Midnight Cobalt)
- **Background**: `#060913`
- **Surface**: `rgba(13, 19, 36, 0.72)`
- **Optical Rim**: `1px solid rgba(255, 255, 255, 0.14)`
- **Ink**: `#F2F5FA`
- **Accent**: `#3B82F6`
- **Squircle Radius**: `24px` (`rounded-[24px]`)

## 4. Physics & Motion Standards
- Spring config: `{ stiffness: 320, damping: 28, mass: 0.5 }`
- GPU acceleration via `transform-gpu` and `translate3d(0,0,0)`. Respects `prefers-reduced-motion`. Never uses `transition: all`.

## 5. Responsive Behavior
- Fluid sizing from `390px` mobile viewports to `1440px+` desktop displays via relative padding and flexible inline layouts.

## 6. Full Reference Implementation
See `GlassButton.tsx` and `GlassButton.css` in the package payloads.
