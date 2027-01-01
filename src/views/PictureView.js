import { retry3D } from '../ui/graphicsRecovery.js';
import { ExplorerView } from './ExplorerView.js';
import { NEARBY_STARS } from '../planets/planetData.js';
import { InfoPanel } from '../ui/InfoPanel.js';
import { BODIES, icon, orb } from '../ui/visuals.js';
import { dialogIsOpen } from '../ui/dialog.js';
import { init, cancel, speakBody, isMuted, setMuted } from '../audio/tts.js';
import { emitPlayEvent } from '../play/playEvents.js';

// A WebGL context can be unavailable on older devices or when the browser's
// GPU process is busy. All pictures live next to the offline narration.
export class PictureView extends ExplorerView {
  constructor({ byChoice = false } = {}) {
    super();
    init();
    this.el = document.createElement('section');
    this.el.setAttribute('aria-label','그림으로 탐험하기');
    this.el.className = 'picture-view';
    this.el.innerHTML = `
      <div class="picture-options">
        <button class="picture-audio"></button>
      </div>
      <div class="picture-choices">
        <div class="picture-title"><h2>그림으로 탐험하기</h2>
          <button class="picture-retry">${icon('reset')}3D 다시 시작</button></div>
        <p>${byChoice ? '' : '지금은 3D 화면을 열 수 없어요. '}만나고 싶은 천체를 골라 보세요.</p>
        <div class="picture-grid"></div>
      </div>
      <div class="picture-hero" hidden></div>
    `;
    (document.getElementById('explorer') ?? document.body).append(this.el);
    this.el.querySelector('.picture-retry').onclick = retry3D;
    const audio = this.el.querySelector('.picture-audio');
    this._setAudio = () => {
      audio.innerHTML = icon(isMuted() ? 'mute' : 'sound');
      audio.setAttribute('aria-label', isMuted() ? '소리 켜기' : '소리 끄기');
    };
    this._setAudio();
    window.addEventListener('solar-audio', this._setAudio);
    audio.onclick = () => setMuted(!isMuted());
    this._choices = this.el.querySelector('.picture-choices');
    this._hero = this.el.querySelector('.picture-hero');
    const grid = this.el.querySelector('.picture-grid');
    // Keep Earth and Moon adjacent on the first screen, just like the 3D shortcuts.
    const keys = Object.keys(BODIES).filter(key => key !== 'moon');
    keys.splice(keys.indexOf('earth') + 1, 0, 'moon');
    for (const key of keys) {
      const body = BODIES[key];
      const button = document.createElement('button');
      button.dataset.key = key;
      button.append(orb(key), body.nameKo);
      button.onclick = () => this._select(key);
      grid.append(button);
    }
    this._ui = { infoPanel: new InfoPanel() };
    this._buildActivities(this._ui.infoPanel, { pictures: true });
    this._onKey = (e) => {
      if (e.key === 'Escape' && !dialogIsOpen(document)) this._deselect();
    };
    window.addEventListener('keydown',this._onKey);
    emitPlayEvent('view-enter', {view:'SOLAR'});
  }

  _select(key) {
    const data = BODIES[key];
    if (!data) return;
    if (NEARBY_STARS[key]) return this._starMap.visit(key);
    this._hero.replaceChildren(orb(key));
    this._hero.hidden = false;
    this._choices.hidden = true;
    this._focusedKey = key;
    const story = this._startingStory(key);
    speakBody(this._ui.infoPanel.show(key, data, story), story);
    emitPlayEvent('select', {body:key});
    if (key === 'earth') emitPlayEvent('view-enter', {view:'EARTH'});
  }

  _deselect() {
    cancel();
    this._hero.hidden = true;
    this._choices.hidden = false;
    this._ui.infoPanel.hide();
    this._focusedKey = null;
  }

  dispose() {
    this._disposeActivities();
    window.removeEventListener('keydown',this._onKey);
    window.removeEventListener('solar-audio',this._setAudio);
    this._ui.infoPanel.hide();
    this._ui.infoPanel.el.remove();
    this.el.remove();
  }
}
