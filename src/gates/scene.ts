// src/gates/scene.ts
// Original inline SVG illustration (viewBox 640x360). Takes only visible state,
// never the hidden behavior or candidate list, so the scene cannot leak them.
// Animation is CSS-class driven (see gates.css). The mechanism art is identical
// in every state; only wrapper classes and atmosphere layers change.
//
// Layer order (bottom to top): background, moon, stars, gravestones, mist,
// skeletons, [ghost unless stage 'dark'], pumpkin bodies, DARKNESS OVERLAY,
// [ghost in stage 'dark'], EXTRA pale skeletons and mini ghosts (dark/haunted,
// not reduced scares; above the overlay so they stay visible), wires, pumpkin
// label plates, enclosure, lantern, candles, won particles. Everything readable
// sits above the overlay.

import type { Atmosphere } from './atmosphere.js';
import type { Bit } from './logic.js';

export interface SceneView {
  inputs: readonly Bit[];
  displayed: 'untested' | Bit;
  candles: number;
  revision: number;
  atmosphere: Atmosphere;
  animate?: boolean;
  /** Set by the view only after a round has ended. Never derived from the hidden behavior. */
  ended?: 'won' | 'lost';
  /**
   * 'svg' (default) draws the whole illustration. 'image' draws only the
   * mechanism (wires, pumpkins, enclosure, lantern, candles); room, ghost,
   * skeletons and darkness are image layers supplied by the view and CSS.
   */
  art?: 'svg' | 'image';
}

const INK = '#090D1A';
const DEEP = '#0F1426';
const PANEL = '#151B30';
const RAISED = '#202942';
const STEEL = '#8A94B8';
const TEXT = '#F4F7FF';
const IVORY = '#E8EEFF';
const BONE = '#D8DEEF';
const VIOLET = '#A78BFA';
const MINT = '#5EEAD4';
const WARM = '#FFD08A';
const ORANGE = '#FF9B54';

const IDS = ['a', 'b', 'c'] as const;
const PUMPKIN_X = 100;

function plate(x: number, y: number, w: number, label: string, cls: string): string {
  return (
    `<g class="${cls}"><rect x="${x}" y="${y}" width="${w}" height="20" rx="5" fill="${PANEL}" stroke="${STEEL}" stroke-width="1.5"/>` +
    `<text x="${x + w / 2}" y="${y + 15}" text-anchor="middle" font-size="14" font-weight="700" fill="${TEXT}">${label}</text></g>`
  );
}

function defs(): string {
  const stop = (o: number, c: string, op: number): string =>
    `<stop offset="${o}" stop-color="${c}" stop-opacity="${op}"/>`;
  return (
    `<defs>` +
    `<radialGradient id="pgs-pump" cx="0.4" cy="0.35" r="0.75">${stop(0, '#FFC48A', 1)}${stop(0.55, ORANGE, 1)}${stop(1, '#C2641F', 1)}</radialGradient>` +
    `<radialGradient id="pgs-pglow">${stop(0, WARM, 0.5)}${stop(1, WARM, 0)}</radialGradient>` +
    `<radialGradient id="pgs-glow">${stop(0, WARM, 0.7)}${stop(1, WARM, 0)}</radialGradient>` +
    `<radialGradient id="pgs-halo">${stop(0, IVORY, 0.35)}${stop(1, IVORY, 0)}</radialGradient>` +
    `<radialGradient id="pgs-restore">${stop(0, MINT, 0.35)}${stop(1, MINT, 0)}</radialGradient>` +
    `<linearGradient id="pgs-cloth" x1="0" y1="0" x2="0" y2="1">${stop(0, IVORY, 0.55)}${stop(0.55, VIOLET, 0.32)}${stop(1, VIOLET, 0)}</linearGradient>` +
    `<linearGradient id="pgs-cloth2" x1="0" y1="0" x2="1" y2="1">${stop(0, DEEP, 0.05)}${stop(0.6, DEEP, 0.45)}${stop(1, INK, 0.15)}</linearGradient>` +
    `<radialGradient id="pgs-void">${stop(0, INK, 1)}${stop(0.65, INK, 0.9)}${stop(1, INK, 0)}</radialGradient>` +
    `<linearGradient id="pgs-wall" x1="0" y1="0" x2="0" y2="1">${stop(0, '#1A1F3D', 1)}${stop(1, '#10152B', 1)}</linearGradient>` +
    `<linearGradient id="pgs-beam" x1="1" y1="0" x2="0" y2="1">${stop(0, IVORY, 0.9)}${stop(1, VIOLET, 0)}</linearGradient>` +
    `<radialGradient id="pgs-vig" cx="0.5" cy="0.5" r="0.75">${stop(0.55, '#000000', 0)}${stop(1, '#000000', 0.6)}</radialGradient>` +
    `<radialGradient id="pgs-cglow">${stop(0, WARM, 0.55)}${stop(1, WARM, 0)}</radialGradient>` +
    `</defs>`
  );
}

