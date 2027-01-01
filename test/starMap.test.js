// @vitest-environment jsdom
import { beforeEach, afterEach, describe, expect, it, vi } from 'vitest';
import { StarMap, LIGHT_ROUTES } from '../src/play/StarMap.js';
import { onPlayEvent, resetPlayEvents } from '../src/play/playEvents.js';
import { LIGHT_STORIES, NEARBY_STARS, STAR_DATA, SUN_SAFETY_KO } from '../src/planets/planetData.js';
import { init, setMuted } from '../src/audio/tts.js';
import { collectPhrases } from '../scripts/tts-phrases.mjs';

let map, events;
beforeEach(() => {
  init({ storage:{} });
  setMuted(true);
  events = [];
  onPlayEvent(e => events.push(e));
});
afterEach(() => {
  map?.dispose();
  document.body.replaceChildren();
  resetPlayEvents();
});

describe('이웃별과 빛 여행', () => {
  it('keeps the three neighbouring stars out of the solar model and has a recording for every story', () => {
    const speech = collectPhrases().map(({text}) => text);
    for (const [key,star] of Object.entries(NEARBY_STARS)) {
      expect(STAR_DATA[key]).toBeUndefined();
      expect(star.distance).toBeLessThan(STAR_DATA.siriusA.distance);
      for (const line of star.factsKo) expect(speech).toContain(star.nameKo + '. ' + line);
    }
    for (const line of Object.values(LIGHT_STORIES)) expect(speech).toContain(line);
  });

  it('awards nothing just for opening the map, and records only the selected story', () => {
    map = new StarMap();
    map.open();
    expect(Object.keys(map.buttons)).toHaveLength(7);
    expect(events).toEqual([]);
    map.buttons.alphaA.click();
    map.el.querySelector('.star-next').click();
    expect(map.el.querySelector('.star-fact p').textContent).toBe(NEARBY_STARS.alphaA.factsKo[1]);
    expect(events).toEqual([
      { type:'select', body:'alphaA', story:0 },
      { type:'select', body:'alphaA', story:1 },
    ]);
    map.el.querySelector('.star-tab').click();
    expect(events).toHaveLength(2);
  });

  it('keeps an interrupted flight from awarding a discovery, even after reopening', () => {
    map = new StarMap();
    map.open('proxima',true);
    const tracks = [];
    for (const lane of map.lanes) {
      lane.querySelector('i').animate = (_,opts) => {
        const animation = {cancel:vi.fn(),duration:opts.duration};
        tracks.push(animation);
        return animation;
      };
    }
    const send = map.el.querySelector('.light-send');
    send.click();
    expect(tracks.map(t => t.duration)).toEqual(LIGHT_ROUTES.map(r => r.ms));
    tracks[0].onfinish();
    expect(map.lanes.map(lane => lane.disabled)).toEqual([false,true,true]);
    map.el.querySelector('.star-tab').click();
    expect(tracks.every(t => t.cancel.mock.calls.length === 1)).toBe(true);
    map.el.querySelector('.light-tab').click();
    send.click();
    tracks[1].onfinish();
    tracks[2].onfinish();
    tracks[3].onfinish();
    tracks[4].onfinish();
    expect(events).toEqual([]);
    tracks[5].onfinish();
    tracks[5].onfinish();
    expect(events).toEqual([{type:'observed',body:'proxima',id:'light'}]);
    expect(send.disabled).toBe(false);
    expect(map.el.querySelectorAll('.discovery-card')).toHaveLength(1);
    send.click();
    map.close();
    tracks.slice(-3).forEach(t => t.onfinish());
    expect(events).toHaveLength(1);
  });

  it('works without motion, in silence, and restores focus to the launching control', () => {
    map = new StarMap({ reducedMotion:true });
    map.entry.focus();
    map.entry.click();
    map.el.querySelector('.light-tab').click();
    expect(map.el.querySelector('.sun-safety').textContent).toBe(SUN_SAFETY_KO);
    map.el.querySelector('.light-send').click();
    expect(map.lanes.map(l => l.querySelector('strong').textContent)).toEqual(['약 1.3초','약 8분','약 4.24년']);
    expect(events).toEqual([{type:'observed',body:'proxima',id:'light'}]);
    document.dispatchEvent(new KeyboardEvent('keydown', {key:'Escape'}));
    expect(map.el.hidden).toBe(true);
    expect(document.activeElement).toBe(map.entry);
  });
});
