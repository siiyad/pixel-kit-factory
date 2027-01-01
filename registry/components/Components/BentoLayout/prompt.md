# BentoLayout: macOS Liquid Glass Architecture Blueprint

## 1. File Tree
```text
src/
├── components/
│   ├── BentoLayout/
│   │   ├── BentoLayout.tsx
│   │   ├── BentoLayout.css
│   │   ├── index.ts
│   │   └── meta.json
```

## 2. Exact npm Dependencies
```json
{
  "dependencies": {
    "motion": "^12.0.0",
    "lucide-react": "^1.16.0"
  }
}
```

## 3. Design Tokens & macOS Liquid Glass Optics
- **Theme:** Midnight Cobalt
- **Background:** `#060913`
- **Surface:** `rgba(13, 19, 36, 0.72)`
- **Optical Rim:** `1px solid rgba(255, 255, 255, 0.14)`
- **Ink / Typography:** `#F2F5FA`
- **Accent:** `#3B82F6`
- **Squircle Radius:** `24px` (`rounded-[24px]`)
- **Backdrop Blur:** `backdrop-blur-xl` (`blur(24px)`)

## 4. Physics & Animation Specifications
- **Spring Physics:** `stiffness: 320, damping: 28`
- **Easing:** `cubic-bezier(0.22, 1, 0.36, 1)`
- **Reduced Motion:** Respects `prefers-reduced-motion: reduce` by disabling transform transitions and scaling effects.

## 5. Responsive Breakpoints
- **Mobile (390px+):** Single column grid (`grid-cols-1`).
- **Tablet (768px+):** 2 or 3 column dynamic grid layouts.
- **Desktop (1024px+):** Up to 4 columns with precise row height configurations.

## 6. Full Reference Implementation
Refer to `tsTwCode` for the complete TSX + Tailwind module.
