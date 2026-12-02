// src/gates/titleScene.ts
// Decorative title-screen backdrop (viewBox 1200x675, sliced to fill). Static
// shapes only; motion comes from gates.css. The lower-centre area is left calm
// and dark so the title text and buttons stay readable. The campfire is the
// only warm colour.

const INK = '#090D1A';
const DEEP = '#0F1426';
const PANEL = '#151B30';
const IVORY = '#E8EEFF';
const BONE = '#D8DEEF';
const VIOLET = '#A78BFA';
const MINT = '#5EEAD4';
const WARM = '#FFD08A';
const ORANGE = '#FF9B54';

function skeleton(x: number, y: number, s: number, flip: boolean, stick: boolean): string {
  const f = flip ? -1 : 1;
  const arm = stick
    ? `<path d="M8 -28 L20 -22 L30 -30" stroke="${BONE}" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" fill="none"/>` +
      `<path d="M30 -30 L56 -6" stroke="#7A4A1E" stroke-width="3" stroke-linecap="round"/>`
    : `<path d="M8 -28 L16 -18 L22 -10" stroke="${BONE}" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" fill="none"/>`;
  return (
    `<g class="pg-title-skeleton" transform="translate(${x} ${y}) scale(${f * s} ${s})">` +
    `<circle cx="0" cy="-42" r="8" fill="${BONE}"/>` +
    `<circle cx="-3" cy="-43" r="1.8" fill="${DEEP}"/><circle cx="3" cy="-43" r="1.8" fill="${DEEP}"/>` +
    `<path d="M-3 -35 h6" stroke="${DEEP}" stroke-width="1.5"/>` +
    `<path d="M0 -34 V-6 M-8 -28 h16 M-7 -22 h14 M-6 -16 h12 M-5 -10 h10" stroke="${BONE}" stroke-width="2.5" stroke-linecap="round" fill="none"/>` +
    `<path d="M-8 -28 L-16 -16 L-10 -6 M0 -6 L18 -6 L18 10 M0 -6 L-12 -2 L-12 10" stroke="${BONE}" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" fill="none"/>` +
    arm +
    `<circle cx="-16" cy="-16" r="2" fill="${BONE}"/><circle cx="18" cy="-6" r="2" fill="${BONE}"/><circle cx="8" cy="-28" r="2" fill="${BONE}"/>` +
    `</g>`
  );
}

function ghost(reduced: boolean): string {
  const eyes = reduced
    ? `<path d="M290 190 q12 8 24 0 M346 190 q12 8 24 0" stroke="${INK}" stroke-width="4" stroke-linecap="round" fill="none" opacity="0.8"/>`
    : `<ellipse cx="302" cy="190" rx="10" ry="18" fill="${INK}" opacity="0.95"/><ellipse cx="358" cy="190" rx="10" ry="18" fill="${INK}" opacity="0.95"/>` +
      `<ellipse cx="330" cy="232" rx="7" ry="10" fill="${INK}" opacity="0.6"/>`;
  const scale = reduced ? 0.8 : 1;
  const opacity = reduced ? 0.12 : 0.22;
  return (
    `<g class="pg-title-ghost" opacity="${opacity}"><g transform="translate(330 560) scale(${scale}) translate(-330 -560)">` +
    `<path d="M330 90 C270 90 236 140 236 200 C236 250 196 290 160 340 C120 394 100 470 90 560 L130 520 L146 580 L186 530 L206 590 L246 536 L270 600 L306 540 L330 604 L360 540 L394 600 L416 536 L456 590 L476 530 L516 580 L532 520 L572 560 C562 470 542 394 500 340 C464 290 424 250 424 200 C424 140 390 90 330 90 Z" fill="${IVORY}"/>` +
    `<path d="M330 120 C292 120 270 156 272 200 C274 236 300 262 330 262 C360 262 386 236 388 200 C390 156 368 120 330 120 Z" fill="${DEEP}" opacity="0.7"/>` +
    eyes +
    `<path d="M170 340 C120 380 90 430 76 500 C100 480 120 480 136 490 Z M490 340 C540 380 570 430 584 500 C560 480 540 480 524 490 Z" fill="${IVORY}" opacity="0.7"/>` +
    `</g></g>`
  );
}

