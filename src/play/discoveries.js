import { BODIES, icon, orb } from '../ui/visuals.js';
import { LAB_SPEECH } from './labData.js';
import { speak, speakBody } from '../audio/tts.js';

// The saved value is just one of these stable observation ids. Text, pictures
// and audio are resolved from the installed app rather than copied to storage.
export const DISCOVERIES = {
  light: { title:'빛의 여행', body:'proxima', story:1 },
  'mars-width': { title:'화성 탐사차', body:'mars', story:2, picture:'rover' },
  'moon-width': { title:'달에 남긴 발자국', body:'moon', story:2 },
  'sun-width': { title:'스스로 빛나는 태양', body:'sun', story:1 },
  'rotation': { title:'지구의 낮과 밤', body:'earth', story:2 },
  'phases': { title:'달의 모양', body:'moon', story:0 },
  'heat': { title:'뜨거운 금성', body:'venus', story:1 },
  ice: { title:'금이 간 얼음', body:'europa', story:1,
    note:'과학자들은 이 얼음 아래에 바다가 있을 거라고 생각해요.' },
  orbit: { title:'길쭉한 타원 궤도', body:'nereid', story:0 },
  tail: { title:'혜성의 이온 꼬리', body:'halley', story:2,
    note:'핼리 혜성이 남긴 먼지가 지구의 공기 속에 들어오면 별똥별이 보여요.' },
};

export function discoveryCard(id, doc = document, { album = false } = {}) {
  const { title, body, story, picture, note } = DISCOVERIES[id];
  const data = BODIES[body];
  const card = doc.createElement('button');
  card.className = 'discovery-card';
  const flip = album ? '뒤집어 보기' : '스티커 뒤집기';
  const frontLabel = title + ' ' + flip;
  card.setAttribute('aria-label', frontLabel);
  const front = doc.createElement('span');
  front.className = 'discovery-front';
  front.append(orb(body,doc));
  if (album) {
    const name = doc.createElement('span');
    name.textContent = title;
    const action = doc.createElement('small');
    action.textContent = flip;
    name.append(' ',action);
    front.append(name);
  } else {
    front.append(flip);
  }
  const back = doc.createElement('span');
  back.className = 'discovery-back';
  const label = doc.createElement('span');
  label.textContent = LAB_SPEECH[id] ?? data.factsKo[story];
  if (note) {
    const detail = doc.createElement('small');
    detail.textContent = note;
    label.append(' ',detail);
    card.classList.add('with-note');
  }
  if (picture === 'rover') {
    const rover = doc.createElement('img');
    rover.src = (import.meta.env?.BASE_URL || '/') + 'icons/rover.svg';
    rover.alt = '화성 위를 달리는 탐사차';
    back.append(rover);
  } else {
    back.append(orb(body,doc));
  }
  back.append(label);
  back.hidden = true;
  const arrow = doc.createElement('span');
  arrow.innerHTML = icon('reset');
  card.append(front,back,arrow);
  card.onclick = () => {
    back.hidden = !back.hidden;
    front.hidden = !back.hidden;
    card.classList.toggle('flipped', front.hidden);
    card.setAttribute('aria-label', back.hidden ? frontLabel : label.textContent + ' 앞면 보기');
    if (front.hidden) {
      (album ? card.parentElement : card)?.scrollIntoView?.({block:'nearest'});
      if (LAB_SPEECH[id]) speak(LAB_SPEECH[id]);
      else speakBody(data,story);
    }
  };
  return card;
}
