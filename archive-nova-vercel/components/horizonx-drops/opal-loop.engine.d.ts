// Types for opal-loop.engine.js (the engine itself is plain JavaScript).
export interface OpalLoopConfig {
  scale: number;
  color: string;
  roughness: number;
  transmission: number;
  iridescence: number;
  exposure: number;
  tilt: number;
  speed: number;
  animate: boolean;
}

export interface OpalLoopHandle {
  ready: Promise<void>;
  update(next: OpalLoopConfig): void;
  setTime(seconds: number): void;
  getState(): { elapsed: number; paused: boolean; drawCalls: number; triangles: number } | undefined;
  destroy(): void;
}

export function buildOpalLoop(root: HTMLElement, initial: OpalLoopConfig): OpalLoopHandle;
