// @vitest-environment jsdom
import { describe, it, expect, vi, afterEach } from 'vitest';
import { StickerBook } from './StickerBook.js';
import { MISSION_CATALOG, MISSIONS_PER_DAY, createMissionEngine, missionsForDate } from './missions.js';
import { createStickerStore, PLAY_STATE_KEY } from './stickers.js';
import { STR } from '../ui/strings.js';

const DATE = '2026-08-12';

/** A localStorage-shaped fake; jsdom under vitest exposes no real one. */
function fakeStorage(seed = new Map()) {
  return {
    map: seed,
    getItem: (k) => seed.get(k) ?? null,
    setItem: (k, v) => seed.set(k, String(v)),
  };
}

function build({ storage = fakeStorage(), date = DATE } = {}) {
  const store = createStickerStore({ storage });
  let engine = createMissionEngine({ store, date });
  const book = new StickerBook({ getEngine: () => engine, store });
  return { book, store, engine, storage, setEngine: (e) => { engine = e; } };
}

afterEach(() => {
  document.body.replaceChildren();
});

describe('sticker book access (plan §B — a place the child chooses to visit)', () => {
  it('starts closed: completion never pops it open', () => {
    const { book } = build();
    expect(book.isOpen).toBe(false);
    expect(book.el.hidden).toBe(true);
  });

  it('offers a real button of at least 44px near the existing chrome', () => {
    const { book } = build();
    expect(book.toggleBtn.tagName).toBe('BUTTON');
    expect(document.body.contains(book.toggleBtn)).toBe(true);
    const style = getComputedStyle(book.toggleBtn);
    expect(parseFloat(style.width)).toBeGreaterThanOrEqual(44);
    expect(parseFloat(style.height)).toBeGreaterThanOrEqual(44);
    expect(book.toggleBtn.getAttribute('aria-label')).toContain(STR.playStickerBookOpen);
  });

  it('opens and closes from the toggle, and closes on Escape', () => {
    const { book } = build();
    book.toggleBtn.click();
    expect(book.isOpen).toBe(true);
    expect(book.el.hidden).toBe(false);

    book.toggleBtn.click();
    expect(book.isOpen).toBe(false);

    book.toggleBtn.click();
    document.dispatchEvent(new window.KeyboardEvent('keydown', { key: 'Escape' }));
    expect(book.isOpen).toBe(false);
  });

  it('labels the close button in Korean and sizes it for a thumb', () => {
    const { book } = build();
    const close = book.el.querySelector('.sticker-book-close');
    expect(close.getAttribute('aria-label')).toBe(STR.playClose);
    expect(parseFloat(getComputedStyle(close).minWidth)).toBeGreaterThanOrEqual(44);
    expect(parseFloat(getComputedStyle(close).minHeight)).toBeGreaterThanOrEqual(44);
  });

  it('hides with the rest of the solar chrome on a view switch', () => {
    const { book } = build();
    book.open();

    book.setVisible(false);

    expect(book.toggleBtn.style.display).toBe('none');
    expect(book.isOpen).toBe(false);
  });
});

describe('sticker grid (REQ-PLAY-403, AC-PLAY-403)', () => {
  it('shows one tile per catalog sticker, all locked at first', () => {
    const { book } = build();
    book.open();

    const tiles = book.el.querySelectorAll('.sticker-tile');
    expect(tiles).toHaveLength(MISSION_CATALOG.length);
    expect(book.el.querySelectorAll('.sticker-tile--locked')).toHaveLength(MISSION_CATALOG.length);
  });

  it('counts earned vivid vs locked silhouettes correctly', () => {
    const { book, store } = build();
    store.awardSticker('rings');
    store.awardSticker('rocket');
    book.open();

    const earned = book.el.querySelectorAll('.sticker-tile:not(.sticker-tile--locked)');
    expect(earned).toHaveLength(2);
    expect([...earned].map((t) => t.dataset.sticker).sort()).toEqual(['rings', 'rocket']);
    expect(book.el.querySelectorAll('.sticker-tile--locked')).toHaveLength(
      MISSION_CATALOG.length - 2
    );
  });

  it('renders the earned sticker vividly and the locked ones faded', () => {
    const { book, store } = build();
    store.awardSticker('rings');
    book.open();

    const opacity = (sel) => parseFloat(getComputedStyle(book.el.querySelector(sel)).opacity);
    expect(opacity('.sticker-tile:not(.sticker-tile--locked)')).toBe(1);
    expect(opacity('.sticker-tile--locked')).toBeLessThan(1);
  });

  it('survives a reload: award, persist, re-open from fresh storage (round-trip)', () => {
    const storage = fakeStorage();
    const first = build({ storage });
    // Derived from the day's rotation, not a hard-coded body: the catalog grows,
    // and a fixed 'saturn' silently stops completing anything the day it drops
    // out of this date's draw.
    first.engine.handleEvent(eventFor(missionsForDate(DATE)[0]));
    first.book.dispose();

    expect(storage.map.has(PLAY_STATE_KEY)).toBe(true);

    // A brand new store + engine + book over the same storage — a fresh visit.
    const second = build({ storage });
    second.book.open();

    const earned = [...second.book.el.querySelectorAll('.sticker-tile:not(.sticker-tile--locked)')];
    expect(earned.map((t) => t.dataset.sticker)).toEqual([missionsForDate(DATE)[0].sticker]);
  });

  it.each([
    ['moon-width','달에 남긴 발자국','onCompare','moon'],
    ['phases','달의 모양','onLab','phases'],
    ['light','빛의 여행','onStars',null],
  ])('names and reopens a saved observation from %s', (id,title,handler,argument) => {
    const { book, store } = build();
    store.discover(id);
    book[handler] = vi.fn();
    book.open('album');
    const entry = book.el.querySelector('.observation-entry');
    const label = title + ' 뒤집어 보기';
    expect(entry.querySelector('.discovery-front').textContent).toContain(label);
    expect(entry.querySelector('.discovery-card').getAttribute('aria-label')).toBe(label);
    const again = entry.querySelector('.observation-again');
    entry.querySelector('.discovery-card').click();
    expect(book[handler]).not.toHaveBeenCalled();
    again.click();
    expect(book.isOpen).toBe(false);
    expect(book[handler].mock.calls).toEqual([argument ? [argument] : []]);
    expect(store.discoveries()).toEqual([id]);
    book.dispose();
  });

  it('labels every tile in Korean, locked ones saying so', () => {
    const { book, store } = build();
    store.awardSticker('rings');
    book.open();

    const rings = book.el.querySelector('[data-sticker="rings"]');
    const locked = book.el.querySelector('.sticker-tile--locked');
    expect(rings.getAttribute('aria-label')).toBe('커다란 고리가 또렷한 행성을 찾아보세요!');
    expect(locked.getAttribute('aria-label')).toMatch(/아직 못 받았어요/);
    expect(rings.tagName).toBe('BUTTON');
    expect(locked.getAttribute('role')).toBe('img');
  });
});

