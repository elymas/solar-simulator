import { LABS, LAB_FOR_BODY } from '../play/labData.js';
import { MODEL_MAPS } from '../planets/surfaceModels.js';
import { orb, icon } from './visuals.js';
import { SUN_SAFETY_KO, MOON_DATA, STAR_DATA, MOON_COUNT_AS_OF } from '../planets/planetData.js';
import { speakBody, isAvailable } from '../audio/tts.js';
import { canCompareSize } from '../play/SizeCompare.js';
import { STR, formatKoUnit } from './strings.js';

/**
 * Build an element from text. Always textContent, never innerHTML: plan.md A.1
 * lets downstream SPECs feed this same body shape from an external API
 * (SPEC-EARTH-003's ISS data), so no rendered node may carry markup.
 * @param {string} tag
 * @param {string} className
 * @param {string} [text]
 * @returns {HTMLElement}
 */
function el(tag, className, text = '') {
  const node = document.createElement(tag);
  node.className = className;
  node.textContent = text;
  return node;
}

/**
 * InfoPanel displays detailed information about a selected celestial body
 * in a slide-in sidebar panel.
 */
export class InfoPanel {
  constructor() {
    this.isOpen = false;
    this.onClose = null;
    this.body = null; // resolved data of the body on screen, for the replay button
    this.bodyKey = null;
    this._refreshAudio = () => { this.el.querySelector('.kid-replay').hidden = !isAvailable(); };
    // Play-layer entry points (SPEC-PLAY-001). The rocket rule is INJECTED rather
    // than derived here: SolarSystemView.canLaunchRocket is the one eligibility
    // table (travelFacts -> RocketJourney), and a second copy would be a second
    // answer to "can I fly there". Absent a wired view, the button stays hidden.
    this.onCompare = null;
    this.onRocket = null;
    this.canLaunch = () => false;
    this._injectStyles();
    this._createDOM();
  }

  /**
   * Inject CSS styles for the info panel into the document head.
   */
  _injectStyles() {
    const style = document.createElement('style');
    style.textContent = `
      .info-panel { display:none; position: fixed; z-index: 100; }
      .info-panel.open { display:block; }
      .planet-name-ko { font-size: 24px; }
      .planet-name { font-size: 13px; }
      .kid-fact { font-size: 18px; }
      .kid-action { min-width:48px; min-height:48px; }
    `;
    document.head.appendChild(style);
  }

