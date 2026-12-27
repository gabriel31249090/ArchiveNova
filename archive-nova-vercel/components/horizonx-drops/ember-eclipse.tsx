'use client';

import { useEffect, useRef, type CSSProperties } from 'react';
import { buildEmberEclipse, DEFAULT_EMBER_ECLIPSE_CONFIG, type EmberEclipseConfig, type EmberEclipseHandle } from './ember-eclipse.engine.js';

export interface EmberEclipseProps {
  /** Radius as a share of the short side, 0.16 to 0.36. */
  size?: number;
  /** Flame height, 0.4 to 1.6. */
  flames?: number;
  /** Rising embers, 0 to 2. */
  embers?: number;
  /** Ripples landing on the rim, 0 to 2. */
  ripples?: number;
  background?: string;
  /** Colour of the flat disc covering the sun. */
  disc?: string;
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

function toConfig(props: EmberEclipseProps): Partial<EmberEclipseConfig> {
  const d = DEFAULT_EMBER_ECLIPSE_CONFIG;
  return {
    size: clamp(props.size, 0.16, 0.36, d.size),
    flames: clamp(props.flames, 0.4, 1.6, d.flames),
    embers: clamp(props.embers, 0, 2, d.embers),
    ripples: clamp(props.ripples, 0, 2, d.ripples),
    background: props.background ?? d.background,
    disc: props.disc ?? d.disc,
    speed: clamp(props.speed, 0.2, 2, d.speed),
    animate: !props.paused,
    interactive: props.interactive ?? true
  };
}

const CSS = `
.eec-viewport{position:relative;box-sizing:border-box;width:100%;height:100%;overflow:hidden;isolation:isolate;container-type:size;touch-action:manipulation}
.eec-stage{position:absolute;inset:0}
.eec-viewport[data-fallback] .eec-stage::before{content:"";position:absolute;left:50%;top:50%;width:60cqmin;height:60cqmin;transform:translate(-50%,-50%);border-radius:50%;background:var(--eec-disc,#010102);box-shadow:0 0 0 2px #ffd2a0,0 0 18px 6px #ff5a1f,0 0 90px 24px rgba(255,90,31,.35)}
.eec-status{position:absolute;inset:0;display:grid;place-items:center;padding:24px;color:#b4b4bc;font:14px/1.5 system-ui,sans-serif;text-align:center;pointer-events:none}
.eec-status:empty{display:none}
`;

/** A burning eclipse drawn per pixel in one WebGL shader: Ember Sun's fire round a flat disc. Fills its parent. */
export function EmberEclipse({ className, style, ...props }: EmberEclipseProps) {
  const root = useRef<HTMLDivElement>(null);
  const engine = useRef<EmberEclipseHandle | null>(null);
  const config = toConfig(props);
  const latest = useRef(config);
  const key = JSON.stringify(config);

  // Declared before the mount effect so a remount always starts from the newest props.
  useEffect(() => {
    latest.current = config;
    engine.current?.update(config);
  }, [key]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    const handle = buildEmberEclipse(root.current!, latest.current);
    engine.current = handle;
    return () => { handle(); engine.current = null; };
  }, []);

  return (
    <>
      <style href="hx-drops-ember-eclipse" precedence="default">{CSS}</style>
      <div
        ref={root}
        className={className ? `eec-viewport ${className}` : 'eec-viewport'}
        style={{ background: config.background, '--eec-disc': config.disc, ...style } as CSSProperties}
      >
        <div className="eec-stage" />
        <span className="eec-status" role="status" />
      </div>
    </>
  );
}

export default EmberEclipse;
