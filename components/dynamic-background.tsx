"use client";

import { useEffect, useRef } from "react";

type DynamicBackgroundProps = {
  variant?: "hero" | "subtle";
};

const VERTEX_SHADER = `
attribute vec2 aPos;
void main() {
  gl_Position = vec4(aPos, 0.0, 1.0);
}
`;

const FRAGMENT_SHADER = `
precision highp float;

uniform vec2 uResolution;
uniform float uTime;
uniform float uDpr;
uniform float uDark;
uniform float uIntensity;
uniform vec2 uMouse;
uniform float uMouseActive;

float hash(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}

float waveField(vec2 p, float t) {
  // Base diagonal sweep from lower-left to upper-right
  float slope = mix(0.76, 0.32, p.x);

  // Primary ocean swell
  float w1 = slope
    + sin(p.x * 2.5 - t * 0.48) * 0.105
    + sin(p.x * 4.8 + t * 0.31) * 0.042
    + sin(p.x * 1.3 - t * 0.22) * 0.05;

  // Secondary upper crest creating the double-wave fork on the right
  float w2 = mix(0.54, 0.14, p.x)
    + sin(p.x * 2.1 - t * 0.36 + 1.55) * 0.115
    + cos(p.x * 4.1 - t * 0.27) * 0.038;

  // Gentle cursor lift in hero mode
  vec2 md = (p - uMouse) * vec2(1.25, 1.0);
  float lift = exp(-dot(md, md) * 6.5) * 0.068 * uMouseActive;
  w1 -= lift;
  w2 -= lift * 0.75;

  // Primary luminous ribbon with crisp upper edge & soft lower swell
  float d1 = p.y - w1;
  float crest1 = exp(-pow(abs(d1) / 0.092, 1.45));
  float under1 = exp(-pow(abs(d1 - 0.065) / 0.21, 1.65)) * 0.42;

  // Secondary sweeping upper ribbon
  float d2 = p.y - w2;
  float crest2 = exp(-pow(abs(d2) / 0.115, 1.5));
  float forkMask = smoothstep(0.06, 0.68, p.x);

  // Broad atmospheric mist swell along the diagonal
  float mist = exp(-pow(abs(p.y - (slope - 0.05)) / 0.36, 2.0)) * 0.28;

  // Rolling horizontal light modulation across the wave crests
  float roll1 = 0.65 + 0.35 * sin(p.x * 1.8 - t * 0.32 - 0.6);
  float roll2 = 0.58 + 0.42 * sin(p.x * 2.2 - t * 0.26 + 1.15);

  float combined = (crest1 + under1) * roll1 + crest2 * forkMask * roll2 * 0.78 + mist;
  return clamp(combined * 0.92, 0.0, 1.25);
}

void main() {
  vec2 uv = gl_FragCoord.xy / max(uResolution, vec2(1.0));
  vec2 p = vec2(uv.x, 1.0 - uv.y);

  // Vertical fluted glass ribs (~14 CSS px wide)
  float flutePx = max(10.0, 14.0 * uDpr);
  float u = fract(gl_FragCoord.x / flutePx) * 2.0 - 1.0;

  // Cylindrical lens refraction: horizontal squeeze + vertical sawtooth shear
  float lens = sign(u) * pow(abs(u), 1.35);
  float refrX = lens * 0.016;
  float refrY = -u * 0.088;

  vec2 refracted = vec2(p.x + refrX, p.y + refrY);
  float field = waveField(refracted, uTime);

  // Subtle chromatic-free dual sample for soft glass thickness
  float fieldSoft = waveField(vec2(p.x + refrX * 0.35, p.y + refrY * 0.6), uTime - 0.08);
  float raw = mix(field, fieldSoft, 0.22);

  // Soft frosted specular sheen across each vertical cylinder + gentle edge groove
  float ribBevel = 0.78 + 0.24 * smoothstep(-0.85, 0.55, u);
  float ribGroove = 1.0 - 0.32 * pow(abs(u), 3.4);
  float ribSpec = exp(-pow((u - 0.42) / 0.28, 2.0)) * 0.14;

  // Edge sheen catches sharper at stronger wave amplitudes
  float sculpted = clamp(raw * ribBevel * ribGroove + raw * raw * ribSpec * ribGroove, 0.0, 1.35);

  // Subtle edge vignette so corners dissolve cleanly
  float vigX = smoothstep(0.0, 0.10, p.x) * smoothstep(1.0, 0.90, p.x);
  float vigY = smoothstep(0.0, 0.08, p.y) * smoothstep(1.0, 0.92, p.y);
  float vig = 0.72 + 0.28 * vigX * vigY;

  // Fine tactile film grain
  float g = hash(gl_FragCoord.xy + vec2(fract(uTime * 0.37) * 197.0, fract(uTime * 0.23) * 313.0)) - 0.5;

  // Dark Mode: #09090b canvas + moody platinum-slate wave w/ subtle emerald mid-tint
  vec3 darkBase = vec3(0.035, 0.035, 0.043);
  vec3 emeraldMid = vec3(0.08, 0.44, 0.35);
  vec3 silverHigh = vec3(0.56, 0.62, 0.63);
  vec3 darkWaveColor = mix(emeraldMid, silverHigh, smoothstep(0.15, 0.80, sculpted));
  vec3 darkTint = mix(silverHigh, darkWaveColor, 0.38);
  float darkAmp = clamp(sculpted * uIntensity * vig, 0.0, 0.40);
  vec3 darkCol = mix(darkBase, darkTint, darkAmp) + g * 0.022;

  // Light Mode: #fafafa canvas + sculpted frosted fluted-glass wave w/ crisp white highlights
  vec3 lightBase = vec3(0.980, 0.980, 0.984);
  vec3 frostedShade = vec3(0.73, 0.81, 0.79);
  vec3 emeraldGlass = vec3(0.06, 0.52, 0.42);
  float lightScale = mix(0.18, 0.46, clamp(uIntensity / 0.34, 0.0, 1.0));
  float grooveDark = (1.0 - ribGroove) * raw * 0.42;
  float shadeMask = clamp((raw * (1.0 - smoothstep(-0.25, 0.85, u) * 0.65) + grooveDark) * lightScale * vig, 0.0, 0.56);
  vec3 lightTint = mix(frostedShade, emeraldGlass, 0.22);
  vec3 lightCol = mix(lightBase, lightTint, shadeMask);
  // Crisp cylinder highlight back toward pure white on the lit side of each rib
  float whiteGlint = clamp(raw * smoothstep(0.15, 0.75, u) * 0.36 * lightScale, 0.0, 0.28);
  lightCol = mix(lightCol, vec3(1.0), whiteGlint) + g * 0.014;

  vec3 col = mix(lightCol, darkCol, clamp(uDark, 0.0, 1.0));
  gl_FragColor = vec4(clamp(col, 0.0, 1.0), 1.0);
}
`;

