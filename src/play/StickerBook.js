// Sticker book + mission HUD (SPEC-PLAY-001 REQ-PLAY-401/403).
//
// One surface, not two. The book is opened by a toggle rather than popped up on
// completion (plan.md §B) — an auto-popup fights the celebration moment — and
// the day's missions ride inside it, because a second always-on overlay would
// cost a phone its sky for information the child only wants between attempts.
// The toggle carries a done/total badge so the button still says "there is
// something in here".
//
// Nothing is cached: every render re-asks the engine and the store. That is what
// makes a midnight rollover a non-event here (the view hands us a NEW engine for
// the new date and the next refresh simply reads it) and what keeps the earned
// state honest right after an award.

import { openDialog, closeDialog } from '../ui/dialog.js';
import { comparisonRows } from './SizeCompare.js';
import { tripSpeechKo } from './RocketTrip.js';
import { DISCOVERIES, discoveryCard } from './discoveries.js';
import { cancel as cancelSpeech, speak, speakBody } from '../audio/tts.js';
import { LABS } from './labData.js';
import { BODIES, icon, orb } from '../ui/visuals.js';
import { MISSION_CATALOG } from './missions.js';
import { STR } from '../ui/strings.js';

// @MX:ANCHOR: [AUTO] The only presentation of sticker inventory and daily mission
// state. Award (mission engine), persistence (stickers.js) and the child's view
// of both meet here.
// @MX:SPEC: [AUTO] SPEC-PLAY-001 REQ-PLAY-403 / AC-PLAY-403
// @MX:REASON: [AUTO] SolarSystemView refreshes it after every completion and hides
// it on view exit, and the toggle is a third caller. A second renderer of the same
// state would drift from the store the moment an award happened off its path.
export class StickerBook {
  /**
   * @param {Object} opts
   * @param {() => {today: Function, isDayComplete: Function}} opts.getEngine
   *   Re-read per render, never held: the engine is per-calendar-day.
   * @param {{hasSticker: Function}} opts.store
   * @param {Array} [opts.catalog] - The sticker universe (one per mission).
   * @param {Document} [opts.doc]
   */
  constructor({ getEngine, store, catalog = MISSION_CATALOG, doc = document } = {}) {
    this.getEngine = getEngine;
    this.store = store;
    this.catalog = catalog;
    this.doc = doc;
    this._open = false;

    injectStyles(doc);
    this._build();
    this.refresh();
  }

  get isOpen() {
    return this._open;
  }

  open(page = 'today') {
    this.refresh();
    this._showPage(page);
    this._open = true;
    this.el.hidden = false;
    openDialog(this.el, () => this.close());
  }

  close() {
    if (!this._open) return;
    this._open = false;
    closeDialog(this.el);
    cancelSpeech();
    this.el.hidden = true;
  }

  toggle() {
    if (this._open) this.close();
    else this.open();
  }

  /** Re-render missions, grid and badge from the current engine + store. */
  refresh() {
    const engine = this.getEngine?.();
    const missions = engine ? engine.today() : [];

    this._missionList.replaceChildren(
      ...missions.map((mission) => {
        const li = this.doc.createElement('li');
        li.className = `sticker-mission${mission.done ? ' sticker-mission--done' : ''}`;
        const button = this.doc.createElement('button');
        button.className = 'mission-start';
        const label = this.doc.createElement('span');
        label.textContent = mission.promptKo;
        const picture = this.doc.createElement('span');
        picture.setAttribute('aria-hidden','true');
        picture.textContent = mission.emoji + ' ';
        button.innerHTML = icon(mission.done ? 'check' : 'sound');
        button.prepend(picture, label);
        button.addEventListener('click', () => {
          if (this.onMission) {
            this.close();
            this.onMission(mission);
          } else {
            speak(mission.promptKo);
          }
        });
        li.append(button);
        return li;
      })
    );
    this._dayComplete.hidden = !(engine && engine.isDayComplete());

    const ids = (this.store?.discoveries?.() ?? []).filter(id => Object.hasOwn(DISCOVERIES,id));
    this._observations.replaceChildren(...ids.map(id => this._observation(id)));
    this._empty.hidden = ids.length > 0;
    this._count.textContent = `내 스티커 ${this.catalog.filter(m => this.store?.hasSticker(m.sticker)).length} / ${this.catalog.length}`;
    this._grid.replaceChildren(
      ...this.catalog.map((mission) => {
        const earned = Boolean(this.store?.hasSticker(mission.sticker));
        const tile = this.doc.createElement(earned ? 'button' : 'span');
        tile.className = `sticker-tile${earned ? '' : ' sticker-tile--locked'}`;
        tile.dataset.sticker = mission.sticker;
        if (!earned) tile.setAttribute('role', 'img');
        else tile.addEventListener('click',() => this._showMemory(mission,tile));
        // A locked tile still shows WHICH sticker it is: that is the hint the
        // mission list repeats, not a spoiler.
        tile.setAttribute(
          'aria-label',
          earned ? mission.promptKo : STR.playStickerLocked(mission.promptKo)
        );
        tile.textContent = mission.emoji;
        return tile;
      })
    );

    const done = missions.filter((mission) => mission.done).length;
    this._badge.textContent = `${done}/${missions.length}`;
    this.toggleBtn.setAttribute('aria-label', `${STR.playStickerBookOpen} ${this._badge.textContent}`);
  }

