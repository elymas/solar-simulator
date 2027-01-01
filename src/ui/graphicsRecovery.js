import { icon } from './visuals.js';

// A hash works with the existing offline navigation route. Replace it before
// reloading so the Back button never leads to a failed graphics session.
export const PICTURES_HASH = '#/pictures';

function restart(hash) {
  history.replaceState(history.state, '', hash);
  location.reload();
}

export function retry3D() {
  restart(location.hash === PICTURES_HASH ? '#/' : location.hash || '#/');
}

// ViewManager pauses and resumes the frame loop. Keep any open activity
// usable above this notice, and remove it if the GPU recovers on its own.
export function watchGraphics(canvas) {
  const notice = document.createElement('section');
  notice.className = 'graphics-recovery';
  notice.hidden = true;
  notice.setAttribute('aria-labelledby', 'graphics-recovery-title');
  notice.innerHTML = `
    <h2 id="graphics-recovery-title">3D 화면이 잠시 멈췄어요.</h2>
    <p>화면이 돌아올 때까지 기다리거나 그림으로 계속 놀 수 있어요.</p>
    <button class="play-btn primary graphics-pictures">${icon('book')}그림으로 탐험하기</button>
    <button class="play-btn graphics-retry">${icon('reset')}3D 다시 시작</button>
  `;
  document.body.append(notice);
  const pictures = notice.querySelector('.graphics-pictures');
  pictures.onclick = () => restart(PICTURES_HASH);
  notice.querySelector('.graphics-retry').onclick = retry3D;
  let previous;
  let timer;
  canvas.addEventListener('webglcontextlost', () => {
    clearTimeout(timer);
    timer = setTimeout(() => {
      notice.hidden = false;
      previous = document.activeElement;
      if (!notice.inert) pictures.focus({preventScroll:true});
    }, 800);
  });
  canvas.addEventListener('webglcontextrestored', () => {
    clearTimeout(timer);
    if (notice.contains(document.activeElement)) previous?.focus?.({preventScroll:true});
    notice.hidden = true;
    previous = null;
  });
}
