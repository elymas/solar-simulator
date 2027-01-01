import { unlockAudio } from '../audio/sfx.js';
import { DiagramCanvases } from '../play/DiagramCanvases.js';
import { RocketTrip } from '../play/RocketTrip.js';
import { SizeCompare } from '../play/SizeCompare.js';
import { StarMap } from '../play/StarMap.js';
import { NEARBY_STARS } from '../planets/planetData.js';
import { Lab } from '../play/Lab.js';
import { BODIES } from '../ui/visuals.js';
import { Guide } from '../play/Guide.js';
import { StickerBook } from '../play/StickerBook.js';
import { createMissionEngine } from '../play/missions.js';
import { createStickerStore } from '../play/stickers.js';
import { onPlayEvent } from '../play/playEvents.js';

// Mission dates follow the child's calendar, independently of the model clock.
function localDateString(date) {
  const pad = (n) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

// Both the 3D sky and the picture browser share the same play events, book,
// calendar and actions. No WebGL context is needed for a mission to count.
export class ExplorerView {
  constructor({ win = globalThis.window, createRocket, getDate = () => new Date() } = {}) {
    this._win = win;
    this._getDate = getDate;
    this._createRocket = createRocket ?? ((opts) => new RocketTrip(opts));
  }

  _buildActivities(infoPanel, { pictures = false } = {}) {
    const reducedMotion = !!this._win?.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    this._surfaces = pictures ? null : new DiagramCanvases();
    const drawing = { reducedMotion, pictures, surfaces: this._surfaces };
    this._rocket = this._createRocket(drawing);
    this._sizeCompare = new SizeCompare(drawing);
    this._store = createStickerStore();
    this._stickerBook = new StickerBook({
      getEngine: () => this._missionEngine(),
      store: this._store,
    });
    this._guide = new Guide({
      today: () => this._missionEngine().today(),
      openBook: () => this._stickerBook.open(),
      select: (key, mission) => {
        this._select(key);
        const { type, action } = mission.predicate;
        if (mission.id === 'find-red') infoPanel.pointTo?.('compare');
        if (type === 'action') infoPanel.pointTo?.(action === 'size-compare' ? 'compare' : 'rocket');
      },
    });
    this._lab = new Lab();
    this._starMap = new StarMap({ reducedMotion });
    this._stickerBook.onStars = () => this._starMap.open('proxima', true);
    infoPanel.onStars = (key) => this._starMap.open(key);
    this._stickerBook.onLab = (id) => this._lab.open(id);
    infoPanel.onLab = (id) => this._lab.open(id);
    this._stickerBook.onMission = (mission) => this._guide.open(mission);
    this._stickerBook.onRevisit = (key, action) => {
      if (NEARBY_STARS[key]) return this._starMap.visit(key);
      this._select(key);
      if (action) infoPanel.pointTo?.(action === 'size-compare' ? 'compare' : 'rocket');
    };
    this._onCalendar = () => {
      if (localDateString(this._getDate()) !== this._missionDate) {
        this._stickerBook.refresh();
        this._guide.close();
      }
      this._scheduleRollover();
    };
    this._win?.document?.addEventListener('visibilitychange',this._onCalendar);
    this._scheduleRollover();
    this._unsubscribePlay = onPlayEvent((event) => this._onPlayEvent(event));
    infoPanel.onClose = () => this._deselect();
    infoPanel.onSelect = (key) => this._select(key);
    infoPanel.onCompare = (key, data) => {
      unlockAudio();
      this._sizeCompare.open(key, data);
    };
    this._stickerBook.onCompare = key => infoPanel.onCompare(key, BODIES[key]);
    infoPanel.onRocket = (key) => {
      unlockAudio();
      this.launchRocket(key);
    };
    infoPanel.canLaunch = (key) => this.canLaunchRocket(key);
  }

  canLaunchRocket(key) {
    return Boolean(this._rocket?.canLaunch(key));
  }

  launchRocket(key) {
    return Boolean(this._rocket?.launch(key));
  }

  _scheduleRollover() {
    if (!this._win?.setTimeout) return;
    this._win.clearTimeout(this._rolloverTimer);
    const now = this._getDate();
    const next = new Date(now);
    next.setHours(24,0,0,50);
    this._rolloverTimer = this._win.setTimeout(this._onCalendar, next - now);
  }

  _startingStory(key) {
    if (key === 'sun' || key === 'earth' || key === 'moon' || !BODIES[key]?.factsKo?.[1]) return 0;
    const repeat = this._missionEngine().today().find((m) =>
      !m.done && m.predicate.bodies?.includes(key) && this._store.hasSticker(m.sticker));
    if (!repeat) return 0;
    const last = this._store.memory(repeat.sticker)?.story ?? 0;
    return (last + 1) % BODIES[key].factsKo.length;
  }

  _missionEngine() {
    const date = localDateString(this._getDate());
    if (!this._missions || this._missionDate !== date) {
      this._missionDate = date;
      this._missions = createMissionEngine({ store: this._store, date });
    }
    return this._missions;
  }

  _onPlayEvent(event) {
    if (event.type === 'open-lab') {
      this._lab.open(event.id);
      return;
    }
    if (event.type === 'observed') {
      if (this._store.discover(event.id)) this._stickerBook.refresh();
      return;
    }
    if (event.type === 'rocket-arrived') this._frameAfterArrival?.(event.body);
    const matched = this._missionEngine().handleEvent(event);
    const finished = matched.find((mission) => mission.firstToday);
    if (!finished) return;
    const panel = this._ui.infoPanel;
    const key = event.body ?? (event.view === 'EARTH' ? 'earth' : null);
    const story = event.story ?? (panel.bodyKey === key ? panel._factIndex ?? 0 : 0);
    for (const m of matched) {
      if (m.firstToday && key) this._store.remember(m.sticker, key, story);
    }
    this._stickerBook.announce(finished);
    this._stickerBook.refresh();
    if (this._starMap?.el.hidden) this._celebratePraise?.(event.body);
  }

  _disposeActivities() {
    this._win?.clearTimeout?.(this._rolloverTimer);
    this._win?.document?.removeEventListener('visibilitychange',this._onCalendar);
    this._starMap?.dispose();
    this._lab?.dispose();
    this._guide?.dispose();
    this._unsubscribePlay?.();
    this._stickerBook?.dispose();
    this._sizeCompare?.dispose();
    this._rocket?.dispose();
    this._surfaces?.clear();
  }
}
