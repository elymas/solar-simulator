import { icon } from './visuals.js';
import { SIM_EPOCH_MS } from '../utils/constants.js';
import { setMuted, isMuted, isAvailable } from '../audio/tts.js';
import { STR, formatKoDate } from './strings.js';

// Log-scale bounds of the speed slider: 10^-2 (0.01x) .. 10^2.7 (~501x). Named
// rather than inlined in the markup because the ceiling is the largest
// simulation step a single frame can carry, which SPEC-EVENTS-001's alignment
// sweep test (AC-EVT-304) derives its worst-case frame step from.
export const SPEED_LOG_MIN = -2;
export const SPEED_LOG_MAX = 2.7;
export const MAX_TIME_SPEED = 10 ** SPEED_LOG_MAX;

/**
 * TimeControls provides a fixed bottom control bar with play/pause,
 * logarithmic speed slider, and simulation date display.
 */
export class TimeControls {
  /**
   * @param {Object} simApi - Simulation control API (SolarSystemView.simApi):
   *   getSimTime/setSimTime/setTimeSpeed/getTimeSpeed/togglePlay/isPlaying.
   */
  constructor(simApi) {
    this.simApi = simApi;
    this.startDate = new Date(SIM_EPOCH_MS);
    this._injectStyles();
    this._createDOM();
    this._bindEvents();
    this._trackHeight();
    this._onAudio = () => this.updateMuteButton();
    window.addEventListener('solar-audio', this._onAudio);
  }

  dispose() {
    this._resizeObserver?.disconnect();
    window.removeEventListener('solar-audio', this._onAudio);
    this.el.remove();
  }

  // @MX:NOTE: [AUTO] --time-controls-h is a cross-file contract: PlanetStrip and
  // the index.html mobile .planet-list block both anchor their bottom offset to
  // it. Renaming it silently drops them onto their fallbacks.
  // @MX:SPEC: [AUTO] SPEC-MOBILE-001 REQ-MOB-301
  /**
   * Publish the bar's rendered height so anything stacked above it can track
   * the real value. The bar wraps to two rows on a phone, and the wrap point
   * depends on content (the date string and the speed readout both change
   * width as the sim runs), not on viewport width alone — so a media-query
   * constant would only ever be right by coincidence.
   */
  _trackHeight() {
    this._publishHeight();
    // Guarded for jsdom, which implements no ResizeObserver; the same guard
    // covers any browser without it, which then keeps the CSS fallback.
    if (typeof ResizeObserver === 'undefined') return;
    this._resizeObserver = new ResizeObserver(() => this._publishHeight());
    this._resizeObserver.observe(this.el);
  }

  /**
   * Write the current bar height to the shared custom property.
   */
  _publishHeight() {
    // offsetHeight is border-box, so it already carries the safe-area padding;
    // consumers must not add env(safe-area-inset-bottom) on top of it again.
    const height = this.el.offsetHeight;
    // 0 means "not laid out yet" (or jsdom): leave the CSS fallback in place
    // rather than pinning consumers flush to the screen edge.
    if (height > 0) {
      document.documentElement.style.setProperty('--time-controls-h', `${height}px`);
    }
  }