function pumpkinBody(cx: number, cy: number, on: boolean, id: string): string {
  const hole = on ? WARM : '#2A1608';
  const at = (dx: number, dy: number): string => `${cx + dx} ${cy + dy}`;
  const glow = on
    ? `<ellipse class="pg-pumpkin-glow" cx="${cx}" cy="${cy}" rx="58" ry="46" fill="url(#pgs-pglow)"/>`
    : '';
  const lobe = (dx: number, rx: number, ry: number): string =>
    `<ellipse cx="${cx + dx}" cy="${cy}" rx="${rx}" ry="${ry}" fill="url(#pgs-pump)" stroke="#C2641F" stroke-width="1.5"/>`;
  const ribs =
    `<path d="M${at(-10, -28)} q-7 28 0 56 M${at(10, -28)} q7 28 0 56 M${at(-29, -17)} q-5 17 0 34 M${at(29, -17)} q5 17 0 34" ` +
    `stroke="#8A3C0E" stroke-width="2" stroke-linecap="round" fill="none" opacity="0.9"/>`;
  // Dimensional shading: shadow in the lower lobes and a soft specular highlight.
  const shade =
    `<ellipse class="pg-pumpkin-shade" cx="${cx}" cy="${cy + 21}" rx="34" ry="9" fill="#7A3410" opacity="0.4"/>` +
    `<ellipse class="pg-pumpkin-spec" cx="${cx - 14}" cy="${cy - 18}" rx="9" ry="4.5" fill="#FFFFFF" opacity="0.28" transform="rotate(-28 ${cx - 14} ${cy - 18})"/>`;
  // Warm inner glow behind the carved holes (lit pumpkins only).
  const inner = on
    ? `<ellipse class="pg-hole-glow" cx="${cx}" cy="${cy + 2}" rx="32" ry="22" fill="url(#pgs-pglow)" opacity="0.9"/>`
    : '';
  const stem =
    `<path d="M${at(-4, -29)} q-1 -9 3 -13 q6 -2 9 3 q-3 3 -3 10 z" fill="#7A4A1E" stroke="#5A3512" stroke-width="1"/>`;
  const face =
    `<path class="pg-eye" d="M${at(-24, -4)} L${at(-15, -18)} L${at(-6, -5)} Z M${at(6, -6)} L${at(16, -19)} L${at(25, -3)} Z M${at(-3, 4)} L${at(3, 4)} L${at(0, -3)} Z" fill="${hole}"/>` +
    `<path class="pg-mouth" d="M${at(-26, 9)} L${at(-19, 6)} L${at(-14, 14)} L${at(-7, 7)} L${at(-1, 15)} L${at(6, 7)} L${at(12, 14)} L${at(19, 6)} L${at(27, 10)} Q${at(14, 30)} ${at(-26, 9)} Z" fill="${hole}"/>`;
  return (
    `<g class="pg-pumpkin pg-pumpkin-${id}" data-pumpkin="${id}" data-switch="${on ? 'on' : 'off'}">` +
    glow +
    lobe(-20, 19, 27) +
    lobe(20, 19, 27) +
    lobe(0, 21, 30) +
    shade +
    ribs +
    stem +
    inner +
    face +
    `</g>`
  );
}

