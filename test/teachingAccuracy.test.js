import { describe, it, expect } from 'vitest';
import { PLANET_DATA, MOON_DATA, SUN_SAFETY_KO } from '../src/planets/planetData.js';
import { OrbitalMechanics } from '../src/planets/OrbitalMechanics.js';
import { ALIGNMENT_PLANET_KEYS, detectAlignment } from '../src/utils/alignment.js';
import { comparisonRows } from '../src/play/SizeCompare.js';
import { collectPhrases } from '../scripts/tts-phrases.mjs';
import { InfoPanel } from '../src/ui/InfoPanel.js';
import { EarthHUD } from '../src/earth/EarthHUD.js';

describe('observations children can check against the drawing', () => {
  it('shows the safety reminder before observing the Sun or an eclipse', () => {
    const hud = new EarthHUD();
    expect(hud.el.querySelector('.sun-safety').textContent).toBe(SUN_SAFETY_KO);
    const panel = new InfoPanel();
    panel.show('sun', PLANET_DATA.sun);
    expect(panel.el.textContent).toContain(SUN_SAFETY_KO);
    expect(PLANET_DATA.sun.factsKo[0]).toBe(SUN_SAFETY_KO);
    const pinned = panel.el.querySelector('.kid-header .sun-safety');
    expect(pinned.hidden).toBe(true);
    panel.el.querySelector('.kid-details-toggle').click();
    expect(pinned.hidden).toBe(false);
    expect(pinned.textContent).toBe(SUN_SAFETY_KO);
    expect(panel.el.querySelector('.kid-facts').hidden).toBe(true);
    panel.el.querySelector('.kid-details-toggle').click();
    expect(pinned.hidden).toBe(true);
    expect(panel.el.querySelector('.kid-facts').hidden).toBe(false);
    expect(collectPhrases().some(p => /맨눈으로 오래|가장 가까울 때/.test(p.text))).toBe(false);
    hud.dispose();
    panel.el.remove();
  });

  it('shows the average comet year, and distinguishes the moon catalogue from the sample', () => {
    const panel = new InfoPanel();
    panel.show('halley', PLANET_DATA.halley);
    expect(panel.el.textContent).toContain('평균 약 76년');
    expect(panel.el.textContent).not.toContain('7.60년');
    for (const [body, count] of [['jupiter', 115], ['saturn', 293], ['uranus', 29]]) {
      panel.show(body, PLANET_DATA[body]);
      const details = panel.el.querySelector('.info-details').textContent;
      expect(details).toContain('발견된 위성' + count + '개');
      expect(details).toContain('NASA · JPL');
      expect(details).toContain('2027-01-01');
      expect(details).toContain('여기서 볼 수 있는 위성' + MOON_DATA[body].length + '개');
    }
    panel.el.remove();
  });

  it('starts with spread out phases and draws the orbit through the moving nucleus', () => {
    const angles = ALIGNMENT_PLANET_KEYS.map((key) => {
      const {x, z} = OrbitalMechanics.calculatePosition(PLANET_DATA[key], 0);
      return Math.atan2(z, x) * 180 / Math.PI;
    });
    expect(detectAlignment(angles).aligned).toBe(false);
    const data = PLANET_DATA.halley;
    const path = OrbitalMechanics.generateOrbitPath(data, data.orbitSegments);
    for (let i = 0; i < path.length; i += 3) {
      const r = Math.hypot(path[i], path[i+1], path[i+2]);
      expect(r).toBeGreaterThan(PLANET_DATA.sun.displayRadius + data.displayRadius);
    }
    const origin = OrbitalMechanics.calculatePosition(data, 0);
    expect(origin.x).toBeCloseTo(path[0], 3);
    expect(OrbitalMechanics.calculatePosition(data, data.orbitalPeriod).x).toBeCloseTo(origin.x);
  });

  it('uses whole Moons and Mars discs to let the child see the small overhang', () => {
    for (const [key, data, n] of [['moon', MOON_DATA.earth[0], 4], ['mars', PLANET_DATA.mars, 2]]) {
      const [row] = comparisonRows(key, data);
      expect(row.count).toBe(n);
      expect(row.count / row.ratio).toBeGreaterThan(1);
      expect(row.count / row.ratio).toBeLessThan(1.1);
      expect(row.factKo).toContain('길어요');
    }
  });
});

describe('the directions and shapes a child sees on the sky', () => {
  it('keeps normal planets prograde and the high-inclination comet retrograde', () => {
    for (const key of [...ALIGNMENT_PLANET_KEYS,'halley']) {
      const d = PLANET_DATA[key];
      const a = OrbitalMechanics.calculatePosition(d,0);
      const b = OrbitalMechanics.calculatePosition(d,.1);
      expect(Math.sign(a.z*b.x-a.x*b.z),key).toBe(key === 'halley' ? -1 : 1);
    }
  });

  it('uses a shared diameter scale for the moons of each system', () => {
    const panel = new InfoPanel();
    for (const [key,moons] of Object.entries(MOON_DATA)) {
      if (moons.length < 2) continue;
      panel.show(key,PLANET_DATA[key]);
      panel.el.querySelector('.kid-moons').click();
      const scaleButton = panel.el.querySelector('.sibling-scale');
      expect(scaleButton.getAttribute('aria-pressed')).toBe('false');
      scaleButton.click();
      expect(scaleButton.getAttribute('aria-pressed')).toBe('true');
      const nodes = panel.el.querySelectorAll('.to-scale .kid-satellite');
      expect(nodes).toHaveLength(moons.length);
      const scale = Math.max(...moons.map(m => m.radius));
      moons.forEach((m,i) => {
        expect(Number(nodes[i].style.getPropertyValue('--ratio'))).toBeCloseTo(m.radius/scale,6);
      });
      scaleButton.click();
      expect(panel.el.querySelector('.to-scale')).toBeNull();
    }
    panel.el.remove();
  });
});
