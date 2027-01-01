import * as THREE from 'three';
import { PlanetFactory } from '../planets/PlanetFactory.js';
import { InfoPanel } from '../ui/InfoPanel.js';
import { TimeControls } from '../ui/TimeControls.js';
import { PlanetList } from '../ui/PlanetList.js';
import { PlanetStrip } from '../ui/PlanetStrip.js';
import { InteractionManager } from '../controls/InteractionManager.js';
import { EventBanner } from '../ui/EventBanner.js';
import { createSolarBelts } from '../effects/Belts.js';
import { AlignmentTracker, ALIGNMENT_PLANET_KEYS } from '../utils/alignment.js';
import { dialogIsOpen } from '../ui/dialog.js';
import { PLANET_DATA, MOON_DATA, BELT_DATA } from '../planets/planetData.js';
import { STR } from '../ui/strings.js';
import { init as initTts, speakBody, cancel as cancelSpeech } from '../audio/tts.js';
import { init as initSfx, unlockAudio } from '../audio/sfx.js';
import { Celebration, SPARKLE, TWINKLE } from '../effects/Celebration.js';
import { ExplorerView } from './ExplorerView.js';
import { emitPlayEvent } from '../play/playEvents.js';

const RAD_TO_DEG = 180 / Math.PI;


/**
 * SolarSystemView wraps the original solar-system app behind the frozen View
 * interface. It owns the solar scene/camera/controls/lighting (via SceneManager),
 * the planet factory, all overlay UI, picking, the simulation clock/speed, and the
 * camera focus/reset animation that used to live in main.js's god-loop.
 *
 * It also OWNS the shared render core (its SceneManager constructs the one
 * WebGLRenderer + EffectComposer), which ViewManager borrows via getRenderCore()
 * and lends to EarthView — so only one WebGL context ever exists (REQ-385).
 */
export class SolarSystemView extends ExplorerView {
  /**
   * @param {Object} opts
   * @param {Object} opts.sceneManager - SceneManager (owns renderer/composer/scene/camera/controls).
   * @param {Object} [opts.planetFactory] - Defaults to a real PlanetFactory on the solar scene.
   * @param {Function} [opts.createInfoPanel]
   * @param {Function} [opts.createPlanetList]
   * @param {Function} [opts.createPlanetStrip]
   * @param {Function} [opts.createTimeControls]
   * @param {Function} [opts.createInteraction]
   * @param {Function} [opts.createBelts]
   * @param {Function} [opts.createEventBanner]
   * @param {Function} [opts.getDate] - Real calendar clock for the daily missions (A-505).
   * @param {Window} [opts.win]
   */
  constructor({
    sceneManager,
    planetFactory,
    createInfoPanel = () => new InfoPanel(),
    createPlanetList = () => new PlanetList(),
    createPlanetStrip = () => new PlanetStrip(),
    createTimeControls = (api) => new TimeControls(api),
    createInteraction = (sm, pf) => new InteractionManager(sm.camera, sm.scene, sm.renderer, pf),
    createBelts = () => createSolarBelts(),
    createEventBanner = () => new EventBanner(),
    createCelebration = (opts) => new Celebration(opts),
    createRocket,
    getDate = () => new Date(),
    win = typeof window !== 'undefined' ? window : undefined,
  } = {}) {
    super({ win, getDate, createRocket });
    this.sceneManager = sceneManager;
    this.planetFactory = planetFactory || new PlanetFactory(sceneManager.scene, sceneManager);
    this._createInfoPanel = createInfoPanel;
    this._createPlanetList = createPlanetList;
    this._createPlanetStrip = createPlanetStrip;
    this._createTimeControls = createTimeControls;
    this._createInteraction = createInteraction;
    this._createEventBanner = createEventBanner;
    this._createCelebration = createCelebration;
    this._celebration = null;
    this._praise = null;
    this._alignment = new AlignmentTracker();
    this._longitudes = new Float64Array(ALIGNMENT_PLANET_KEYS.length);

    // Belts are scene contents, so they mount here rather than in SceneManager,
    // which owns only the render core. They are deliberately NOT registered in
    // planetFactory.planets: that registry is what InteractionManager builds its
    // raycast target set from, and keeping a few thousand rocks out of it is how
    // REQ-EVT-203 is satisfied — by construction, not by a filter.
    this.belts = createBelts();
    for (const belt of this.belts) sceneManager.scene.add(belt.mesh);
    // A constrained-tier device (SPEC-MOBILE-001) never gets the full field at
    // all — it boots where the degrader would have taken it anyway (REQ-EVT-204).
    if (sceneManager.qualityTier === 'constrained') this.setBeltsShed(true);
    sceneManager.onBeltsShed = (shed) => this.setBeltsShed(shed);

    this._simTime = 0;
    this._timeSpeed = 1;
    this._isPlaying = true;
    this._trackPosition = new THREE.Vector3();
    this._focusedKey = null;
    // Inactive until onEnter — so a #/earth deep-link, whose solar UI still builds
    // when textures finish loading, keeps that UI hidden behind the Earth view.
    this._active = false;
    this._ui = null;
    this._onEarthSelect = null;

    // Replaces the old window.__solarSim global — the sim API now travels by
    // constructor injection into TimeControls, not a global (grep-confirmed unused).
    this.simApi = {
      sceneManager: this.sceneManager,
      planetFactory: this.planetFactory,
      getSimTime: () => this._simTime,
      setSimTime: (t) => { this._simTime = t; this._clockChanged = true; },
      setTimeSpeed: (s) => { this._timeSpeed = s; },
      getTimeSpeed: () => this._timeSpeed,
      togglePlay: () => { this._isPlaying = !this._isPlaying; },
      isPlaying: () => this._isPlaying,
    };

    // Loading callbacks (wired by main.js to the LoadingScreen).
    this.onLoadProgress = null;
    this.onLoadComplete = null;
    if (this.planetFactory) {
      this.planetFactory.onLoadProgress = (loaded, total) => this.onLoadProgress && this.onLoadProgress(loaded, total);
      this.planetFactory.onLoadComplete = () => {
        this.buildUI();
        if (this.onLoadComplete) this.onLoadComplete();
      };
    }
  }

