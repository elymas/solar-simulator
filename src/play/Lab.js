import { BODIES, icon, orb, pictureUrl } from '../ui/visuals.js';
import { openDialog, closeDialog } from '../ui/dialog.js';
import { cancel, speak, speakBody } from '../audio/tts.js';
import { emitPlayEvent } from './playEvents.js';
import { discoveryCard } from './discoveries.js';
import { LABS, LAB_SPEECH } from './labData.js';

const phases = ['삭', '초승달','상현달','차오르는 달','보름달','기우는 달','하현달','그믐달'];
const circle = Math.PI * 2;

export function moonPhase(step) {
  // Northern hemisphere, sun to the left in the plan view. The visible
  // terminator projects to an ellipse on the face seen from Earth.
  const theta = circle * step / 8;
  const d = Math.cos(theta);
  const lit = (1 - d) / 2;
  return {
    label:phases[step],
    lit,
    x:165 - 66 * d,
    y:92 + 66 * Math.sin(theta),
    mirror: step > 4 ? -1 : 1,
    path:`M0 -39 A39 39 0 0 1 0 39 A${Math.abs(d*39)} 39 0 0 ${d > 0 ? 0 : 1} 0 -39Z`,
  };
}

export function cometDiagram(step) {
  // A separate, compressed teaching ellipse. The Sun is at the right focus.
  const a = 96, e = .68;
  const angle = Math.PI * (step / 50 - 1);
  const sun = 146 + a * e;
  const x = 146 + a * Math.cos(angle);
  const y = 111 + a * Math.sqrt(1 - e*e) * Math.sin(angle);
  const dx = x - sun, dy = y - 111;
  const distance = Math.hypot(dx,dy);
  const length = Math.min(90, 3020 / distance,
    .9 * Math.min((dx > 0 ? 352-x : x-8) / Math.abs(dx || .001),
      (dy > 0 ? 213-y : y-8) / Math.abs(dy || .001)) * distance);
  // The straight ion tail follows the outward radial. The curved dust
  // trail bends back along the orbit. This is a direction diagram, not
  // a numerical model of particles of different sizes.
  const ux = dx/distance, uy = dy/distance;
  const dustX = x + length * (.67*ux + .58*uy);
  const dustY = y + length * (.67*uy - .58*ux);
  return { x,y,sun,distance, endX:x + length*ux, endY:y + length*uy,
    dustX, dustY, bendX:x + length*.46*ux, bendY:y + length*.46*uy };
}

// The slider moves a point around the ellipse. Steps are positions, not days.
export function nereidDiagram(step) {
  const a = 140, e = BODIES.nereid.eccentricity;
  const t = (step - 8) * Math.PI / 8;
  const b = a * Math.sqrt(1-e*e);
  const x = 180 + a * Math.cos(t);
  const y = 111 + b * Math.sin(t);
  const focus = 180 + a * e;
  return {a,b,x,y,focus,distance:Math.hypot(focus-x,111-y)};
}

function nereid(step) {
  const {a,b,x,y,focus} = nereidDiagram(step);
  return `<ellipse cx="180" cy="111" rx="${a}" ry="${b}" fill="none" stroke="#80abdb" stroke-dasharray="5 4" stroke-width="2"/>
    <path d="M${focus} 111 L${x} ${y}" stroke="#ffda82" stroke-width="3"/>
    ${picture('neptune',focus,111,19)}
    <text x="${focus}" y="153" text-anchor="middle" font-size="15" fill="#e6f4ff">해왕성</text>
    ${picture('nereid',x,y,12)}
    <circle cx="${x}" cy="${y}" r="14" fill="none" stroke="#ffda82"/>`;
}

// Mean surface temperatures in degrees Celsius. Both bars start at 0 °C.
// https://science.nasa.gov/resource/solar-system-temperatures/
const temperature = {mercury:167,venus:464};
function heatReading(key) {
  const label = document.createElement('span');
  label.className = 'heat-reading';
  const c = temperature[key];
  label.textContent = (key === 'mercury' ? '첫째' : '둘째') + ' 행성';
  const degree = document.createElement('strong');
  degree.textContent = '평균 ' + c + ' °C';
  const bar = document.createElement('span');
  bar.className = 'heat-bar';
  bar.style.setProperty('--heat', c / 5 + '%');
  label.append(degree,bar);
  return label;
}

function picture(key, x,y,r) {
  return `<image href="${pictureUrl(key)}" x="${x-r}" y="${y-r}" width="${2*r}" height="${2*r}"/>`;
}

function rays() {
  return picture('sun',37,92,29) +
    [69,92,115].map(y => `<path d="M73 ${y}h17m-6 -5l6 5-6 5" stroke="#ffd677" fill="none" stroke-width="2"/>`).join('');
}

