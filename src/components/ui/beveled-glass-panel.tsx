import { useId, useLayoutEffect, useRef, useState } from "react";
import type { CSSProperties, ReactNode } from "react";

export interface BeveledGlassPalette {
  backStroke: string;
  rimStops: [string, string, string, string];
  gemStops: [string, string, string, string];
  shellCenter: string;
  shellStart: string;
  shellMid: string;
  shellEnd: string;
  hoverGlow: string;
}

export interface BeveledGlassPanelProps {
  as?: "section" | "button" | "div";
  palette: BeveledGlassPalette;
  /** Maximum diagonal 45-degree corner cut in px (scales down slightly on narrow screens). */
  cutSize?: number;
  /** Pointer 3D tilt strength (0 = flat, 1 = full travel). Defaults to 0.32. */
  tiltStrength?: number;
  /** Pointer-driven specular glare strength (0 to 1). Defaults to 0.72. */
  glareStrength?: number;
  disabled?: boolean;
  onClick?: () => void;
  className?: string;
  contentClassName?: string;
  children: ReactNode;
}

const POSE_VARS = [
  "--bg-pitch",
  "--bg-yaw",
  "--bg-light-x",
  "--bg-light-y",
  "--bg-light-pitch",
  "--bg-light-yaw",
];

function clamp01(value: number) {
  return Number.isFinite(value) ? Math.max(0, Math.min(1, value)) : 0;
}

// Fixed-radius corners and a 45-degree beveled cut stay crisp at any aspect ratio.
function panelLensPath(w: number, h: number, cut: number, inset = 1) {
  const x = w - inset;
  const y = h - inset;
  const radius = Math.max(4, 22 - inset);
  const bevel = 6;
  const notch = cut + inset * (Math.SQRT2 - 1);
  return [
    `M ${notch + bevel} ${inset}`,
    `H ${x - radius}`,
    `Q ${x} ${inset} ${x} ${inset + radius}`,
    `V ${h - notch - bevel}`,
    `Q ${x} ${h - notch} ${x - bevel} ${h - notch + bevel}`,
    `L ${w - notch + bevel} ${y - bevel}`,
    `Q ${w - notch} ${y} ${w - notch - bevel} ${y}`,
    `H ${inset + radius}`,
    `Q ${inset} ${y} ${inset} ${y - radius}`,
    `V ${notch + bevel}`,
    `Q ${inset} ${notch} ${inset + bevel} ${notch - bevel}`,
    `L ${notch - bevel} ${inset + bevel}`,
    `Q ${notch} ${inset} ${notch + bevel} ${inset} Z`,
  ].join(" ");
}

const SHARD_PATH = "M 17 2 H 47 Q 56 2 49 9 L 10 48 Q 2 56 2 46 V 18 Q 2 2 17 2 Z";

const STYLE_ELEMENT_ID = "mediq-beveled-glass-panel-styles";

function ensureBeveledStyles() {
  if (typeof document === "undefined") return;
  if (document.getElementById(STYLE_ELEMENT_ID)) return;
  const tag = document.createElement("style");
  tag.id = STYLE_ELEMENT_ID;
  tag.textContent = beveledPanelStyles;
  document.head.appendChild(tag);
}