function lantern(displayed: 'untested' | Bit): string {
  const state = displayed === 'untested' ? 'untested' : displayed === 1 ? 'on' : 'off';
  const label = state === 'untested' ? 'UNTESTED' : state === 'on' ? 'ON \u00B7 1' : 'OFF \u00B7 0';
  // Iron wall bracket with a scroll arm from the right, and a short chain.
  const bracket =
    `<g class="pg-lantern-bracket">` +
    `<rect x="518" y="-8" width="12" height="40" rx="3" fill="#2A3150" stroke="${STEEL}" stroke-width="1.5"/>` +
    `<circle cx="524" cy="-1" r="1.6" fill="${STEEL}"/><circle cx="524" cy="25" r="1.6" fill="${STEEL}"/>` +
    `<path d="M518 4 H434" stroke="#3A4468" stroke-width="5" stroke-linecap="round" fill="none"/>` +
    `<path d="M518 4 H434" stroke="${STEEL}" stroke-width="1.5" stroke-linecap="round" fill="none"/>` +
    `<path d="M518 14 Q500 14 496 4 M496 4 q-6 -9 -14 -4 q-5 4 0 8" stroke="${STEEL}" stroke-width="2" stroke-linecap="round" fill="none"/>` +
    `<circle cx="434" cy="4" r="3" fill="#3A4468" stroke="${STEEL}" stroke-width="1.5"/>` +
    `</g>`;
  const chain = [8, 14, 20, 26]
    .map((y) => `<ellipse cx="430" cy="${y}" rx="2.4" ry="3.2" fill="none" stroke="${STEEL}" stroke-width="1.5"/>`)
    .join('');
  const frame =
    bracket +
    chain +
    `<circle cx="430" cy="34" r="4" fill="none" stroke="${STEEL}" stroke-width="2"/>` +
    `<path d="M408 52 L430 38 L452 52 Z" fill="#3A4468" stroke="${STEEL}" stroke-width="2" stroke-linejoin="round"/>` +
    `<rect x="406" y="118" width="48" height="8" rx="3" fill="#3A4468" stroke="${STEEL}" stroke-width="2"/>`;
  const bars = [410, 423, 437, 450]
    .map((x) => `<path d="M${x} 52 V118" stroke="${STEEL}" stroke-width="2"/>`)
    .join('');
  let inner: string;
  if (state === 'on') {
    inner =
      `<ellipse class="pg-lantern-glow" cx="430" cy="88" rx="46" ry="52" fill="url(#pgs-glow)"/>` +
      `<rect class="pg-lantern-glass" x="410" y="52" width="40" height="66" fill="${WARM}" opacity="0.55"/>` +
      `<path d="M430 114 V106" stroke="#5A3512" stroke-width="2"/>` +
      `<path class="pg-lantern-flame" d="M430 108 C418 96 424 84 430 72 C436 84 442 96 430 108 Z" fill="${ORANGE}"/>` +
      `<path d="M430 106 C424 98 427 92 430 86 C433 92 436 98 430 106 Z" fill="${WARM}"/>`;
  } else if (state === 'off') {
    inner =
      `<rect class="pg-lantern-glass" x="410" y="52" width="40" height="66" fill="#2B3558" opacity="0.7"/>` +
      `<path d="M412 58 L448 112 M448 58 L412 112" stroke="#3A4468" stroke-width="1" opacity="0.7"/>` +
      `<path d="M430 114 V100" stroke="#4A5578" stroke-width="2"/>` +
      `<circle cx="430" cy="98" r="2.5" fill="#2A1608"/>`;
  } else {
    inner =
      `<ellipse cx="430" cy="88" rx="42" ry="48" fill="none" stroke="${VIOLET}" stroke-width="1.5" stroke-dasharray="5 5" opacity="0.5"/>` +
      `<rect class="pg-lantern-glass" x="410" y="52" width="40" height="66" fill="${RAISED}" opacity="0.75"/>` +
      `<rect x="412" y="56" width="36" height="58" rx="4" fill="none" stroke="${VIOLET}" stroke-width="1.5" stroke-dasharray="5 4"/>`;
  }
  return (
    `<g class="pg-lantern" data-lantern="${state}" transform="translate(90 10)">` +
    inner +
    bars +
    frame +
    plate(382, 134, 96, label, 'pg-lantern-label') +
    `</g>`
  );
}

function candle(index: number, lit: boolean, justOut: boolean): string {
  const x = 455 + index * 56;
  const mx = x + 7;
  const flame = lit
    ? `<path class="pg-flame" d="M${mx} 300 q-7 -10 0 -20 q7 10 0 20 z" fill="${ORANGE}"/>` +
      `<path d="M${mx} 299 q-3 -5 0 -10 q3 5 0 10 z" fill="${WARM}"/>`
    : justOut
      ? `<path class="pg-smoke" d="M${mx} 298 q-6 -8 0 -14 q6 -6 0 -14" stroke="#B8C2DC" stroke-width="2" fill="none" opacity="0.6"/>`
      : '';
  const cls = `pg-candle${lit ? '' : ' pg-candle--out'}${justOut ? ' pg-candle--just-out' : ''}`;
  return (
    `<g class="${cls}" data-lit="${lit ? 'true' : 'false'}">` +
    flame +
    `<path d="M${mx} 302 v-3" stroke="#4A5578" stroke-width="1.5"/>` +
    // small brass holder dish under the candle
    `<path class="pg-holder" d="M${x - 5} 330 Q${mx} 336 ${x + 19} 330 Z" fill="#B08A3E" stroke="#6E5420" stroke-width="1"/>` +
    `<ellipse cx="${mx}" cy="329.5" rx="12" ry="2.6" fill="#D2AA5A" stroke="#6E5420" stroke-width="1"/>` +
    `<path d="M${x + 19} 331 q6 0 6 -4" stroke="#B08A3E" stroke-width="1.5" fill="none" stroke-linecap="round"/>` +
    `<rect x="${x}" y="302" width="14" height="28" rx="2" fill="#F5EFD8" stroke="${VIOLET}" stroke-width="1.5"/>` +
    `<path d="M${x} 310 q4 6 7 0 q4 8 7 0" stroke="${VIOLET}" stroke-width="1.5" fill="none"/>` +
    `</g>`
  );
}