// Orthographic view from above the North Pole at the equinox. Rotate the
// two co-registered maps together under a fixed light boundary, with the
// house following a single point on land. No device location is used.
function polarGlobe() {
  const maps = (import.meta.env?.BASE_URL || '/') + 'icons/orbs/north-';
  return `${rays()}
    <defs>
      <clipPath id="lab-night"><rect x="182" y="9" width="84" height="166"/></clipPath>
      <radialGradient id="lab-atmosphere" cx=".38" cy=".45" r=".65">
        <stop offset=".52" stop-color="#061a33" stop-opacity="0"/>
        <stop offset="1" stop-color="#030b1d" stop-opacity=".6"/>
      </radialGradient>
    </defs>
    <circle cx="182" cy="92" r="81" fill="#152846" stroke="#80cdff"/>
    <image class="polar-map" href="${maps}day.webp" x="100" y="10" width="164" height="164"/>
    <g clip-path="url(#lab-night)">
      <image class="polar-map polar-night" href="${maps}night.webp" x="100" y="10" width="164" height="164"/>
    </g>
    <circle cx="182" cy="92" r="81" fill="url(#lab-atmosphere)"/>
    <path d="M182 11v162" stroke="#bfecff90" stroke-dasharray="4 5"/>
    <circle cx="182" cy="92" r="63" fill="none" stroke="#fff7" stroke-dasharray="3 5"/>
    <g class="home-marker">
      <circle r="15" fill="#fff0b0" stroke="#ffc052" stroke-width="2"/>
      <path d="M-8 8V-2L0-9 8-2V8H2V2H-2V8Z" fill="#8f3620"/>
    </g>
    <g font-size="15" text-anchor="middle">
      <text fill="#ffe197" x="132" y="193">낮</text>
      <text fill="#aad9ff" x="230" y="193">밤</text>
    </g>
    <g transform="translate(312 92)">
      <circle r="31" fill="#19365a" stroke="#43739c"/>
      <path d="M-18-5L0-20 18-5V16H-18Z" fill="#e3b285"/>
      <path d="M-22-4L0-22 22-4" stroke="#d86443" stroke-width="6" fill="none"/>
      <path d="M-13-2h10V9h-10zM3-2h10V9H3z" class="home-windows"/>
      <text y="52" font-size="15" text-anchor="middle" fill="#edf5ff">우리 집</text>
    </g>`;
}

function rotateGlobe(chart, step) {
  const theta = step * Math.PI/6;
  for (const node of chart.querySelectorAll('.polar-map')) {
    node.setAttribute('transform', `rotate(${-30 * step} 182 92)`);
  }
  const x = 182 - 63 * Math.cos(theta);
  const y = 92 + 63 * Math.sin(theta);
  chart.querySelector('.home-marker').setAttribute('transform', `translate(${x} ${y})`);
  chart.querySelector('.home-windows').setAttribute('fill', x > 182.01 ? '#fffa8e' : '#366e95');
}

function lunar(step) {
  const { x,y,mirror,path,label } = moonPhase(step);
  return `${rays()}<circle cx="165" cy="92" r="66" fill="none" stroke="#719bcf" stroke-dasharray="3 4"/>
    ${picture('earth',165,92,26)}
    <path d="M165 66a26 26 0 0 1 0 52Z" fill="#010819cc"/>
    <circle cx="${x}" cy="${y}" r="12" fill="#253957" stroke="#c1ccdd"/>
    <path d="M${x} ${y-12}a12 12 0 0 0 0 24Z" fill="#ebe3cf"/>
    <path d="M${x} ${y}L165 92" stroke="#86ddff88" stroke-dasharray="2 4"/>
    <text x="297" y="28" fill="#b9cde5" font-size="13" text-anchor="middle">지구에서 보면</text>
    <g transform="translate(297 92) scale(${mirror} 1)">
      <circle r="39" fill="#1a2a41" stroke="#6e7a96"/>
      <path d="${path}" fill="#fff1ce"/>
    </g>
    <text x="297" y="161" fill="#fff1ce" font-size="17" text-anchor="middle">${label}</text>`;
}

