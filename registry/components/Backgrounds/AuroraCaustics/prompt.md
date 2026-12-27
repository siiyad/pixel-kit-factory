# Aurora Caustics — AI Blueprint

Build an original full-bleed WebGL2 liquid caustics background in React 19 using **OGL** (`Renderer`, `Triangle`, `Program`, `Mesh`).

## Architecture Requirements
- Fragment shader uses 5-octave domain-warped FBM noise with `uTime`, `uResolution`, `uMouse`, `uSpeed`, `uIntensity`, `uWarp`, `uPrimaryColor`, `uSecondaryColor`, and `uBaseColor` (`#060010`).
- Cap pixel ratio with `Math.min(window.devicePixelRatio || 1, 2)`.
- Use `ResizeObserver` on the container element to sync renderer dimensions and `uResolution`.
- Smooth pointer tracking via linear damping in `requestAnimationFrame`.
- Respect `prefers-reduced-motion: reduce` by rendering a single static frame.
- On unmount: `cancelAnimationFrame`, disconnect `ResizeObserver`, remove listeners, invoke `WEBGL_lose_context.loseContext()`, and remove the canvas.

## Install
```bash
npm install ogl
```
