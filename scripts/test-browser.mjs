// Real touches against dist/ and its service worker. No live APIs or paid jobs.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { chromium, webkit } from 'playwright';
import { preview } from 'vite';
import { SUN_SAFETY_KO, LIGHT_STORIES } from '../src/planets/planetData.js';
import { BODIES } from '../src/ui/visuals.js';
import { tripSpeechKo } from '../src/play/RocketTrip.js';
import { comparisonRows } from '../src/play/SizeCompare.js';
import { LAB_SPEECH } from '../src/play/labData.js';
import { MISSION_CATALOG, missionsForDate } from '../src/play/missions.js';
import { guideFor } from '../src/play/Guide.js';
import { DISCOVERIES } from '../src/play/discoveries.js';

const axe = createRequire(import.meta.url).resolve('axe-core/axe.min.js');
const audio = JSON.parse(readFileSync('dist/tts/manifest.json','utf8')).entries;
const useWebKit = process.argv.includes('--webkit');
const story = (key,i = 0) => BODIES[key].nameKo + '. ' + BODIES[key].factsKo[i];
const compare = key => comparisonRows(key,BODIES[key])[0].factKo;
const server = await preview({ logLevel:'error', preview:{ host:'127.0.0.1',port:0,open:false } });
const origin = 'http://127.0.0.1:' + server.httpServer.address().port;
const url = origin + '/solar-simulator/';
let browser;
try {
  browser = useWebKit ? await webkit.launch() : await chromium.launch({
    args:['--enable-unsafe-swiftshader','--mute-audio'],
  });
  console.log(useWebKit ? 'WebKit' : 'Chromium',browser.version());
  await run({width:390,height:844}, explore);
  await run({width:320,height:568,flat:true}, pictures);
  await run({width:1280,height:800}, keyboard);
} finally {
  await browser?.close();
  await new Promise(resolve => server.httpServer.close(resolve));
}

