import type { ComponentMeta } from '../shared/index.js';

export interface OfflineComponentBundle {
  pascalName: string;
  slug: string;
  category: 'Backgrounds';
  tsTw: string;
  jsTw: string;
  tsCss: string;
  tsCssStyles: string;
  jsCss: string;
  jsCssStyles: string;
  demo: string;
  meta: ComponentMeta;
  promptMd: string;
}

const VERTEX_SHADER = `attribute vec2 uv;
attribute vec2 position;
varying vec2 vUv;

void main() {
  vUv = uv;
  gl_Position = vec4(position, 0.0, 1.0);
}`;

const FRAGMENT_SHADER = `precision highp float;

uniform float uTime;
uniform vec2 uResolution;
uniform vec2 uMouse;
uniform float uSpeed;
uniform float uIntensity;
uniform float uWarp;
uniform vec3 uPrimaryColor;
uniform vec3 uSecondaryColor;
uniform vec3 uBaseColor;
varying vec2 vUv;

float hash21(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}

float noise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(hash21(i + vec2(0.0, 0.0)), hash21(i + vec2(1.0, 0.0)), u.x),
    mix(hash21(i + vec2(0.0, 1.0)), hash21(i + vec2(1.0, 1.0)), u.x),
    u.y
  );
}

float fbm(vec2 p) {
  float value = 0.0;
  float amplitude = 0.5;
  mat2 rot = mat2(0.80, -0.60, 0.60, 0.80);
  for (int i = 0; i < 5; i++) {
    value += amplitude * noise(p);
    p = rot * p * 2.04 + vec2(1.7, 9.2);
    amplitude *= 0.5;
  }
  return value;
}

void main() {
  vec2 resolution = max(uResolution, vec2(1.0));
  vec2 uv = (gl_FragCoord.xy - 0.5 * resolution) / min(resolution.x, resolution.y);
  vec2 mouseUv = (uMouse - 0.5) * vec2(resolution.x / min(resolution.x, resolution.y), resolution.y / min(resolution.x, resolution.y));

  float dist = length(uv - mouseUv);
  float lens = exp(-dist * 2.6) * 0.38;
  vec2 flow = uv + (uv - mouseUv) * lens * 0.36;

  float t = uTime * uSpeed * 0.24;
  vec2 q = vec2(fbm(flow * uWarp + vec2(0.0, t)), fbm(flow * uWarp + vec2(5.2, -t * 0.8)));
  vec2 r = vec2(fbm(flow * uWarp + 2.6 * q + vec2(1.7, 9.2) + t * 0.35), fbm(flow * uWarp + 2.6 * q + vec2(8.3, 2.8) - t * 0.28));
  float f = fbm(flow * uWarp + 2.1 * r);

  float caustic = pow(clamp(1.0 - abs(f - 0.52) * 2.4, 0.0, 1.0), 3.0);
  float ridge = smoothstep(0.32, 0.92, length(q));

  vec3 col = mix(uBaseColor, uSecondaryColor * 0.45, clamp(f * 1.15, 0.0, 1.0));
  col += uPrimaryColor * caustic * (0.75 + lens * 1.9) * uIntensity;
  col += uSecondaryColor * ridge * 0.22 * uIntensity;

  float vignette = 1.0 - smoothstep(0.55, 1.55, length(uv));
  col *= mix(0.68, 1.08, vignette);

  float grain = (hash21(gl_FragCoord.xy + fract(uTime) * 100.0) - 0.5) * 0.018;
  gl_FragColor = vec4(clamp(col + grain, 0.0, 1.0), 1.0);
}`;