function ghostArt(gentle: boolean): string {
  const eyes = gentle
    ? `<path d="M305 50 q5 4 10 0 M325 50 q5 4 10 0" stroke="${INK}" stroke-width="2" stroke-linecap="round" fill="none" opacity="0.8"/>`
    : `<ellipse cx="310" cy="48" rx="5.5" ry="8.5" fill="url(#pgs-void)"/><ellipse cx="330" cy="48" rx="5.5" ry="8.5" fill="url(#pgs-void)"/>` +
      `<ellipse cx="320" cy="64" rx="3.5" ry="5" fill="url(#pgs-void)" opacity="0.7"/>`;
  const cloth = (d: string, fill: string, o: number): string =>
    `<path class="pg-ghost-cloth" d="${d}" fill="${fill}" opacity="${o}"/>`;
  return (
    // back layer: wide tattered silhouette
    cloth(
      'M320 8 C296 8 284 28 284 52 C284 70 270 82 258 98 C250 110 246 122 244 132 L252 128 L258 146 L270 128 L278 150 L290 130 L298 152 L312 132 L320 158 L330 132 L342 154 L352 130 L362 150 L372 128 L382 146 L390 126 L396 140 L398 132 C394 120 390 108 382 98 C370 82 356 70 356 52 C356 28 344 8 320 8 Z',
      'url(#pgs-cloth)',
      0.55,
    ) +
    // middle layer: narrower, uneven hem
    cloth(
      'M320 12 C300 12 290 30 290 52 C290 72 276 86 266 104 C258 118 256 132 258 146 L268 134 L274 154 L286 138 L296 160 L308 140 L318 150 L330 140 L342 158 L352 138 L364 154 L372 136 L382 148 C384 130 382 116 374 104 C364 86 350 72 350 52 C350 30 340 12 320 12 Z',
      'url(#pgs-cloth)',
      0.7,
    ) +
    // inner shading layer
    cloth(
      'M320 20 C304 22 296 40 298 58 C300 76 292 92 286 112 C282 126 284 140 288 150 C300 142 310 150 320 140 C330 150 342 142 352 150 C356 140 358 126 354 112 C348 92 340 76 342 58 C344 40 336 22 320 20 Z',
      'url(#pgs-cloth2)',
      0.75,
    ) +
    // front drape and sleeves
    cloth(
      'M296 96 C300 112 296 128 300 148 C310 136 316 138 322 150 C328 138 336 136 344 148 C346 128 342 112 346 96 C336 104 306 104 296 96 Z',
      'url(#pgs-cloth)',
      0.5,
    ) +
    cloth(
      'M270 90 C250 98 236 114 226 138 C222 150 228 156 232 148 C238 156 244 150 244 142 C250 124 262 112 276 104 Z M370 90 C390 98 404 114 414 138 C418 150 412 156 408 148 C402 156 396 150 396 142 C390 124 378 112 364 104 Z',
      'url(#pgs-cloth)',
      0.45,
    ) +
    // hood with a deep shadowed opening
    `<path d="M320 22 C304 22 298 40 300 56 C302 68 312 76 320 76 C328 76 338 68 340 56 C342 40 336 22 320 22 Z" fill="${DEEP}" opacity="0.92" stroke="${IVORY}" stroke-opacity="0.3"/>` +
    `<ellipse cx="320" cy="52" rx="16" ry="22" fill="${INK}" opacity="0.55"/>` +
    eyes +
    // folds following the drape
    `<path d="M308 80 C304 100 306 120 302 146 M320 82 C320 104 322 124 320 150 M332 80 C336 100 334 120 338 146 M282 70 C278 86 270 98 262 112 M358 70 C362 86 370 98 378 112" stroke="${DEEP}" stroke-width="2" stroke-linecap="round" fill="none" opacity="0.4"/>` +
    // trailing wisps below the hem
    `<path d="M280 146 C276 160 284 168 278 178 M310 156 C306 168 314 176 308 188 M340 156 C346 168 338 176 346 186 M366 148 C372 160 364 168 370 176" stroke="${IVORY}" stroke-width="1.5" stroke-linecap="round" fill="none" opacity="0.18"/>` +
    // rim light on the moon side
    `<path d="M338 14 C350 22 356 38 356 52 C356 70 370 82 382 98 C390 108 394 120 398 132" stroke="${IVORY}" stroke-width="1.5" stroke-linecap="round" fill="none" opacity="0.5"/>` +
    `<path d="M300 14 C318 4 336 14 330 24 M276 40 C262 34 256 44 264 50" stroke="${MINT}" stroke-width="1.5" stroke-linecap="round" fill="none" opacity="0.3"/>`
  );
}

function ghost(a: Atmosphere, ended: 'won' | 'lost' | undefined): string {
  const cls =
    'pg-ghost' + (ended === 'won' ? ' pg-ghost--free' : ended === 'lost' ? ' pg-ghost--settled' : '');
  const shift = ended === 'lost' ? 36 : 0;
  const s = a.ghostScale;
  const t = `translate(320 ${130 + shift}) scale(${s}) translate(-320 -130)`;
  return (
    `<g class="pg-ghost-wrap" opacity="${a.ghostOpacity}"><g transform="${t}">` +
    `<g class="${cls}"><g class="pg-ghost-body">${ghostArt(a.reducedScares)}</g></g></g></g>`
  );
}