  /**
   * Register the callback ViewManager uses to begin a transition into EARTH.
   * @param {Function} fn
   */
  setEarthSelectHandler(fn) {
    this._onEarthSelect = fn;
  }

  /**
   * Thin the belts out under frame-budget pressure, or fill them back in
   * (REQ-EVT-204). This is a draw-range change only: it touches no camera, no
   * selection and no geometry, so it is safe to fire at any moment — including
   * while a body is focused and the camera is following it.
   * @param {boolean} shed
   */
  setBeltsShed(shed) {
    for (const belt of this.belts) belt.setReduced(shed);
  }

  /**
   * Build the overlay UI + picking once textures have loaded. Idempotent.
   */
  buildUI() {
    if (this._ui) return;
    // Binds the speech backend and restores the persisted mute state. Speaking
    // still only ever happens from a tap, so this starts no audio by itself.
    initTts();
    // Strictly after initTts: sfx delegates its mute question to tts.js, whose
    // module default is "unmuted" until init() has read the persisted setting.
    // Priming the effects channel first would let the very first celebration
    // sound in a household that had already turned "소리" off.
    initSfx();
    const infoPanel = this._createInfoPanel();
    const planetList = this._createPlanetList();
    const planetStrip = this._createPlanetStrip();
    const timeControls = this._createTimeControls(this.simApi);
    const interaction = this._createInteraction(this.sceneManager, this.planetFactory);
    const eventBanner = this._createEventBanner();

    planetList.onSelect = (key) => this._select(key);
    // The mobile strip is a third mouth on the same selection path — a strip tap
    // must be indistinguishable from a sidebar click or a 3D tap (REQ-MOB-303).
    planetStrip.onSelect = (key) => this._select(key);
    interaction.onSelect = (key) => this._select(key);
    interaction.onDeselect = () => this._deselect();
    const updateFrame = () => this._frameSelection();
    // The list height follows the clock and strip. Only opening it changes
    // the width of the sky. Observing the same-level height can loop in WebKit.
    planetList.onVisibilityChange = updateFrame;
    if (this._win?.ResizeObserver && infoPanel.el instanceof this._win.Element) {
      this._frameObserver = new this._win.ResizeObserver(updateFrame);
      this._frameObserver.observe(infoPanel.el);
    }

    this._ui = { infoPanel, planetList, planetStrip, timeControls, interaction, eventBanner };
    this._buildPlayLayer();

    this._bindKeys();
    if (!this._active) {
      // A #/earth deep-link builds this UI (textures finish loading) while
      // EarthView is the active view. Hiding the DOM panels isn't enough —
      // the freshly constructed InteractionManager/OrbitControls both default
      // to enabled, so without this they keep raycasting/orbiting the dormant
      // solar camera on every pointer move over the shared canvas, surfacing
      // tooltips (Sun, background stars, ...) for a scene the user can't see.
      this._setUiVisible(false);
      interaction.enabled = false;
      if (this.sceneManager.controls) this.sceneManager.controls.enabled = false;
    }
  }