  _observation(id) {
    const { title, body } = DISCOVERIES[id];
    const entry = this.doc.createElement('div');
    entry.className = 'observation-entry';
    const card = discoveryCard(id,this.doc,{album:true});
    const again = this.doc.createElement('button');
    again.className = 'observation-again';
    again.dataset.discovery = id;
    again.innerHTML = icon('play') + '다시 해 보기';
    again.setAttribute('aria-label',title + ' 다시 해 보기');
    again.onclick = () => {
      this.close();
      if (id === 'light') this.onStars?.();
      else if (Object.hasOwn(LABS,id)) this.onLab?.(id);
      else this.onCompare?.(body);
    };
    entry.append(card,again);
    return entry;
  }

  _showPage(id) {
    for (const page of this._pages) page.hidden = page.dataset.page !== id;
    for (const tab of this._tabs) tab.setAttribute('aria-pressed',String(tab.dataset.page === id));
    this._detail.hidden = true;
    this._panel.scrollTop = 0;
  }

  _showMemory(mission,tile) {
    const { body, story } = this.store.memory?.(mission.sticker) ?? {};
    const predicate = mission.predicate;
    const key = Object.hasOwn(BODIES, body) ? body : predicate.body ?? predicate.bodies?.[0] ??
      (predicate.type === 'view' ? 'earth' : 'moon');
    const data = BODIES[key];
    if (!data) return;
    const index = data.factsKo[story] ? story : 0;
    const sentence = predicate.action === 'rocket-arrived' ? tripSpeechKo(key)
      : predicate.action === 'size-compare' ? comparisonRows(key, data)[0]?.factKo : null;
    const play = () => sentence ? speak(sentence) : speakBody(data,index);
    const detail = this._detail;
    detail.hidden = false;
    detail.innerHTML = `
      <button class="memory-back">${icon('back')}스티커로</button>
      <h3></h3><p></p>
      <div class="memory-controls">
        <button class="memory-replay play-btn">${icon('sound')}다시 듣기</button>
        <button class="memory-revisit play-btn primary">다시 탐험</button>
      </div>`;
    const title = detail.querySelector('h3');
    title.append(orb(key,this.doc),data.nameKo);
    detail.querySelector('p').textContent = sentence || data.factsKo[index];
    detail.querySelector('.memory-back').onclick = () => {
      cancelSpeech();
      this._showPage('album');
      tile.focus();
    };
    detail.querySelector('.memory-replay').onclick = play;
    detail.querySelector('.memory-revisit').onclick = () => {
      this.close();
      this.onRevisit?.(key,predicate.action);
    };
    for (const page of this._pages) page.hidden = true;
    this._panel.scrollTop = 0;
    detail.querySelector('.memory-back').focus({preventScroll:true});
    play();
  }