function skeleton(x: number, y: number, s: number, flip: boolean, bone: string = BONE): string {
  const f = flip ? -1 : 1;
  const pale = bone !== BONE;
  return (
    `<g class="pg-skeleton" transform="translate(${x} ${y}) scale(${f * s} ${s})">` +
    (pale ? `<ellipse cx="0" cy="-20" rx="30" ry="40" fill="url(#pgs-halo)"/>` : '') +
    // skull with jaw
    `<circle cx="0" cy="-44" r="8" fill="${bone}"/>` +
    `<path d="M-5 -38 L-4 -33 H4 L5 -38 Z" fill="${bone}" stroke="${DEEP}" stroke-width="0.8"/>` +
    `<circle cx="-3" cy="-45" r="2" fill="${DEEP}"/><circle cx="3" cy="-45" r="2" fill="${DEEP}"/>` +
    `<path d="M-1 -41 L0 -39 L1 -41 Z M-2.5 -34 v2 M0 -34 v2 M2.5 -34 v2" stroke="${DEEP}" stroke-width="1" fill="${DEEP}"/>` +
    // spine and ribcage arcs
    `<path d="M0 -32 V-6" stroke="${bone}" stroke-width="2.5" stroke-linecap="round" fill="none"/>` +
    `<path d="M-9 -28 Q0 -22 9 -28 M-10 -22 Q0 -15 10 -22 M-9 -16 Q0 -9 9 -16 M-7 -10 Q0 -5 7 -10" stroke="${bone}" stroke-width="2" stroke-linecap="round" fill="none"/>` +
    `<path d="M-9 -28 Q-12 -18 -7 -10 M9 -28 Q12 -18 7 -10" stroke="${bone}" stroke-width="1.5" fill="none" opacity="0.7"/>` +
    // pelvis
    `<path d="M-10 -6 Q-12 2 -5 3 L0 -1 L5 3 Q12 2 10 -6 Q0 -2 -10 -6 Z" fill="${bone}"/>` +
    // arms and legs
    `<path d="M-8 -28 L-16 -16 L-10 -6 M8 -28 L16 -18 L22 -10 M-5 3 L-12 8 V16 M5 3 L12 8 V16" stroke="${bone}" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" fill="none"/>` +
    `<circle cx="-16" cy="-16" r="2" fill="${bone}"/><circle cx="16" cy="-6" r="2" fill="${bone}"/>` +
    `</g>`
  );
}

function miniGhost(x: number, y: number, s: number): string {
  return (
    `<g class="pg-extra-ghost" transform="translate(${x} ${y}) scale(${s})">` +
    `<ellipse cx="0" cy="-20" rx="30" ry="36" fill="url(#pgs-halo)"/>` +
    `<path d="M0 -40 C-14 -40 -18 -26 -18 -14 L-20 0 L-12 -6 L-6 2 L0 -6 L6 2 L12 -6 L20 0 L18 -14 C18 -26 14 -40 0 -40 Z" fill="${IVORY}" opacity="0.7"/>` +
    `<ellipse cx="-6" cy="-26" rx="2.5" ry="4" fill="${INK}"/><ellipse cx="6" cy="-26" rx="2.5" ry="4" fill="${INK}"/>` +
    `</g>`
  );
}

function skeletons(a: Atmosphere): string {
  return (
    `<g class="pg-skeletons" opacity="${a.skeletonOpacity}">` +
    skeleton(26, 352, 0.9, false) +
    skeleton(254, 354, 0.8, true) +
    skeleton(616, 352, 0.7, true) +
    `</g>`
  );
}

function extras(a: Atmosphere): string {
  if (!((a.stage === 'dark' || a.stage === 'haunted') && !a.reducedScares)) return '';
  return (
    `<g class="pg-extras" opacity="${a.skeletonOpacity}">` +
    skeleton(176, 352, 0.8, true, IVORY) +
    skeleton(415, 352, 0.8, false, IVORY) +
    miniGhost(214, 62, 0.8) +
    miniGhost(436, 66, 0.8) +
    `</g>`
  );
}

// x, y, dx, dy (drift), r, fill (around the ghost at 320,70)
const PARTICLES: ReadonlyArray<readonly [number, number, number, number, number, string]> = [
  [296, 30, -18, -26, 2.5, MINT],
  [344, 26, 16, -30, 2, VIOLET],
  [274, 60, -26, -18, 2, IVORY],
  [366, 56, 24, -20, 2.5, MINT],
  [256, 94, -24, -14, 2, VIOLET],
  [386, 94, 26, -12, 2, IVORY],
  [310, 18, -6, -34, 1.8, IVORY],
  [330, 40, 8, -28, 1.8, MINT],
  [290, 80, -20, -22, 2.2, VIOLET],
  [352, 76, 20, -24, 2.2, IVORY],
  [246, 122, -22, -10, 1.8, MINT],
  [398, 118, 22, -10, 1.8, VIOLET],
  [320, 14, 2, -36, 2, MINT],
];

function particles(): string {
  return (
    `<g class="pg-particles">` +
    PARTICLES.map(
      ([x, y, dx, dy, r, fill]) =>
        `<circle class="pg-particle" cx="${x}" cy="${y}" r="${r}" fill="${fill}" opacity="0.85" style="--pg-dx:${dx}px;--pg-dy:${dy}px"/>`,
    ).join('') +
    `</g>`
  );
}

