// src/render/circuitSvg.ts
import type { PlayingState } from '../state/gameState.js';
import type { TestPoint } from '../simulation/types.js';

const TP_POSITIONS: Record<TestPoint, { x: number; y: number; label: string }> = {
  TP1: { x: 60,  y: 100, label: 'TP1\nBAT+' },
  TP2: { x: 190, y: 100, label: 'TP2' },
  TP3: { x: 310, y: 100, label: 'TP3' },
  TP4: { x: 430, y: 100, label: 'TP4' },
  TP5: { x: 580, y: 100, label: 'TP5' },
  TP6: { x: 720, y: 100, label: 'TP6\nGND' },
};

const ALL_TPS = Object.keys(TP_POSITIONS) as TestPoint[];

export function renderCircuitSvg(
  el: HTMLElement,
  playing: PlayingState,
  dispatch: (e: any) => void
): void {
  const { red, black } = playing.probes;

  const tpCircles = ALL_TPS.map(tp => {
    const pos = TP_POSITIONS[tp]!;
    const isRed = red === tp;
    const isBlack = black === tp;
    const fill = isRed ? '#e55' : isBlack ? '#333' : '#8a7a5a';
    const label = isRed ? 'R' : isBlack ? 'B' : tp;
    return `
      <circle
        cx="${pos.x}" cy="${pos.y}" r="18"
        fill="${fill}" stroke="#c8b48a" stroke-width="2"
        role="button"
        tabindex="0"
        aria-label="Test Point ${tp}"
        data-tp="${tp}"
        class="tp-hit"
      />
      <text x="${pos.x}" y="${pos.y + 5}" text-anchor="middle" font-size="14" fill="#f0e8d0" font-family="monospace" pointer-events="none">${label}</text>
    `;
  }).join('');

  el.innerHTML = `
    <svg viewBox="0 0 800 200" width="100%" height="auto" role="img" aria-label="Circuit diagram">
      <text x="10" y="18" font-size="14" fill="#c8b48a" font-family="monospace">(placeholder)</text>
      <!-- Wire lines -->
      <line x1="60" y1="100" x2="190" y2="100" stroke="#c8b48a" stroke-width="2"/>
      <text x="125" y="82" text-anchor="middle" font-size="14" fill="#a09070" font-family="monospace">W1</text>
      <line x1="190" y1="100" x2="310" y2="100" stroke="#c8b48a" stroke-width="2"/>
      <text x="250" y="82" text-anchor="middle" font-size="14" fill="#a09070" font-family="monospace">SW1</text>
      <line x1="310" y1="100" x2="430" y2="100" stroke="#c8b48a" stroke-width="2"/>
      <text x="370" y="82" text-anchor="middle" font-size="14" fill="#a09070" font-family="monospace">W2</text>
      <line x1="430" y1="100" x2="580" y2="100" stroke="#c8b48a" stroke-width="2"/>
      <text x="505" y="82" text-anchor="middle" font-size="14" fill="#a09070" font-family="monospace">LAMP1 100&#x3A9;</text>
      <line x1="580" y1="100" x2="720" y2="100" stroke="#c8b48a" stroke-width="2"/>
      <text x="650" y="82" text-anchor="middle" font-size="14" fill="#a09070" font-family="monospace">W3</text>
      <!-- Battery symbol -->
      <line x1="60" y1="68" x2="60" y2="100" stroke="#c8b48a" stroke-width="2"/>
      <line x1="48" y1="68" x2="72" y2="68" stroke="#c8b48a" stroke-width="3"/>
      <line x1="54" y1="62" x2="66" y2="62" stroke="#c8b48a" stroke-width="1.5"/>
      <text x="60" y="55" text-anchor="middle" font-size="14" fill="#a09070" font-family="monospace">9V</text>
      <!-- Ground symbol -->
      <line x1="720" y1="100" x2="720" y2="132" stroke="#c8b48a" stroke-width="2"/>
      <line x1="708" y1="132" x2="732" y2="132" stroke="#c8b48a" stroke-width="2"/>
      <line x1="712" y1="138" x2="728" y2="138" stroke="#c8b48a" stroke-width="1.5"/>
      <line x1="716" y1="144" x2="724" y2="144" stroke="#c8b48a" stroke-width="1"/>
      ${tpCircles}
    </svg>
  `;

  el.querySelectorAll<HTMLElement>('.tp-hit').forEach(circle => {
    const tp = circle.dataset['tp'] as TestPoint;
    const handler = () => dispatch({ type: 'TEST_POINT_CLICKED', tp });
    circle.addEventListener('click', handler);
    circle.addEventListener('keydown', (e: KeyboardEvent) => {
      if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); handler(); }
    });
  });
}