async function run({width,height,flat = false}, exercise) {
  const ctx = await browser.newContext({
    viewport:{width,height},isMobile:width <= 900,hasTouch:width <= 900,deviceScaleFactor:1,
    locale:'ko-KR',timezoneId:'Asia/Seoul',reducedMotion:flat ? 'no-preference' : 'reduce',
  });
  const page = await ctx.newPage();
  page.setDefaultTimeout(25000);
  const errors = [];
  const badResponses = [];
  const requests = [];
  const plays = [];
  page.on('pageerror', e => errors.push(e.message));
  page.on('console', message => {
    if (/too many active WebGL contexts|WebGL: INVALID_|GL_INVALID_/i.test(message.text())) {
      errors.push(message.text());
    }
  });
  page.on('response', r => {
    if (r.status() >= 400) badResponses.push([r.url(),r.status()]);
    if (r.url().startsWith(origin)) requests.push({ path:r.url().slice(url.length),cached:r.fromServiceWorker() });
  });
  page.on('request', r => {
    if (/^https?:/.test(r.url()) && new URL(r.url()).origin !== origin) errors.push(r.url());
  });
  // Track real, successful starts on the detached Audio elements used by the app.
  // Muting the speaker in WebKit must not bypass the app's own mute switch.
  await page.addInitScript(({flat,quiet}) => {
    window.takes = [];
    window.started = [];
    const play = HTMLMediaElement.prototype.play;
    HTMLMediaElement.prototype.play = function(...args) {
      if (quiet) this.muted = true;
      const file = this.src.match(/\/tts\/([a-f0-9]+)\.mp3/)?.[1];
      if (file) {
        window.takes.push(file);
        this.addEventListener('playing', () => window.started.push(file),{once:true});
      }
      return play.apply(this,args);
    };
    if (flat) {
      const original = HTMLCanvasElement.prototype.getContext;
      HTMLCanvasElement.prototype.getContext = function(type,...args) {
        return type.startsWith('webgl') ? null : original.call(this,type,...args);
      };
    }
  },{flat,quiet:useWebKit});
  await page.clock.setFixedTime(new Date('2027-01-01T02:00:00Z'));

  const el = s => page.locator(s);
  const ready = async (reload = false) => {
    const manifest = page.waitForResponse(r => r.url().endsWith('/tts/manifest.json'));
    if (reload) await page.reload();
    else await page.goto(url);
    const response = await manifest;
    assert.ok(response.ok(),'audio index unavailable');
    await response.finished();
    await el(flat ? '.picture-grid' : '#explorer canvas').waitFor();
    await el('.guide-start').waitFor();
    await el('#loading-screen').waitFor({state:'detached'});
  };
  const check = async s => {
    await el(s).waitFor();
    const hit = await el(s).evaluate(button => {
      const r = button.getBoundingClientRect();
      const front = document.elementFromPoint(r.x + r.width / 2,r.y + r.height / 2);
      return r.top >= -1 && r.left >= -1 && r.bottom <= innerHeight + 1 && r.right <= innerWidth + 1 &&
        r.height >= 44 && r.width >= 44 && button.contains(front) ? true
        : { position:r.toJSON(),top:front?.className };
    });
    assert.equal(hit,true,s + ' inaccessible ' + JSON.stringify(hit));
  };
  const tap = s => width > 900 ? el(s).click() : el(s).tap();
  const sound = async expected => {
    if (expected) {
      const entry = Object.entries(audio).find(([,line]) => line === expected);
      assert.ok(entry, 'missing recording for ' + expected);
      await page.waitForFunction(id => window.started.includes(id),entry[0]);
    }
    const calls = await page.evaluate(() => {
      window.started.length = 0;
      return window.takes.splice(0);
    });
    const sentences = calls.map(id => audio[id] || id);
    assert.deepEqual(sentences,expected ? [expected] : []);
    plays.push(...calls);
  };
  const audit = async name => {
    if (!await page.evaluate(() => !!window.axe)) await page.addScriptTag({path:axe});
    const issues = await page.evaluate(async () => {
      const {violations} = await window.axe.run(document);
      return violations.map(v => [v.id,v.nodes.slice(0,3).map(n => n.target)]);
    });
    assert.deepEqual(issues,[],name + ' ' + JSON.stringify(issues));
  };
  const state = () => page.evaluate(() => JSON.parse(localStorage.getItem('solar.play')));
  try {
    await ready();
    await exercise({page,ctx,el,ready,check,tap,sound,audit,state,requests});
    assert.deepEqual(badResponses,[]);
    assert.deepEqual(errors,[]);
    console.log(exercise.name + ' passed, ' + plays.length + ' narration starts checked');
  } catch (error) {
    console.error('At', page.url(),{ errors,badResponses });
    console.error(await page.evaluate(() => ({
      text:document.body.innerText.slice(0,360),takes:window.takes,started:window.started,
    })));
    throw error;
  } finally {
    await ctx.close();
  }
}