function cobweb(mirror: boolean): string {
  const angles = [0, 18, 36, 54, 72, 90];
  const pt = (r: number, deg: number): string => {
    const rad = (deg * Math.PI) / 180;
    return `${(r * Math.cos(rad)).toFixed(1)} ${(r * Math.sin(rad)).toFixed(1)}`;
  };
  const strands = angles.map((d) => `M0 0 L${pt(96, d)}`).join(' ');
  const arcs = [28, 50, 72, 94]
    .map((r) =>
      angles
        .slice(1)
        .map((d, i) => `M${pt(r, angles[i] as number)} Q${pt(r * 0.86, (d + (angles[i] as number)) / 2)} ${pt(r, d)}`)
        .join(' '),
    )
    .join(' ');
  return (
    `<g transform="${mirror ? 'translate(640 0) scale(-1 1)' : 'translate(0 0)'}">` +
    `<g class="pg-cobweb" opacity="0.32" fill="none" stroke="${IVORY}" stroke-linecap="round">` +
    `<path d="${strands}" stroke-width="0.9"/><path d="${arcs}" stroke-width="0.7"/>` +
    `</g></g>`
  );
}

function backdrop(a: Atmosphere): string {
  const star = (x: number, y: number, r: number): string =>
    `<circle cx="${x}" cy="${y}" r="${r}" fill="#B8C2DC" opacity="0.45"/>`;
  const stone = (x: number, w: number, h: number): string =>
    `<path d="M${x} 342 V${342 - h} q${w / 2} -${w / 2} ${w} 0 V342 z" fill="${DEEP}" stroke="${PANEL}" stroke-width="1.5"/>`;
  const planks = [64, 128, 192, 256, 320, 384, 448, 512, 576]
    .map((x) => `M${x} 0 V300`)
    .join(' ');
  const wall =
    `<g class="pg-room-wall">` +
    `<rect width="640" height="300" fill="url(#pgs-wall)"/>` +
    `<path d="${planks}" stroke="${INK}" stroke-width="1.5" opacity="0.45" fill="none"/>` +
    `<path d="M30 40 V120 M92 180 V250 M160 20 V90 M230 150 V230 M300 60 V130 M350 200 V280 M420 30 V100 M480 170 V240 M540 190 V270" stroke="${VIOLET}" stroke-width="1" opacity="0.08" fill="none"/>` +
    `<path d="M40 0 L48 30 L42 52 L52 84 M200 300 L206 270 L198 244 L208 216 M460 0 L452 26 L458 50 M110 120 L122 132 L118 150 M330 250 L340 262 L336 280" stroke="${INK}" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" fill="none" opacity="0.6"/>` +
    `<path d="M48 30 L60 36 M52 84 L40 92 M206 270 L216 274" stroke="${INK}" stroke-width="1" fill="none" opacity="0.45"/>` +
    `<path d="M556 150 V50 Q556 8 590 8 Q624 8 624 50 V150 Z" fill="#141A3A"/>` +
    `</g>`;
  const windowFrame =
    `<g class="pg-room-window">` +
    `<path d="M556 150 V50 Q556 8 590 8 Q624 8 624 50 V150 Z" fill="none" stroke="${PANEL}" stroke-width="6"/>` +
    `<path d="M590 8 V150 M556 70 H624 M552 154 H628" stroke="${PANEL}" stroke-width="3" fill="none"/>` +
    `<path d="M559 148 V52" stroke="${IVORY}" stroke-width="1" opacity="0.25" fill="none"/>` +
    `</g>`;
  const beams =
    `<g class="pg-moonbeam" opacity="${a.moonOpacity}">` +
    `<polygon class="pg-moonbeam-ray" points="556,150 590,150 450,330 340,330" fill="url(#pgs-beam)" fill-opacity="0.16"/>` +
    `<polygon class="pg-moonbeam-ray" points="590,150 624,150 560,330 470,330" fill="url(#pgs-beam)" fill-opacity="0.12"/>` +
    `<polygon class="pg-moonbeam-ray" points="556,70 556,150 330,330 250,330" fill="url(#pgs-beam)" fill-opacity="0.07"/>` +
    `</g>`;
  const shelf =
    `<g class="pg-room-shelf">` +
    `<rect x="0" y="0" width="640" height="9" fill="${INK}" opacity="0.7"/>` +
    `<rect x="14" y="96" width="170" height="7" rx="1.5" fill="${INK}" opacity="0.85"/>` +
    `<path d="M30 103 L30 118 L44 103 M154 103 L154 118 L140 103" stroke="${INK}" stroke-width="2" fill="none" opacity="0.8"/>` +
    `<rect x="40" y="76" width="9" height="20" fill="${DEEP}"/><rect x="50" y="80" width="7" height="16" fill="${PANEL}"/>` +
    `<path d="M100 96 V86 Q100 78 108 78 H112 Q120 78 120 86 V96 Z" fill="${DEEP}"/>` +
    `</g>`;
  const lines = [-160, -20, 120, 260, 400, 540, 680, 820]
    .map((xb) => `M${Math.round(320 + (xb - 320) * 0.15)} 300 L${xb} 360`)
    .join(' ');
  const floor =
    `<g class="pg-room-floor">` +
    `<rect x="0" y="300" width="640" height="60" fill="${DEEP}"/>` +
    `<path d="M0 300 H640" stroke="${PANEL}" stroke-width="3"/>` +
    `<path d="${lines}" stroke="${INK}" stroke-width="1.5" opacity="0.6" fill="none"/>` +
    `<path d="M0 311 H640 M0 326 H640 M0 346 H640" stroke="${INK}" stroke-width="1" opacity="0.45" fill="none"/>` +
    `</g>`;
  const vignette = `<rect class="pg-vignette" width="640" height="360" fill="url(#pgs-vig)"/>`;
  return (
    wall +
    `<g class="pg-moon" opacity="${a.moonOpacity}">` +
    `<circle cx="590" cy="48" r="34" fill="url(#pgs-halo)"/>` +
    `<circle cx="590" cy="48" r="16" fill="${IVORY}" opacity="0.85"/>` +
    `<circle cx="585" cy="44" r="3" fill="${VIOLET}" opacity="0.25"/><circle cx="595" cy="54" r="2" fill="${VIOLET}" opacity="0.2"/>` +
    `</g>` +
    `<g class="pg-stars">` +
    star(568, 28, 1.3) +
    star(612, 22, 1.2) +
    star(574, 100, 1.2) +
    star(608, 112, 1.3) +
    star(596, 130, 1.1) +
    `</g>` +
    windowFrame +
    beams +
    shelf +
    floor +
    `<g class="pg-graves">` +
    `<path d="M624 342 V250 M624 290 L606 268 M624 270 L614 246 M624 262 L632 244" stroke="${PANEL}" stroke-width="3" stroke-linecap="round" fill="none"/>` +
    stone(130, 22, 26) +
    stone(340, 20, 22) +
    stone(380, 24, 30) +
    `<rect x="0" y="340" width="640" height="20" fill="${DEEP}"/>` +
    `</g>` +
    vignette +
    cobweb(false) +
    cobweb(true) +
    `<g class="pg-mist-layer" opacity="${a.mistOpacity}">` +
    `<path class="pg-mist pg-mist-a" d="M-40 324 q80 -14 160 -2 q80 12 160 0 q80 -12 160 0 q80 12 160 0 q80 -12 160 0 v22 h-800 z" fill="${IVORY}" opacity="0.14"/>` +
    `<path class="pg-mist pg-mist-b" d="M-40 340 q100 -10 200 0 q100 10 200 0 q100 -10 200 0 q100 10 200 0 q100 -10 200 0 v20 h-1000 z" fill="${VIOLET}" opacity="0.16"/>` +
    `</g>`
  );
}

