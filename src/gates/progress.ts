// src/gates/progress.ts
// Campaign progress and presentation preferences. Never stores the hidden
// behavior or any round state.

import { GATE_IDS } from './logic.js';
import type { GateId } from './logic.js';
import type { Level } from './levels.js';

export interface CampaignProgress {
  unlocked: number;
  lastLevel: number;
  reducedScares: boolean;
  introSeen: boolean;
  seenGates: GateId[];
  soundOn: boolean;
  volume: number;
}

export const DEFAULT_VOLUME = 0.5;

export const DEFAULT_PROGRESS: CampaignProgress = {
  unlocked: 1,
  lastLevel: 1,
  reducedScares: false,
  introSeen: false,
  seenGates: [],
  soundOn: false,
  volume: DEFAULT_VOLUME,
};

function cleanVolume(v: unknown): number {
  return typeof v === 'number' && Number.isFinite(v) ? Math.min(1, Math.max(0, v)) : DEFAULT_VOLUME;
}

export interface StorageLike {
  getItem(k: string): string | null;
  setItem(k: string, v: string): void;
}

export const PROGRESS_KEY = 'hb:possessed-gates:v1';

const MAX_LEVEL = 7;

function defaults(): CampaignProgress {
  return { ...DEFAULT_PROGRESS, seenGates: [] };
}

function isPlainObject(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

function clampInt(n: number, lo: number, hi: number): number {
  return Math.min(hi, Math.max(lo, n));
}

export function validateProgress(raw: unknown): CampaignProgress {
  if (!isPlainObject(raw)) return defaults();
  const u = raw['unlocked'];
  const unlocked =
    typeof u === 'number' && Number.isInteger(u) && u >= 1 && u <= MAX_LEVEL ? u : 1;
  const l = raw['lastLevel'];
  const lastLevel =
    typeof l === 'number' && Number.isInteger(l) ? clampInt(l, 1, unlocked) : 1;
  const seen: GateId[] = [];
  const sg = raw['seenGates'];
  if (Array.isArray(sg)) {
    for (const g of sg as unknown[]) {
      if (typeof g === 'string' && (GATE_IDS as readonly string[]).includes(g)) {
        const id = g as GateId;
        if (!seen.includes(id)) seen.push(id);
      }
    }
  }
  return {
    unlocked,
    lastLevel,
    reducedScares: raw['reducedScares'] === true,
    introSeen: raw['introSeen'] === true,
    seenGates: seen,
    soundOn: raw['soundOn'] === true,
    volume: cleanVolume(raw['volume']),
  };
}

export function loadProgress(storage: StorageLike | null | undefined): CampaignProgress {
  if (!storage) return defaults();
  try {
    const text = storage.getItem(PROGRESS_KEY);
    if (text === null || text === undefined) return defaults();
    return validateProgress(JSON.parse(text) as unknown);
  } catch {
    return defaults();
  }
}

export function saveProgress(
  storage: StorageLike | null | undefined,
  p: CampaignProgress,
): boolean {
  if (!storage) return false;
  try {
    const clean = validateProgress(p);
    storage.setItem(PROGRESS_KEY, JSON.stringify(clean));
    return true;
  } catch {
    return false;
  }
}

export function defaultStorage(): StorageLike | null {
  try {
    if (typeof globalThis === 'undefined') return null;
    const ls = (globalThis as { localStorage?: unknown }).localStorage;
    if (
      ls !== undefined &&
      ls !== null &&
      typeof (ls as StorageLike).getItem === 'function' &&
      typeof (ls as StorageLike).setItem === 'function'
    ) {
      return ls as StorageLike;
    }
    return null;
  } catch {
    return null;
  }
}

export function recordWin(p: CampaignProgress, level: number): CampaignProgress {
  const lv = clampInt(Math.trunc(level), 1, MAX_LEVEL);
  const unlocked = Math.max(p.unlocked, Math.min(MAX_LEVEL, lv + 1));
  return {
    ...p,
    seenGates: p.seenGates.slice(),
    unlocked,
    lastLevel: Math.min(unlocked, lv + 1),
  };
}

export function markGatesSeen(p: CampaignProgress, gates: readonly GateId[]): CampaignProgress {
  const seen = p.seenGates.slice();
  for (const g of gates) if (!seen.includes(g)) seen.push(g);
  return { ...p, seenGates: seen };
}

export function unseenGates(p: CampaignProgress, level: Level): GateId[] {
  return level.introduces.filter((g) => !p.seenGates.includes(g));
}

export function setReducedScares(p: CampaignProgress, v: boolean): CampaignProgress {
  return { ...p, seenGates: p.seenGates.slice(), reducedScares: v };
}

export function setSound(p: CampaignProgress, on: boolean): CampaignProgress {
  return { ...p, seenGates: p.seenGates.slice(), soundOn: on };
}

export function setVolume(p: CampaignProgress, v: number): CampaignProgress {
  return { ...p, seenGates: p.seenGates.slice(), volume: cleanVolume(v) };
}

export function setLastLevel(p: CampaignProgress, level: number): CampaignProgress {
  const n = Number.isFinite(level) ? Math.trunc(level) : 1;
  return { ...p, seenGates: p.seenGates.slice(), lastLevel: clampInt(n, 1, p.unlocked) };
}

export function isUnlocked(p: CampaignProgress, level: number): boolean {
  return Number.isInteger(level) && level >= 1 && level <= p.unlocked;
}
