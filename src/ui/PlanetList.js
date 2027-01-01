import { PLANET_DATA, MOON_DATA, STAR_DATA, BELT_DATA } from '../planets/planetData.js';
import { decorateOrb, icon } from './visuals.js';
import { STR } from './strings.js';

// Height of the top-left chip row the list must clear: the 44px list toggle
// (REQ-MOB-105 kid-sized floor) plus its 16px offset plus an 8px gap. The
// sticker badge sits on the same row at the same height, so clearing the toggle
// clears both. Safe-area inset is added on top of this, never folded into it.
const TOP_CHROME_PX = 68;

/**
 * PlanetList renders a left sidebar with clickable celestial body items.
 * Clicking an item selects the corresponding planet and focuses the camera.
 */
export class PlanetList {
  constructor() {
    this.onSelect = null;
    this._activeKey = null;
    this._injectStyles();
    this._createDOM();
  }

  /**
   * Inject CSS styles for the planet list sidebar.
   */
  _injectStyles() {
    const style = document.createElement('style');
    style.textContent = `
      .planet-list {
        position: fixed;
        top: 50%;
        /* Additive safe-area inset (landscape rounded corner, REQ-PWA-103):
           0 on devices/browsers without env() support, zero desktop regression. */
        left: calc(16px + env(safe-area-inset-left, 0px));
        transform: translateY(-50%);
        background: rgba(26, 26, 46, 0.85);
        backdrop-filter: blur(10px);
        -webkit-backdrop-filter: blur(10px);
        border: 1px solid rgba(22, 199, 255, 0.15);
        border-radius: 12px;
        padding: 16px 12px;
        z-index: 100;
        font-family: 'Inter Variable', sans-serif;
        min-width: 160px;
        max-height: calc(100vh - 100px);
        overflow-y: auto;
        transition: opacity 0.3s, transform 0.3s;
      }
      /* The list is the one panel tall enough to collide with everything else,
         so on compact chrome it stops being a centered floating card and becomes
         a column pinned between the top chips and the bottom stack. Setting BOTH
         top and bottom lets the box compute its own height, which is why there is
         no max-height here: overflow-y already scrolls the overflow.
         --planet-strip-h / --time-controls-h are published by those components
         (both border-box, both already carrying their safe-area padding), so this
         never double-counts an inset. The fallbacks are one-row estimates used
         only before the first layout. */
      @media (max-width: 768px), (max-height: 500px) {
        .planet-list {
          top: calc(${TOP_CHROME_PX}px + env(safe-area-inset-top, 0px));
          bottom: calc(
            var(--time-controls-h, calc(64px + env(safe-area-inset-bottom, 0px)))
            + var(--planet-strip-h, 64px)
            + 8px
          );
          max-height: none;
          transform: none;
        }
        .planet-list.auto-hidden {
          transform: translateX(-20px);
        }
      }
      .planet-list::-webkit-scrollbar {
        width: 4px;
      }
      .planet-list::-webkit-scrollbar-track {
        background: transparent;
      }
      .planet-list::-webkit-scrollbar-thumb {
        background: rgba(22, 199, 255, 0.2);
        border-radius: 2px;
      }
      .planet-list.auto-hidden {
        opacity: 0;
        pointer-events: none;
        transform: translateY(-50%) translateX(-20px);
      }
      .planet-list-toggle {
        position: fixed;
        /* Additive safe-area insets (Dynamic Island + landscape rounded
           corner, REQ-PWA-103): 0 on devices/browsers without env() support. */
        top: calc(16px + env(safe-area-inset-top, 0px));
        left: calc(16px + env(safe-area-inset-left, 0px));
        background: rgba(26, 26, 46, 0.85);
        backdrop-filter: blur(10px);
        -webkit-backdrop-filter: blur(10px);
        border: 1px solid rgba(22, 199, 255, 0.15);
        border-radius: 8px;
        color: #16c7ff;
        /* Kid-sized hit area, Apple HIG 44pt floor (REQ-MOB-105). */
        width: 44px;
        height: 44px;
        font-size: 18px;
        cursor: pointer;
        z-index: 101;
        display: flex;
        align-items: center;
        justify-content: center;
        transition: all 0.2s;
      }
      .planet-list-toggle:hover {
        background: rgba(22, 199, 255, 0.25);
      }
      /* Compact chrome: a narrow viewport OR a short one. A phone held sideways
         is ~844x390 — wide enough to escape every max-width rule, but far too
         short for the desktop layout, which is exactly how the landscape screen
         ended up with every panel overlapping (found on a real device). */
      @media (max-width: 768px), (max-height: 500px) {
        .planet-list {
          left: 8px;
          padding: 10px 8px;
          min-width: 140px;
          font-size: 12px;
        }
      }
      .planet-list-title {
        font-size: 11px;
        font-weight: 500;
        color: #888;
        text-transform: uppercase;
        letter-spacing: 2px;
        margin-bottom: 12px;
        padding: 0 4px;
      }
      .planet-list-items {
        display: flex;
        flex-direction: column;
        gap: 2px;
      }
      .planet-list-item {
        display: flex;
        align-items: center;
        gap: 10px;
        padding: 8px 10px;
        /* A real 48px-tall box (content vertically centred), not invisible
           hit-slop — the kid-friendly floor for the primary selector rows
           (REQ-MOB-105). Padding alone left these at ~33px. */
        min-height: 48px;
        background: none;
        border: none;
        border-radius: 8px;
        color: #ccc;
        font-family: 'Inter Variable', sans-serif;
        font-size: 13px;
        cursor: pointer;
        transition: all 0.2s;
        text-align: left;
        width: 100%;
      }
      .planet-list-item:hover {
        background: rgba(22, 199, 255, 0.1);
        color: #fff;
      }
      .planet-list-item.active {
        background: rgba(22, 199, 255, 0.15);
        color: #16c7ff;
      }
      .planet-list-item.moon-item {
        padding-left: 28px;
        font-size: 12px;
        color: #999;
      }
      .planet-list-caret {
        flex-shrink: 0;
        /* 32px flex cell so the moon toggle is tappable by a small finger
           (REQ-MOB-105); the glyph itself stays centred and small. */
        width: 32px;
        min-height: 32px;
        display: flex;
        align-items: center;
        justify-content: center;
        color: #666;
        transition: transform 0.15s;
      }
      .planet-list-caret.expanded {
        transform: rotate(90deg);
      }
      .moon-group.collapsed {
        display: none;
      }
      .planet-list-divider {
        font-size: 10px;
        font-weight: 500;
        color: #666;
        text-transform: uppercase;
        letter-spacing: 1.5px;
        margin-top: 10px;
        margin-bottom: 4px;
        padding: 0 10px;
      }
      .planet-dot {
        width: 10px;
        height: 10px;
        border-radius: 50%;
        flex-shrink: 0;
      }
      /* Korean is the primary label: first in the row and visually dominant. */
      .planet-item-name-ko {
        flex: 1;
        font-size: 14px;
      }
      .planet-item-name {
        font-size: 11px;
        color: #666;
      }
      .moon-item .planet-item-name-ko {
        font-size: 12px;
      }
      .moon-item .planet-item-name {
        font-size: 10px;
      }
    `;
    document.head.appendChild(style);
  }