  /**
   * Inject CSS styles for the time controls into the document head.
   */
  _injectStyles() {
    const style = document.createElement('style');
    style.textContent = `
      .time-controls {
        position: fixed;
        bottom: 0;
        left: 50%;
        transform: translateX(-50%);
        display: flex;
        align-items: center;
        /* No flex-wrap here on purpose — see the <=768px block below. */
        gap: 20px;
        background: rgba(26, 26, 46, 0.9);
        backdrop-filter: blur(10px);
        -webkit-backdrop-filter: blur(10px);
        border: 1px solid rgba(22, 199, 255, 0.15);
        border-bottom: none;
        border-radius: 12px 12px 0 0;
        padding: 12px 24px;
        /* Additive safe-area inset (home indicator, REQ-PWA-103): 0 on
           devices/browsers without env() support, zero desktop regression.
           Kept on padding (not "bottom") so the bar stays flush to the edge. */
        padding-bottom: calc(12px + env(safe-area-inset-bottom, 0px));
        z-index: 100;
        font-family: 'Inter Variable', sans-serif;
        user-select: none;
      }
      .control-btn {
        background: rgba(22, 199, 255, 0.15);
        border: 1px solid rgba(22, 199, 255, 0.3);
        color: #16c7ff;
        /* Kid-sized hit area, Apple HIG 44pt floor (REQ-MOB-105). Covers
           play/pause, reset and the SPEC-KIDS-001 sound toggle alike.
           flex-shrink:0 is what makes the width a floor rather than a
           starting point — without it the flex algorithm shrinks it. */
        flex-shrink: 0;
        width: 44px;
        height: 44px;
        border-radius: 8px;
        font-size: 18px;
        cursor: pointer;
        transition: all 0.2s;
        display: flex;
        align-items: center;
        justify-content: center;
      }
      .control-btn:hover {
        background: rgba(22, 199, 255, 0.25);
      }
      .speed-control {
        display: flex;
        align-items: center;
        gap: 10px;
      }
      .speed-label {
        font-size: 12px;
        color: #888;
      }
      .speed-value {
        font-family: 'JetBrains Mono Variable', monospace;
        font-size: 13px;
        color: #16c7ff;
        min-width: 50px;
        text-align: right;
      }
      #speed-slider {
        width: 150px;
        accent-color: #16c7ff;
      }
      .date-display {
        display: flex;
        align-items: center;
        gap: 8px;
      }
      .date-label {
        font-size: 12px;
        color: #888;
      }
      .sim-date {
        /* Korean tail: the date now reads "2026년 3월 30일", and JetBrains Mono
           carries no Hangul glyphs. */
        font-family: 'JetBrains Mono Variable', 'Apple SD Gothic Neo', 'Noto Sans KR', monospace;
        font-size: 14px;
        color: #e0e0e0;
      }
      /* Wrap, never squeeze (REQ-MOB-105): at phone widths the five children
         need ~360px of a ~314px budget, and the default flex-shrink was paying
         that 46px out of the buttons — 44px became 28px at 402px.

         Scoped to <=768px, and it must stay scoped. Above that breakpoint the
         bar has no explicit width, so its used width is shrink-to-fit — width
         derived from content. An unscoped wrap there is a one-way door: once
         the flex algorithm wraps, the shrink-to-fit width is recomputed from
         the wrapped layout, which is itself narrow enough to keep it wrapped,
         so widening the window never unwraps it. Below 768px index.html gives
         the bar width: calc(100% - 32px), making the width viewport-derived
         rather than content-derived, which breaks that feedback loop. */
      @media (max-width: 768px) {
        .time-controls {
          flex-wrap: wrap;
          justify-content: center;
        }
      }
    `;
    document.head.appendChild(style);
  }

  /**
   * Create the DOM structure for the time controls bar.
   */
  _createDOM() {
    this.el = document.createElement('div');
    this.el.id = 'time-controls';
    this.el.className = 'time-controls';
    this.el.setAttribute('role','region');
    this.el.setAttribute('aria-label','모형 시간과 소리');

    this.el.innerHTML = `
      <button id="play-pause-btn" class="control-btn" title="${STR.timePlayPause}" aria-label="${STR.timePlayPause}">
        <span class="play-icon">${icon("play")}</span>
        <span class="pause-icon">${icon("pause")}</span>
      </button>
      <button id="reset-btn" class="control-btn" title="${STR.timeReset}" aria-label="${STR.timeReset}">${icon("reset")}</button>
      <button id="mute-btn" class="control-btn"></button>
      <div class="speed-control">
        <label class="speed-label" for="speed-slider">${STR.timeSpeed}</label>
        <input type="range" id="speed-slider" min="${SPEED_LOG_MIN}" max="${SPEED_LOG_MAX}" step="0.01" value="0" aria-label="${STR.timeSpeed}" />
        <span id="speed-value" class="speed-value"></span>
      </div>
      <div class="date-display">
        <span class="date-label">${STR.timeDate}</span>
        <span id="sim-date" class="sim-date">${formatKoDate(this.startDate)}</span>
      </div>
    `;

    // Prevent events from propagating to the 3D canvas
    this.el.addEventListener('click', (e) => e.stopPropagation());
    this.el.addEventListener('mousedown', (e) => e.stopPropagation());
    this.el.addEventListener('touchstart', (e) => e.stopPropagation());

    document.body.appendChild(this.el);

    // Cache DOM references
    this.playPauseBtn = this.el.querySelector('#play-pause-btn');
    this.resetBtn = this.el.querySelector('#reset-btn');
    this.speedSlider = this.el.querySelector('#speed-slider');
    this.speedValueEl = this.el.querySelector('#speed-value');
    this.dateEl = this.el.querySelector('#sim-date');
    this.muteBtn = this.el.querySelector('#mute-btn');
    this._updateSpeedDisplay(1);

    // Set initial visual state
    this.updatePlayButton();
    this.updateMuteButton();
  }