  _createDOM() {
    this.el = document.createElement('section');
    this.el.id = 'info-panel';
    this.el.className = 'info-panel';
    this.el.inert = true;
    this.el.setAttribute('aria-labelledby', 'planet-name-ko');
    this.el.innerHTML = `
      <header class="kid-header">
        <span class="kid-emoji" aria-hidden="true"></span>
        <div class="kid-title">
          <h2 class="planet-name-ko" id="planet-name-ko"></h2>
          <span class="story-position"></span>
        </div>
        <button class="kid-replay" title="${STR.infoReplay}" aria-label="${STR.infoReplay}">${icon('sound')}</button>
        <button class="kid-next" title="다음 이야기" aria-label="다음 이야기">${icon('next')}</button>
        <button class="info-panel-close" aria-label="설명 닫기">${icon('close')}</button>
        <p class="sun-safety" hidden></p>
      </header>
      <div class="kid-content">
        <ul class="kid-facts" aria-live="polite"></ul>
        <div class="kid-actions">
          <button class="kid-action kid-compare" hidden>${icon('compare')}${STR.playCompare}</button>
          <button class="kid-action kid-rocket" hidden>${icon('rocket')}${STR.playRocket}</button>
        </div>
        <div class="kid-tools">
          <button class="kid-activity" hidden></button>
          <button class="kid-moons" aria-controls="info-moons" hidden>${icon('moon')}위성 보기</button>
          <button class="kid-details-toggle" aria-controls="info-details">${STR.infoDetailsToggle}</button>
        </div>
        <div class="kid-satellites" id="info-moons" hidden></div>
        <div class="info-details" id="info-details" hidden>
          <h3 class="planet-name"></h3>
          <p class="kid-size"></p>
          <div class="info-grid"></div>
          <p class="model-notice">탐험 화면에서는 크기와 거리를 보기 쉽게 바꿨어요.</p>
        </div>
      </div>
    `;
    for (const type of ['click','mousedown','touchstart']) {
      this.el.addEventListener(type, (e) => e.stopPropagation());
    }
    this.el.querySelector('.info-panel-close').addEventListener('click', () => {
      if (this.onClose) this.onClose();
      else this.hide();
    });
    for (const cls of ['.kid-details-toggle', '.kid-moons']) {
      this.el.querySelector(cls).addEventListener('click', () => {
        const button = this.el.querySelector(cls);
        const target = button.getAttribute('aria-expanded') === 'true' ? null : button.getAttribute('aria-controls');
        this._expand(target);
        // Align with the actual sticky header, including wrapped names.
        const top = button.parentElement.offsetTop - this.el.querySelector('.kid-header').offsetHeight;
        this.el.scrollTop = target && top <= this.el.scrollHeight - this.el.clientHeight ? top : 0;
      });
    }
    this.el.querySelector('.kid-replay').addEventListener('click', () => {
      if (this.body) speakBody(this.body, this._factIndex);
    });
    this.el.querySelector('.kid-next').addEventListener('click', () => {
      if (!this.body?.factsKo?.length) return;
      this._showFact((this._factIndex + 1) % this.body.factsKo.length);
      speakBody(this.body, this._factIndex);
    });
    this.el.querySelector('.kid-activity').addEventListener('click', () => {
      if (STAR_DATA[this.bodyKey]) this.onStars?.(this.bodyKey);
      else this.onLab?.(LAB_FOR_BODY[this.bodyKey]);
    });
    this.el.querySelector('.kid-compare').addEventListener('click', () => this.onCompare?.(this.bodyKey, this.body));
    this.el.querySelector('.kid-rocket').addEventListener('click', () => this.onRocket?.(this.bodyKey));
    document.body.appendChild(this.el);
  }

  _expand(id) {
    for (const button of this.el.querySelectorAll('button[aria-controls]')) {
      const controls = button.getAttribute('aria-controls');
      this.el.querySelector('[id="' + controls + '"]').hidden = controls !== id;
      button.setAttribute('aria-expanded', String(controls === id));
    }
    this.el.classList.toggle('expanded', Boolean(id));
    this._updateSafety();
  }

  _updateSafety() {
    const sun = this.bodyKey === 'sun';
    const first = this.body?.factsKo?.[this._factIndex] === SUN_SAFETY_KO;
    const pinned = sun && (!first || this.el.classList.contains('expanded'));
    const safety = this.el.querySelector('.sun-safety');
    safety.textContent = pinned ? SUN_SAFETY_KO : '';
    safety.hidden = !pinned;
    // Read the safety line as the first story, and keep it above the fold
    // when moving on or scrolling through facts. Never show two copies.
    this.el.querySelector('.kid-facts').hidden = pinned && first;
  }

  _showFact(index) {
    const facts = this.el.querySelectorAll('.kid-fact');
    this._factIndex = index;
    facts.forEach((node, i) => { node.hidden = i !== index; });
    this.el.querySelector('.kid-next').hidden = facts.length < 2;
    this.el.querySelector('.story-position').textContent = facts.length > 1 ? `${index + 1} / ${facts.length}` : '';
    this._updateSafety();
    if (MODEL_MAPS[this.bodyKey]) this.el.querySelector('.story-position').textContent += ' · 상상 그림';
    this.el.scrollTop = 0;
  }

  _formatOrbitalPeriod(days) {
    if (days >= 365.25) {
      const years = days / 365.25;
      return formatKoUnit(years.toFixed(2), STR.unitYear);
    }
    return formatKoUnit(days.toFixed(1), STR.unitDay);
  }

