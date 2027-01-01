import { icon, orb } from '../ui/visuals.js';
import { discoveryCard } from './discoveries.js';

// True diameter stays fixed as children add the copies. The guide marks the
// reference's right edge so the 6.5% overhang of two Mars disks is visible.
export function widthGame({ key, row, doc, emit }) {
  const { big, small, count, ratio } = row;
  const game = doc.createElement('section');
  game.className = 'width-game';
  game.dataset.body = key;
  const group = count >= 20 ? 10 : 1;
  const id = key + '-width';
  const smallName = small.nameKo;
  const labels = doc.createElement('p');
  labels.className = 'width-label';
  labels.textContent = big.nameKo + '의 지름';
  const chart = doc.createElement('div');
  chart.className = 'width-chart';
  chart.style.setProperty('--reference', (ratio / count * 100) + '%');
  chart.style.setProperty('--unit', (100 / count) + '%');
  const lane = doc.createElement('button');
  lane.className = 'width-lane';
  lane.setAttribute('aria-label', smallName + ' 놓기');
  const markers = [];
  for (let i = 0; i < count; i++) {
    const marker = doc.createElement('span');
    marker.className = 'width-place';
    if (group > 1 && i % 10 === 0) marker.classList.add('ten');
    lane.append(marker);
    markers.push(marker);
  }
  chart.append(orb(big.key,doc),lane);
  const line = doc.createElement('span');
  line.className = 'width-line';
  chart.append(line);
  const controls = doc.createElement('div');
  controls.className = 'width-controls';
  const button = doc.createElement('button');
  button.className = 'play-btn primary width-add';
  const counter = doc.createElement('output');
  counter.className = 'width-count';
  counter.setAttribute('aria-live','polite');
  const reset = doc.createElement('button');
  reset.className = 'width-reset';
  reset.innerHTML = icon('reset');
  reset.setAttribute('aria-label','다시 놓기');
  controls.append(button, counter, reset);
  const reward = discoveryCard(id, doc);
  reward.hidden = true;
  game.append(labels,chart,controls,reward);

  let placed = 0;
  let observed = false;
  function render() {
    const done = placed === count;
    lane.disabled = button.disabled = done;
    counter.textContent = placed + ' / ' + count;
    const next = Math.min(group, count - placed);
    button.textContent = done ? '다 놓았어요!' : smallName + (group > 1 ? ' ' + next + '개' : ' 한 개') + ' 놓기';
    reward.hidden = !done;
    if (!done) return;
    if (!observed) {
      observed = true;
      emit('observed', { body:key, id });
    }
    reward.focus({preventScroll:true});
    reward.scrollIntoView?.({ block:'nearest' });
  }
  button.onclick = lane.onclick = () => {
    const limit = Math.min(placed + group,count);
    for (; placed < limit; placed++) {
      markers[placed].classList.add('placed');
      markers[placed].append(orb(small.key,doc));
    }
    render();
  };
  reset.onclick = () => {
    for (const marker of markers) {
      marker.replaceChildren();
      marker.classList.remove('placed');
    }
    placed = 0;
    if (reward.classList.contains('flipped')) reward.click();
    render();
    button.focus({preventScroll:true});
  };
  render();
  return game;
}