describe('mission HUD (REQ-PLAY-401/403)', () => {
  it("surfaces today's missions by promptKo", () => {
    const { book } = build();
    book.open();

    const prompts = [...book.el.querySelectorAll('.sticker-mission')].map((li) =>
      li.textContent.trim()
    );
    const expected = missionsForDate(DATE).map((m) => `${m.emoji} ${m.promptKo}`);
    expect(prompts).toEqual(expected);
  });

  it('marks a completed mission done without hiding it', () => {
    const { book, engine } = build();
    const [first] = missionsForDate(DATE);
    engine.handleEvent(eventFor(first));
    book.open();

    const done = book.el.querySelectorAll('.sticker-mission--done');
    expect(done).toHaveLength(1);
    expect(done[0].textContent).toContain(first.promptKo);
    expect(book.el.querySelectorAll('.sticker-mission')).toHaveLength(MISSIONS_PER_DAY);
  });

  it('shows the day-complete state only once every mission is done', () => {
    const { book, engine } = build();
    const missions = missionsForDate(DATE);

    book.open();
    const complete = book.el.querySelector('.sticker-day-complete');
    expect(complete.hidden).toBe(true);
    expect(complete.textContent).toBe(STR.playDayComplete);

    for (const mission of missions) engine.handleEvent(eventFor(mission));
    book.refresh();

    expect(book.el.querySelector('.sticker-day-complete').hidden).toBe(false);
  });

  it('badges the toggle with the day progress so the button is worth tapping', () => {
    const { book, engine } = build();
    expect(book.toggleBtn.querySelector('.sticker-badge').textContent).toBe(`0/${MISSIONS_PER_DAY}`);

    engine.handleEvent(eventFor(missionsForDate(DATE)[0]));
    book.refresh();

    expect(book.toggleBtn.querySelector('.sticker-badge').textContent).toBe(`1/${MISSIONS_PER_DAY}`);
  });

  it('re-reads the engine on every refresh, so a midnight rollover lands', () => {
    const { book, store, setEngine } = build();
    setEngine(createMissionEngine({ store, date: '2026-08-13' }));
    book.refresh();

    const prompts = [...book.el.querySelectorAll('.sticker-mission')].map((li) =>
      li.textContent.trim()
    );
    expect(prompts).toEqual(missionsForDate('2026-08-13').map((m) => `${m.emoji} ${m.promptKo}`));
  });
});

describe('hostile storage (spec §5 persistence)', () => {
  it('renders normally with no storage at all', () => {
    const store = createStickerStore({ storage: null });
    const engine = createMissionEngine({ store, date: DATE });
    const book = new StickerBook({ getEngine: () => engine, store });

    engine.handleEvent(eventFor(missionsForDate(DATE)[0]));
    book.open();

    expect(book.el.querySelectorAll('.sticker-tile')).toHaveLength(MISSION_CATALOG.length);
    expect(book.el.querySelectorAll('.sticker-mission--done')).toHaveLength(1);
  });
});

describe('teardown', () => {
  it('removes both surfaces and stops listening', () => {
    const { book } = build();
    book.open();
    book.dispose();

    expect(document.querySelector('.sticker-book')).toBeNull();
    expect(document.querySelector('.sticker-toggle')).toBeNull();
    // No throw from a stray key after teardown.
    document.dispatchEvent(new window.KeyboardEvent('keydown', { key: 'Escape' }));
  });
});

/** Build the play event that completes a catalog mission, whatever its predicate. */
function eventFor(mission) {
  const p = mission.predicate;
  if (p.type === 'select') return { type: 'select', body: p.bodies[0] };
  if (p.type === 'view') return { type: 'view-enter', view: p.view };
  return { type: p.action, body: p.body };
}

describe('the helper the tests lean on', () => {
  it('completes every catalog predicate type', () => {
    const store = createStickerStore({ storage: null });
    const engine = createMissionEngine({ store, date: DATE, catalog: MISSION_CATALOG, count: 99 });
    for (const mission of MISSION_CATALOG) {
      expect(engine.handleEvent(eventFor(mission)).map((m) => m.id), mission.id).toContain(
        mission.id
      );
    }
    vi.clearAllMocks();
  });
});