  /**
   * Bind event listeners for controls.
   */
  _bindEvents() {
    this.playPauseBtn.addEventListener('click', () => {
      this.simApi.togglePlay();
      this.updatePlayButton();
    });

    this.speedSlider.addEventListener('input', () => {
      const logValue = parseFloat(this.speedSlider.value);
      const speed = Math.pow(10, logValue);
      this.simApi.setTimeSpeed(speed);
      this._updateSpeedDisplay(speed);
    });

    this.muteBtn.addEventListener('click', () => {
      setMuted(!isMuted());
      this.updateMuteButton();
    });

    this.resetBtn.addEventListener('click', () => {
      this.speedSlider.value = 0;
      this.simApi.setTimeSpeed(1);
      this.simApi.setSimTime(0);
      this._updateSpeedDisplay(1);
      this.updateDate(0);
    });
  }

  /**
   * Update speed display text from a linear speed value.
   * @param {number} speed
   */
  _updateSpeedDisplay(speed) {
    const days = Number(speed.toFixed(speed < 1 ? 2 : speed < 10 ? 1 : 0));
    const duration = days === 1 ? '하루' : `${days}일`;
    this.speedValueEl.textContent = `1초에 ${duration}`;
    this.speedSlider.setAttribute('aria-valuetext', `모형에서 1초에 ${duration}`);
  }

  /**
   * Update the play/pause button visual state.
   */
  updatePlayButton() {
    const playing = this.simApi.isPlaying();
    this.playPauseBtn.setAttribute('aria-label', playing ? '모형 멈추기' : '모형 재생');
    const playIcon = this.playPauseBtn.querySelector('.play-icon');
    const pauseIcon = this.playPauseBtn.querySelector('.pause-icon');

    if (playing) {
      playIcon.style.display = 'none';
      pauseIcon.style.display = 'inline';
    } else {
      playIcon.style.display = 'inline';
      pauseIcon.style.display = 'none';
    }
  }

  /**
   * Reflect the shared mute state (restored from localStorage by tts.init).
   */
  updateMuteButton() {
    // No speech engine means nothing to toggle, so the control must not appear
    // operable (REQ-KIDS-206) — same rule the InfoPanel replay button follows.
    // ponytail: gated on speech alone; when SPEC-PLAY-001 lands, widen this one
    // condition to "speech or SFX available" rather than adding an audio service.
    this.muteBtn.hidden = !isAvailable();

    const muted = isMuted();
    this.muteBtn.innerHTML = icon(muted ? 'mute' : 'sound') + '<span hidden>' + (muted ? '🔇' : '🔊') + '</span>';
    this.muteBtn.setAttribute('aria-label', muted ? STR.timeSoundOff : STR.timeSoundOn);
    this.muteBtn.title = this.muteBtn.getAttribute('aria-label');
  }

  /**
   * Update the date display based on current simulation time in days.
   * @param {number} simTimeDays - Simulation time elapsed in days.
   */
  updateDate(simTimeDays) {
    const msPerDay = 86400000;
    const day = Math.floor(simTimeDays);
    if (day === this._lastDay) return;
    this._lastDay = day;
    const currentDate = new Date(this.startDate.getTime() + day * msPerDay);
    this.dateEl.textContent = formatKoDate(currentDate);
  }
}