  announce(mission) {
    this._notice?.remove();
    clearTimeout(this._timer);
    const notice = this.doc.createElement('output');
    notice.className = 'discovery-notice';
    notice.setAttribute('role','status');
    notice.textContent = mission.emoji + (mission.awarded ? '  새 스티커를 받았어요!' : '  다시 발견했어요!');
    const dialog = this.doc.querySelector('.sizecompare-panel,.rockettrip-panel');
    if (dialog) {
      notice.classList.add('in-dialog');
      notice.textContent = mission.awarded ? '⭐ 새 스티커!' : '⭐ 다시 발견!';
      (dialog.querySelector('.play-heading') ?? dialog).append(notice);
    } else {
      this.doc.body.append(notice);
    }
    this._notice = notice;
    this._timer = setTimeout(() => notice.remove(), 2600);
  }

  setVisible(visible) {
    const display = visible ? '' : 'none';
    this.toggleBtn.style.display = display;
    if (!visible) this.close();
  }

  dispose() {
    this._notice?.remove();
    clearTimeout(this._timer);
    this.close();
    this.el.remove();
    this.toggleBtn.remove();
  }

  _build() {
    const doc = this.doc;

    this.toggleBtn = doc.createElement('button');
    this.toggleBtn.className = 'sticker-toggle';
    this.toggleBtn.setAttribute('aria-label', STR.playStickerBookOpen);
    this.toggleBtn.innerHTML =
      '<span class="sticker-toggle-icon" aria-hidden="true">&#127942;</span>' +
      '<span class="sticker-badge"></span>';
    this.toggleBtn.addEventListener('click', () => this.toggle());
    this._badge = this.toggleBtn.querySelector('.sticker-badge');

    this.el = doc.createElement('div');
    this.el.className = 'sticker-book';
    this.el.hidden = true;
    this.el.setAttribute('role', 'dialog');
    this.el.setAttribute('aria-label', STR.playStickerBookTitle);
    this.el.addEventListener('click', (e) => {
      if (e.target === this.el) this.close();
    });

    const panel = doc.createElement('div');
    panel.className = 'sticker-book-panel';
    panel.addEventListener('click', (e) => e.stopPropagation());

    const close = doc.createElement('button');
    close.className = 'sticker-book-close';
    close.innerHTML = icon('close');
    close.setAttribute('aria-label', STR.playClose);
    close.addEventListener('click', () => this.close());

    this._missionList = doc.createElement('ul');
    this._missionList.className = 'sticker-missions';

    this._dayComplete = doc.createElement('p');
    this._dayComplete.className = 'sticker-day-complete';
    this._dayComplete.textContent = STR.playDayComplete;
    this._dayComplete.hidden = true;

    this._grid = doc.createElement('div');
    this._grid.className = 'sticker-grid';

    const shelf = doc.createElement('div');
    shelf.className = 'lab-shelf';
    for (const [id, title, body] of [
      ['mars', '빨간 행성 찾기','mars'],
      ...Object.entries(LABS).map(([id, lab]) => [id,lab.title,lab.body]),
      ['light','빛 여행','proxima'],
    ]) {
      const button = doc.createElement('button');
      button.dataset.lab = id;
      button.append(orb(body,doc),title);
      button.onclick = () => {
        this.close();
        if (id === 'mars') this.onMission?.(MISSION_CATALOG.find(m => m.id === 'find-red'));
        else if (id === 'light') this.onStars?.();
        else this.onLab?.(id);
      };
      shelf.append(button);
    }

    const header = doc.createElement('header');
    header.className = 'play-heading book-header';
    header.append(close);
    this._panel = panel;
    this._pages = [];
    this._tabs = [];
    panel.append(header);
    for (const [id, label] of [['today','오늘'],['play','실험'],['album','도감']]) {
      const tab = doc.createElement('button');
      tab.className = 'book-tab';
      tab.dataset.page = id;
      tab.textContent = label;
      tab.onclick = () => {
        cancelSpeech();
        this._showPage(id);
      };
      this._tabs.push(tab);
      header.append(tab);
      const page = doc.createElement('section');
      page.className = 'book-page';
      page.dataset.page = id;
      tab.setAttribute('aria-controls',page.id = 'book-' + id);
      this._pages.push(page);
      panel.append(page);
    }
    const [daily,play,album] = this._pages;
    const title = (text) => heading(doc, 'h2','sticker-section-title',text);
    daily.append(title(STR.playMissionsTitle), this._missionList, this._dayComplete);
    play.append(title('언제든 하는 실험'),shelf);
    this._observations = doc.createElement('div');
    this._observations.className = 'observation-grid';
    this._empty = heading(doc, 'p','album-empty','실험을 마치면 뒤집어 볼 수 있는 스티커가 여기에 모여요.');
    this._count = title('내 스티커');
    album.append(title('관찰 도감'), this._empty,this._observations,this._count,this._grid);
    this._detail = doc.createElement('section');
    this._detail.className = 'memory-card';
    panel.append(this._detail);
    this._showPage('today');
    this.el.appendChild(panel);

    doc.body.append(this.toggleBtn, this.el);
  }
}

