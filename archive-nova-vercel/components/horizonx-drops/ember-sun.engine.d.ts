// Types for ember-sun.engine.js (the engine itself is plain JavaScript).
export interface EmberSunConfig {
  viewportWidth: number;
  viewportHeight: number;
  size: number;
  background: string;
  core: string;
  flames: number;
  embers: number;
  ripples: number;
  speed: number;
  animate: boolean;
  interactive: boolean;
}

export interface EmberSunHandle {
  (): void;
  update(next: Partial<EmberSunConfig>): void;
}

export const DEFAULT_EMBER_SUN_CONFIG: EmberSunConfig;
export function buildEmberSun(root: HTMLElement, config: Partial<EmberSunConfig>): EmberSunHandle;
