// @vitest-environment jsdom
import { afterEach, describe, it, expect, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { MISSION_CATALOG } from '../src/play/missions.js';
import { Guide, guideFor } from '../src/play/Guide.js';
import { Lab, moonPhase, cometDiagram, nereidDiagram } from '../src/play/Lab.js';
import { SizeCompare } from '../src/play/SizeCompare.js';
import { SizeCompareScene } from '../src/play/SizeCompareScene.js';
import { onPlayEvent, resetPlayEvents } from '../src/play/playEvents.js';
import { BODIES, pictureUrl } from '../src/ui/visuals.js';
import { MODEL_MAPS } from '../src/planets/surfaceModels.js';
import { init, setMuted } from '../src/audio/tts.js';

init({ storage:{} });
setMuted(true);
afterEach(() => { document.body.replaceChildren(); resetPlayEvents(); });

describe('hands-on observation', () => {
  it('uses three existing choices and at least one valid answer for each question', () => {
    for (const mission of MISSION_CATALOG) {
      const { keys, answers, hint } = guideFor(mission);
      expect(new Set(keys).size,mission.id).toBe(3);
      expect(keys.some(key => answers.includes(key)),mission.id).toBe(true);
      expect(keys.every(key => BODIES[key].factsKo.length >= 3),mission.id).toBe(true);
      expect(hint).toMatch(/[가-힣]/);
    }
  });

  it('gives clues and feedback without selecting a body or claiming a reward', () => {
    const select = vi.fn();
    const guide = new Guide({ select });
    const mission = MISSION_CATALOG.find(m=>m.id==='find-red');
    guide.open(mission);
    guide.hint();
    guide.hint();
    expect(guide.el.querySelector('.clue').dataset.key).toBe('mars');
    guide.guess('earth');
    expect(guide.tip.textContent).toContain(BODIES.earth.factsKo[1]);
    expect(select).not.toHaveBeenCalled();
    guide.guess('mars');
    expect(select).toHaveBeenCalledWith('mars',mission);
    guide.dispose();
  });

  it.each([['moon',4],['mars',2],['sun',11]])('counts %s only after the last placement', (key, steps) => {
    const emit = vi.fn();
    const v = new SizeCompare({ emit, pictures:true });
    v.open(key,BODIES[key]);
    const place = v.el.querySelector('.width-add');
    const card = v.el.querySelector('.discovery-card');
    expect(emit.mock.calls).toEqual([['size-compare',{body:key}]]);
    for (let i=1;i<steps;i++) place.click();
    expect(card.hidden).toBe(true);
    expect(emit).toHaveBeenCalledTimes(1);
    place.click();
    expect(card.hidden).toBe(false);
    expect(emit).toHaveBeenLastCalledWith('observed',{body:key,id:key+'-width'});
    expect(v.el.querySelectorAll('.width-place.placed')).toHaveLength(v.rows[0].count);
    card.click();
    expect(card.querySelector('.discovery-back').hidden).toBe(false);
    v.el.querySelector('.width-reset').click();
    for(let i=0;i<=steps;i++) place.click();
    expect(emit).toHaveBeenCalledTimes(2);
    expect(card.querySelector('.discovery-back').hidden).toBe(true);
    v.dispose();
  });

  it.each(['mercury','venus'])('compares both temperatures when %s is chosen first', key => {
    const lab = new Lab();
    const events = [];
    onPlayEvent(e => events.push(e));
    lab.open('heat');
    const first = lab.el.querySelector('[data-key=' + key + ']');
    first.click();
    first.click();
    expect(events).toEqual([]);
    expect(lab.el.querySelectorAll('.heat-reading')).toHaveLength(1);
    lab.el.querySelector('.lab-option:not(.examined)').click();
    expect(events).toEqual([{type:'observed',id:'heat',body:'venus'}]);
    expect(lab.el.querySelectorAll('.heat-reading')).toHaveLength(2);
    lab.dispose();
  });

  it('reaches the near end of Nereid’s ellipse by button, even after sliding to an odd step', () => {
    const lab = new Lab();
    const events = [];
    onPlayEvent(e => events.push(e));
    lab.open('orbit');
    expect(nereidDiagram(0).distance/nereidDiagram(8).distance).toBeCloseTo(7.04,1);
    lab.el.querySelector('input').value = '5';
    lab.el.querySelector('.lab-next').click();
    expect(events).toEqual([]);
    lab.el.querySelector('.lab-next').click();
    expect(events).toEqual([{type:'observed',id:'orbit',body:'nereid'}]);
    lab.dispose();
  });

  it('moves the two polar maps with the home without moving the light boundary', () => {
    const lab = new Lab();
    const events = [];
    onPlayEvent(e => events.push(e));
    lab.open('rotation');
    const maps = lab.el.querySelectorAll('.polar-map');
    const home = lab.el.querySelector('.home-marker');
    const night = lab.el.querySelector('[clip-path]');
    expect(maps).toHaveLength(2);
    expect(home.getAttribute('transform')).toBe('translate(119 92)');
    lab.el.querySelector('.lab-next').click();
    expect(events).toEqual([]);
    lab.el.querySelector('.lab-next').click();
    expect(events).toEqual([{type:'observed',body:'earth',id:'rotation'}]);
    lab.el.querySelector('.lab-next').click();
    expect(maps[0].getAttribute('transform')).toBe('rotate(-180 182 92)');
    expect(maps[1].getAttribute('transform')).toBe(maps[0].getAttribute('transform'));
    expect(night.hasAttribute('transform')).toBe(false);
    expect(home.getAttribute('transform')).toMatch(/^translate\(245 /);
    expect(lab.answer.textContent).toContain('밤');
    lab.dispose();
  });

  it('requires both a close approach and departure, even after resetting the comet', () => {
    const lab = new Lab();
    const events = [];
    onPlayEvent(e => events.push(e));
    lab.open('tail');
    const next = lab.el.querySelector('.lab-next');
    const slider = lab.el.querySelector('input');
    next.click();
    lab.el.querySelector('.lab-prev').click();
    slider.value = '75';
    slider.dispatchEvent(new Event('input'));
    expect(events).toEqual([]);
    next.click();
    next.click();
    next.click();
    expect(events).toEqual([{type:'observed',body:'halley',id:'tail'}]);
    expect(lab.answer.textContent).toContain('먼지 꼬리');
    lab.el.querySelector('.discovery-card').click();
    expect(lab.el.querySelector('.discovery-back').textContent).toContain('별똥별');
    lab.dispose();
  });

  it('does not give the ice sticker for revisiting one satellite', () => {
    const lab = new Lab();
    const events = [];
    onPlayEvent(e=>events.push(e));
    lab.open('ice');
    const [io,europa] = lab.el.querySelectorAll('.lab-option');
    io.click();
    io.click();
    expect(events).toEqual([]);
    europa.click();
    europa.click();
    expect(events).toEqual([{type:'observed',id:'ice',body:'io'}]);
    lab.el.querySelector('.discovery-card').click();
    expect(lab.el.querySelector('.discovery-back small').textContent).toContain('생각해요');
    lab.dispose();
  });
});

describe('diagrams', () => {
  it('lights opposite halves at first and last quarter, full on the far side', () => {
    expect(moonPhase(0).lit).toBe(0);
    expect(moonPhase(4).lit).toBe(1);
    expect(moonPhase(4).x).toBeGreaterThan(moonPhase(0).x);
    expect(moonPhase(2).lit).toBeCloseTo(.5);
    expect(moonPhase(6).lit).toBeCloseTo(.5);
    expect(moonPhase(2).mirror).toBe(-moonPhase(6).mirror);
  });

  it('points the ion tail away from the Sun throughout the entire orbit', () => {
    for (let i=0;i<=100;i++) {
      const {x,y,endX,endY,dustX,dustY,sun} = cometDiagram(i);
      expect((x-sun)*(dustY-y) - (y-111)*(dustX-x)).toBeLessThan(0);
      expect((x-sun)*(dustX-x)+(y-111)*(dustY-y)).toBeGreaterThan(0);
      expect(dustX).toBeGreaterThan(6);
      expect(dustX).toBeLessThan(354);
      expect(dustY).toBeGreaterThan(6);
      expect(dustY).toBeLessThan(216);
      expect((x-sun)*(endY-y) - (y-111)*(endX-x)).toBeCloseTo(0,5);
      expect((x-sun)*(endX-x)+(y-111)*(endY-y)).toBeGreaterThan(0);
      expect(endX).toBeGreaterThan(0);
      expect(endX).toBeLessThan(360);
      expect(endY).toBeGreaterThan(0);
      expect(endY).toBeLessThan(222);
    }
    expect(cometDiagram(50).distance).toBeGreaterThan(27);
  });

  it('shares the 109 Earths in a single batch with one texture request', () => {
    const textureLoader = {load:vi.fn()};
    const renderer = { setClearColor:vi.fn(),setSize:vi.fn(),render:vi.fn(),dispose:vi.fn() };
    const scene = new SizeCompareScene({canvas:{width:400,height:240},reducedMotion:true,textureLoader,createRenderer:()=>renderer});
    scene.show({big:{key:'sun'},small:{key:'earth'},ratio:109,count:109});
    expect(textureLoader.load.mock.calls.map(c=>c[0])).toEqual(['textures/2k_sun.jpg','textures/2k_earth_daymap.jpg']);
    expect(scene._group.children[1].isInstancedMesh).toBe(true);
    expect(scene._group.children[1].count).toBe(109);
    scene.show({big:{key:'earth'},small:{key:'mercury'},ratio:2.61,count:2.5});
    expect(scene._group.children.at(-1).geometry.type).toBe('PlaneGeometry');
    scene.dispose();
  });

  it('ships surfaces and matching illustrations for 20 moons and 5 dwarf planets', () => {
    expect(Object.keys(MODEL_MAPS)).toHaveLength(25);
    for (const [key, file] of Object.entries(MODEL_MAPS)) {
      for (const path of [file,pictureUrl(key)]) {
        const bytes = readFileSync('public/' + path);
        expect(bytes.toString('ascii',8,12)).toBe('WEBP');
      }
    }
  });
});
