'use client';

import { useEffect, useRef, type CSSProperties } from 'react';
import { buildOpalLoop, type OpalLoopConfig, type OpalLoopHandle } from './opal-loop.engine.js';

export interface OpalLoopProps {
  /** Sphere size, 0.5 to 1.5. */
  scale?: number;
  /** Glass tint. */
  color?: string;
  /** 0.04 to 0.5. */
  roughness?: number;
  /** 0 to 1. */
  transmission?: number;
  /** 0 to 1. */
  iridescence?: number;
  /** 0.5 to 2. */
  exposure?: number;
  /** Tilt in radians, -1.2 to 1.2. */
  tilt?: number;
  /** 0 to 2. */
  speed?: number;
  paused?: boolean;
  className?: string;
  style?: CSSProperties;
}

const DEFAULTS = { scale: 1, color: '#f6f5ff', roughness: 0.075, transmission: 0.9, iridescence: 1, exposure: 1.05, tilt: 0.38, speed: 1 };

const clamp = (value: number | undefined, min: number, max: number, fallback: number) =>
  typeof value === 'number' && Number.isFinite(value) ? Math.min(max, Math.max(min, value)) : fallback;

function toConfig(props: OpalLoopProps): OpalLoopConfig {
  return {
    scale: clamp(props.scale, 0.5, 1.5, DEFAULTS.scale),
    color: props.color ?? DEFAULTS.color,
    roughness: clamp(props.roughness, 0.04, 0.5, DEFAULTS.roughness),
    transmission: clamp(props.transmission, 0, 1, DEFAULTS.transmission),
    iridescence: clamp(props.iridescence, 0, 1, DEFAULTS.iridescence),
    exposure: clamp(props.exposure, 0.5, 2, DEFAULTS.exposure),
    tilt: clamp(props.tilt, -1.2, 1.2, DEFAULTS.tilt),
    speed: clamp(props.speed, 0, 2, DEFAULTS.speed),
    animate: !props.paused
  };
}

const CSS = `
.opal-viewport{position:relative;box-sizing:border-box;width:100%;height:100%;background:transparent;isolation:isolate}
.opal-canvas{display:block;width:100%;height:100%;background:transparent}
.opal-status{position:absolute;inset:0;display:grid;place-items:center;padding:24px;color:inherit;font:14px/1.5 system-ui,sans-serif;text-align:center;pointer-events:none}
.opal-status:empty{display:none}
`;

/** A twisted, iridescent glass loop rendered with three.js. Transparent background; fills its parent. */
export function OpalLoop({ className, style, ...props }: OpalLoopProps) {
  const root = useRef<HTMLDivElement>(null);
  const engine = useRef<OpalLoopHandle | null>(null);
  const config = toConfig(props);
  const latest = useRef(config);
  const key = JSON.stringify(config);

  // Declared before the mount effect so a remount always starts from the newest props.
  useEffect(() => {
    latest.current = config;
    engine.current?.update(config);
  }, [key]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    // The engine force-loses its WebGL context on destroy, so every mount gets a fresh canvas.
    const node = root.current!;
    const canvas = document.createElement('canvas');
    canvas.className = 'opal-canvas';
    canvas.setAttribute('role', 'img');
    canvas.setAttribute('aria-label', 'Animated opalescent glass loop');
    node.prepend(canvas);
    const handle = buildOpalLoop(node, latest.current);
    engine.current = handle;
    return () => { handle.destroy(); engine.current = null; canvas.remove(); };
  }, []);

  return (
    <>
      <style href="hx-drops-opal-loop" precedence="default">{CSS}</style>
      <div ref={root} className={className ? `opal-viewport ${className}` : 'opal-viewport'} style={style}>
        <span className="opal-status" role="status" />
      </div>
    </>
  );
}

export default OpalLoop;
