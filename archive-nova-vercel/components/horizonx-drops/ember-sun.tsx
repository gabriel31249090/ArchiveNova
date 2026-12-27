'use client';

import { useEffect, useRef, type CSSProperties } from 'react';
import { buildEmberSun, DEFAULT_EMBER_SUN_CONFIG, type EmberSunConfig, type EmberSunHandle } from './ember-sun.engine.js';

export interface EmberSunProps {
  /** Radius as a share of the short side, 0.16 to 0.36. */
  size?: number;
  /** Flame height, 0.4 to 1.6. */
  flames?: number;
  /** Rising embers, 0 to 2. */
  embers?: number;
  /** Ripples landing on the rim, 0 to 2. */
  ripples?: number;
  background?: string;
  /** Colour of the core that glows between the crust plates. */
  core?: string;
  /** 0.2 to 2. */
  speed?: number;
  paused?: boolean;
  /** The flames lean toward the pointer and a press sends a ripple. */
  interactive?: boolean;
  className?: string;
  style?: CSSProperties;
}

const clamp = (value: number | undefined, min: number, max: number, fallback: number) =>
  typeof value === 'number' && Number.isFinite(value) ? Math.min(max, Math.max(min, value)) : fallback;

function toConfig(props: EmberSunProps): Partial<EmberSunConfig> {
  const d = DEFAULT_EMBER_SUN_CONFIG;
  return {
    size: clamp(props.size, 0.16, 0.36, d.size),
    flames: clamp(props.flames, 0.4, 1.6, d.flames),
    embers: clamp(props.embers, 0, 2, d.embers),
    ripples: clamp(props.ripples, 0, 2, d.ripples),
    background: props.background ?? d.background,
    core: props.core ?? d.core,
    speed: clamp(props.speed, 0.2, 2, d.speed),
    animate: !props.paused,
    interactive: props.interactive ?? true
  };
}

const CSS = `
.esn-viewport{position:relative;box-sizing:border-box;width:100%;height:100%;overflow:hidden;isolation:isolate;container-type:size;touch-action:manipulation}
.esn-stage{position:absolute;inset:0}
.esn-viewport[data-fallback] .esn-stage::before{content:"";position:absolute;left:50%;top:50%;width:60cqmin;height:60cqmin;transform:translate(-50%,-50%);border-radius:50%;background:#0b0809;box-shadow:0 0 0 2px #ffd2a0,0 0 18px 6px #ff5a1f,0 0 90px 24px rgba(255,90,31,.35)}
.esn-status{position:absolute;inset:0;display:grid;place-items:center;padding:24px;color:#b4b4bc;font:14px/1.5 system-ui,sans-serif;text-align:center;pointer-events:none}
.esn-status:empty{display:none}
`;

/** A burning sun drawn per pixel in one WebGL shader: a ring of fire round a cracked, turning crust. Fills its parent. */
export function EmberSun({ className, style, ...props }: EmberSunProps) {
  const root = useRef<HTMLDivElement>(null);
  const engine = useRef<EmberSunHandle | null>(null);
  const config = toConfig(props);
  const latest = useRef(config);
  const key = JSON.stringify(config);

  // Declared before the mount effect so a remount always starts from the newest props.
  useEffect(() => {
    latest.current = config;
    engine.current?.update(config);
  }, [key]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    const handle = buildEmberSun(root.current!, latest.current);
    engine.current = handle;
    return () => { handle(); engine.current = null; };
  }, []);

  return (
    <>
      <style href="hx-drops-ember-sun" precedence="default">{CSS}</style>
      <div
        ref={root}
        className={className ? `esn-viewport ${className}` : 'esn-viewport'}
        style={{ background: config.background, ...style }}
      >
        <div className="esn-stage" />
        <span className="esn-status" role="status" />
      </div>
    </>
  );
}

export default EmberSun;