  /**
   * Build the play layer (SPEC-PLAY-001): the pooled celebration and the rocket,
   * plus the camera-arrival subscription that fires the celebration.
   */
  _buildPlayLayer() {
    const reducedMotion = this._prefersReducedMotion();
    const scene = this.sceneManager.scene;
    this._celebration = this._createCelebration({ scene, reducedMotion });
    this._praise = new Celebration({ scene, reducedMotion, sounds: {} });
    this.sceneManager.onFocusArrive = () => this._onFocusArrive();
    this._buildActivities(this._ui.infoPanel);
  }

  _celebratePraise(bodyKey = this._focusedKey) {
    const target = bodyKey ? this._getBody(bodyKey) : null;
    if (target) this._praise.burst(target.position, SPARKLE, target.radius);
  }

  /**
   * Same idiom as ViewManager's transition check, injectable window for tests.
   * @returns {boolean}
   */
  _prefersReducedMotion() {
    return !!(this._win && this._win.matchMedia && this._win.matchMedia('(prefers-reduced-motion: reduce)').matches);
  }

  /**
   * Live world position + display radius of a body, or null when the scene has
   * no such body. The rocket calls this every frame for its destination.
   * @param {string} key
   * @returns {{position: THREE.Vector3, radius: number}|null}
   */
  _getBody(key) {
    const planet = this.planetFactory.planets[key];
    if (!planet) return null;
    // World, not local: moons hang off an orbiting pivot.
    const position = planet.mesh.getWorldPosition(new THREE.Vector3());
    return { position, radius: planet.data.displayRadius };
  }

  /**
   * The camera finished flying to the selected body (REQ-PLAY-301/302): one
   * burst, one sound, at wherever the body has drifted to by now.
   */
  _onFocusArrive() {
    if (!this._focusedKey || !this._celebration) return;
    const target = this._getBody(this._focusedKey);
    if (!target) return;
    const isStar = Boolean(this.planetFactory.planets[this._focusedKey].isStar);
    this._celebration.burst(target.position, isStar ? TWINKLE : SPARKLE, target.radius);
  }

  /**
   * Settle the camera back onto the body the rocket just reached, so the trip
   * ends looking at the destination rather than at empty space.
   * @param {string} key
   */
  _frameAfterArrival(key) {
    const planet = this.planetFactory.planets[key];
    if (!planet) return;
    this._focusedKey = key;
    this.sceneManager.focusPlanet(planet.mesh.getWorldPosition(new THREE.Vector3()), planet.data.displayRadius);
  }