  /**
   * Convert a Three.js hex color number to CSS hex string.
   * @param {number} hex - Color as integer (e.g., 0xffdd44).
   * @returns {string} CSS hex string (e.g., '#ffdd44').
   */
  _colorToCSS(hex) {
    return '#' + hex.toString(16).padStart(6, '0');
  }

  /**
   * Add a single item to the planet list.
   * @param {HTMLElement} container - The items container.
   * @param {string} key - Item key.
   * @param {Object} data - Item data with name, nameKo, color.
   * @param {boolean} isMoon - Whether this is a satellite (indented).
   */
  _addListItem(container, key, data, isMoon) {
    const btn = document.createElement('button');
    btn.className = isMoon ? 'planet-list-item moon-item' : 'planet-list-item';
    btn.dataset.key = key;

    const dot = document.createElement('span');
    dot.className = 'planet-dot';
    dot.textContent = data.emoji ?? '';
    decorateOrb(dot, key, data);

    const primaryText = data.nameKo || data.name || '';
    const primary = document.createElement('span');
    primary.className = 'planet-item-name-ko';
    primary.textContent = primaryText;

    btn.appendChild(dot);
    btn.appendChild(primary);

    // Secondary English label only when it reads differently — a body whose
    // nameKo matches its English name would otherwise show the word twice.
    if (data.name && data.name !== primaryText) {
      const secondary = document.createElement('span');
      secondary.className = 'planet-item-name';
      secondary.textContent = data.name;
      btn.appendChild(secondary);
    }

    btn.addEventListener('click', () => {
      this.closeOnCompact();
      if (this.onSelect) {
        this.onSelect(key);
      }
    });

    container.appendChild(btn);
    this._buttons[key] = btn;
  }

