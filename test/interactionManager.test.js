import { describe, it, expect } from 'vitest';
import * as THREE from 'three';
import { PlanetFactory } from '../src/planets/PlanetFactory.js';
import { InteractionManager } from '../src/controls/InteractionManager.js';
import { createSolarBelts } from '../src/effects/Belts.js';

// Stub SceneManager: PlanetFactory only reaches for renderer.capabilities for anisotropy.
const stubSceneManager = () => ({
  renderer: { capabilities: { getMaxAnisotropy: () => 16 } },
  setHoveredObject: () => {},
});

const stubRenderer = () => ({
  domElement: { addEventListener: () => {}, removeEventListener: () => {} },
});

describe('InteractionManager star hitbox (bug: hover near Earth shows Stephenson 2-18)', () => {
  it('caps background stars to a point-sized hit helper instead of their oversized display mesh', () => {
    const factory = new PlanetFactory(new THREE.Scene(), stubSceneManager());
    const camera = new THREE.PerspectiveCamera(60, 1, 0.1, 100000);
    const interaction = new InteractionManager(camera, factory.scene, stubRenderer(), factory);

    const clickable = interaction._getClickableMeshes();
    const starHit = clickable.find((m) => interaction._meshToKeyMap.get(m.uuid) === 'stephenson2_18');

    expect(starHit.name).toBe('stephenson2_18_hitHelper');
    expect(starHit.geometry.parameters.radius).toBe(8);
    // The real display mesh (radius 300) must never be raycast directly.
    expect(clickable).not.toContain(factory.planets.stephenson2_18.mesh);
  });
});

// SPEC-EVENTS-001 REQ-EVT-203 / AC-EVT-203. Belt instances must never enter the
// picking path — thousands of rocks in a raycast target set would cost more than
// everything else picking does put together.
//
// Exclusion here is structural, not a filter: _getClickableMeshes() is built by
// iterating planetFactory.planets, and belts are scene objects that were never
// registered there. These tests pin that property so a future "add every scene
// mesh to the target list" refactor fails loudly instead of quietly.
describe('InteractionManager excludes belt instances from picking (REQ-EVT-203)', () => {
  const withBelts = () => {
    const factory = new PlanetFactory(new THREE.Scene(), stubSceneManager());
    const belts = createSolarBelts();
    for (const belt of belts) factory.scene.add(belt.mesh);
    const camera = new THREE.PerspectiveCamera(60, 1, 0.1, 100000);
    const interaction = new InteractionManager(camera, factory.scene, stubRenderer(), factory);
    return { factory, belts, interaction };
  };

  it('has no belt mesh in the raycast target set', () => {
    const { belts, interaction } = withBelts();
    const clickable = interaction._getClickableMeshes();
    for (const belt of belts) {
      expect(clickable, belt.mesh.name).not.toContain(belt.mesh);
    }
    expect(clickable.some((m) => m.isInstancedMesh)).toBe(false);
  });

  it('maps no belt mesh to a selectable key', () => {
    const { belts, interaction } = withBelts();
    for (const belt of belts) {
      expect(interaction._meshToKeyMap.has(belt.mesh.uuid)).toBe(false);
    }
  });

  it('derives the target set from the body registry, so scenery is excluded by construction', () => {
    const { factory, belts, interaction } = withBelts();
    // One target per registered body — no more. Belts are in the scene graph but
    // not in the registry, which is exactly why they can never be picked.
    expect(interaction._getClickableMeshes()).toHaveLength(Object.keys(factory.planets).length);
    expect(factory.scene.children).toEqual(expect.arrayContaining(belts.map((b) => b.mesh)));
  });
});

describe('InteractionManager drag-vs-click (bug: orbit-drag snapped camera back to the Sun)', () => {
  it('ignores a click that lands far from where the pointer went down (an orbit drag)', () => {
    const factory = new PlanetFactory(new THREE.Scene(), stubSceneManager());
    const camera = new THREE.PerspectiveCamera(60, 1, 0.1, 100000);
    const renderer = stubRenderer();
    const interaction = new InteractionManager(camera, factory.scene, renderer, factory);

    let deselected = false;
    interaction.onDeselect = () => { deselected = true; };
    interaction.selectedPlanet = 'earth'; // simulates a body already focused

    interaction._onPointerDown({ clientX: 100, clientY: 100 });
    // Mouseup 80px away from mousedown: an orbit drag, not a click — the
    // resulting native 'click' event must not deselect/reset the camera.
    interaction._onClick({ clientX: 180, clientY: 100, target: renderer.domElement });

    expect(deselected).toBe(false);
    expect(interaction.selectedPlanet).toBe('earth');
  });

  it('still deselects on a genuine click (pointer barely moved) that misses every body', () => {
    const factory = new PlanetFactory(new THREE.Scene(), stubSceneManager());
    const camera = new THREE.PerspectiveCamera(60, 1, 0.1, 100000);
    const renderer = stubRenderer();
    const interaction = new InteractionManager(camera, factory.scene, renderer, factory);

    let deselected = false;
    interaction.onDeselect = () => { deselected = true; };
    interaction.selectedPlanet = 'earth';

    interaction._onPointerDown({ clientX: 100, clientY: 100 });
    interaction._onClick({ clientX: 102, clientY: 101, target: renderer.domElement });

    expect(deselected).toBe(true);
    expect(interaction.selectedPlanet).toBeNull();
  });
});