async function explore({page,ctx,el,ready,check,tap,sound,audit,state,requests}) {
  await audit('solar overview');
  await sound();
  for (const s of ['.guide-start','.sticker-toggle','.stars-entry','.planet-list-toggle','#mute-btn']) await check(s);
  // Pick the Sun by touch in WebGL, including the browser's synthetic click.
  await page.touchscreen.tap(195,422);
  await el('#info-panel.open').waitFor();
  assert.equal(await el('.kid-fact:visible').innerText(),SUN_SAFETY_KO);
  await sound(story('sun'));
  await tap('.kid-next');
  await sound(story('sun',1));
  assert.equal(await el('.sun-safety:visible').innerText(),SUN_SAFETY_KO);
  await tap('.kid-details-toggle');
  await el('#info-panel').evaluate(panel => { panel.scrollTop = panel.scrollHeight; });
  assert.ok(await el('#info-panel .sun-safety').evaluate(note => {
    const r = note.getBoundingClientRect();
    return note.contains(document.elementFromPoint(r.x + 16,r.y + r.height / 2));
  }));
  await tap('.info-panel-close');
  console.log('Sun safety and one narration per touch passed');

  const pick = key => tap('.planet-strip [data-key=' + key + ']');
  await pick('moon');
  await sound(story('moon'));
  await check('.kid-compare');
  await tap('.kid-compare');
  await sound(compare('moon'));
  await audit('moon width');
  await check('.sizecompare-close');
  for (let i = 0; i < 4; i++) await tap('.width-add');
  assert.ok((await state()).discoveries.includes('moon-width'));
  await page.setViewportSize({ width:844,height:390 });
  await check('.sizecompare-close');
  await page.keyboard.press('Escape');
  assert.ok(await el('#info-panel.open').isVisible());
  await check('.info-panel-close');
  await tap('.kid-replay');
  await sound(story('moon'));
  await tap('.kid-rocket');
  await sound(tripSpeechKo('moon'));
  assert.ok((await state()).stickers.includes('rocket-moon'));
  await check('.rockettrip-close');
  await audit('lunar rocket');
  await tap('.rockettrip-close');
  await tap('.kid-rocket');
  await sound(tripSpeechKo('moon'));
  assert.ok(await el('.rockettrip-canvas').evaluate(canvas =>
    !canvas.hidden && canvas.getContext('webgl2')?.isContextLost() === false));
  await tap('.rockettrip-close');
  await tap('.info-panel-close');
  await page.setViewportSize({ width:390,height:844 });
  await check('.planet-strip [data-key=moon]');
  console.log('Moon in two taps, rotation, replay and rocket passed');

  await pick('earth');
  await sound(story('earth'));
  await el('.earth-toolbar').waitFor();
  await audit('earth');
  for (const s of ['.earth-hud-back','.earth-moon','.earth-audio','.earth-play','.earth-hud-toggle-btn']) await check(s);
  await tap('.earth-hud-toggle-btn');
  await tap('[data-action=find-eclipse]');
  await el('.eclipse-picture').waitFor();
  const type = await el('.eclipse-picture').getAttribute('data-type');
  await sound(type.startsWith('solar') ? story('sun') : null);
  await check('.earth-hud-eclipse-select');
  assert.ok(await el('#earth-instruments .sun-safety').evaluate(note => {
    const r = note.getBoundingClientRect();
    return note.contains(document.elementFromPoint(r.x + 16,r.y + r.height / 2));
  }));
  await audit('eclipse panel');
  await tap('.earth-moon');
  await sound(story('moon'));
  await check('.kid-compare');
  await tap('.info-panel-close');
  console.log('Earth, eclipse, direct return to Moon passed');

  await tap('.guide-start');
  await sound(MISSION_CATALOG.find(m => m.id === 'find-red').promptKo);
  await tap('.quest-hint');
  await tap('.quest-hint');
  assert.equal(await el('.quest-choice.clue').getAttribute('data-key'),'mars');
  await tap('.quest-choice[data-key=earth]');
  await sound(story('earth',1));
  assert.ok(!(await state()).stickers.includes('red-planet'));
  await tap('.quest-choice[data-key=mars]');
  await sound(story('mars'));
  assert.ok((await state()).stickers.includes('red-planet'));
  await tap('.kid-compare');
  await sound(compare('mars'));
  await tap('.width-add');
  assert.ok(!(await state()).discoveries.includes('mars-width'));
  await tap('.width-lane');
  assert.ok((await state()).discoveries.includes('mars-width'));
  await tap('.width-game .discovery-card');
  await sound(story('mars',2));
  await el('.width-game .discovery-back img').waitFor();
  await tap('.sizecompare-close');
  await tap('.info-panel-close');
  console.log('Hints, feedback, two Mars placements and flip passed');

  // A page load alone does not imply a service worker has installed all media.
  await page.waitForFunction(() => !!navigator.serviceWorker.controller,null,{timeout:60000});
  const before = await state();
  requests.length = 0;
  await ctx.setOffline(true);
  await ready(true);
  assert.deepEqual(await state(),before);
  await tap('.sticker-toggle');
  await tap('.book-tab[data-page=album]');
  await audit('offline observation book');
  const again = '.observation-again[data-discovery=moon-width]';
  assert.ok(!(await el(again).isVisible()));
  await tap('.observation-entry:has(' + again + ') .discovery-card');
  await sound(story('moon',2));
  await audit('replaying a discovery');
  await tap(again);
  await sound(compare('moon'));
  await check('.sizecompare-close');
  await tap('.sizecompare-close');
  await tap('.sticker-toggle');
  await tap('.book-tab[data-page=album]');
  await tap('.sticker-tile[data-sticker=red-planet]');
  await sound(story('mars'));
  await tap('.memory-revisit');
  await sound(story('mars'));
  await tap('.kid-rocket');
  await sound(tripSpeechKo('mars'));
  await tap('.rockettrip-close');
  await tap('.info-panel-close');
  await tap('.stars-entry');
  await tap('.star-node[data-key=proxima]');
  await sound(story('proxima'));
  await tap('.light-tab');
  await tap('.light-send');
  await check('.light-lane[data-key=sun]');
  await tap('.light-lane[data-key=sun]');
  await sound(LIGHT_STORIES.sun);
  assert.ok(requests.some(r => r.cached && r.path.endsWith('.mp3')), 'no narration served offline');
  assert.ok((await state()).discoveries.includes('light'));
  console.log('Offline return, album, Mars flight, and previously unplayed audio passed');

  // Losing a running context is a separate path from a failed first boot.
  await tap('.stars-modal .play-close');
  const prior = await state();
  await el('#explorer canvas').evaluate(canvas => {
    const extension = canvas.getContext('webgl2').getExtension('WEBGL_lose_context');
    if (extension) extension.loseContext();
    else canvas.dispatchEvent(new Event('webglcontextlost',{cancelable:true}));
  });
  await check('.graphics-pictures');
  await tap('.graphics-pictures');
  await el('.picture-grid').waitFor();
  assert.deepEqual(await state(),prior);
  await tap('.picture-retry');
  await el('#explorer canvas').waitFor();
  await el('.guide-start').waitFor();
  assert.deepEqual(await state(),prior);
  console.log('Offline recovery from a lost context and return to 3D passed');
}

