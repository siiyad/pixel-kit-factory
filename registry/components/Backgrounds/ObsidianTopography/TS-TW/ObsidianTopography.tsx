import React, { useRef, useEffect, useCallback } from 'react';
import { Renderer, Program, Mesh, Geometry, Vec2 } from 'ogl';

export interface ObsidianTopographyProps {
  speed?: number;
  lineThickness?: number;
  lineColor?: string;
  elevationScale?: number;
  cursorEffect?: boolean;
}

const vertex = `
attribute vec2 position;
uniform vec2 uResolution;
void main(){
  gl_Position = vec4(position, 0.0, 1.0);
}`;

const fragment = `
precision highp float;
uniform float uTime;
uniform vec2 uResolution;
uniform vec2 uMouse;
uniform float uSpeed;
uniform float uLineThickness;
uniform vec3 uLineColor;
uniform float uElevationScale;
uniform bool uCursorEffect;

// 2D FBM with rotational harmonics
float hash(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453123);}
float noise(vec2 p){
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f*f*(3.0-2.0*f);
  return mix(mix(hash(i+vec2(0.0,0.0)), hash(i+vec2(1.0,0.0)), u.x),
             mix(hash(i+vec2(0.0,1.0)), hash(i+vec2(1.0,1.0)), u.x), u.y);
}
float fbm(vec2 p){
  float total = 0.0;
  float amp = 0.5;
  mat2 rot = mat2(cos(0.5), sin(0.5), -sin(0.5), cos(0.5));
  for(int i=0;i<5;i++){
    total += noise(p) * amp;
    p = rot * p * 2.0 + vec2(100.0);
    amp *= 0.5;
  }
  return total;
}

void main(){
  vec2 uv = gl_FragCoord.xy / uResolution;
  vec2 aspect = vec2(uResolution.x / uResolution.y, 1.0);
  vec2 p = (uv - 0.5) * aspect * 4.0;
  
  float timeVal = uTime * uSpeed * 0.2;
  float elevation = fbm(p + vec2(timeVal * 0.3, timeVal * 0.2));
  
  if(uCursorEffect){
    vec2 mNorm = (uMouse - 0.5) * aspect * 4.0;
    float d = length(p - mNorm);
    elevation += exp(-d * 2.0) * uElevationScale * (1.0 + 0.5 * sin(uTime * 2.0));
  }
  
  // Multi-layered contour lines
  float c1 = smoothstep(0.0, uLineThickness, abs(fract(elevation * 12.0) - 0.5));
  float c2 = smoothstep(0.0, uLineThickness * 2.0, abs(fract(elevation * 3.0) - 0.5));
  
  vec3 obsidianBase = vec3(0.02, 0.0, 0.04);
  vec3 glowColor = uLineColor * (1.0 - c1);
  vec3 ambientGlow = uLineColor * (0.15 * (1.0 - c2));
  
  vec3 color = mix(obsidianBase + ambientGlow, glowColor, 1.0 - c1);
  
  // Surface normal specular & Fresnel
  float nx = fbm(p + vec2(0.01, 0.0)) - elevation;
  float ny = fbm(p + vec2(0.0, 0.01)) - elevation;
  vec3 normal = normalize(vec3(-nx * 10.0, -ny * 10.0, 1.0));
  vec3 lightDir = normalize(vec3(uMouse - 0.5, 1.0));
  float diff = max(dot(normal, lightDir), 0.0);
  
  color += uLineColor * diff * 0.4;
  
  gl_FragColor = vec4(color, 1.0);
}`;