// SPEC-MOBILE-001 M1 — reproduction-first evidence (AC-MOB-101). The touch path
// selected on `touchstart`, so a child planting a finger on a body to spin the
// camera selected and flew to it before the drag had even begun.
describe('InteractionManager touch selection (SPEC-MOBILE-001)', () => {
  // jsdom TouchEvent construction is unreliable, and the guard logic — not the DOM
  // plumbing — is the unit under test, so hand-built events go straight to the
  // handler seam. Shapes mirror the real ones: on touchend the lifted finger is in
  // changedTouches and `touches` holds only the fingers still down.
  const touchSetup = () => {
    const factory = new PlanetFactory(new THREE.Scene(), stubSceneManager());
    const camera = new THREE.PerspectiveCamera(60, 1, 0.1, 100000);
    const renderer = stubRenderer();
    const interaction = new InteractionManager(camera, factory.scene, renderer, factory);
    const at = (x, y) => ({ clientX: x, clientY: y });
    const start = (...pts) => ({ target: renderer.domElement, touches: pts.map(([x, y]) => at(x, y)) });
    const end = (x, y, remaining = []) => ({
      target: renderer.domElement,
      touches: remaining.map(([rx, ry]) => at(rx, ry)),
      changedTouches: [at(x, y)],
    });
    return { interaction, start, end };
  };

  it('ignores the synthetic click that follows a touch tap, then accepts a mouse', () => {
    const { interaction, start, end } = touchSetup();
    interaction._raycastPlanet = () => 'sun';
    const selected = [];
    interaction.onSelect = (key) => selected.push(key);
    interaction._onTouchStart(start([100, 100]));
    interaction._onTouchEnd(end(100, 100));
    const event = {target:interaction.renderer.domElement, clientX:100, clientY:100};
    interaction._onClick(event);
    expect(selected).toEqual(['sun']);
    interaction._onPointerDown({...event, pointerType:'mouse'});
    interaction._raycastPlanet = () => 'moon';
    interaction._onClick(event);
    expect(selected).toEqual(['sun', 'moon']);
  });

  it('does not select a body when a single-finger drag passes over it (the defect)', () => {
    const { interaction, start, end } = touchSetup();
    interaction._raycastPlanet = () => 'mars';
    const selected = [];
    interaction.onSelect = (key) => { selected.push(key); };

    interaction._onTouchStart(start([100, 100]));
    // The defect lived here: selection fired on touchstart, before the finger moved.
    expect(selected).toEqual([]);

    interaction._onTouchEnd(end(130, 100)); // 30px orbit drag, then lift
    expect(selected).toEqual([]);
    expect(interaction.selectedPlanet).toBeNull();
  });

  // AC-MOB-102: the threshold is a boundary, so both sides of it are pinned.
  it('selects on lift when the finger stayed within the tap threshold (8px)', () => {
    const { interaction, start, end } = touchSetup();
    interaction._raycastPlanet = () => 'mars';
    const selected = [];
    interaction.onSelect = (key) => { selected.push(key); };

    interaction._onTouchStart(start([100, 100]));
    interaction._onTouchEnd(end(108, 100)); // exactly TOUCH_TAP_MAX_DRAG_PX

    expect(selected).toEqual(['mars']);
    expect(interaction.selectedPlanet).toBe('mars');
  });

  it('does not select when the finger travelled one pixel past the threshold (9px)', () => {
    const { interaction, start, end } = touchSetup();
    interaction._raycastPlanet = () => 'mars';
    const selected = [];
    interaction.onSelect = (key) => { selected.push(key); };

    interaction._onTouchStart(start([100, 100]));
    interaction._onTouchEnd(end(109, 100));

    expect(selected).toEqual([]);
    expect(interaction.selectedPlanet).toBeNull();
  });

  // AC-MOB-104: mouse parity — an empty tap clears the selection instead of
  // stranding a child inside a focused body with no way back out.
  it('deselects when a qualifying tap misses every body', () => {
    const { interaction, start, end } = touchSetup();
    interaction._raycastPlanet = () => null;
    let deselected = false;
    interaction.onDeselect = () => { deselected = true; };
    interaction.selectedPlanet = 'earth';

    interaction._onTouchStart(start([100, 100]));
    interaction._onTouchEnd(end(102, 101));

    expect(deselected).toBe(true);
    expect(interaction.selectedPlanet).toBeNull();
  });

  it('does not deselect when a drag ends on empty space', () => {
    const { interaction, start, end } = touchSetup();
    interaction._raycastPlanet = () => null;
    let deselected = false;
    interaction.onDeselect = () => { deselected = true; };
    interaction.selectedPlanet = 'earth';

    interaction._onTouchStart(start([100, 100]));
    interaction._onTouchEnd(end(160, 100));

    expect(deselected).toBe(false);
    expect(interaction.selectedPlanet).toBe('earth');
  });

  // AC-MOB-103: a second finger anywhere in the gesture disqualifies it, even
  // though the first finger's touchstart looked like the start of a tap.
  it('never selects when a second finger joins the gesture', () => {
    const { interaction, start, end } = touchSetup();
    interaction._raycastPlanet = () => 'mars';
    const selected = [];
    interaction.onSelect = (key) => { selected.push(key); };

    interaction._onTouchStart(start([100, 100]));
    interaction._onTouchStart(start([100, 100], [200, 200])); // pinch begins
    interaction._onTouchEnd(end(200, 200, [[100, 100]])); // one finger lifts
    interaction._onTouchEnd(end(100, 100)); // the other lifts, back at its origin

    expect(selected).toEqual([]);
    expect(interaction.selectedPlanet).toBeNull();
  });

  it('clears the pending tap on touchcancel and starts the next touch clean', () => {
    const { interaction, start, end } = touchSetup();
    interaction._raycastPlanet = () => 'mars';
    const selected = [];
    interaction.onSelect = (key) => { selected.push(key); };

    interaction._onTouchStart(start([100, 100]));
    interaction._onTouchCancel();
    interaction._onTouchEnd(end(100, 100));
    expect(selected).toEqual([]);

    interaction._onTouchStart(start([300, 300]));
    interaction._onTouchEnd(end(300, 300));
    expect(selected).toEqual(['mars']);
  });

  it('ignores touches while picking is disabled (the Earth view owns the canvas)', () => {
    const { interaction, start, end } = touchSetup();
    interaction._raycastPlanet = () => 'mars';
    const selected = [];
    interaction.onSelect = (key) => { selected.push(key); };
    interaction.enabled = false;

    interaction._onTouchStart(start([100, 100]));
    interaction._onTouchEnd(end(100, 100));

    expect(selected).toEqual([]);
  });

  it('registers and disposes the touchend/touchcancel listeners symmetrically', () => {
    const added = [];
    const removed = [];
    const factory = new PlanetFactory(new THREE.Scene(), stubSceneManager());
    const camera = new THREE.PerspectiveCamera(60, 1, 0.1, 100000);
    const renderer = {
      domElement: {
        addEventListener: (type) => added.push(type),
        removeEventListener: (type) => removed.push(type),
      },
    };

    new InteractionManager(camera, factory.scene, renderer, factory).dispose();

    expect(added).toContain('touchend');
    expect(added).toContain('touchcancel');
    expect(removed.sort()).toEqual(added.sort());
  });
});