  /**
   * Add a planet (or dwarf planet) row, plus a collapsible group for its
   * moons if it has any. Moon groups start collapsed (REQ: default hidden).
   * @param {HTMLElement} container - The items container.
   * @param {string} key - Planet identifier.
   * @param {Object} data - Planet data.
   */
  _addBodyWithMoons(container, key, data) {
    this._addListItem(container, key, data, false);

    const moons = MOON_DATA[key];
    if (!moons || moons.length === 0) return;

    const moonGroup = document.createElement('div');
    moonGroup.className = 'moon-group collapsed';

    moonGroup.id = `satellites-${key}`;
    const caret = document.createElement('button');
    caret.type = 'button';
    caret.setAttribute('aria-expanded', 'false');
    caret.setAttribute('aria-controls', moonGroup.id);
    caret.setAttribute('aria-label', `${data.nameKo} 위성 보기`);
    caret.className = 'planet-list-caret';
    caret.innerHTML = '&#9656;';
    caret.title = STR.listMoonToggleTitle;
    caret.addEventListener('click', (e) => {
      e.stopPropagation();
      this._setMoonGroupExpanded(key, moonGroup.classList.contains('collapsed'));
    });

    const btn = this._buttons[key];
    const row = document.createElement('div');
    row.className = 'planet-list-row';
    container.appendChild(row);
    row.append(btn, caret);

    for (const moonData of moons) {
      this._addListItem(moonGroup, moonData.key, moonData, true);
      this._moonToParent[moonData.key] = key;
    }
    container.appendChild(moonGroup);
    this._moonGroups[key] = { group: moonGroup, caret };
  }

  /**
   * Add a section divider row.
   * @param {HTMLElement} container - The items container.
   * @param {string} label - Korean section label from STR.
   */
  _addDivider(container, label) {
    const divider = document.createElement('div');
    divider.className = 'planet-list-divider';
    divider.textContent = label;
    container.appendChild(divider);
  }

  /**
   * Expand or collapse a planet's moon group.
   * @param {string} planetKey - Parent planet key.
   * @param {boolean} expanded - Target state.
   */
  _setMoonGroupExpanded(planetKey, expanded) {
    const entry = this._moonGroups[planetKey];
    if (!entry) return;
    entry.group.classList.toggle('collapsed', !expanded);
    entry.caret.classList.toggle('expanded', expanded);
    entry.caret.setAttribute('aria-expanded',String(expanded));
  }

