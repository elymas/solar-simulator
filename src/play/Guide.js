import { BODIES, orb, icon } from '../ui/visuals.js';
import { cancel, speak, speakBody } from '../audio/tts.js';
import { openDialog, closeDialog } from '../ui/dialog.js';

// Three genuine alternatives per question. All visual and voice cues use the
// same bodies as free exploration. More than one answer can be valid.
const prompts = {
  'find-rings': ['jupiter saturn earth', '행성 둘레에 커다란 고리가 보여요.'],
  'find-red': ['earth mars jupiter', '붉은 먼지로 덮인 동그란 행성이에요.'],
  'find-biggest': ['jupiter earth mars', '줄무늬 사이에 커다란 붉은 점이 있어요.'],
  'visit-moon': ['mars earth moon', '지구 곁에 회색 구덩이가 보여요.'],
  'earth-home': ['neptune earth jupiter', '바다와 땅, 하얀 구름을 찾아봐요.'],
  'earth-view': ['earth saturn mercury', '우리 집과 바다가 있는 곳이에요.'],
  'find-dwarf': ['mercury pluto mars', '하얀 하트 무늬를 찾아봐요.'],
  'watch-star': ['moon saturn siriusA', '빛이 뻗어 나가는 별을 찾아요.'],
  'find-hottest': ['mercury venus earth', '두꺼운 공기가 열을 붙잡아요.'],
  'find-closest-to-sun': ['earth mars mercury', '작고 회색인 첫 번째 행성이에요.'],
  'find-tilted': ['uranus saturn earth', '연한 파란색에 옆으로 누워 있어요.'],
  'find-farthest': ['saturn neptune mars', '맨 끝에서 태양을 도는 푸른 행성이에요.'],
  'find-sun': ['venus moon sun', '환하게 빛나며 지구를 따뜻하게 해 줘요.'],
  'find-comet': ['halley moon jupiter', '얼음과 먼지로 된 작은 몸에 꼬리가 있어요.'],
  'find-asteroid-belt': ['mars asteroidBelt jupiter', '화성과 목성 사이에서 돌들이 태양을 돌아요.'],
  'find-kuiper-belt': ['saturn neptune kuiperBelt', '해왕성 너머에 얼음 천체들이 모여 있어요.'],
  'find-ice-moon': ['europa io ganymede', '하얀 얼음에 금이 그어져 있어요.'],
  'find-biggest-moon': ['moon ganymede phobos', '목성을 돌면서 자석 힘을 내요.'],
  'find-mars-moons': ['deimos moon phobos', '울퉁불퉁하고 작은 위성이 둘 있어요.'],
  'find-titan': ['enceladus moon titan', '주황빛 안개가 짙어요.'],
  'compare-sun': ['sun moon earth', '태양을 고르고 크기 비교를 눌러요.'],
  'compare-earth': ['mars moon earth', '달을 고르고 크기 비교를 눌러요.'],
  'rocket-any': ['moon mars jupiter', '어디든 골라서 로켓을 발사해요.'],
  'rocket-moon': ['mercury neptune moon', '달을 고르고 로켓을 눌러요.'],
  'rocket-mars': ['earth mars saturn', '화성을 고르고 로켓을 눌러요.'],
};

export function guideFor(mission) {
  const [choices, hint] = prompts[mission.id] ?? ['', ''];
  const { type, bodies, body } = mission.predicate;
  const keys = choices.split(' ').filter(Boolean);
  const answers = type === 'view' ? ['earth'] : (bodies ?? (body ? [body] : keys));
  return { keys, hint, answers };
}

// A single card leaves the sky visible. Listening or taking a hint never
// emits a selection. A mistaken guess reveals one real fact, with no penalty.
export class Guide {
  constructor({ select, today, openBook }) {
    this.select = select;
    this.today = today;
    this.openBook = openBook;
    this.entry = document.createElement('button');
    this.entry.className = 'sky-tool guide-start';
    this.entry.innerHTML = icon('play') + '<span>오늘의 놀이</span>';
    this.entry.onclick = () => {
      const mission = this.today().find((m) => !m.done);
      if (mission) this.open(mission);
      else this.openBook();
    };
    this.el = document.createElement('section');
    this.el.hidden = true;
    this.el.className = 'play-modal quest';
    this.el.setAttribute('aria-labelledby','quest-title');
    this.el.setAttribute('role','dialog');
    this.el.innerHTML = `
      <div class="play-panel quest-panel">
        <div class="quest-top">
          <button class="quest-another">${icon('book')}다른 놀이</button>
          <button class="play-close" aria-label="놀이 닫기">${icon('close')}</button>
        </div>
        <h2 id="quest-title"></h2>
        <div class="quest-choices"></div>
        <div class="quest-tip" role="status" hidden></div>
        <div class="quest-tools">
          <button class="quest-listen">${icon('sound')}다시 듣기</button>
          <button class="quest-hint">${icon('hint')}그림 힌트</button>
        </div>
      </div>`;
    this.el.querySelector('.play-close').onclick = () => this.close();
    this.el.querySelector('.quest-listen').onclick = () => speak(this.mission.promptKo);
    this.el.querySelector('.quest-another').onclick = () => {
      this.close();
      this.openBook();
    };
    this.el.querySelector('.quest-hint').onclick = () => this.hint();
    this.el.onclick = e => { if (e.target === this.el) this.close(); };
    this.tip = this.el.querySelector('.quest-tip');
    this.choices = this.el.querySelector('.quest-choices');
    document.body.append(this.entry, this.el);
  }

  open(mission) {
    this.mission = mission;
    this.info = guideFor(mission);
    this.hints = 0;
    this.tip.hidden = true;
    this.el.querySelector('h2').textContent = mission.promptKo;
    this.choices.replaceChildren(...this.info.keys.map((key) => {
      const button = document.createElement('button');
      button.className = 'quest-choice';
      button.dataset.key = key;
      button.append(orb(key), BODIES[key].nameKo);
      button.onclick = () => this.guess(key);
      return button;
    }));
    this.el.hidden = false;
    openDialog(this.el, () => this.close(), this.entry);
    this.el.querySelector('.quest-listen').focus({preventScroll:true});
    speak(mission.promptKo);
  }

  hint() {
    this.hints++;
    this.tip.hidden = false;
    this.tip.replaceChildren(orb(this.info.keys.find((k) => this.info.answers.includes(k))), this.info.hint);
    if (this.hints > 1) {
      for (const choice of this.choices.children) {
        if (this.info.answers.includes(choice.dataset.key)) choice.classList.add('clue');
      }
    }
  }

  guess(key) {
    if (this.info.answers.includes(key)) {
      const mission = this.mission;
      this.close();
      this.select(key, mission);
      return;
    }
    const data = BODIES[key];
    const index = key === 'earth' ? 1 : 0;
    this.tip.hidden = false;
    this.tip.replaceChildren(orb(key), data.nameKo + ' · ' + data.factsKo[index]);
    speakBody(data, index);
  }

  close() {
    if (this.el.hidden) return;
    cancel();
    closeDialog(this.el);
    this.el.hidden = true;
    this.mission = null;
  }

  dispose() {
    this.close();
    this.entry.remove();
    this.el.remove();
  }
}
