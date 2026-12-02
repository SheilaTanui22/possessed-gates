// src/gates/atmosphere.ts
// Pure mapping from candles and status to presentation values.
// Darkness is for the ENVIRONMENT only (scene, vignette); it must never reduce
// the contrast or legibility of controls, evidence, or text. The input type
// deliberately excludes the hidden behavior and GateState.

export type AtmosphereStage = 'moonlit' | 'dim' | 'near-dark' | 'dark' | 'dispelled' | 'haunted';

export interface Atmosphere {
  stage: AtmosphereStage;
  darkness: number;
  ghostOpacity: number;
  ghostScale: number;
  skeletonOpacity: number;
  mistOpacity: number;
  moonOpacity: number;
  reducedScares: boolean;
}

export const ZERO_CANDLE_MESSAGE =
  'The candles are out. Your evidence remains. Identify the rule.';

type Base = Omit<Atmosphere, 'reducedScares'>;

const BY_CANDLES: readonly Base[] = [
  { stage: 'dark', darkness: 1, ghostOpacity: 0.95, ghostScale: 1.6, skeletonOpacity: 0.9, mistOpacity: 0.55, moonOpacity: 0.15 },
  { stage: 'near-dark', darkness: 0.8, ghostOpacity: 0.8, ghostScale: 1.35, skeletonOpacity: 0.65, mistOpacity: 0.45, moonOpacity: 0.45 },
  { stage: 'dim', darkness: 0.45, ghostOpacity: 0.55, ghostScale: 1.15, skeletonOpacity: 0.35, mistOpacity: 0.35, moonOpacity: 0.75 },
  { stage: 'moonlit', darkness: 0.05, ghostOpacity: 0.3, ghostScale: 1.0, skeletonOpacity: 0.15, mistOpacity: 0.25, moonOpacity: 1 },
];

export function atmosphereFor(input: {
  candles: number;
  status: 'active' | 'won' | 'lost';
  reducedScares: boolean;
}): Atmosphere {
  const c = Number.isFinite(input.candles)
    ? Math.min(3, Math.max(0, Math.floor(input.candles)))
    : 0;
  const base = BY_CANDLES[c] as Base;
  let a: Base;
  if (input.status === 'won') {
    a = {
      stage: 'dispelled',
      darkness: 0,
      ghostOpacity: 0,
      ghostScale: base.ghostScale,
      skeletonOpacity: 0.15,
      mistOpacity: 0.2,
      moonOpacity: 1,
    };
  } else if (input.status === 'lost') {
    const oneCandle = BY_CANDLES[1] as Base;
    a = {
      ...base,
      stage: 'haunted',
      ghostOpacity: Math.max(base.ghostOpacity, oneCandle.ghostOpacity),
    };
  } else {
    a = { ...base };
  }
  if (input.reducedScares) {
    a = {
      ...a,
      ghostOpacity: a.ghostOpacity * 0.6,
      skeletonOpacity: a.skeletonOpacity * 0.6,
      ghostScale: 1,
    };
  }
  return { ...a, reducedScares: input.reducedScares };
}