function buildSharedTsTwSource(): string {
  return `import { useEffect, useRef } from 'react';
import { Mesh, Program, Renderer, Triangle } from 'ogl';

export interface AuroraCausticsProps {
  speed?: number;
  intensity?: number;
  warp?: number;
  primaryColor?: string;
  secondaryColor?: string;
  interactive?: boolean;
  className?: string;
}

const VERTEX_SHADER = /* glsl */ \`
${VERTEX_SHADER}
\`;

const FRAGMENT_SHADER = /* glsl */ \`
${FRAGMENT_SHADER}
\`;

function hexToRgbTuple(hex: string): [number, number, number] {
  const clean = hex.trim().replace(/^#/, '');
  const full = clean.length === 3 ? clean.split('').map((c) => c + c).join('') : clean;
  if (!/^[0-9a-fA-F]{6}$/.test(full)) return [0.22, 0.95, 0.78];
  const r = Number.parseInt(full.slice(0, 2), 16) / 255;
  const g = Number.parseInt(full.slice(2, 4), 16) / 255;
  const b = Number.parseInt(full.slice(4, 6), 16) / 255;
  return [r, g, b];
}

export function AuroraCaustics({
  speed = 1.0,
  intensity = 1.15,
  warp = 1.9,
  primaryColor = '#38f2c8',
  secondaryColor = '#3c8c9e',
  interactive = true,
  className = '',
}: AuroraCausticsProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const uniformsRef = useRef<{
    uSpeed: { value: number };
    uIntensity: { value: number };
    uWarp: { value: number };
    uPrimaryColor: { value: [number, number, number] };
    uSecondaryColor: { value: [number, number, number] };
  } | null>(null);

  useEffect(() => {
    if (!uniformsRef.current) return;
    uniformsRef.current.uSpeed.value = speed;
    uniformsRef.current.uIntensity.value = intensity;
    uniformsRef.current.uWarp.value = warp;
    uniformsRef.current.uPrimaryColor.value = hexToRgbTuple(primaryColor);
    uniformsRef.current.uSecondaryColor.value = hexToRgbTuple(secondaryColor);
  }, [speed, intensity, warp, primaryColor, secondaryColor]);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    const prefersReduced =
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    const renderer = new Renderer({
      alpha: false,
      antialias: false,
      depth: false,
      stencil: false,
      dpr: Math.min(window.devicePixelRatio || 1, 2),
      powerPreference: 'high-performance',
    });

    const gl = renderer.gl;
    const canvas = gl.canvas;
    canvas.style.display = 'block';
    canvas.style.width = '100%';
    canvas.style.height = '100%';
    canvas.setAttribute('aria-hidden', 'true');
    container.appendChild(canvas);

    const geometry = new Triangle(gl);
    const uniforms = {
      uTime: { value: 1.5 },
      uResolution: { value: [container.clientWidth || 1, container.clientHeight || 1] as [number, number] },
      uMouse: { value: [0.5, 0.5] as [number, number] },
      uSpeed: { value: speed },
      uIntensity: { value: intensity },
      uWarp: { value: warp },
      uPrimaryColor: { value: hexToRgbTuple(primaryColor) },
      uSecondaryColor: { value: hexToRgbTuple(secondaryColor) },
      uBaseColor: { value: hexToRgbTuple('#060010') },
    };
    uniformsRef.current = uniforms;

    const program = new Program(gl, {
      vertex: VERTEX_SHADER,
      fragment: FRAGMENT_SHADER,
      uniforms,
    });
    const mesh = new Mesh(gl, { geometry, program });

    const targetMouse: [number, number] = [0.5, 0.5];
    const currentMouse: [number, number] = [0.5, 0.5];

    const resize = () => {
      const width = Math.max(1, container.clientWidth);
      const height = Math.max(1, container.clientHeight);
      renderer.dpr = Math.min(window.devicePixelRatio || 1, 2);
      renderer.setSize(width, height);
      uniforms.uResolution.value[0] = gl.drawingBufferWidth;
      uniforms.uResolution.value[1] = gl.drawingBufferHeight;
    };

    const resizeObserver = new ResizeObserver(() => {
      resize();
      if (prefersReduced) {
        renderer.render({ scene: mesh });
      }
    });
    resizeObserver.observe(container);
    resize();

    const handlePointerMove = (event: PointerEvent) => {
      if (!interactive) return;
      const rect = container.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return;
      targetMouse[0] = Math.min(1, Math.max(0, (event.clientX - rect.left) / rect.width));
      targetMouse[1] = Math.min(1, Math.max(0, 1 - (event.clientY - rect.top) / rect.height));
    };

    const handlePointerLeave = () => {
      targetMouse[0] = 0.5;
      targetMouse[1] = 0.5;
    };

    container.addEventListener('pointermove', handlePointerMove, { passive: true });
    container.addEventListener('pointerleave', handlePointerLeave, { passive: true });

    let rafId = 0;
    const startTime = performance.now();

    const renderFrame = (now: number) => {
      uniforms.uTime.value = (now - startTime) * 0.001 + 1.5;
      currentMouse[0] += (targetMouse[0] - currentMouse[0]) * 0.08;
      currentMouse[1] += (targetMouse[1] - currentMouse[1]) * 0.08;
      uniforms.uMouse.value[0] = currentMouse[0];
      uniforms.uMouse.value[1] = currentMouse[1];
      renderer.render({ scene: mesh });
      rafId = requestAnimationFrame(renderFrame);
    };

    if (prefersReduced) {
      renderer.render({ scene: mesh });
    } else {
      rafId = requestAnimationFrame(renderFrame);
    }

    return () => {
      cancelAnimationFrame(rafId);
      resizeObserver.disconnect();
      container.removeEventListener('pointermove', handlePointerMove);
      container.removeEventListener('pointerleave', handlePointerLeave);
      uniformsRef.current = null;
      const loseExt = gl.getExtension('WEBGL_lose_context');
      loseExt?.loseContext();
      if (canvas.parentNode === container) {
        container.removeChild(canvas);
      }
    };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [interactive]);

  return (
    <div
      ref={containerRef}
      data-component-root="aurora-caustics"
      className={\`relative h-full w-full overflow-hidden bg-[#060010] \${className}\`}
    />
  );
}

export default AuroraCaustics;
`;
}