function comet(step) {
  const { x,y,sun,endX,endY,dustX,dustY,bendX,bendY } = cometDiagram(step);
  const dust = `M${x} ${y}Q${bendX} ${bendY} ${dustX} ${dustY}`;
  return `<ellipse cx="146" cy="111" rx="96" ry="${96 * Math.sqrt(1-.68**2)}" fill="none" stroke="#7394bd" stroke-dasharray="4 4"/>
    ${picture('sun',sun,111,20)}
    <path d="${dust}" stroke="#ffd67255" stroke-width="11" fill="none" stroke-linecap="round"/>
    <path d="${dust}" stroke="#ffda82" stroke-width="4" fill="none" stroke-linecap="round"/>
    <path d="M${x} ${y}L${endX} ${endY}" stroke="#51dffe55" stroke-width="10" stroke-linecap="round"/>
    <path d="M${x} ${y}L${endX} ${endY}" stroke="#acebff" stroke-width="3" stroke-linecap="round"/>
    <circle cx="${x}" cy="${y}" r="7" fill="#c9f0ff"/>
    <circle cx="${x}" cy="${y}" r="4" fill="#767d8e"/>`;
}


export class Lab {
  constructor() {
    this.el = document.createElement('section');
    this.el.className = 'play-modal lab';
    this.el.setAttribute('role','dialog');
    this.el.setAttribute('aria-labelledby','lab-title');
    this.el.hidden = true;
    this.el.innerHTML = `
      <div class="play-panel lab-panel">
        <header class="play-heading">
          <button class="play-close" aria-label="실험 닫기">${icon('close')}</button>
          <h2 id="lab-title"></h2>
        </header>
        <p class="lab-goal"></p>
        <div class="lab-experiment"></div>
        <div class="lab-answer" aria-live="polite"></div>
        <div class="lab-award"></div>
        <p class="model-notice"></p>
      </div>`;
    this.el.querySelector('.play-close').onclick = () => this.close();
    this.el.onclick = e => { if (e.target === this.el) this.close(); };
    this.stage = this.el.querySelector('.lab-experiment');
    this.goal = this.el.querySelector('.lab-goal');
    this.answer = this.el.querySelector('.lab-answer');
    this.award = this.el.querySelector('.lab-award');
    document.body.append(this.el);
  }

  open(id) {
    if (!Object.hasOwn(LABS, id)) return;
    cancel();
    this.id = id;
    this.done = false;
    this.el.dataset.lab = id;
    this.el.querySelector('h2').textContent = LABS[id].title;
    this.goal.textContent = LABS[id].goal;
    const note = this.el.querySelector('.model-notice');
    const context = id === 'rotation' ? '북극 위에서 본 낮과 밤이에요. 집은 예시로 표시했어요.'
      : id === 'ice' ? '위성 표면의 특징을 살린 상상 그림이에요.' : '이해를 돕는 그림이에요.';
    note.textContent = context + ' 크기와 거리는 실제와 달라요.';
    this.answer.replaceChildren();
    this.award.replaceChildren();
    this.stage.replaceChildren();
    if (id === 'heat' || id === 'ice') this._choose(id);
    else this._move(id);
    this.el.hidden = false;
    openDialog(this.el, () => this.close());
  }

  close() {
    if (this.el.hidden) return;
    closeDialog(this.el);
    this.el.hidden = true;
    cancel();
  }

  _complete() {
    if (this.done) return;
    this.done = true;
    const body = LABS[this.id].body;
    emitPlayEvent('observed', {body, id:this.id});
    this.award.append(discoveryCard(this.id));
    this.goal.textContent = '발견했어요! 계속 움직여 봐도 좋아요.';
  }

  _choose(id) {
    const heat = id === 'heat';
    const keys = heat ? ['mercury','venus'] : ['io','europa'];
    const checked = new Set();
    this.stage.className = 'lab-experiment lab-pair';
    for (const key of keys) {
      const button = document.createElement('button');
      button.className = 'lab-option';
      button.dataset.key = key;
      button.append(orb(key),BODIES[key].nameKo);
      button.onclick = () => {
        if (heat && !checked.has(key)) button.append(heatReading(key));
        checked.add(key);
        button.classList.add('examined');
        if (heat) {
          if (checked.size === 2) {
            this._complete();
            this.goal.textContent = '수성이 태양에 더 가깝지만 금성이 더 뜨거워요.';
            this.answer.textContent = LAB_SPEECH.heat;
            speak(LAB_SPEECH.heat);
          } else {
            const other = key === 'mercury' ? '금성' : '수성';
            this.goal.textContent = '이제 ' + other + '도 눌러서 온도를 비교해 봐요.';
            const index = key === 'mercury' ? 0 : 1;
            this.answer.textContent = BODIES[key].nameKo + ' · ' + BODIES[key].factsKo[index];
            speakBody(BODIES[key],index);
          }
        } else {
          const fact = key === 'io' ? 0 : 1;
          this.answer.textContent = BODIES[key].nameKo + ' · ' + BODIES[key].factsKo[fact];
          speakBody(BODIES[key],fact);
          if (checked.size === 2) {
            this._complete();
            this.goal.textContent = '이오의 화산과 유로파의 얼음, 둘 다 찾았어요!';
          } else {
            this.goal.textContent = key === 'io' ? '이제 하얀 얼음 위의 금을 찾아봐요.' : LABS.ice.goal;
          }
        }
      };
      this.stage.append(button);
    }
  }