function heading(doc, tag, className, text) {
  const el = doc.createElement(tag);
  el.className = className;
  el.textContent = text;
  return el;
}

let stylesInjected = false;

function injectStyles(doc) {
  if (stylesInjected && doc === document) return;
  stylesInjected = true;
  const style = doc.createElement('style');
  style.textContent = `
    .sticker-toggle {
      position: fixed;
      /* Beside the planet-list toggle (44px + 10px gutter), inheriting the same
         safe-area insets (REQ-PWA-103). */
      top: calc(16px + env(safe-area-inset-top, 0px));
      left: calc(70px + env(safe-area-inset-left, 0px));
      background: rgba(26, 26, 46, 0.85);
      -webkit-backdrop-filter: blur(10px);
      backdrop-filter: blur(10px);
      border: 1px solid rgba(22, 199, 255, 0.15);
      border-radius: 8px;
      color: #16c7ff;
      /* Kid-sized hit area, Apple HIG 44pt floor (SPEC-MOBILE-001 REQ-MOB-105). */
      width: 44px;
      height: 44px;
      font-size: 18px;
      cursor: pointer;
      z-index: 101;
      display: flex;
      flex-direction: column;
      align-items: center;
      justify-content: center;
      line-height: 1;
    }
    .sticker-badge {
      font-size: 10px;
      font-family: 'JetBrains Mono Variable', monospace;
      color: #b0b0b0;
      margin-top: 1px;
    }
    .sticker-book {
      position: fixed;
      inset: 0;
      z-index: 200;
      display: flex;
      align-items: center;
      justify-content: center;
      background: rgba(6, 8, 20, 0.88);
      -webkit-backdrop-filter: blur(6px);
      backdrop-filter: blur(6px);
      font-family: 'Inter Variable', 'Apple SD Gothic Neo', 'Noto Sans KR', sans-serif;
      color: #e0e0e0;
      padding: 16px;
      overflow-y: auto;
    }
    .sticker-book[hidden] {
      display: none;
    }
    .sticker-book-panel {
      position: relative;
      width: 100%;
      max-width: 340px;
      background: rgba(26, 26, 46, 0.95);
      border: 1px solid rgba(22, 199, 255, 0.2);
      border-radius: 16px;
      padding: 56px 24px 24px;
    }
    .sticker-book-close {
      position: absolute;
      top: 8px;
      right: 8px;
      min-width: 44px;
      min-height: 44px;
      background: none;
      border: none;
      color: #888;
      font-size: 20px;
      line-height: 1;
      cursor: pointer;
    }
    .sticker-section-title {
      font-size: 17px;
      color: #16c7ff;
      margin: 0 0 12px 0;
    }
    .sticker-missions {
      list-style: none;
      padding: 0;
      margin: 0 0 16px 0;
    }
    .sticker-mission {
      font-size: 19px;
      line-height: 1.5;
      margin-bottom: 10px;
    }
    .sticker-mission--done {
      color: #16c7ff;
      text-decoration: line-through;
    }
    .sticker-day-complete {
      font-size: 22px;
      font-weight: 700;
      color: #ffd166;
      margin: 0 0 20px 0;
    }
    .sticker-day-complete[hidden] {
      display: none;
    }
    .sticker-grid {
      display: grid;
      grid-template-columns: repeat(5, 1fr);
      gap: 8px;
    }
    .sticker-tile {
      font-size: 30px;
      line-height: 1.4;
      text-align: center;
      border-radius: 10px;
      background: rgba(255, 255, 255, 0.06);
      opacity: 1;
    }
    /* Locked stickers keep their shape and lose their colour — a silhouette the
       child can still recognise, which is what makes the grid a wish list. */
    .sticker-tile--locked {
      opacity: 0.3;
      filter: grayscale(1);
    }
  `;
  doc.head.appendChild(style);
}