  /**
   * Wire the solar-view keyboard shortcuts, guarded so they only act while this
   * view is active (EarthView owns input in the EARTH state).
   */
  _bindKeys() {
    if (!this._win || this._keysBound) return;
    this._keysBound = true;
    this._onKey = (e) => {
      if (!this._active || e.defaultPrevented || dialogIsOpen(this._win.document)) return;
      if (e.code !== 'Escape' && e.target?.closest?.('input,button,select,textarea,[contenteditable]')) return;
      if (e.code === 'Escape' && this._ui.planetList._compact && !this._ui.planetList._isHidden) {
        this._ui.planetList.closeOnCompact();
        this._ui.planetList._toggleBtn.focus();
        return;
      }
      if (e.code === 'Space') {
        e.preventDefault();
        this.simApi.togglePlay();
        this._ui.timeControls.updatePlayButton();
      } else if (e.code === 'KeyR' || e.code === 'Escape') {
        this._deselect();
      } else if (e.code === 'Home') {
        e.preventDefault();
        this.simApi.setSimTime(0);
        this._ui.timeControls.updateDate(0);
      }
    };
    this._win.addEventListener('keydown', this._onKey);
  }

  /**
   * Select a body. Earth is special: it opens the dedicated Earth view (REQ-310)
   * rather than merely focusing the camera. Every other body focuses as before.
   * @param {string} key
   */
  // Start sound while the tap still grants playback, even during a fade.
  prepareReturn(destination) {
    if (destination === 'moon') speakBody(MOON_DATA.earth[0], 0);
    else cancelSpeech();
  }

  openMoon() {
    this._select('moon', { narrate: false });
  }

  _select(key, { narrate = true } = {}) {
    // One gesture, both audio channels (plan §A.6). unlockAudio() resumes the
    // effects context and speakBody() below runs in the same tap call stack —
    // the two things iOS each require. Ordering is load-bearing: a play() that
    // beats resume() buys permanent silence for the session, not an error.
    unlockAudio();
    if (this._rocket) this._rocket.cancel(); // REQ-PLAY-204: a new pick ends the flight
    this._ui.planetList.closeOnCompact?.();
    if (key === 'earth' && this._onEarthSelect) {
      this._clearSelection();
      speakBody(PLANET_DATA.earth, 0);
      emitPlayEvent('select', { body: key });
      this._onEarthSelect();
      return;
    }
    const belt = this.belts.find((b) => b.config.name === key);
    if (belt) {
      this._selectBelt(key, belt);
      return;
    }
    const planet = this.planetFactory.planets[key];
    if (!planet) return;
    // Both callers of _select are tap handlers, so this is a user-gesture call
    // stack — which is what lets iOS start speech at all (spec A-104). Narrate
    // the body the panel resolved, so moons/stars read their own facts.
    const story = this._startingStory(key);
    const body = this._ui.infoPanel.show(key, planet.data, story);
    if (narrate) speakBody(body, story);
    this._frameSelection();
    // Record progress silently so the chosen story can finish.
    emitPlayEvent('select', { body: key });
    this._ui.planetList.setActive(key);
    this._ui.planetStrip.setActive(key);
    this._ui.interaction.selectedPlanet = key;
    this._focusedKey = key;
    const position = planet.pivot ? planet.mesh.getWorldPosition(this._trackPosition) : planet.mesh.position;
    this.sceneManager.focusPlanet(position, planet.data.displayRadius);
    this.planetFactory.onFocus(key);
  }

  /**
   * Select a belt (REQ-EVT-205). Reached only from the sidebar or the strip —
   * the instanced rocks are never in the raycast set — so this is the whole
   * selection path for a band.
   * @param {string} key - Belt key, matching its Belts.js config name.
   * @param {Object} belt - The Belt instance, which owns the band radii.
   */
  _selectBelt(key, belt) {
    const { innerRadius, outerRadius } = belt.config;
    speakBody(this._ui.infoPanel.show(key, BELT_DATA[key]), 0);
    this._frameSelection();
    // Same contract as the planet path in _select: the belt IS a selectable body
    // in the list and the strip, so selecting one has to reach the mission engine
    // too. Without this a belt mission could never complete — the branch above
    // returns before _select's own emit. Ordered after the narration for the same
    // reason it is there: the praise must not talk over the body's fact.
    emitPlayEvent('select', { body: key });
    this._ui.planetList.setActive(key);
    this._ui.planetStrip.setActive(key);
    this._ui.interaction.selectedPlanet = key;
    // Nothing to follow: a band does not orbit, and leaving the previous focus
    // in place would let that planet drag the camera off the ring we just framed.
    this._focusedKey = null;
    this.planetFactory.onDefocus();
    // Aim at the middle of the band and pull back by its half-width, so the
    // frame holds the ring rather than a point on it.
    const midRadius = (innerRadius + outerRadius) / 2;
    this.sceneManager.focusPlanet(new THREE.Vector3(midRadius, 0, 0), (outerRadius - innerRadius) / 2);
  }

