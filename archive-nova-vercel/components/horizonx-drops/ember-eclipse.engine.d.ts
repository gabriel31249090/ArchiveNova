// Types for ember-eclipse.engine.js (the engine itself is plain JavaScript).
export interface EmberEclipseConfig {
  viewportWidth: number;
  viewportHeight: number;
  size: number;
  background: string;
  disc: string;
  flames: number;
  embers: number;
  ripples: number;
  speed: number;
  animate: boolean;
  interactive: boolean;
}

export interface EmberEclipseHandle {
  (): void;
  update(next: Partial<EmberEclipseConfig>): void;
}

export const DEFAULT_EMBER_ECLIPSE_CONFIG: EmberEclipseConfig;
export function buildEmberEclipse(root: HTMLElement, config: Partial<EmberEclipseConfig>): EmberEclipseHandle;
