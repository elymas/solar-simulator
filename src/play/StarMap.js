import { LIGHT_STORIES, NEARBY_STARS, STAR_DATA, SUN_SAFETY_KO } from '../planets/planetData.js';
import { BODIES, icon, orb } from '../ui/visuals.js';
import { cancel, speak, speakBody } from '../audio/tts.js';
import { closeDialog, openDialog } from '../ui/dialog.js';
import { discoveryCard } from './discoveries.js';
import { emitPlayEvent } from './playEvents.js';

// Group schematic. Numbers are distances from Earth, and there is deliberately
// no orbital ring around the Sun or sky coordinate scale.
const groups = [
  ['어느 별이 우리와 가장 가까울까?', ['proxima','alphaA','alphaB']],
  ['밤하늘에서 가장 밝게 보이는 별은?', ['siriusA','siriusB']],
  ['태양보다 훨씬 큰 두 별을 만나 봐!', ['betelgeuse','stephenson2_18']],
];

export const LIGHT_ROUTES = [
  {key:'moon', time:'약 1.3초', ms:1300},
  {key:'sun', time:'약 8분', ms:2120},
  {key:'proxima', time:'약 4.24년', ms:3020},
];

export class StarMap {
  constructor({ reducedMotion = false } = {}) {
    this.reducedMotion = reducedMotion;
    this.entry = document.createElement('button');
    this.entry.className = 'sky-tool stars-entry';
    this.entry.innerHTML = icon('stars') + '<span>이웃별</span>';
    this.entry.setAttribute('aria-label','이웃별 지도');
    this.entry.onclick = () => this.open();
    this.el = document.createElement('section');
    this.el.hidden = true;
    this.el.className = 'play-modal stars-modal';
    this.el.setAttribute('role','dialog');
    this.el.setAttribute('aria-label','이웃별 지도와 빛 여행');
    this.el.innerHTML = `
      <div class="play-panel star-panel">
        <header class="play-heading">
          <button class="play-close" aria-label="별 지도 닫기">${icon('close')}</button>
          <button class="book-tab star-tab" aria-controls="neighbor-sky">${icon('stars')}별 지도</button>
          <button class="book-tab light-tab" aria-controls="light-game">빛 여행</button>
        </header>
        <div id="neighbor-sky">
          <section class="star-fact">
            <div class="star-portrait"></div>
            <div class="star-name"><h2></h2><span></span></div>
            <button class="star-replay" aria-label="다시 듣기">${icon('sound')}</button>
            <button class="star-next" aria-label="다음 이야기">${icon('next')}</button>
            <p aria-live="polite"></p>
          </section>
          <div class="star-groups"></div>
          <p class="model-notice">1광년은 빛이 1년 동안 가는 거리예요. 지구에서 얼마나 먼지 숫자로 읽어 보세요. 별의 위치와 크기는 보기 쉽게 그렸어요.</p>
        </div>
        <div id="light-game" hidden>
          <h2>어느 빛이 먼저 도착할까요?</h2>
          <p class="light-instructions">세 곳에서 동시에 빛을 보내 봐요. 도착한 빛을 누르면 시간을 들을 수 있어요.</p>
          <div class="light-lanes"></div>
          <button class="light-send play-btn primary">${icon('play')}빛 보내기</button>
          <div class="light-result" aria-live="polite"></div>
          <p class="model-notice">도착 순서를 보려고 거리와 기다리는 시간을 줄였어요. 빛의 빠르기는 같아요.</p>
          <p class="sun-safety">${SUN_SAFETY_KO}</p>
        </div>
      </div>`;
    this.el.onclick = (e) => { if (e.target === this.el) this.close(); };
    this.el.querySelector('.play-close').onclick = () => this.close();
    this.el.querySelector('.star-tab').onclick = () => this._tab(false);
    this.el.querySelector('.light-tab').onclick = () => this._tab(true);
    this.el.querySelector('.star-replay').onclick = () => this._tell();
    this.el.querySelector('.star-next').onclick = () => {
      this._show(this.key,(this.index + 1) % BODIES[this.key].factsKo.length);
      this._tell();
    };
    this.el.querySelector('.light-send').onclick = () => this._send();
    this.buttons = {};
    for (const [label,keys] of groups) {
      const section = document.createElement('section');
      const title = document.createElement('h3');
      title.textContent = label;
      section.append(title);
      const list = document.createElement('div');
      list.className = 'star-cluster';
      for (const key of keys) {
        const star = BODIES[key];
        const button = document.createElement('button');
        button.className = 'star-node';
        button.dataset.key = key;
        const name = document.createElement('span');
        name.textContent = star.shortName || star.nameKo;
        const distance = document.createElement('small');
        distance.textContent = '약 ' + star.distance.toLocaleString('ko-KR') + '광년';
        button.append(orb(key),name,distance);
        button.onclick = () => {
          this._show(key,0);
          this._tell();
          this.el.querySelector('.star-fact').scrollIntoView?.({block:'nearest'});
        };
        this.buttons[key] = button;
        list.append(button);
      }
      section.append(list);
      this.el.querySelector('.star-groups').append(section);
    }
    this.lanes = LIGHT_ROUTES.map(({key, ms}) => {
      const lane = document.createElement('button');
      lane.className = 'light-lane';
      lane.dataset.key = key;
      // Use the same speed for all three dots, even with compressed distances.
      lane.style.setProperty('--length', (100 * ms / LIGHT_ROUTES.at(-1).ms) + '%');
      const body = BODIES[key];
      const name = body.shortName || body.nameKo;
      lane.innerHTML = `
        <span class="light-origin"></span><span class="sr-title">에서</span>
        <span class="light-end"></span><span class="sr-title">까지</span>
        <span class="light-track"><i></i><strong></strong></span>
        <span class="sr-title">도착 시간 듣기</span>`;
      lane.querySelector('.light-origin').append(orb(key),name);
      lane.querySelector('.light-end').append(orb('earth'), '지구');
      lane.onclick = () => {
        if (key === 'proxima') speakBody(BODIES.proxima,1);
        else speak(LIGHT_STORIES[key]);
      };
      this.el.querySelector('.light-lanes').append(lane);
      return lane;
    });
    this._resetFlight();
    document.body.append(this.entry,this.el);
  }