describe('InteractionManager tooltip is Korean-first (REQ-KIDS-101, AC-KIDS-101)', () => {
  const hover = (key) => {
    const factory = new PlanetFactory(new THREE.Scene(), stubSceneManager());
    const camera = new THREE.PerspectiveCamera(60, 1, 0.1, 100000);
    const interaction = new InteractionManager(camera, factory.scene, stubRenderer(), factory);
    interaction._showTooltip(key, 100, 100);
    return interaction._tooltip;
  };
  const size = (el) => parseFloat(getComputedStyle(el).fontSize);

  it('puts the Korean name first and the English name second', () => {
    const tip = hover('mars');
    const spans = tip.querySelectorAll('span');
    expect(spans[0].textContent).toBe('화성');
    expect(spans[1].textContent).toBe('Mars');
  });

  // Queried by class, not position, so this stays meaningful whatever the order.
  it('renders the Korean name strictly larger than the English secondary', () => {
    const tip = hover('mars');
    const ko = tip.querySelector('.planet-tooltip-nameko');
    const en = tip.querySelector('.planet-tooltip-name');
    expect(size(ko)).toBeGreaterThan(size(en));
  });

  it('does not repeat the word when nameKo equals the English name', () => {
    const factory = new PlanetFactory(new THREE.Scene(), stubSceneManager());
    const camera = new THREE.PerspectiveCamera(60, 1, 0.1, 100000);
    const interaction = new InteractionManager(camera, factory.scene, stubRenderer(), factory);
    factory.planets.mars.data = { name: 'Mars', nameKo: 'Mars' };
    interaction._showTooltip('mars', 100, 100);

    expect(interaction._tooltip.querySelectorAll('span')).toHaveLength(1);
    expect(interaction._tooltip.textContent).toBe('Mars');
  });
});