function compileShader(
  gl: WebGLRenderingContext,
  type: number,
  source: string
): WebGLShader | null {
  const shader = gl.createShader(type);
  if (!shader) return null;
  gl.shaderSource(shader, source);
  gl.compileShader(shader);
  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
    gl.deleteShader(shader);
    return null;
  }
  return shader;
}

function drawFallback2D(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  t: number,
  darkMix: number,
  intensity: number,
  mouseX: number,
  mouseY: number,
  mouseActive: number
) {
  const baseR = Math.round(250 + (9 - 250) * darkMix);
  const baseG = Math.round(250 + (9 - 250) * darkMix);
  const baseB = Math.round(251 + (11 - 251) * darkMix);
  ctx.fillStyle = `rgb(${baseR},${baseG},${baseB})`;
  ctx.fillRect(0, 0, w, h);

  const ribW = 14;
  const cols = Math.ceil(w / ribW);
  const waveAt = (px: number, py: number) => {
    const slope = 0.76 + (0.32 - 0.76) * px;
    let w1 =
      slope +
      Math.sin(px * 2.5 - t * 0.48) * 0.105 +
      Math.sin(px * 4.8 + t * 0.31) * 0.042 +
      Math.sin(px * 1.3 - t * 0.22) * 0.05;
    let w2 =
      0.54 +
      (0.14 - 0.54) * px +
      Math.sin(px * 2.1 - t * 0.36 + 1.55) * 0.115 +
      Math.cos(px * 4.1 - t * 0.27) * 0.038;

    const dx = (px - mouseX) * 1.25;
    const dy = py - mouseY;
    const lift = Math.exp(-(dx * dx + dy * dy) * 6.5) * 0.068 * mouseActive;
    w1 -= lift;
    w2 -= lift * 0.75;

    const d1 = Math.abs(py - w1);
    const crest1 = Math.exp(-Math.pow(d1 / 0.092, 1.45));
    const d2 = Math.abs(py - w2);
    const fork = Math.max(0, Math.min(1, (px - 0.06) / 0.62));
    const crest2 = Math.exp(-Math.pow(d2 / 0.115, 1.5)) * fork * 0.75;
    const roll = 0.65 + 0.35 * Math.sin(px * 1.8 - t * 0.32 - 0.6);
    return Math.min(1, (crest1 + crest2) * roll);
  };

  for (let i = 0; i < cols; i++) {
    const x = i * ribW;
    const px = (x + ribW * 0.5) / Math.max(w, 1);
    const grad = ctx.createLinearGradient(x, 0, x, h);
    const stops = 10;
    for (let s = 0; s <= stops; s++) {
      const py = s / stops;
      const val = waveAt(px, py) * intensity;
      if (darkMix >= 0.5) {
        const a = Math.min(0.75, val * 0.85);
        grad.addColorStop(py, `rgba(205, 224, 219, ${a.toFixed(3)})`);
      } else {
        const a = Math.min(0.32, val * 0.38);
        grad.addColorStop(py, `rgba(115, 145, 138, ${a.toFixed(3)})`);
      }
    }
    ctx.fillStyle = grad;
    ctx.fillRect(x, 0, ribW - 2, h);
  }
}