  /**
   * Return to the overview: hide the panel, clear selection, reset the camera.
   */
  _deselect() {
    if (!this._ui) return;
    cancelSpeech();
    if (this._rocket) this._rocket.cancel(); // REQ-PLAY-204
    this._clearSelection();
    this.sceneManager.resetCamera();
  }

  _clearSelection() {
    this._ui.infoPanel.hide();
    this._ui.planetList.clearActive();
    this._ui.planetStrip.clearActive();
    this._ui.interaction.selectedPlanet = null;
    this._focusedKey = null;
    this.sceneManager.clearFrame?.();
    this.planetFactory.onDefocus();
  }

  /**
   * Toggle overlay visibility as a block.
   * @param {boolean} visible
   */
  _setUiVisible(visible) {
    if (!this._ui) return;
    const d = visible ? '' : 'none';
    const { infoPanel, planetList, planetStrip, timeControls, eventBanner } = this._ui;
    if (infoPanel.el) infoPanel.el.style.display = d;
    if (planetList.el) planetList.el.style.display = d;
    if (planetList._toggleBtn) planetList._toggleBtn.style.display = d;
    if (planetStrip.el) planetStrip.el.style.display = d;
    if (timeControls.el) timeControls.el.style.display = d;
    // Without this a banner raised on the last solar frame would hang over the
    // Earth view for the rest of its display window.
    if (eventBanner.el) eventBanner.el.style.display = d;
    // The play overlays are solar-view chrome too: neither may survive a switch
    // to the Earth view sitting on top of a scene it does not describe.
    if (this._stickerBook) this._stickerBook.setVisible(visible);
    if (this._guide) {
      if (!visible) this._guide.close();
      this._guide.entry.hidden = !visible;
    }
    if (this._starMap) {
      if (!visible) this._starMap.close();
      this._starMap.entry.hidden = !visible;
    }
    if (!visible && this._sizeCompare) this._sizeCompare.close();
  }

  /**
   * Sample the planets' heliocentric longitudes and celebrate an alignment that
   * has just formed (REQ-EVT-303, REQ-EVT-304).
   *
   * Longitudes are read off the positions PlanetFactory wrote this frame rather
   * than re-solving the orbits: `OrbitalMechanics` puts every body on the XZ
   * plane, so the longitude is just atan2(z, x).
   */
  _checkAlignment() {
    const planets = this.planetFactory.planets;
    for (let i = 0; i < ALIGNMENT_PLANET_KEYS.length; i++) {
      const planet = planets[ALIGNMENT_PLANET_KEYS[i]];
      // A body the factory has not built yet (textures still loading) means the
      // sky is incomplete, and half a sky cannot be judged aligned.
      if (!planet) return;
      const { x, z } = planet.mesh.position;
      this._longitudes[i] = Math.atan2(z, x) * RAD_TO_DEG;
    }
    if (this._alignment.update(this._longitudes) === 'enter') {
      this._ui.eventBanner.show(STR.eventAlignment);
    }
  }

  // --- frozen View interface (ANCHOR: SPEC-EARTH-002 depends on this shape) ---

  // @MX:ANCHOR: [AUTO] mount(renderer, composer) — frozen View interface. Solar
  // already owns the render core, so this is identity; EarthView's mount stores
  // the borrowed core. Interface parity is what SPEC-EARTH-002 builds against.
  // @MX:REASON: [AUTO] Both views must expose an identical lifecycle so the two
  // concrete views are interchangeable behind ViewManager's dispatch.
  mount() {}

  unmount() {}