  /**
   * Format rotation period as human-readable string.
   * @param {number} hours
   * @returns {string}
   */
  _formatRotationPeriod(hours) {
    if (!hours) return STR.infoValueNone;
    const absHours = Math.abs(hours);
    const retrograde = hours < 0 ? STR.infoRetrogradeSuffix : '';

    if (absHours >= 24) {
      const days = absHours / 24;
      return `${formatKoUnit(days.toFixed(1), STR.unitDay)}${retrograde}`;
    }
    return `${formatKoUnit(absHours.toFixed(1), STR.unitHour)}${retrograde}`;
  }

  /**
   * Find moon data by key across all parent planets.
   * @param {string} key - Moon key.
   * @returns {Object|null} Moon data object or null.
   */
  _findMoonData(key) {
    for (const moons of Object.values(MOON_DATA)) {
      const found = moons.find((m) => m.key === key);
      if (found) return found;
    }
    return null;
  }

  show(planetKey, planetData, story = 0) {
    // Resolve the correct data source with explicit type detection
    const moonData = this._findMoonData(planetKey);
    const starData = STAR_DATA[planetKey] || null;
    const data = moonData || starData || planetData;
    if (!data) return null;

    const nameEl = this.el.querySelector('.planet-name');
    const nameKoEl = this.el.querySelector('.planet-name-ko');
    const gridEl = this.el.querySelector('.info-grid');

    if (!this.isOpen) {
      this._before = document.activeElement;
      window.addEventListener('solar-audio', this._refreshAudio);
    }
    this.body = data;
    this.bodyKey = planetKey;
    nameEl.textContent = data.name || planetKey;
    nameKoEl.textContent = data.nameKo || '';
    this._renderKidView(data);
    if (story && data.factsKo?.[story]) this._showFact(story);

    const items = [];

    if (starData) {
      // Star-specific data
      items.push({ label: STR.infoType, value: data.typeKo });
      items.push({ label: STR.infoRadius, value: `${data.radiusSolar} R\u2609` });
      items.push({ label: STR.infoDistance, value: `약 ${data.distance.toLocaleString()}광년` });
      items.push({ label: STR.infoMass, value: `${data.mass} ${data.massUnit}` });
      items.push({ label: STR.infoLuminosity, value: `${data.luminosity.toLocaleString()} ${data.luminosityUnit}` });
      items.push({ label: STR.infoSurfaceTemp, value: `${data.surfaceTemp.toLocaleString()} K` });
      items.push({ label: STR.infoConstellation, value: data.constellationKo });
      items.push({ label: STR.infoApparentMag, value: data.apparentMagnitude.toString() });
      items.push({ label: STR.infoAbsoluteMag, value: data.absoluteMagnitude.toString() });
    } else if (planetKey === 'sun') {
      items.push({ label: STR.infoDiameter, value: `${(data.radius * 2).toLocaleString()} km` });
      items.push({ label: STR.infoSurfaceTemp, value: '5,778 K' });
      items.push({ label: STR.infoRotationPeriod, value: this._formatRotationPeriod(data.rotationPeriod) });
      items.push({ label: STR.infoAxialTilt, value: `${data.axialTilt}\u00B0` });
    } else if (moonData) {
      items.push({ label: STR.infoDiameter, value: `${(data.radius * 2).toLocaleString()} km` });
      items.push({ label: STR.infoDistanceFromParent, value: `${data.distanceFromParent?.toLocaleString()} km` });
      items.push({ label: STR.infoOrbitalPeriod, value: this._formatOrbitalPeriod(Math.abs(data.orbitalPeriod)) });
      items.push({ label: STR.infoRotationPeriod, value: this._formatRotationPeriod(data.rotationPeriod) });
      items.push({ label: STR.infoAxialTilt, value: `${data.axialTilt}\u00B0` });
      items.push({ label: STR.infoEccentricity, value: data.eccentricity?.toFixed(4) || STR.infoValueNone });
      if (data.retrograde) {
        items.push({ label: STR.infoOrbit, value: STR.infoValueRetrograde });
      }
    } else if (data.category === 'belt') {
      // A band has no diameter, no spin and no tilt. Two honest rows here; the
      // kid section above carries the rest (SPEC-EVENTS-001 REQ-EVT-205).
      items.push({ label: STR.infoClassification, value: STR.infoValueBelt });
      items.push({ label: STR.infoDistanceFromSun, value: `${data.distance} AU` });
    } else if (data.category === 'dwarf') {
      items.push({ label: STR.infoClassification, value: STR.infoValueDwarfPlanet });
      items.push({ label: STR.infoDiameter, value: `${(data.radius * 2).toLocaleString()} km` });
      items.push({ label: STR.infoDistanceFromSun, value: `${data.distance} AU` });
      items.push({ label: STR.infoOrbitalPeriod, value: this._formatOrbitalPeriod(data.orbitalPeriod) });
      items.push({ label: STR.infoRotationPeriod, value: this._formatRotationPeriod(data.rotationPeriod) });
      items.push({ label: STR.infoAxialTilt, value: `${data.axialTilt}°` });
      items.push({ label: STR.infoEccentricity, value: data.eccentricity?.toFixed(4) || STR.infoValueNone });
      if (data.discoveryYear !== undefined) {
        items.push({ label: STR.infoDiscovered, value: data.discoveryYear.toString() });
      }
      if (data.moons !== undefined) {
        items.push({ label: STR.infoMoons, value: `${data.moons}개` });
      }
    } else {
      items.push({ label: STR.infoDiameter, value: `${(data.radius * 2).toLocaleString()} km` });
      items.push({ label: STR.infoDistanceFromSun, value: `${data.distance} AU` });
      items.push({ label: STR.infoOrbitalPeriod, value: this._formatOrbitalPeriod(data.orbitalPeriod) });
      items.push({ label: STR.infoRotationPeriod, value: this._formatRotationPeriod(data.rotationPeriod) });
      items.push({ label: STR.infoAxialTilt, value: `${data.axialTilt}\u00B0` });
      items.push({ label: STR.infoEccentricity, value: data.eccentricity?.toFixed(4) || STR.infoValueNone });
      if (data.moons !== undefined) {
        items.push({ label: STR.infoMoons, value: `${data.moons}개` });
      }
    }

    if (data.moons > 0) {
      const source = ['earth','haumea','makemake','eris'].includes(planetKey) ? 'NASA' : 'NASA · JPL';
      items.push({ label: '위성 수 자료', value: source });
      items.push({ label: '위성 수 확인일', value: MOON_COUNT_AS_OF });
      items.push({ label: '여기서 볼 수 있는 위성', value: `${MOON_DATA[planetKey]?.length ?? 0}개` });
    }
    if (data.category === 'comet') {
      const period = items.find((item) => item.label === STR.infoOrbitalPeriod);
      period.value = `평균 약 ${Math.round(data.orbitalPeriod / 365.25)}년`;
    }
    gridEl.replaceChildren(
      ...items.map((item) => {
        const row = el('div', 'info-item');
        row.append(el('span', 'info-label', item.label), el('span', 'info-value', item.value));
        return row;
      })
    );

    this.el.inert = false;
    this.el.classList.add('open');
    this.el.scrollTop = 0;
    if (this._before?.matches('button')) {
      this.el.querySelector('.info-panel-close').focus({preventScroll:true});
    }
    this.isOpen = true;
    return data;
  }