export const ObsidianTopography: React.FC<ObsidianTopographyProps> = ({
  speed = 1,
  lineThickness = 0.015,
  lineColor = '#38f2c8',
  elevationScale = 0.4,
  cursorEffect = true,
}) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const animationRef = useRef<number | null>(null);
  const mouseRef = useRef<Vec2>(new Vec2(0.5, 0.5));
  const targetMouseRef = useRef<Vec2>(new Vec2(0.5, 0.5));
  const prefersReduced = window.matchMedia('(prefers-reduced-motion: reduce)');

  const init = useCallback(() => {
    if (!containerRef.current) return;
    const renderer = new Renderer({
      alpha: false,
      dpr: Math.min(window.devicePixelRatio || 1, 2),
    });
    const gl = renderer.gl;
    containerRef.current.appendChild(gl.canvas);
    gl.canvas.style.width = '100%';
    gl.canvas.style.height = '100%';
    
    const geometry = new Geometry(gl, {
      position: { size: 2, data: new Float32Array([-1, -1, 3, -1, -1, 3]) },
    });
    
    const hex = parseInt(lineColor.replace('#', ''), 16);
    const r = ((hex >> 16) & 255) / 255;
    const g = ((hex >> 8) & 255) / 255;
    const b = (hex & 255) / 255;

    const program = new Program(gl,
      {
        vertex,
        fragment,
        uniforms: {
          uTime: { value: 0 },
          uResolution: { value: new Vec2(window.innerWidth, window.innerHeight) },
          uMouse: { value: mouseRef.current },
          uSpeed: { value: speed },
          uLineThickness: { value: lineThickness },
          uLineColor: { value: new Float32Array([r, g, b]) },
          uElevationScale: { value: elevationScale },
          uCursorEffect: { value: cursorEffect },
        },
        transparent: false,
      }
    );
    
    const mesh = new Mesh(gl, { geometry, program });
    
    const handleResize = () => {
      if (!containerRef.current) return;
      renderer.setSize(containerRef.current.clientWidth, containerRef.current.clientHeight);
    };
    
    const resizeObserver = new ResizeObserver(handleResize);
    resizeObserver.observe(containerRef.current);
    handleResize();

    const mouseMove = (e: MouseEvent) => {
      const rect = gl.canvas.getBoundingClientRect();
      const x = (e.clientX - rect.left) / rect.width;
      const y = 1.0 - (e.clientY - rect.top) / rect.height;
      targetMouseRef.current.set(x, y);
    };
    window.addEventListener('mousemove', mouseMove);

    const render = (time: number) => {
      const t = time * 0.001;
      
      // Smooth lerp mouse
      mouseRef.current.x += (targetMouseRef.current.x - mouseRef.current.x) * 0.1;
      mouseRef.current.y += (targetMouseRef.current.y - mouseRef.current.y) * 0.1;

      program.uniforms.uTime.value = t;
      program.uniforms.uResolution.value.set(gl.canvas.width, gl.canvas.height);
      program.uniforms.uMouse.value.set(mouseRef.current.x, mouseRef.current.y);
      
      const currentHex = parseInt(lineColor.replace('#', ''), 16);
      program.uniforms.uLineColor.value.set(
        ((currentHex >> 16) & 255) / 255,
        ((currentHex >> 8) & 255) / 255,
        (currentHex & 255) / 255
      );

      program.uniforms.uSpeed.value = prefersReduced.matches ? 0 : speed;
      program.uniforms.uLineThickness.value = lineThickness;
      program.uniforms.uElevationScale.value = elevationScale;
      program.uniforms.uCursorEffect.value = cursorEffect;
      
      renderer.render({ scene: mesh });
      animationRef.current = requestAnimationFrame(render);
    };
    
    animationRef.current = requestAnimationFrame(render);

    return () => {
      if (animationRef.current) cancelAnimationFrame(animationRef.current);
      window.removeEventListener('mousemove', mouseMove);
      resizeObserver.disconnect();
      const loseContext = gl.getExtension('WEBGL_lose_context');
      if (loseContext) loseContext.loseContext();
      if (gl.canvas.parentNode) {
        gl.canvas.parentNode.removeChild(gl.canvas);
      }
    };
  }, [speed, lineThickness, lineColor, elevationScale, cursorEffect, prefersReduced]);

  useEffect(() => {
    const cleanup = init();
    return () => cleanup && cleanup();
  }, [init]);

  return (
    <div
      ref={containerRef}
      className="absolute inset-0 overflow-hidden outline-none focus-visible:outline-2 focus-visible:outline-white"
      role="img"
      aria-label="Topographic contour background"
    />
  );
};

export default ObsidianTopography;