/** Wider soft glow drawn beneath an active wire. Not matched by the pg-wire class. */
function wireGlow(id: string, d: string, color: string): string {
  return (
    `<path class="pg-wireglow pg-wireglow-${id}" d="${d}" fill="none" stroke="${color}" ` +
    `stroke-width="12" stroke-linecap="round" opacity="0.28"/>`
  );
}

function wire(id: string, bit: string, d: string, lit: boolean, color: string): string {
  return (
    `<path class="pg-wire pg-wire-${id}" data-wire-${id}="${bit}" d="${d}" fill="none" stroke="${lit ? color : STEEL}" ` +
    `stroke-width="4" stroke-linecap="round"${lit ? '' : ' stroke-dasharray="3 7"'}/>`
  );
}

/** Decorative ring of short tick marks around the "?". Never gate symbols. */
function runeRing(): string {
  let d = '';
  for (let i = 0; i < 16; i++) {
    const rad = (i * 22.5 * Math.PI) / 180;
    const long = i % 2 === 0;
    const r1 = 46;
    const r2 = long ? 53 : 50;
    const p = (r: number): string => `${(320 + r * Math.cos(rad)).toFixed(1)} ${(180 + r * Math.sin(rad)).toFixed(1)}`;
    d += `M${p(r1)} L${p(r2)} `;
  }
  return `<path class="pg-rune-ring" d="${d.trim()}" stroke="${VIOLET}" stroke-width="1.5" stroke-linecap="round" fill="none" opacity="0.45"/>`;
}

function enclosure(ended: boolean): string {
  const rivet = (x: number, y: number): string => `<circle cx="${x}" cy="${y}" r="3" fill="${STEEL}"/>`;
  return (
    `<g class="pg-enclosure">` +
    `<rect class="pg-enclosure-box" x="250" y="110" width="140" height="140" rx="12" fill="#161C32" stroke="#6D5BB0" stroke-width="4"/>` +
    `<rect x="254" y="114" width="132" height="132" rx="9" fill="none" stroke="${INK}" stroke-width="2" opacity="0.8"/>` +
    `<rect class="pg-rim" x="260" y="120" width="120" height="120" rx="8" fill="${PANEL}" fill-opacity="0.6" stroke="${MINT}" stroke-width="1.5" opacity="0.3"/>` +
    // ornate iron corner brackets
    `<path class="pg-corner" d="M250 134 V124 Q250 110 264 110 H274 M250 134 q8 0 8 -8 M274 110 q0 8 -8 8 M390 134 V124 Q390 110 376 110 H366 M390 134 q-8 0 -8 -8 M366 110 q0 8 8 8 ` +
    `M250 226 V236 Q250 250 264 250 H274 M250 226 q8 0 8 8 M274 250 q0 -8 -8 -8 M390 226 V236 Q390 250 376 250 H366 M390 226 q-8 0 -8 8 M366 250 q0 -8 8 -8" ` +
    `stroke="${STEEL}" stroke-width="2.5" stroke-linecap="round" fill="none"/>` +
    runeRing() +
    rivet(258, 118) +
    rivet(382, 118) +
    rivet(258, 242) +
    rivet(382, 242) +
    `<circle cx="320" cy="134" r="7" fill="none" stroke="${STEEL}" stroke-width="1.5"/>` +
    `<path d="M320 134 L324 129" stroke="${VIOLET}" stroke-width="1.5" stroke-linecap="round"/>` +
    `<text class="pg-enclosure-mark" x="320" y="202" text-anchor="middle" font-size="64" font-weight="700" fill="${VIOLET}">?</text>` +
    `<path class="pg-rune" d="M292 228 l4 -8 l4 8 M318 220 v10 M338 220 q8 0 8 5 t-8 5" stroke="${VIOLET}" stroke-width="1.5" stroke-linecap="round" fill="none" opacity="0.6"/>` +
    (ended ? `<path class="pg-seam" d="M320 112 V248" stroke="${MINT}" stroke-width="1" opacity="0.35"/>` : '') +
    `</g>`
  );
}