  /**
   * @param {string|null} fromState - Prior state; a return from EARTH restores the overview camera.
   */
  onEnter(fromState) {
    this._active = true;
    emitPlayEvent('view-enter', { view: 'SOLAR' });
    this._setUiVisible(true);
    if (this._ui) this._ui.interaction.enabled = true;
    if (this.sceneManager.controls) this.sceneManager.controls.enabled = true;
    if (fromState === 'EARTH') {
      // A jump to an eclipse can move Earth through half an orbit. Resolve
      // its new position before the return gesture frames the Moon.
      if (this._clockChanged) this.planetFactory.update(this._simTime, 0);
      this.sceneManager.resetCamera();
      this._ui?.timeControls.updatePlayButton();
      this._ui?.timeControls.updateMuteButton?.();
      this._ui?.planetList._toggleBtn?.focus?.({preventScroll:true});
    }
  }

  onExit() {
    this._active = false;
    if (this._ui?.infoPanel.isOpen) this._clearSelection();
    if (this._rocket) this._rocket.cancel(); // REQ-PLAY-204: no flight across a view switch
    this._setUiVisible(false);
    if (this._ui) this._ui.interaction.enabled = false;
    if (this.sceneManager.controls) this.sceneManager.controls.enabled = false;
    if (this.sceneManager.setHoveredObject) this.sceneManager.setHoveredObject(null);
  }

  /**
   * @param {number} delta - Frame delta in seconds.
   */
  update(delta) {
    if (this._isPlaying || this._clockChanged) {
      if (this._isPlaying) this._simTime += delta * this._timeSpeed;
      this._clockChanged = false;
      this.planetFactory.update(this._simTime, delta);
      for (const belt of this.belts) belt.update(this._simTime);
      if (this._ui) this._checkAlignment();
    }

    if (this._focusedKey) {
      const planet = this.planetFactory.planets[this._focusedKey];
      if (planet) {
        const position = planet.pivot ? planet.mesh.getWorldPosition(this._trackPosition) : planet.mesh.position;
        if (this.sceneManager.trackBody) this.sceneManager.trackBody(position);
        else this.sceneManager.controls.target.copy(position);
      }
    }

    this.sceneManager.stepCamera(delta);
    this.sceneManager.controls.update();
    // Play layer rides the app's one rAF: the pools return to rest. The rocket
    // trip is not here — it animates inside its own overlay, on its own clock.
    if (this._celebration) this._celebration.update(delta);
    if (this._praise) this._praise.update(delta);
    if (this._ui && this._ui.timeControls) this._ui.timeControls.updateDate(this._simTime);
  }

  /**
   * @returns {{scene: THREE.Scene, camera: THREE.Camera}}
   */
  getScenePass() {
    return { scene: this.sceneManager.scene, camera: this.sceneManager.camera };
  }

  _frameSelection() {
    if (!this._ui?.infoPanel.isOpen || !this.sceneManager.frameSelection) return;
    const { infoPanel, planetList } = this._ui;
    const panel = infoPanel.el.getBoundingClientRect();
    const nav = planetList._compact || planetList._isHidden ? 0 : planetList.el.getBoundingClientRect().right;
    const w = this._win.innerWidth;
    const h = this._win.innerHeight;
    const sheet = panel.width > w * .65;
    const left = Math.min(nav, w / 3);
    this.sceneManager.frameSelection({
      ring: infoPanel.bodyKey === 'saturn',
      w, h, left, top: 65, right: sheet ? w : panel.left,
      bottom: sheet ? panel.top : h - (planetList._compact ? 0 : 80),
    });
  }

  onResize() {
    this._frameSelection();
  }

  getRenderCore() {
    return this.sceneManager;
  }

  dispose() {
    if (this._onKey) this._win?.removeEventListener?.('keydown', this._onKey);
    this._keysBound = false;
    this._frameObserver?.disconnect();
    this._ui?.infoPanel.hide?.();
    this._ui?.planetList.dispose?.();
    this._ui?.planetStrip.dispose?.();
    this._ui?.timeControls.dispose?.();
    if (this._ui && this._ui.interaction) this._ui.interaction.dispose();
    for (const belt of this.belts) belt.dispose();
    this._disposeActivities();
    if (this._praise) this._praise.dispose();
    if (this._celebration) this._celebration.dispose();
    this.sceneManager.dispose();
  }
}