function buildJsTwSource(): string {
  return buildSharedTsTwSource()
    .replace(/export interface AuroraCausticsProps[\s\S]*?\n\}\n\n/, '')
    .replace(/function hexToRgbTuple\(hex: string\): \[number, number, number\]/, 'function hexToRgbTuple(hex)')
    .replace(/}: AuroraCausticsProps\)/, '})')
    .replace(/useRef<HTMLDivElement \| null>\(null\)/, 'useRef(null)')
    .replace(/useRef<\{[\s\S]*?\} \| null>\(null\)/, 'useRef(null)')
    .replace(/ as \[number, number\]/g, '')
    .replace(/: \[number, number\]/g, '')
    .replace(/event: PointerEvent/, 'event')
    .replace(/now: number/, 'now');
}

function buildCssStyles(): string {
  return `.pk-aurora-caustics {
  position: relative;
  width: 100%;
  height: 100%;
  min-height: 240px;
  overflow: hidden;
  background-color: #060010;
  contain: layout paint style;
}

.pk-aurora-caustics canvas {
  display: block;
  width: 100%;
  height: 100%;
}

@media (prefers-reduced-motion: reduce) {
  .pk-aurora-caustics {
    filter: none;
  }
}
`;
}

function buildTsCssSource(): string {
  return `import './AuroraCaustics.css';
${buildSharedTsTwSource()
  .replace(
    'className={`relative h-full w-full overflow-hidden bg-[#060010] ${className}`}',
    'className={`pk-aurora-caustics ${className}`}',
  )}`;
}

function buildJsCssSource(): string {
  return `import './AuroraCaustics.css';
${buildJsTwSource().replace(
  'className={`relative h-full w-full overflow-hidden bg-[#060010] ${className}`}',
  'className={`pk-aurora-caustics ${className}`}',
)}`;
}

function buildDemoSource(): string {
  return `import { AuroraCaustics, type AuroraCausticsProps } from './TS-TW/AuroraCaustics';