export function DynamicBackground({ variant = "hero" }: DynamicBackgroundProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || typeof window === "undefined") return;

    const isHero = variant === "hero";
    const targetIntensity = isHero ? 0.34 : 0.16;
    const reducedMotion = window.matchMedia(
      "(prefers-reduced-motion: reduce)"
    ).matches;
    const coarsePointer = window.matchMedia("(pointer: coarse)").matches;

    let isDark = document.documentElement.classList.contains("dark");
    let darkMix = isDark ? 1.0 : 0.0;
    let mouseX = 0.52;
    let mouseY = 0.42;
    let targetMouseX = 0.52;
    let targetMouseY = 0.42;
    let mouseActive = 0.0;
    let targetMouseActive = 0.0;
    let hidden = document.hidden;
    let rafId = 0;
    const startTime = performance.now();

    const gl = canvas.getContext("webgl", {
      alpha: false,
      antialias: false,
      depth: false,
      stencil: false,
      powerPreference: "low-power",
      preserveDrawingBuffer: false,
    });

    let program: WebGLProgram | null = null;
    let buffer: WebGLBuffer | null = null;
    let uniforms: {
      resolution: WebGLUniformLocation | null;
      time: WebGLUniformLocation | null;
      dpr: WebGLUniformLocation | null;
      dark: WebGLUniformLocation | null;
      intensity: WebGLUniformLocation | null;
      mouse: WebGLUniformLocation | null;
      mouseActive: WebGLUniformLocation | null;
    } | null = null;
    let ctx2d: CanvasRenderingContext2D | null = null;

    if (gl) {
      const vs = compileShader(gl, gl.VERTEX_SHADER, VERTEX_SHADER);
      const fs = compileShader(gl, gl.FRAGMENT_SHADER, FRAGMENT_SHADER);
      if (vs && fs) {
        const prog = gl.createProgram();
        if (prog) {
          gl.attachShader(prog, vs);
          gl.attachShader(prog, fs);
          gl.linkProgram(prog);
          if (gl.getProgramParameter(prog, gl.LINK_STATUS)) {
            program = prog;
            gl.useProgram(program);

            buffer = gl.createBuffer();
            gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
            gl.bufferData(
              gl.ARRAY_BUFFER,
              new Float32Array([-1, -1, 1, -1, -1, 1, -1, 1, 1, -1, 1, 1]),
              gl.STATIC_DRAW
            );

            const posLoc = gl.getAttribLocation(program, "aPos");
            gl.enableVertexAttribArray(posLoc);
            gl.vertexAttribPointer(posLoc, 2, gl.FLOAT, false, 0, 0);

            uniforms = {
              resolution: gl.getUniformLocation(program, "uResolution"),
              time: gl.getUniformLocation(program, "uTime"),
              dpr: gl.getUniformLocation(program, "uDpr"),
              dark: gl.getUniformLocation(program, "uDark"),
              intensity: gl.getUniformLocation(program, "uIntensity"),
              mouse: gl.getUniformLocation(program, "uMouse"),
              mouseActive: gl.getUniformLocation(program, "uMouseActive"),
            };
          } else {
            gl.deleteProgram(prog);
          }
        }
        gl.deleteShader(vs);
        gl.deleteShader(fs);
      }
    }

    if (!program) {
      ctx2d = canvas.getContext("2d");
    }

    let currentDpr = Math.min(window.devicePixelRatio || 1, 1.5);
    let cssW = window.innerWidth;
    let cssH = window.innerHeight;

    const resize = () => {
      currentDpr = Math.min(window.devicePixelRatio || 1, 1.5);
      cssW = Math.max(1, window.innerWidth);
      cssH = Math.max(1, window.innerHeight);
      const pixelW = Math.floor(cssW * currentDpr);
      const pixelH = Math.floor(cssH * currentDpr);
      if (canvas.width !== pixelW || canvas.height !== pixelH) {
        canvas.width = pixelW;
        canvas.height = pixelH;
      }
      if (gl && program) {
        gl.viewport(0, 0, pixelW, pixelH);
      }
    };

    const renderFrame = (now: number, snapTheme = false) => {
      const targetDark = isDark ? 1.0 : 0.0;
      if (snapTheme || reducedMotion) {
        darkMix = targetDark;
      } else {
        darkMix += (targetDark - darkMix) * 0.1;
      }

      mouseX += (targetMouseX - mouseX) * 0.04;
      mouseY += (targetMouseY - mouseY) * 0.04;
      mouseActive += (targetMouseActive - mouseActive) * 0.04;

      const t = reducedMotion ? 1.6 : (now - startTime) * 0.001 + 1.6;

      if (gl && program && uniforms) {
        gl.useProgram(program);
        gl.uniform2f(uniforms.resolution, canvas.width, canvas.height);
        gl.uniform1f(uniforms.time, t);
        gl.uniform1f(uniforms.dpr, currentDpr);
        gl.uniform1f(uniforms.dark, darkMix);
        gl.uniform1f(uniforms.intensity, targetIntensity);
        gl.uniform2f(uniforms.mouse, mouseX, mouseY);
        gl.uniform1f(uniforms.mouseActive, isHero ? mouseActive : 0.0);
        gl.drawArrays(gl.TRIANGLES, 0, 6);
      } else if (ctx2d) {
        ctx2d.save();
        ctx2d.setTransform(currentDpr, 0, 0, currentDpr, 0, 0);
        drawFallback2D(
          ctx2d,
          cssW,
          cssH,
          t,
          darkMix,
          targetIntensity,
          mouseX,
          mouseY,
          isHero ? mouseActive : 0.0
        );
        ctx2d.restore();
      }
    };

    const loop = (now: number) => {
      rafId = 0;
      if (hidden || reducedMotion) return;
      renderFrame(now);
      rafId = window.requestAnimationFrame(loop);
    };

    const startLoop = () => {
      if (!rafId && !hidden && !reducedMotion) {
        rafId = window.requestAnimationFrame(loop);
      }
    };

    const stopLoop = () => {
      if (rafId) {
        window.cancelAnimationFrame(rafId);
        rafId = 0;
      }
    };

    const handleResize = () => {
      resize();
      renderFrame(performance.now(), reducedMotion);
    };

    const handleVisibility = () => {
      hidden = document.hidden;
      if (hidden) {
        stopLoop();
      } else {
        startLoop();
      }
    };

    const handlePointerMove = (e: PointerEvent) => {
      targetMouseX = Math.max(0, Math.min(1, e.clientX / Math.max(cssW, 1)));
      targetMouseY = Math.max(0, Math.min(1, e.clientY / Math.max(cssH, 1)));
      targetMouseActive = 1.0;
    };

    const handlePointerLeave = () => {
      targetMouseActive = 0.0;
    };

    const observer = new MutationObserver(() => {
      const nextDark = document.documentElement.classList.contains("dark");
      if (nextDark !== isDark) {
        isDark = nextDark;
        if (reducedMotion) {
          renderFrame(performance.now(), true);
        }
      }
    });
    observer.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ["class"],
    });

    const resizeObserver = new ResizeObserver(handleResize);
    resizeObserver.observe(document.documentElement);

    resize();
    renderFrame(performance.now(), true);
    startLoop();

    window.addEventListener("resize", handleResize, { passive: true });
    document.addEventListener("visibilitychange", handleVisibility);

    if (isHero && !coarsePointer && !reducedMotion) {
      window.addEventListener("pointermove", handlePointerMove, {
        passive: true,
      });
      document.addEventListener("pointerleave", handlePointerLeave);
    }

    return () => {
      stopLoop();
      observer.disconnect();
      resizeObserver.disconnect();
      window.removeEventListener("resize", handleResize);
      document.removeEventListener("visibilitychange", handleVisibility);
      window.removeEventListener("pointermove", handlePointerMove);
      document.removeEventListener("pointerleave", handlePointerLeave);
      if (gl) {
        if (buffer) gl.deleteBuffer(buffer);
        if (program) gl.deleteProgram(program);
      }
    };
  }, [variant]);

  return (
    <div
      aria-hidden="true"
      className="pointer-events-none fixed inset-0 z-0 select-none overflow-hidden"
    >
      <canvas ref={canvasRef} className="block h-full w-full" />
      <div
        className={
          variant === "hero"
            ? "absolute inset-0 bg-[radial-gradient(ellipse_66%_62%_at_50%_42%,rgba(250,250,250,0.84)_0%,rgba(250,250,250,0.52)_52%,transparent_88%)] dark:bg-[radial-gradient(ellipse_66%_62%_at_50%_42%,rgba(9,9,11,0.86)_0%,rgba(9,9,11,0.56)_50%,transparent_86%)]"
            : "absolute inset-0 bg-zinc-50/60 dark:bg-[#0b0b0e]/65"
        }
      />
    </div>
  );
}