  _move(id) {
    const tail = id === 'tail';
    const earth = id === 'rotation';
    const orbit = id === 'orbit';
    const max = tail ? 100 : orbit ? 15 : earth ? 11 : 7;
    let passedSun = false;
    this.stage.className = 'lab-experiment lab-range';
    this.stage.innerHTML = `
      <svg viewBox="0 0 360 ${tail || orbit ? 222 : 203}" class="lab-art" role="img"></svg>
      <input type="range" aria-label="${LABS[id].title}" min="0" max="${max}" step="1" value="0"/>
      <div class="lab-travel">
        <button class="lab-prev">${icon('back')}${tail ? '처음으로' : '뒤로'}</button>
        <button class="lab-next play-btn primary"></button>
      </div>`;
    const stage = this.stage;
    const chart = stage.querySelector('svg');
    if (earth) chart.innerHTML = polarGlobe();
    const slider = stage.querySelector('input');
    const next = stage.querySelector('.lab-next');
    const update = () => {
      const value = Number(slider.value);
      const user = value !== 0;
      let text;
      if (earth) {
        const day = Math.cos(value * Math.PI/6);
        text = Math.abs(day) < .01 ? '우리 집이 낮과 밤의 경계에 왔어요.'
          : day > 0 ? '우리 집은 지금 낮이에요. 햇빛이 비쳐요.' : '우리 집은 지금 밤이에요. 도시의 불빛을 찾아봐요.';
        rotateGlobe(chart, value);
        next.textContent = '지구 돌리기';
        if (day < -.01 && !this.done) {
          this._complete();
          speakBody(BODIES.earth,2);
        }
      } else if (orbit) {
        chart.innerHTML = nereid(value);
        const r = nereidDiagram(value).distance;
        text = value === 8 ? '해왕성에 가장 가까운 곳이에요!' : value === 0 ? '가장 멀리 있어요. 노란 선을 짧게 만들어 봐요.'
          : '노란 선이 짧을수록 두 천체가 가까워요.';
        slider.setAttribute('aria-valuetext', '가장 먼 거리의 ' + Math.round(100 * r / nereidDiagram(0).distance) + '%');
        next.textContent = '앞으로';
        if (value === 8 && !this.done) {
          this._complete();
          speakBody(BODIES.nereid,0);
        }
      } else if (tail) {
        chart.innerHTML = comet(value);
        text = '파란 이온 꼬리는 태양 반대쪽을 향해요. 노란 먼지 꼬리는 휘어져요.';
        if (Math.abs(value - 50) <= 6) {
          passedSun = true;
          if (!this.done) this.goal.textContent = '이제 태양을 지나 멀어질 때 꼬리를 살펴봐요.';
        } else if (value >= 65 && passedSun && !this.done) {
          this._complete();
          speakBody(BODIES.halley,2);
        }
        if (value === 0) {
          passedSun = false;
          if (!this.done) this.goal.textContent = LABS.tail.goal;
        }
        next.textContent = value < 44 ? '태양 가까이' : value < 65 ? '지나가기' : '한 바퀴 더';
      } else {
        chart.innerHTML = lunar(value);
        text = phases[value] + ' · ' + (user ? LAB_SPEECH.phases : '보통 달의 절반이 햇빛을 받아요. 북반구에서 본 모양이에요.');
        next.textContent = '달 움직이기';
        if (value === 4 && !this.done) {
          this._complete();
          speak(LAB_SPEECH.phases);
        }
      }
      this.answer.textContent = text;
      chart.setAttribute('aria-label',text);
      if (!orbit) {
        const where = value === 0 || value === max ? '태양에서 가장 멀어요.'
          : value === 50 ? '태양에 가장 가까워요.' : value < 50 ? '태양에 가까워져요.' : '태양에서 멀어져요.';
        slider.setAttribute('aria-valuetext', tail ? `궤도 ${value}%, ${where}` : text);
      }
    };
    const step = (way) => {
      const v = Number(slider.value);
      slider.value = tail ? (way < 0 || v >= 65 ? 0 : v < 44 ? 50 : 75) : (v + way * (earth || (orbit && v%2 === 0) ? 2 : 1) + max+1) % (max+1);
      update();
    };
    slider.oninput = update;
    stage.querySelector('.lab-prev').onclick = () => step(-1);
    next.onclick = () => step(1);
    update();
  }

  dispose() {
    this.close();
    this.el.remove();
  }
}