  /**
   * Create the DOM structure for the planet list sidebar.
   */
  _createDOM() {
    this.el = document.createElement('div');
    this.el.className = 'planet-list';
    this.el.id = 'solar-directory';
    this.el.setAttribute('role','navigation');
    this.el.setAttribute('aria-label','천체 목록');

    // Prevent clicks from propagating to the canvas
    this.el.addEventListener('click', (e) => e.stopPropagation());
    this.el.addEventListener('mousedown', (e) => e.stopPropagation());
    this.el.addEventListener('touchstart', (e) => e.stopPropagation());

    const title = document.createElement('h2');
    title.className = 'planet-list-title';
    title.textContent = STR.listTitle;
    this.el.appendChild(title);

    const itemsContainer = document.createElement('div');
    itemsContainer.className = 'planet-list-items';

    // Build planet order with moons nested under their parent
    const planetOrder = ['sun', 'mercury', 'venus', 'earth', 'mars', 'jupiter', 'saturn', 'uranus', 'neptune'];

    this._buttons = {};
    this._moonGroups = {};
    this._moonToParent = {};

    for (const planetKey of planetOrder) {
      this._addBodyWithMoons(itemsContainer, planetKey, PLANET_DATA[planetKey]);
    }

    // Dwarf planets section (the hardcoded planetOrder above excludes them, so
    // an explicit divider + loop is required — mirrors the Stars section).
    const dwarfKeys = Object.keys(PLANET_DATA).filter((k) => PLANET_DATA[k].category === 'dwarf');
    if (dwarfKeys.length > 0) {
      this._addDivider(itemsContainer, STR.listDividerDwarf);
      for (const key of dwarfKeys) {
        this._addBodyWithMoons(itemsContainer, key, PLANET_DATA[key]);
      }
    }

    // Comet section (REQ-EVT-103). Same shape as the dwarf section: the comet
    // rides in PLANET_DATA because it is a Keplerian body PlanetFactory builds,
    // and planetOrder above deliberately leaves it out of the planets.
    const cometKeys = Object.keys(PLANET_DATA).filter((k) => PLANET_DATA[k].category === 'comet');
    if (cometKeys.length > 0) {
      this._addDivider(itemsContainer, STR.listDividerComet);
      for (const key of cometKeys) {
        this._addListItem(itemsContainer, key, PLANET_DATA[key], false);
      }
    }

    // Belt section (REQ-EVT-205). These rows are the ONLY way to select a belt:
    // the instanced rocks are kept out of the raycast set entirely.
    this._addDivider(itemsContainer, STR.listDividerBelt);
    for (const [key, data] of Object.entries(BELT_DATA)) {
      this._addListItem(itemsContainer, key, data, false);
    }

    this._addDivider(itemsContainer, STR.listDividerStars);
    for (const [key, data] of Object.entries(STAR_DATA)) {
      this._addListItem(itemsContainer, key, data, false);
    }

    this.el.appendChild(itemsContainer);
    document.body.appendChild(this.el);

    // Toggle button for mobile auto-hide
    this._toggleBtn = document.createElement('button');
    this._toggleBtn.className = 'planet-list-toggle';
    this._toggleBtn.innerHTML = icon('menu');
    this._toggleBtn.setAttribute('aria-controls',this.el.id);
    this._toggleBtn.setAttribute('aria-label', STR.listToggleTitle);
    this._toggleBtn.title = STR.listToggleTitle;
    this._toggleBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      this._toggleVisibility();
    });
    this._toggleBtn.addEventListener('mousedown', (e) => e.stopPropagation());
    this._toggleBtn.addEventListener('touchstart', (e) => e.stopPropagation());
    document.body.appendChild(this._toggleBtn);

    // Auto-hide on mobile by default
    this._isHidden = false;
    this._checkAutoHide();
    this._resize = () => this._checkAutoHide();
    window.addEventListener('resize', this._resize);
  }

  /**
   * Check screen width and auto-hide panel on narrow screens.
   */
  _checkAutoHide() {
    const compact = window.innerWidth <= 768 || window.innerHeight <= 500;
    if (this._compact === compact) return;
    this._compact = compact;
    this._setHidden(compact);
    this._setMoonGroupExpanded('earth', !compact);
  }

  closeOnCompact() {
    if (this._compact) this._setHidden(true);
  }

  _setHidden(hidden) {
    this._isHidden = hidden;
    this.el.classList.toggle('auto-hidden', hidden);
    this.el.inert = hidden;
    this._toggleBtn.setAttribute('aria-expanded', String(!hidden));
    this._toggleBtn.innerHTML = icon(hidden ? 'menu' : 'close');
    this.onVisibilityChange?.();
  }

  _toggleVisibility() {
    this._setHidden(!this._isHidden);
  }

  dispose() {
    window.removeEventListener('resize', this._resize);
    this.el.remove();
    this._toggleBtn.remove();
  }

  setActive(key) {
    this.clearActive();
    this._activeKey = key;
    if (this._buttons[key]) {
      this._buttons[key].classList.add('active');
    }
    // A moon selected via the 3D view (not the caret) must not stay hidden
    // inside a still-collapsed group.
    const parentKey = this._moonToParent[key];
    if (parentKey) {
      this._setMoonGroupExpanded(parentKey, true);
    }
  }

  /**
   * Remove highlight from all items.
   */
  clearActive() {
    this._activeKey = null;
    for (const btn of Object.values(this._buttons)) {
      btn.classList.remove('active');
    }
  }
}