async function pictures(session) {
  const {page,el,tap,check,sound,audit,state} = session;
  await audit('pictures');
  await check('.picture-retry');
  await check('.picture-grid [data-key=moon]');
  await tap('.picture-audio');
  await tap('.guide-start');
  await tap('.quest-hint');
  await tap('.quest-choice[data-key=mars]');
  assert.ok((await state()).stickers.includes('red-planet'));
  await tap('.kid-compare');
  await audit('pictures comparison');
  await tap('.sizecompare-close');
  await tap('.kid-rocket');
  await el('.picture-journey').waitFor();
  await tap('.rockettrip-close');
  await tap('.info-panel-close');
  await sound();
  await tap('.picture-audio');
  await tap('.picture-grid [data-key=proxima]');
  await sound(story('proxima'));
  await audit('stars');
  await tap('.light-tab');
  await tap('.light-send');
  await el('.light-lane[data-key=moon].arrived').waitFor();
  assert.ok(!((await state()).discoveries ?? []).includes('light'));
  await el('.light-lane[data-key=proxima].arrived').waitFor();
  await audit('light arrivals');
  await tap('.light-lane[data-key=moon]');
  await sound(LIGHT_STORIES.moon);
  await tap('.star-panel .play-close');
  await tap('.sticker-toggle');
  await tap('.book-tab[data-page=play]');
  await tap('.lab-shelf [data-lab=ice]');
  await tap('.lab-option[data-key=io]');
  await sound(story('io'));
  await tap('.lab-option[data-key=europa]');
  await sound(story('europa',1));
  assert.deepEqual((await state()).discoveries,['light','ice']);
  await audit('ice');
  await tap('.lab .play-close');
  const playLab = async id => {
    await tap('.sticker-toggle');
    await tap('.book-tab[data-page=play]');
    await tap('.lab-shelf [data-lab=' + id + ']');
  };
  await playLab('heat');
  await tap('.lab-option[data-key=mercury]');
  await sound(story('mercury'));
  await tap('.lab-option[data-key=venus]');
  await sound(LAB_SPEECH.heat);
  assert.equal(await el('.heat-reading').count(),2);
  for (const [id,steps,line] of [
    ['rotation',2,story('earth',2)], ['phases',4,LAB_SPEECH.phases],
    ['orbit',4,story('nereid')], ['tail',2,story('halley',2)],
  ]) {
    await tap('.lab .play-close');
    await playLab(id);
    for (let i=1;i<steps;i++) await tap('.lab-next');
    assert.ok(!(await state()).discoveries.includes(id));
    await tap('.lab-next');
    await sound(line);
    assert.ok((await state()).discoveries.includes(id));
    if (id === 'rotation') assert.equal(await el('.lab-art .polar-map').count(),2);
    await check('.lab .play-close');
    await audit(id);
  }
  await page.setViewportSize({width:667,height:375});
  await check('.lab .play-close');
  await page.keyboard.press('Escape');
  await tap('.sticker-toggle');
  await check('.sticker-book-close');
  await page.keyboard.press('Escape');
  assert.equal(await page.evaluate(() => document.querySelectorAll('[inert] button:focus').length),0);
  console.log('No WebGL, muted play, motion, labs and reachable controls passed');
  await fullBook(session);
}

