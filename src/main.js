// Self-hosted fonts (REQ-PWA-105): replaces the Google Fonts CDN link
// removed from index.html so text renders offline with no third-party origin.
import '@fontsource-variable/inter';
import '@fontsource-variable/jetbrains-mono';

import './ui/explorer.css';
import { init as preloadNarration } from './audio/ttsAssets.js';
import { PictureView } from './views/PictureView.js';
import { PICTURES_HASH, watchGraphics } from './ui/graphicsRecovery.js';
import { LoadingScreen } from './ui/LoadingScreen.js';
import { SceneManager } from './scene/SceneManager.js';
import { SolarSystemView } from './views/SolarSystemView.js';
import { EarthView } from './earth/EarthView.js';
import { ViewManager } from './core/ViewManager.js';

// Create loading screen FIRST, before anything else.
preloadNarration();
const loadingScreen = new LoadingScreen();

// SceneManager constructs the ONE WebGLRenderer + EffectComposer for the whole
// app; SolarSystemView owns it and lends it to ViewManager / EarthView (REQ-385).
let sceneManager;
try {
  if (location.hash !== PICTURES_HASH) sceneManager = new SceneManager();
} catch (error) {
  console.warn('3D 초기화 실패. 그림 탐험을 시작합니다.', error);
  document.querySelector('#explorer canvas')?.remove();
}

if (!sceneManager) {
  new PictureView({ byChoice: location.hash === PICTURES_HASH });
  loadingScreen.hide();
} else {
  const solarView = new SolarSystemView({ sceneManager });
  const note = document.createElement('p');
  note.className = 'scale-note';
  note.textContent = '크기와 거리를 보기 쉽게 바꾼 모형이에요.';
  document.getElementById('explorer').append(note);
  solarView.onLoadProgress = (loaded, total) => loadingScreen.updateProgress(loaded, total);
  solarView.onLoadComplete = () => loadingScreen.hide();

  // Share the ONE sim clock: EarthView reads + advances solarView.simApi while
  // active, keeping both views on a single timeline (SPEC-EARTH-002 F6).
  const earthView = new EarthView({
    isMobile: sceneManager.isMobile,
    isLowEnd: sceneManager.lowEnd,
    simApi: solarView.simApi,
  });

  // ViewManager replaces main.js's old god-loop: it drives the single rAF loop, the
  // SOLAR/EARTH state machine, hash routing, transitions, and context-loss handling.
  const viewManager = new ViewManager({ solarView, earthView });
  viewManager.start();
  watchGraphics(sceneManager.renderer.domElement);
}