  open(key = 'proxima', light = false) {
    this.el.hidden = false;
    openDialog(this.el, () => this.close());
    this._tab(light);
    this._show(key,0);
  }

  _tab(light) {
    cancel();
    this._resetFlight();
    this.el.querySelector('.star-tab').setAttribute('aria-pressed',String(!light));
    this.el.querySelector('.light-tab').setAttribute('aria-pressed',String(light));
    this.el.querySelector('#neighbor-sky').hidden = light;
    this.el.querySelector('#light-game').hidden = !light;
    this.el.firstElementChild.scrollTop = 0;
  }

  _show(key,index) {
    const star = NEARBY_STARS[key] || STAR_DATA[key];
    if (!star) return;
    this.key = key;
    this.index = index;
    const fact = this.el.querySelector('.star-fact');
    fact.querySelector('.star-portrait').replaceChildren(orb(key));
    fact.querySelector('h2').textContent = star.nameKo;
    fact.querySelector('.star-name span').textContent =
      star.typeKo.split(' (')[0] + ' · ' + (index + 1) + ' / ' + star.factsKo.length;
    fact.querySelector('p').textContent = star.factsKo[index];
    for (const [k,button] of Object.entries(this.buttons)) {
      button.setAttribute('aria-pressed',String(k === key));
    }
  }

  _tell() {
    speakBody(BODIES[this.key],this.index);
    emitPlayEvent('select', { body:this.key, story:this.index });
  }


  visit(key) {
    this.open(key);
    this._tell();
  }

  _resetFlight() {
    this._flight = null;
    for (const animation of this._animations ?? []) animation.cancel();
    this._animations = [];
    const send = this.el.querySelector('.light-send');
    send.disabled = false;
    send.innerHTML = icon('play') + '빛 보내기';
    this.el.querySelector('.light-result').replaceChildren();
    for (const lane of this.lanes) {
      lane.disabled = true;
      lane.classList.remove('arrived');
      lane.querySelector('.light-track strong').textContent = '';
    }
  }

  _send() {
    cancel();
    this._resetFlight();
    const send = this.el.querySelector('.light-send');
    send.disabled = true;
    send.textContent = '빛이 오는 중이에요';
    const flight = this._flight = new Set();
    const arrive = (lane, index) => {
      if (this._flight !== flight || flight.has(lane)) return;
      flight.add(lane);
      const {time} = LIGHT_ROUTES[index];
      lane.disabled = false;
      lane.classList.add('arrived');
      lane.querySelector('.light-track strong').textContent = time;
      if (flight.size !== this.lanes.length) return;
      send.disabled = false;
      send.innerHTML = icon('reset') + '다시 보내기';
      const result = this.el.querySelector('.light-result');
      result.append('달이 가장 가까워서 달빛이 먼저 도착해요.', discoveryCard('light'));
      emitPlayEvent('observed', { body:'proxima', id:'light' });
    };
    this.lanes.forEach((lane,i) => {
      const pulse = lane.querySelector('i');
      if (this.reducedMotion || !pulse.animate) {
        arrive(lane,i);
        return;
      }
      const animation = pulse.animate([
        {left:'0%', opacity:1}, {left:'100%', opacity:1},
      ], {duration:LIGHT_ROUTES[i].ms, easing:'linear'});
      animation.onfinish = () => arrive(lane,i);
      this._animations.push(animation);
    });
  }

  close() {
    if (this.el.hidden) return;
    cancel();
    this._resetFlight();
    this.el.hidden = true;
    closeDialog(this.el);
  }

  dispose() {
    this.close();
    this.entry.remove();
    this.el.remove();
  }
}