function fire(): string {
  return (
    `<g class="pg-fire-wrap">` +
    `<ellipse cx="560" cy="590" rx="130" ry="46" fill="${ORANGE}" opacity="0.14"/>` +
    `<ellipse cx="560" cy="590" rx="70" ry="24" fill="${WARM}" opacity="0.16"/>` +
    `<path d="M520 620 L600 596 M600 620 L520 596" stroke="#5A3512" stroke-width="8" stroke-linecap="round"/>` +
    `<g class="pg-fire">` +
    `<path d="M560 604 C528 580 540 546 560 514 C580 546 594 580 560 604 Z" fill="${ORANGE}"/>` +
    `<path d="M560 600 C544 584 550 566 560 548 C570 566 576 584 560 600 Z" fill="${WARM}"/>` +
    `</g></g>`
  );
}

export function renderTitleScene(opts: { reducedScares: boolean }): string {
  const star = (x: number, y: number, r: number): string =>
    `<circle cx="${x}" cy="${y}" r="${r}" fill="#B8C2DC" opacity="0.5"/>`;
  const stone = (x: number, w: number, h: number): string =>
    `<path d="M${x} 640 V${640 - h} q${w / 2} -${w / 2} ${w} 0 V640 z" fill="${DEEP}" stroke="${PANEL}" stroke-width="2"/>`;
  return (
    `<svg class="pg-title-scene${opts.reducedScares ? ' pg-reduced-scares' : ''}" viewBox="0 0 1200 675" ` +
    `preserveAspectRatio="xMidYMid slice" xmlns="http://www.w3.org/2000/svg" aria-hidden="true" focusable="false">` +
    `<defs>` +
    `<radialGradient id="pgs-title-halo"><stop offset="0" stop-color="${IVORY}" stop-opacity="0.35"/><stop offset="1" stop-color="${IVORY}" stop-opacity="0"/></radialGradient>` +
    `<linearGradient id="pgs-title-sky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${INK}"/><stop offset="1" stop-color="#141A33"/></linearGradient>` +
    `</defs>` +
    `<rect width="1200" height="675" fill="url(#pgs-title-sky)"/>` +
    `<g class="pg-title-moon"><circle cx="980" cy="120" r="110" fill="url(#pgs-title-halo)"/><circle cx="980" cy="120" r="40" fill="${IVORY}" opacity="0.85"/>` +
    `<circle cx="968" cy="110" r="7" fill="${VIOLET}" opacity="0.25"/><circle cx="992" cy="134" r="5" fill="${VIOLET}" opacity="0.2"/></g>` +
    `<g class="pg-title-stars">` +
    star(80, 60, 2) + star(220, 130, 1.5) + star(420, 50, 2) + star(620, 90, 1.5) + star(780, 40, 2) +
    star(860, 160, 1.5) + star(1120, 70, 2) + star(1150, 240, 1.5) + star(520, 200, 1.5) +
    `</g>` +
    ghost(opts.reducedScares) +
    `<g class="pg-title-graves">` +
    `<path d="M1100 640 V470 M1100 540 L1066 500 M1100 500 L1080 460 M1100 484 L1120 452" stroke="${PANEL}" stroke-width="6" stroke-linecap="round" fill="none"/>` +
    stone(820, 44, 60) + stone(900, 40, 46) + stone(1010, 48, 70) +
    `</g>` +
    `<rect x="0" y="636" width="1200" height="39" fill="${DEEP}"/>` +
    `<g class="pg-title-camp" transform="translate(-200 0)">` +
    fire() +
    `<g class="pg-title-skeletons">` +
    skeleton(420, 626, 1.5, false, true) +
    skeleton(300, 630, 1.4, false, false) +
    skeleton(620, 626, 1.5, true, false) +
    skeleton(230, 634, 1.3, false, false) +
    `</g></g>` +
    `<path class="pg-mist pg-mist-a" d="M-80 600 q160 -28 320 -4 q160 24 320 0 q160 -24 320 0 q160 24 320 0 q160 -24 320 0 v90 h-1600 z" fill="${IVORY}" opacity="0.07"/>` +
    `<path class="pg-mist pg-mist-b" d="M-80 640 q200 -20 400 0 q200 20 400 0 q200 -20 400 0 q200 20 400 0 v60 h-1600 z" fill="${VIOLET}" opacity="0.09"/>` +
    `<rect x="0" y="0" width="1200" height="675" fill="${INK}" opacity="0.2"/>` +
    `</svg>`
  );
}