export default function AuroraCausticsDemo(props: AuroraCausticsProps) {
  return (
    <div className="relative h-[calc(100vh-61px)] min-h-[420px] w-full overflow-hidden bg-[#060010]">
      <AuroraCaustics
        speed={props.speed ?? 1.0}
        intensity={props.intensity ?? 1.2}
        warp={props.warp ?? 1.9}
        primaryColor={props.primaryColor ?? '#38f2c8'}
        secondaryColor={props.secondaryColor ?? '#3c8c9e'}
        interactive={props.interactive ?? true}
      />
      <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center px-6 text-center">
        <div
          className="flex flex-col items-center rounded-2xl px-8 py-6"
          style={{
            background:
              'radial-gradient(ellipse at center, rgba(6, 0, 16, 0.72) 0%, rgba(6, 0, 16, 0.36) 58%, rgba(6, 0, 16, 0) 100%)',
          }}
        >
          <h2
            className="text-4xl font-bold tracking-tight text-[#f4f2f8] sm:text-6xl"
            style={{ fontFamily: '"Syne", system-ui, sans-serif' }}
          >
            Aurora Caustics
          </h2>
          <p className="mt-4 max-w-md text-sm leading-relaxed text-[#e6e1f2] sm:text-base">
            Domain-warped FBM liquid caustics rendered live on WebGL2 with damped pointer lensing.
          </p>
        </div>
      </div>
    </div>
  );
}
`;
}

export function getOfflineShaderFixture(): OfflineComponentBundle {
  const tsTw = buildSharedTsTwSource();
  const jsTw = buildJsTwSource();
  const css = buildCssStyles();

  return {
    pascalName: 'AuroraCaustics',
    slug: 'aurora-caustics',
    category: 'Backgrounds',
    tsTw,
    jsTw,
    tsCss: buildTsCssSource(),
    tsCssStyles: css,
    jsCss: buildJsCssSource(),
    jsCssStyles: css,
    demo: buildDemoSource(),
    meta: {
      slug: 'aurora-caustics',
      displayName: 'Aurora Caustics',
      category: 'Backgrounds',
      description:
        'Real-time OGL WebGL2 domain-warped FBM liquid caustics shader with pointer-reactive gravitational lensing, DPR cap <= 2, ResizeObserver, and full context disposal.',
      tags: ['ogl', 'webgl2', 'glsl', 'caustics', 'shader', 'background'],
      dependencies: ['ogl'],
      license: 'MIT',
      attribution: null,
      sourceUrl: null,
      propsSchema: [
        { name: 'speed', label: 'Flow Speed', type: 'number', defaultValue: 1.0, min: 0.2, max: 3.0, step: 0.1 },
        { name: 'intensity', label: 'Caustic Intensity', type: 'number', defaultValue: 1.2, min: 0.4, max: 2.0, step: 0.1 },
        { name: 'warp', label: 'Domain Warp', type: 'number', defaultValue: 1.9, min: 0.8, max: 3.5, step: 0.1 },
        { name: 'primaryColor', label: 'Primary Accent', type: 'color', defaultValue: '#38f2c8' },
        { name: 'secondaryColor', label: 'Secondary Tone', type: 'color', defaultValue: '#3c8c9e' },
        { name: 'interactive', label: 'Pointer Lensing', type: 'boolean', defaultValue: true },
      ],
      bundleKB: 0,
      createdAt: new Date().toISOString(),
    },
    promptMd: `# Aurora Caustics — AI Blueprint

Build an original full-bleed WebGL2 liquid caustics background in React 19 using **OGL** (\`Renderer\`, \`Triangle\`, \`Program\`, \`Mesh\`).

## Architecture Requirements
- Fragment shader uses 5-octave domain-warped FBM noise with \`uTime\`, \`uResolution\`, \`uMouse\`, \`uSpeed\`, \`uIntensity\`, \`uWarp\`, \`uPrimaryColor\`, \`uSecondaryColor\`, and \`uBaseColor\` (\`#060010\`).
- Cap pixel ratio with \`Math.min(window.devicePixelRatio || 1, 2)\`.
- Use \`ResizeObserver\` on the container element to sync renderer dimensions and \`uResolution\`.
- Smooth pointer tracking via linear damping in \`requestAnimationFrame\`.
- Respect \`prefers-reduced-motion: reduce\` by rendering a single static frame.
- On unmount: \`cancelAnimationFrame\`, disconnect \`ResizeObserver\`, remove listeners, invoke \`WEBGL_lose_context.loseContext()\`, and remove the canvas.

## Install
\`\`\`bash
npm install ogl
\`\`\`
`,
  };
}
