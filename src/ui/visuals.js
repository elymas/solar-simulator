// Locally rendered from the same Solar System Scope maps used by the scene.
// One image vocabulary across the picker, hints, comparisons and field book.
import { MODEL_KEYS } from '../planets/surfaceModels.js';
import { NEARBY_STARS, PLANET_DATA, MOON_DATA, BELT_DATA, STAR_DATA } from '../planets/planetData.js';

export const BODIES = {
  ...PLANET_DATA,
  ...Object.fromEntries(Object.values(MOON_DATA).flat().map((m) => [m.key, m])),
  ...BELT_DATA, ...STAR_DATA, ...NEARBY_STARS,
};

const pictures = new Set([...MODEL_KEYS, 'sun','mercury','venus','earth','moon','mars','jupiter','saturn','uranus','neptune']);
export function pictureUrl(key) {
  return pictures.has(key) ? `${import.meta.env?.BASE_URL || '/'}icons/orbs/${key}.webp` : '';
}

export function decorateOrb(el, key, data = BODIES[key]) {
  el.classList.add('orb');
  el.setAttribute('aria-hidden', 'true');
  el.dataset.body = key;
  const image = pictureUrl(key);
  if (image) {
    el.classList.add('orb--photo');
    el.style.backgroundImage = `url("${image}")`;
  } else if (data?.category !== 'belt' && data?.category !== 'comet') {
    const color = data?.color ?? data?.emissive ?? 0xb2c2da;
    el.classList.add('orb--model');
    el.style.setProperty('--surface', '#' + color.toString(16).padStart(6, '0'));
    if (STAR_DATA[key] || NEARBY_STARS[key]) el.classList.add('orb--star');
  }
  return el;
}

export function orb(key, doc = document) {
  const el = doc.createElement('span');
  el.textContent = BODIES[key]?.emoji ?? '';
  return decorateOrb(el, key);
}

// Inline icons use the surrounding button's translated accessible name.
const paths = {
  play: '<path d="M7 4v16l13-8z" fill="currentColor"/>',
  pause: '<path d="M8 5v14M16 5v14" stroke-width="4"/>',
  menu: '<path d="M4 6h16M4 12h16M4 18h16"/>',
  close: '<path d="M6 6l12 12M6 18 18 6"/>',
  sound: '<path d="M3 9h4l5-4v14l-5-4H3zM16 8q4 4 0 8m3-11q7 7 0 14"/>',
  mute: '<path d="M3 9h4l5-4v14l-5-4H3zM16 9l6 6m0-6-6 6"/>',
  reset: '<path d="M4 5v6h6M4 11a8 8 0 1 1 2 7"/>',
  next: '<path d="M5 5v14l11-7zM19 5v14"/>',
  compare: '<circle cx="8.5" cy="10" r="6.5"/><circle cx="19" cy="13.5" r="3.5"/><path d="M2 20h20"/>',
  rocket: '<path d="M7 13C8 6 15 3 21 3c0 6-3 13-10 14zm1-3-4 .5L2 14l5-1m7 3-.5 4-3.5 2 1-5M4 17l-2 4 4-2"/><circle cx="15" cy="9" r="2"/>',
  stars: '<path d="m10 3 2 6 6 2-6 2-2 6-2-6-6-2 6-2zM19 2v5m-2.5-2.5h5M19 16v5m-2.5-2.5h5"/>',
  book: '<path d="M12 6C8 3.5 5 4 2 4.5V19c3-.5 6-1 10 1 4-2 7-1.5 10-1V4.5c-3-.5-6-1-10 1.5zm0 0v14M5 9l4 1m-4 3 4 1m6-4 4-1m-4 5 4-1"/>',
  hint: '<path d="M8 16c0-3-3-3-3-7a7 7 0 1 1 14 0c0 4-3 4-3 7zM9 19h6m-5 3h4"/>',
  moon: '<path d="M20 15A9 9 0 0 1 9 4a9 9 0 1 0 11 11Z"/><path d="M17 3v6m-3-3h6"/>',
  back: '<path d="M21 12H3m8-8-8 8 8 8"/>',
  check: '<path d="m4 11 5 5L20 5"/>',
};
export function icon(key) {
  return `<svg class="glyph" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round">${paths[key] || ''}</svg>`;
}