export function BeveledGlassPanel({
  as = "div",
  palette,
  cutSize = 42,
  tiltStrength = 0.32,
  glareStrength = 0.72,
  disabled = false,
  onClick,
  className = "",
  contentClassName = "",
  children,
}: BeveledGlassPanelProps) {
  const stageRef = useRef<HTMLDivElement>(null);
  const surfaceRef = useRef<HTMLElement>(null);
  const lastPoint = useRef<{ x: number; y: number } | null>(null);
  const uid = "bg-" + useId().replace(/[^a-zA-Z0-9_-]/g, "");
  const [[width, height], setSize] = useState([520, 220]);

  const tilt = disabled ? 0 : clamp01(tiltStrength);
  const glare = disabled ? 0 : clamp01(glareStrength);

  useLayoutEffect(() => {
    ensureBeveledStyles();
  }, []);

  // Pointer-driven 3D tilt + dynamic optical reflections (desktop fine pointer only)
  useLayoutEffect(() => {
    const stage = stageRef.current;
    if (!stage) return;
    let frame = 0;

    function reset() {
      cancelAnimationFrame(frame);
      frame = 0;
      lastPoint.current = null;
      for (const prop of POSE_VARS) stage!.style.removeProperty(prop);
    }

    if (tilt === 0 && glare === 0) {
      reset();
      return;
    }

    const canFollow = window.matchMedia(
      "(any-hover: hover) and (any-pointer: fine) and (prefers-reduced-motion: no-preference)"
    );

    function draw() {
      frame = 0;
      const point = lastPoint.current;
      if (!point || !stage) return;
      const rect = stage.getBoundingClientRect();
      if (!rect.width || !rect.height) return;
      const u = Math.max(0, Math.min(1, (point.x - rect.left) / rect.width));
      const v = Math.max(0, Math.min(1, (point.y - rect.top) / rect.height));
      const pitch = (0.5 - v) * 10;
      const yaw = (u - 0.5) * 14;
      stage.style.setProperty("--bg-pitch", (pitch * tilt).toFixed(2) + "deg");
      stage.style.setProperty("--bg-yaw", (yaw * tilt).toFixed(2) + "deg");
      stage.style.setProperty("--bg-light-pitch", (pitch * glare).toFixed(2) + "deg");
      stage.style.setProperty("--bg-light-yaw", (yaw * glare).toFixed(2) + "deg");
      stage.style.setProperty("--bg-light-x", (26 + (u * 100 - 26) * glare).toFixed(1) + "%");
      stage.style.setProperty("--bg-light-y", (30 + (v * 100 - 30) * glare).toFixed(1) + "%");
    }

    function move(event: PointerEvent) {
      if (event.pointerType === "touch" || !canFollow.matches) {
        reset();
        return;
      }
      lastPoint.current = { x: event.clientX, y: event.clientY };
      if (!frame) frame = requestAnimationFrame(draw);
    }

    if (canFollow.matches) draw();
    else reset();

    stage.addEventListener("pointermove", move);
    stage.addEventListener("pointerleave", reset);
    stage.addEventListener("pointercancel", reset);
    window.addEventListener("blur", reset);
    canFollow.addEventListener("change", reset);

    return () => {
      cancelAnimationFrame(frame);
      stage.removeEventListener("pointermove", move);
      stage.removeEventListener("pointerleave", reset);
      stage.removeEventListener("pointercancel", reset);
      window.removeEventListener("blur", reset);
      canFollow.removeEventListener("change", reset);
    };
  }, [tilt, glare]);

  // Synchronized box measurement across mounts, ResizeObserver, and window resizes
  useLayoutEffect(() => {
    const surface = surfaceRef.current;
    if (!surface) return;
    let raf = 0;

    const measure = () => {
      const w = Math.round(surface.offsetWidth);
      const h = Math.round(surface.offsetHeight);
      if (w > 0 && h > 0) {
        setSize((prev) => (prev[0] === w && prev[1] === h ? prev : [w, h]));
      }
    };

    const schedule = () => {
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(measure);
    };

    measure();
    const observer = new ResizeObserver(schedule);
    observer.observe(surface);
    window.addEventListener("resize", schedule);
    window.addEventListener("orientationchange", schedule);

    return () => {
      cancelAnimationFrame(raf);
      observer.disconnect();
      window.removeEventListener("resize", schedule);
      window.removeEventListener("orientationchange", schedule);
    };
  }, []);

  const minDim = Math.min(width, height);
  const cutRatio = width < 240 ? 0.165 : 0.22;
  const cut = Math.min(cutSize, Math.max(20, Math.round(minDim * cutRatio)));
  const perimeter = panelLensPath(width, height, cut, 1);
  const bevel = width < 240 ? 7 : Math.min(11, Math.max(7, Math.round(minDim * 0.036)));
  const innerEdge = panelLensPath(width, height, cut, bevel);
  const lensEdge = `${perimeter} ${innerEdge}`;
  const [r0, r1, r2, r3] = palette.rimStops;
  const [g0, g1, g2, g3] = palette.gemStops;

  const panelVars = {
    "--bg-shell-center": palette.shellCenter,
    "--bg-shell-start": palette.shellStart,
    "--bg-shell-mid": palette.shellMid,
    "--bg-shell-end": palette.shellEnd,
    "--bg-hover-glow": palette.hoverGlow,
    "--bg-shard-size": `${Math.max(17, cut - 4)}px`,
  } as CSSProperties;

  const opticsLayer = (
    <div className="bg-optics" aria-hidden="true">
      <svg className="bg-defs" width="0" height="0" focusable="false">
        <defs>
          <clipPath id={`${uid}-shape`}>
            <path d={perimeter} />
          </clipPath>
          <clipPath id={`${uid}-core`}>
            <path d={innerEdge} />
          </clipPath>
          <clipPath id={`${uid}-edge`}>
            <path d={lensEdge} clipRule="evenodd" />
          </clipPath>
          <filter id={`${uid}-bend`} x="-10%" y="-10%" width="120%" height="120%" colorInterpolationFilters="sRGB">
            <feTurbulence type="fractalNoise" baseFrequency=".012 .016" numOctaves="2" seed="7" result="surface" />
            <feDisplacementMap in="SourceGraphic" in2="surface" scale="34" xChannelSelector="R" yChannelSelector="G" />
          </filter>
          <linearGradient id={`${uid}-rim`} x1="0" y1="0" x2="1" y2="1" gradientUnits="objectBoundingBox">
            <stop stopColor={r0} stopOpacity=".95" />
            <stop offset=".16" stopColor={r1} stopOpacity=".68" />
            <stop offset=".38" stopColor={r2} stopOpacity=".30" />
            <stop offset=".54" stopColor={r0} stopOpacity=".74" />
            <stop offset=".70" stopColor={r2} stopOpacity=".18" />
            <stop offset=".88" stopColor={r1} stopOpacity=".68" />
            <stop offset="1" stopColor={r3} stopOpacity=".95" />
          </linearGradient>
          <linearGradient id={`${uid}-gem`} x1=".08" y1="0" x2=".86" y2="1" gradientUnits="objectBoundingBox">
            <stop stopColor={g0} stopOpacity=".40" />
            <stop offset=".18" stopColor={g1} stopOpacity=".28" />
            <stop offset=".42" stopColor={g2} stopOpacity=".46" />
            <stop offset=".70" stopColor={g1} stopOpacity=".22" />
            <stop offset=".85" stopColor={g3} stopOpacity=".72" />
            <stop offset="1" stopColor={g0} stopOpacity=".36" />
          </linearGradient>
        </defs>
      </svg>

      <svg className="bg-back-rim" width="100%" height="100%" focusable="false">
        <path d={perimeter} fill="none" stroke={palette.backStroke} strokeWidth="3" />
        <path d={perimeter} fill="none" stroke={`url(#${uid}-rim)`} strokeWidth="0.95" opacity=".58" />
      </svg>

      <div className="bg-shell" style={{ clipPath: `url(#${uid}-core)` }} />
      <div
        className="bg-bent-light"
        style={{ clipPath: `url(#${uid}-edge)`, backdropFilter: `url(#${uid}-bend)` }}
      />

      <svg className="bg-glaze" width="100%" height="100%" focusable="false">
        <path d={perimeter} fill={`url(#${uid}-gem)`} opacity=".20" />
        <path d={lensEdge} fillRule="evenodd" fill={`url(#${uid}-gem)`} opacity=".48" />
        <path
          className="bg-bevel-glint"
          d={panelLensPath(width, height, cut, bevel * 0.34)}
          fill="none"
          stroke={`url(#${uid}-rim)`}
          strokeWidth={bevel * 0.28}
          opacity=".46"
        />
      </svg>

      <div className="bg-face" style={{ clipPath: `url(#${uid}-shape)` }}>
        <div className="bg-reflections" />
      </div>

      <div className="bg-refraction" style={{ clipPath: `url(#${uid}-edge)` }} />

      <svg className="bg-rim" width="100%" height="100%" focusable="false">
        <path d={perimeter} fill="none" stroke={`url(#${uid}-rim)`} strokeWidth="1.4" />
        <path d={innerEdge} fill="none" stroke={`url(#${uid}-rim)`} strokeOpacity=".34" strokeWidth=".8" />
      </svg>

      {(["tl", "br"] as const).map((corner) => (
        <div key={corner} className={`bg-shard bg-shard--${corner}`}>
          <svg viewBox="0 0 56 56" focusable="false">
            <path d={SHARD_PATH} fill={`url(#${uid}-gem)`} stroke={`url(#${uid}-rim)`} strokeWidth="1.3" />
            <path
              d="M 6 35 V 18 Q 6 6 18 6 H 34"
              fill="none"
              stroke={r0}
              strokeOpacity=".42"
              strokeWidth=".8"
            />
          </svg>
        </div>
      ))}
    </div>
  );

  const innerContent = (
    <>
      {opticsLayer}
      <div className={`bg-content ${contentClassName}`}>{children}</div>
    </>
  );

  return (
    <div
      ref={stageRef}
      className={`bg-stage ${className}`}
      style={{ "--bg-glare-strength": glare } as CSSProperties}
    >
      {as === "button" ? (
        <button
          ref={surfaceRef as React.RefObject<HTMLButtonElement>}
          type="button"
          disabled={disabled}
          onClick={onClick}
          style={panelVars}
          data-interactive={!disabled}
          className={`bg-card group w-full text-left ${disabled ? "cursor-not-allowed opacity-50" : "cursor-pointer"}`}
        >
          {innerContent}
        </button>
      ) : as === "section" ? (
        <section
          ref={surfaceRef as React.RefObject<HTMLElement>}
          style={panelVars}
          data-interactive="false"
          className="bg-card w-full"
        >
          {innerContent}
        </section>
      ) : (
        <div
          ref={surfaceRef as React.RefObject<HTMLDivElement>}
          style={panelVars}
          data-interactive="false"
          className="bg-card w-full"
        >
          {innerContent}
        </div>
      )}
    </div>
  );
}

