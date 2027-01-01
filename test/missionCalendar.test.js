import { it, expect } from 'vitest';
import { missionsForDate, MISSION_CATALOG, createMissionEngine } from '../src/play/missions.js';
import { createStickerStore } from '../src/play/stickers.js';
import { MOON_DATA } from '../src/planets/planetData.js';

const iso = i => new Date(Date.UTC(2027,0,i+1)).toISOString().slice(0,10);
const ids = day => day.map(m=>m.id);
const distinct = rows => new Set(ids(rows.flat())).size;
const satellites = new Set(Object.values(MOON_DATA).flat().map(d=>d.key));

it('honors the reviewed daily rotation through leap day and across both year boundaries', () => {
  let last = missionsForDate('2026-12-31');
  const dates = [];
  for (let i=0;i<732;i++) {
    const day = missionsForDate(iso(i));
    expect(day).toHaveLength(5);
    expect(distinct([day])).toBe(5);
    expect(day.some(m=>last.includes(m)),iso(i)).toBe(false);
    expect(day.filter(m=>m.predicate.type==='action')).toEqual([day[1]]);
    expect(day.filter(m=>m.id.startsWith('earth-')).length).toBeLessThanOrEqual(1);
    expect(day[0].predicate.bodies?.some(k=>satellites.has(k)) ?? false).toBe(false);
    last = day;
    if (i<365) dates.push(day);
  }
  expect(dates.findIndex((_,i)=>distinct(dates.slice(0,i+1))===25)+1).toBe(12);
  const weekSizes = dates.slice(0,-6).map((_,i)=>distinct(dates.slice(i,i+7)));
  expect(weekSizes.sort((a,b)=>a-b)[179]).toBe(22);
  expect(ids(missionsForDate('2027-01-01'))).toEqual(ids(dates[0]));
});

function storageFrom(blob) {
  let data = JSON.stringify(blob);
  return {getItem:()=>data, setItem:(_,s)=>{ data=s; }};
}

it('keeps the original five until midnight if an older version already recorded progress', () => {
  const date = '2027-01-01';
  const original = missionsForDate(date,MISSION_CATALOG,MISSION_CATALOG.length).slice(0,5);
  const storage = storageFrom({stickers:['hottest'],done:{[date]:['find-hottest']}});
  const engine = date => createMissionEngine({store:createStickerStore({storage}),date});
  expect(ids(engine(date).today())).toEqual(ids(original));
  expect(engine(date).today()[4].done).toBe(true);
  expect(ids(engine(iso(1)).today())).toEqual(ids(missionsForDate(iso(1))));
  expect(JSON.parse(storage.getItem()).plan).toEqual({date:iso(1),version:2,ids:ids(missionsForDate(iso(1)))});
  expect(createStickerStore({storage}).stickers()).toEqual(['hottest']);
});

it('preserves good old records through malformed optional fields and repeated discoveries', () => {
  const storage = storageFrom({
    stickers:['red-planet'], done:{[iso(0)]:['find-red']},
    discoveries:[null,[],34,'moon-width','moon-width'],plan:{date:iso(0),ids:[null]},memories:{bad:'oops'},
  });
  const store = createStickerStore({storage});
  expect(store.stickers()).toEqual(['red-planet']);
  expect(store.completedOn(iso(0))).toEqual(['find-red']);
  expect(store.planOn(iso(0))).toBeNull();
  expect(store.discoveries()).toEqual(['moon-width']);
  expect(store.discover('moon-width')).toBe(false);
  expect(store.discover('mars-width')).toBe(true);
  store.remember('red-planet','mars',2);
  const reloaded = createStickerStore({storage});
  expect(reloaded.discoveries()).toEqual(['moon-width','mars-width']);
  expect(reloaded.memory('red-planet')).toEqual({body:'mars',story:2});
});

it('keeps the same day, story and flip cards in memory with blocked storage', () => {
  const store = createStickerStore({storage:{getItem(){throw Error()},setItem(){throw Error()}}});
  const date = iso(0);
  const engine = createMissionEngine({date,store});
  expect(engine.handleEvent({type:'select',body:'mars'})[0]).toMatchObject({firstToday:true,awarded:true});
  expect(engine.handleEvent({type:'select',body:'mars'})[0]).toMatchObject({firstToday:false,awarded:false});
  expect(store.discover('mars-width')).toBe(true);
  expect(store.discoveries()).toEqual(['mars-width']);
  const nextVisit = createMissionEngine({date:iso(4),store});
  expect(nextVisit.handleEvent({type:'select',body:'mars'})[0]).toMatchObject({firstToday:true,awarded:false});
});