  /** Highlight the next step in a guided activity. */
  pointTo(action) {
    const button = this.el.querySelector('.kid-' + action);
    if (!button || button.hidden) return;
    button.classList.add('quest-target');
    button.focus({preventScroll:true});
    button.scrollIntoView?.({block:'nearest'});
    button.addEventListener('click', () => button.classList.remove('quest-target'), {once:true});
  }

  _renderKidView(data) {
    this.el.querySelector('.quest-target')?.classList.remove('quest-target');
    const facts = Array.isArray(data.factsKo) ? data.factsKo : [];

    const picture = orb(this.bodyKey);
    picture.classList.add('kid-emoji');
    picture.textContent = data.emoji || '';
    this.el.querySelector('.kid-emoji').replaceWith(picture);
    this.el.querySelector('.kid-facts').replaceChildren(
      ...facts.map((fact) => el('li', 'kid-fact', fact))
    );
    this.el.querySelector('.kid-size').textContent = data.sizeComparisonKo || '';
    const illustration = Boolean(MODEL_MAPS[this.bodyKey]);
    const note = this.el.querySelector('.model-notice');
    note.textContent = illustration
      ? '표면의 특징을 살린 상상 그림이에요. 무늬의 위치와 색은 실제 모습과 달라요.'
      : '탐험 화면에서는 크기와 거리를 보기 쉽게 바꿨어요.';
    if (['neptune','uranus','venus'].includes(this.bodyKey)) {
      note.textContent += ' 표면이나 무늬가 잘 보이도록 색을 강조했어요.';
    }
    this._showFact(0);
    const moons = MOON_DATA[this.bodyKey] ?? [];
    const lab = LABS[LAB_FOR_BODY[this.bodyKey]];
    const activity = this.el.querySelector('.kid-activity');
    const isStar = Boolean(STAR_DATA[this.bodyKey]);
    activity.hidden = !(lab || isStar);
    activity.innerHTML = isStar ? icon('stars') + '별 지도' : lab ? icon('hint') + lab.short : '';
    this.el.querySelector('.kid-moons').hidden = !moons.length;
    const grid = this.el.querySelector('.kid-satellites');
    const largest = Math.max(...moons.map(m => m.radius),0);
    const multi = moons.length > 1;
    grid.classList.remove('to-scale');
    grid.classList.toggle('three-moons', moons.length === 3);
    grid.replaceChildren(
      ...moons.map((moon) => {
        const button = el('button', 'kid-satellite', moon.nameKo);
        if (multi) {
          button.style.setProperty('--ratio',moon.radius / largest);
          button.setAttribute('aria-label',moon.nameKo + ' 지름 약 ' + Math.round(moon.radius * 2).toLocaleString('ko-KR') + ' km');
        }
        button.prepend(orb(moon.key));
        button.addEventListener('click', () => this.onSelect?.(moon.key));
        return button;
      })
    );
    if (multi) {
      // A proportional Mimas would be only a few pixels across. Show
      // recognizable pictures first, then invite a diameter comparison.
      const scale = el('button', 'sibling-scale');
      scale.innerHTML = icon('compare') + '같은 눈금으로 크기 비교';
      scale.setAttribute('aria-pressed', 'false');
      scale.addEventListener('click', () => {
        scale.setAttribute('aria-pressed', String(grid.classList.toggle('to-scale')));
      });
      grid.prepend(scale);
    }
    this._expand(facts.length ? null : 'info-details');
    this._refreshAudio();

    // Both entry points are offered only where they lead somewhere: a body with
    // no countable lineup, and a destination the rocket refuses (Earth itself,
    // the Sun, stars — REQ-PLAY-201) show no button at all rather than a dead one.
    const nameKo = data.nameKo || data.name || this.bodyKey;
    const compare = this.el.querySelector('.kid-compare');
    compare.hidden = !canCompareSize(this.bodyKey, data);
    compare.setAttribute('aria-label', STR.playCompareLabel(nameKo));

    const rocket = this.el.querySelector('.kid-rocket');
    rocket.hidden = !this.canLaunch(this.bodyKey);
    rocket.setAttribute('aria-label', STR.playRocketLabel(nameKo));
  }

  /**
   * Hide the info panel.
   */
  hide() {
    if (!this.isOpen) return;
    window.removeEventListener('solar-audio', this._refreshAudio);
    this.el.classList.remove('open');
    this.el.inert = true;
    if (this._before?.isConnected && !this._before.closest('[inert],[hidden]')) {
      this._before.focus({ preventScroll:true });
    }
    this._before = null;
    this.isOpen = false;
  }
}