const beveledPanelStyles = `
.bg-stage {
  min-width: 0;
  color-scheme: dark;
  perspective: 1100px;
  perspective-origin: center;
}
.bg-card {
  position: relative;
  display: block;
  width: 100%;
  height: 100%;
  border: 0;
  padding: 0;
  background: transparent;
  transform: rotateX(var(--bg-pitch, 0deg)) rotateY(var(--bg-yaw, 0deg));
  transform-style: preserve-3d;
  transition: transform 240ms cubic-bezier(.2,.72,.25,1), filter 200ms ease;
  -webkit-font-smoothing: antialiased;
}
.bg-card[data-interactive="true"]:hover {
  filter: drop-shadow(0 16px 32px var(--bg-hover-glow));
}
.bg-card[data-interactive="true"]:focus-visible {
  outline: 2px solid rgba(217, 199, 167, 0.85);
  outline-offset: 4px;
  border-radius: 18px;
}
.bg-optics, .bg-back-rim, .bg-bent-light, .bg-shell, .bg-glaze, .bg-face, .bg-refraction, .bg-rim {
  position: absolute;
  inset: 0;
  pointer-events: none;
}
.bg-optics { transform-style: preserve-3d; }
.bg-back-rim { transform: translateZ(-7px); overflow: visible; }
.bg-bevel-glint { filter: blur(1.3px); }
.bg-defs { position: absolute; }
.bg-shell {
  background:
    radial-gradient(ellipse at 52% 44%, var(--bg-shell-center), transparent 82%),
    linear-gradient(130deg, var(--bg-shell-start), var(--bg-shell-mid) 48%, rgba(7, 18, 38, 0.80) 78%, var(--bg-shell-end));
  -webkit-backdrop-filter: blur(8px) saturate(128%);
  backdrop-filter: blur(8px) saturate(128%);
}
.bg-shell::after {
  content: "";
  position: absolute;
  inset: 0;
  opacity: .018;
  background-image: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='120' height='120' viewBox='0 0 120 120'%3E%3Cfilter id='a'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='.8' numOctaves='3' stitchTiles='stitch'/%3E%3C/filter%3E%3Cpath fill='white' opacity='.85' filter='url(%23a)' d='M0 0h120v120H0z'/%3E%3C/svg%3E");
}
.bg-face { overflow: hidden; }
.bg-reflections {
  position: absolute;
  inset: 0;
  opacity: var(--bg-glare-strength, 1);
  mask-image: radial-gradient(ellipse 62% 72% at 50% 49%, #0006 12%, #000a 62%, #000 99%);
}
.bg-reflections::before, .bg-reflections::after {
  content: "";
  position: absolute;
  inset: -26%;
  transition: transform 240ms cubic-bezier(.2,.72,.25,1);
}
.bg-reflections::before {
  background:
    radial-gradient(ellipse 90% 112% at 3% -10%, transparent 55%, #789bc722 58%, #c4d9f444 61.2%, #edf6ff75 62.3%, #b7d6ff34 62.8%, #24364f26 63.8%, transparent 68%),
    linear-gradient(118deg, transparent 24%, #b5cbea1e 30%, #e6f1ff34 34.3%, #34507810 34.8%, transparent 42%);
  transform: translate(calc((50% - var(--bg-light-x, 26%)) * .36), calc((50% - var(--bg-light-y, 30%)) * .22))
    rotate(calc(var(--bg-light-yaw, 0deg) * -.32));
}
.bg-reflections::after {
  background: radial-gradient(ellipse 92% 76% at 103% 110%, transparent 54%, #0b183b36 58.5%, #89aed539 60.2%, #e2efff58 60.8%, #a3b8dc1e 62.3%, transparent 65.5%);
  transform: translate(calc((var(--bg-light-x, 26%) - 50%) * .26), calc((var(--bg-light-y, 30%) - 50%) * .18))
    rotate(calc(var(--bg-light-pitch, 0deg) * .42));
}
.bg-refraction {
  opacity: var(--bg-glare-strength, 1);
  background:
    radial-gradient(ellipse 46% 36% at var(--bg-light-x, 26%) var(--bg-light-y, 30%), #eef9ff82, #9fbde82e 48%, transparent 100%),
    radial-gradient(ellipse 40% 30% at calc(100% - var(--bg-light-x, 26%)) calc(100% - var(--bg-light-y, 30%)), #c9ddfb3d, transparent),
    linear-gradient(125deg, #daeaff12, #12284e26 43%, #d8ecff14 83%, transparent);
}
.bg-shard {
  position: absolute;
  translate: 0 0 7px;
  width: var(--bg-shard-size);
  height: var(--bg-shard-size);
  filter: drop-shadow(0 4px 8px rgba(3, 10, 24, 0.72));
  transition: transform 240ms cubic-bezier(.2,.72,.25,1);
}
.bg-shard svg { display: block; width: 100%; height: 100%; }
.bg-shard--tl { left: 0; top: 0; }
.bg-shard--br { right: 0; bottom: 0; }
.bg-shard--br svg { transform: rotate(180deg); }
.bg-card[data-interactive="true"]:hover .bg-shard--tl { transform: translate(-1.5px, -1.5px); }
.bg-card[data-interactive="true"]:hover .bg-shard--br { transform: translate(1.5px, 1.5px); }
.bg-content {
  position: relative;
  z-index: 1;
  transform: translateZ(.02px);
}
@media (hover: none) {
  .bg-card { transform: none; }
}
@media (prefers-reduced-motion: reduce) {
  .bg-card { transform: none; transition: none; }
  .bg-shard { translate: none; transition: none; }
  .bg-back-rim { transform: none; }
}
`;