function layout(n: number): { cy: number[]; entry: number[] } {
  if (n <= 1) return { cy: [180], entry: [180] };
  if (n === 2) return { cy: [110, 250], entry: [150, 210] };
  return { cy: [55, 165, 275], entry: [140, 180, 220] };
}

export function renderScene(v: SceneView): string {
  const a = v.atmosphere;
  const n = Math.max(1, Math.min(3, v.inputs.length));
  const candles = Math.max(0, Math.min(3, Math.floor(v.candles)));
  const out = v.displayed === 'untested' ? 'untested' : v.displayed === 1 ? 'on' : 'off';
  const ended = v.ended;
  const classes =
    `pg-scene${v.animate ? ' pg-anim' : ''}${ended === 'won' ? ' pg-celebrate' : ''}` +
    `${ended === 'lost' ? ' pg-haunted' : ''}${a.reducedScares ? ' pg-reduced-scares' : ''}`;
  const { cy, entry } = layout(n);
  const dark = a.stage === 'dark';

  let bodies = '';
  let plates = '';
  let wires = '';
  let glows = '';
  const layered = v.art === 'image';
  for (let i = 0; i < n; i++) {
    const id = IDS[i] as string;
    const bit = v.inputs[i] === 1 ? 1 : 0;
    const y = cy[i] as number;
    const ey = entry[i] as number;
    bodies += pumpkinBody(PUMPKIN_X, y, bit === 1, id);
    plates += plate(PUMPKIN_X - 20, y + 35, 40, id.toUpperCase(), `pg-pumpkin-plate pg-plate-${id}`);
    const d = `M${PUMPKIN_X + 40} ${y} C200 ${y} 210 ${ey} 250 ${ey}`;
    if (bit === 1) glows += wireGlow(id, d, MINT);
    wires += wire(id, String(bit), d, bit === 1, MINT);
  }
  const outD = 'M390 180 C430 180 450 120 496 120';
  if (out === 'on') glows += wireGlow('out', outD, WARM);
  wires += wire('out', out, outD, out === 'on', WARM);

  const restore =
    ended === 'won'
      ? `<ellipse class="pg-restore" cx="520" cy="98" rx="60" ry="68" fill="url(#pgs-restore)"/>`
      : '';
  const candleHtml = [0, 1, 2]
    .map((i) => candle(i, i < candles, i === candles && candles < 3))
    .join('');
  const ghostHtml = layered ? '' : ghost(a, ended);

  return (
    `<svg class="${classes}${layered ? ' pg-scene--layered' : ''}" data-rev="${v.revision}" data-out="${out}" data-stage="${a.stage}" data-inputs="${n}" ` +
    `viewBox="0 0 640 360" preserveAspectRatio="xMidYMid meet" xmlns="http://www.w3.org/2000/svg" aria-hidden="true" focusable="false">` +
    (layered ? '' : `<rect width="640" height="360" fill="${INK}"/>`) +
    defs() +
    (layered ? '' : backdrop(a) + skeletons(a) + (dark ? '' : ghostHtml)) +
    `<g class="pg-pumpkins">${bodies}</g>` +
    (layered
      ? ''
      : `<rect class="pg-env-dark" width="640" height="360" fill="#000" opacity="${a.darkness}"/>` +
        (dark ? ghostHtml : '') +
        extras(a)) +
    `<g class="pg-wires">${glows}${wires}</g>` +
    plates +
    enclosure(ended !== undefined) +
    restore +
    lantern(v.displayed) +
    `<g class="pg-candleglow" opacity="${((candles / 3) * 0.5).toFixed(3)}">` +
    `<ellipse cx="540" cy="318" rx="120" ry="52" fill="url(#pgs-cglow)"/></g>` +
    `<rect x="440" y="330" width="180" height="8" rx="2" fill="${RAISED}" stroke="#3A4468" stroke-width="1"/>` +
    candleHtml +
    (ended === 'won' ? particles() : '') +
    `</svg>`
  );
}