// Complete each question once through the actual guide, with the network and
// narration turned off. Keep the six experiments and the light card earned
// above so a crowded album also exercises scrolling, naming and replay.
async function fullBook({page,ctx,el,tap,ready,audit,state,sound,check}) {
  await page.setViewportSize({width:320,height:568});
  await page.waitForFunction(() => !!navigator.serviceWorker.controller,null,{timeout:60000});
  await ctx.setOffline(true);
  await tap('.picture-audio');
  const completed = new Set();
  for (let day=1;day<=12;day++) {
    const date = '2027-01-' + String(day).padStart(2,'0');
    await page.clock.setFixedTime(new Date(date + 'T02:00:00Z'));
    await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
    const missions = missionsForDate(date);
    assert.deepEqual((await state()).plan.ids,missions.map(m => m.id));
    for (const [i,m] of missions.entries()) {
      if (completed.has(m.id)) continue;
      await tap('.sticker-toggle');
      await el('.mission-start').nth(i).tap();
      assert.equal(await el('#quest-title').textContent(),m.promptKo);
      const {keys,answers} = guideFor(m);
      const before = await state();
      await tap('.quest-hint');
      const other = keys.find(key => !answers.includes(key));
      if (other) await tap('.quest-choice[data-key=' + other + ']');
      assert.deepEqual(await state(),before,'hint or wrong choice advanced ' + m.id);
      await tap('.quest-choice[data-key=' + keys.find(key => answers.includes(key)) + ']');
      if (m.predicate.type === 'action') {
        const compare = m.predicate.action === 'size-compare';
        await tap(compare ? '.kid-compare' : '.kid-rocket');
        await tap(compare ? '.sizecompare-close' : '.rockettrip-close');
      }
      assert.ok((await state()).done[date].includes(m.id),m.id);
      completed.add(m.id);
      await tap('.info-panel-close');
    }
  }
  assert.equal(completed.size,MISSION_CATALOG.length);
  for (const [key,steps] of [['sun',11],['mars',2],['moon',4]]) {
    await tap('.picture-grid [data-key=' + key + ']');
    await tap('.kid-compare');
    for (let i=0;i<steps;i++) await tap('.width-add');
    await tap('.sizecompare-close');
    await tap('.info-panel-close');
  }
  await sound();
  const saved = await state();
  assert.equal(saved.stickers.length,MISSION_CATALOG.length);
  assert.deepEqual([...saved.discoveries].sort(),Object.keys(DISCOVERIES).sort());
  await ready(true);
  assert.deepEqual(await state(),saved);
  for (const id of saved.discoveries) {
    await tap('.sticker-toggle');
    await tap('.book-tab[data-page=album]');
    const again = '.observation-again[data-discovery=' + id + ']';
    await tap('.observation-entry:has(' + again + ') .discovery-card');
    await check(again);
    if (id === 'ice' || id === 'tail') await audit('full observation book ' + id);
    await tap(again);
    if (id === 'light') {
      await el('.light-send').waitFor();
      await tap('.star-panel .play-close');
    } else if (id.endsWith('-width')) {
      await el('.width-game[data-body=' + DISCOVERIES[id].body + ']').waitFor();
      await tap('.sizecompare-close');
    } else {
      await el('.lab[data-lab=' + id + ']').waitFor();
      await tap('.lab .play-close');
    }
  }
  assert.deepEqual((await state()).discoveries,saved.discoveries);
  await sound();
  console.log('All 25 missions and 10 observation cards passed offline');
}

