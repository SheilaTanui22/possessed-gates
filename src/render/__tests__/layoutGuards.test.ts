// src/render/__tests__/layoutGuards.test.ts
import { describe, it, expect } from 'vitest';
import type { GameMode, GameState, PlayingState } from '../../state/gameState.js';
import { reduceApp } from '../../state/flow.js';
import type { AppEvent, FlowContext } from '../../state/flow.js';
import { DIALOG_IDS } from '../../state/workshop.js';
import { dialogView } from '../dialogs.js';
import { renderCircuitSvg } from '../circuitSvg.js';
import { renderMultimeter } from '../multimeter.js';
import { renderEvidenceLog } from '../evidenceLog.js';
import { renderDiagnosisPanel } from '../diagnosisPanel.js';
import { renderCandleIndicator } from '../candleIndicator.js';
import { renderSplash } from '../screens/splash.js';
import { renderFailure } from '../screens/failure.js';
import { renderSuccess } from '../screens/success.js';
import { renderEnded } from '../screens/ended.js';

function fakeEl(): HTMLElement {
  return {
    innerHTML: '',
    querySelector: () => null,
    querySelectorAll: () => [],
  } as unknown as HTMLElement;
}
const noop = () => undefined;

function go(mode: GameMode, state: GameState, ...events: AppEvent[]): GameState {
  const c: FlowContext = { mode, difficulty: 'easy', rng: () => 0 };
  return events.reduce<GameState>((s, e) => reduceApp(s, e, c), state);
}

const splash: GameState = { screen: 'splash' };
const modes: GameMode[] = ['challenge', 'learning'];

function measured(mode: GameMode): GameState {
  return go(
    mode,
    splash,
    { type: 'ENTER_WORKSHOP' },
    { type: 'TEST_POINT_CLICKED', tp: 'TP2' },
    { type: 'TEST_POINT_CLICKED', tp: 'TP6' },
    { type: 'MEASURE' },
  );
}

function wrong(mode: GameMode, state: GameState): GameState {
  return go(mode, state, { type: 'DIAGNOSIS_SELECTED', fault: 'F2' }, { type: 'DIAGNOSIS_SUBMITTED' });
}

function playingOf(state: GameState): PlayingState {
  if (state.screen === 'splash') throw new Error('expected a round');
  return state.playing;
}

interface Sample { name: string; html: string }

function collect(): { samples: Sample[]; circuit: string[]; log: string } {
  const samples: Sample[] = [];
  const circuit: string[] = [];
  let log = '';

  for (const mode of modes) {
    const state = measured(mode);
    const playing = playingOf(state);

    let el = fakeEl();
    renderCircuitSvg(el, playing, noop);
    samples.push({ name: `circuit ${mode}`, html: el.innerHTML });
    circuit.push(el.innerHTML);

    el = fakeEl();
    renderMultimeter(el, playing, noop);
    samples.push({ name: `multimeter ${mode}`, html: el.innerHTML });

    el = fakeEl();
    renderEvidenceLog(el, playing);
    samples.push({ name: `evidence ${mode}`, html: el.innerHTML });
    log += el.innerHTML;

    el = fakeEl();
    renderDiagnosisPanel(el, playing, noop);
    samples.push({ name: `diagnosis ${mode}`, html: el.innerHTML });

    el = fakeEl();
    renderSplash(el, mode, 'easy', noop);
    samples.push({ name: `splash ${mode}`, html: el.innerHTML });

    const failed = wrong(mode, state);
    if (failed.screen === 'failure') {
      el = fakeEl();
      renderFailure(el, failed, noop);
      samples.push({ name: `failure ${mode}`, html: el.innerHTML });
    }

    const won = go(mode, state, { type: 'DIAGNOSIS_SELECTED', fault: 'F1' }, { type: 'DIAGNOSIS_SUBMITTED' });
    if (won.screen === 'success') {
      el = fakeEl();
      renderSuccess(el, won, noop);
      samples.push({ name: `success ${mode}`, html: el.innerHTML });
    }

    const states: GameState[] = [state, failed, won];
    if (mode === 'challenge') {
      const ended = wrong(mode, go(mode, failed, { type: 'RETRY' }));
      if (ended.screen === 'ended') {
        el = fakeEl();
        renderEnded(el, ended, noop);
        samples.push({ name: `ended ${mode}`, html: el.innerHTML });
      }
      states.push(ended);
    } else {
      const explained = go(mode, failed, { type: 'SHOW_EXPLANATION' });
      if (explained.screen === 'ended') {
        el = fakeEl();
        renderEnded(el, explained, noop);
        samples.push({ name: `ended ${mode}`, html: el.innerHTML });
      }
      states.push(explained);
    }

    for (const s of [splash, ...states]) {
      for (const id of DIALOG_IDS) {
        const view = dialogView(id, s, mode);
        if (view !== null) samples.push({ name: `dialog ${id} ${mode} ${s.screen}`, html: view.bodyHtml });
      }
    }
  }

  const challenge = playingOf(measured('challenge'));
  const el = fakeEl();
  renderCandleIndicator(el, challenge);
  samples.push({ name: 'candles challenge', html: el.innerHTML });

  return { samples, circuit, log };
}

describe('layout guards', () => {
  const { samples, circuit, log } = collect();

  it('collects markup from every renderer', () => {
    expect(samples.length).toBeGreaterThan(10);
    for (const s of samples) expect(s.html.length, s.name).toBeGreaterThan(0);
  });

  it('never uses a font size below 14px / 0.875rem', () => {
    const re = /font-size\s*[:=]\s*"?\s*(\d+(?:\.\d+)?)\s*(px|rem)?/gi;
    for (const s of samples) {
      for (const m of s.html.matchAll(re)) {
        const value = Number(m[1]);
        const unit = (m[2] ?? '').toLowerCase();
        const min = unit === 'rem' ? 0.875 : 14;
        expect(value, `${s.name}: ${m[0]}`).toBeGreaterThanOrEqual(min);
      }
    }
  });

  it('never hides overflow', () => {
    const re = /overflow(-y)?\s*:\s*hidden/i;
    for (const s of samples) expect(re.test(s.html), s.name).toBe(false);
  });

  it('circuit SVG labels are at least 14', () => {
    for (const html of circuit) {
      const sizes = [...html.matchAll(/font-size="(\d+(?:\.\d+)?)"/g)].map(m => Number(m[1]));
      expect(sizes.length).toBeGreaterThan(0);
      expect(Math.max(...sizes)).toBeGreaterThanOrEqual(14);
      for (const size of sizes) expect(size).toBeGreaterThanOrEqual(14);
    }
  });

  it('evidence log entries carry no inline font size', () => {
    expect(log).toContain('log-entry');
    expect(/style\s*=\s*"[^"]*font/i.test(log)).toBe(false);
    expect(/style\s*=/i.test(log)).toBe(false);
  });
});