async function keyboard({page,el,check,tap,audit,sound,state}) {
  await audit('large screen');
  // A mouse drag starting on the Sun must only orbit the camera.
  await page.mouse.move(640,400);
  await page.mouse.down();
  await page.mouse.move(700,400,{steps:3});
  await page.mouse.up();
  assert.ok(!await el('#info-panel').isVisible());
  await sound();
  if (!useWebKit) {
    await page.keyboard.press('Tab');
    assert.ok(await page.evaluate(() => document.activeElement.matches('button:not([inert])')
      && document.activeElement.getClientRects().length > 0));
  }
  const saturn = '.planet-list-item[data-key=saturn]';
  await el(saturn).focus();
  await page.keyboard.press('Enter');
  await sound(story('saturn'));
  await el('.kid-compare').focus();
  await page.keyboard.press('Space');
  await sound(compare('saturn'));
  await check('.sizecompare-close');
  assert.equal(await el('.sizecompare-row').count(),2);
  await audit('Saturn comparisons');
  if (!useWebKit) {
    await page.keyboard.press('Shift+Tab');
    assert.ok(await page.evaluate(() => !!document.activeElement.closest('.sizecompare')));
  }
  await page.keyboard.press('Escape');
  assert.ok(await el('#info-panel.open').isVisible());
  assert.ok(await el('.kid-compare').evaluate(e => e === document.activeElement));
  await tap('.kid-moons');
  const moons = el('.kid-satellite');
  assert.equal(await moons.count(),7);
  assert.ok(await el('.kid-satellite .orb').first().evaluate(e => e.getBoundingClientRect().width >= 32));
  await tap('.sibling-scale');
  const [rhea,titan] = await el('.kid-satellite .orb').evaluateAll(nodes =>
    [nodes[4].getBoundingClientRect().width,nodes[5].getBoundingClientRect().width]);
  assert.ok(Math.abs(rhea/titan - BODIES.rhea.radius/BODIES.titan.radius) < .002);
  await tap('.kid-satellite:has-text("타이탄")');
  await sound(story('titan'));
  await page.keyboard.press('Escape');
  await tap('.planet-list-item[data-key=pluto]');
  await sound(story('pluto'));
  await el('.kid-details-toggle').click();
  assert.ok((await el('.model-notice:visible').innerText()).includes('상상 그림'));
  await tap('.info-panel-close');
  const before = await state();
  assert.ok(before.stickers.includes('rings'));
  await page.clock.setFixedTime(new Date('2027-01-01T15:01:00Z'));
  await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
  await tap('.sticker-toggle');
  const after = await state();
  assert.equal(after.plan.date,'2027-01-02');
  assert.ok(!after.plan.ids.some(id => before.plan.ids.includes(id)));
  assert.deepEqual(after.stickers,before.stickers);
  assert.equal(await el('.mission-start').count(),5);
  await check('.sticker-book-close');
  console.log('Drag, keyboard dialogs, scale, artwork and local midnight passed');
}
