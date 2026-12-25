document.documentElement.classList.toggle('reduce-motion', localStorage.getItem('yanivMotion') === 'reduced');
const { suitSymbol, cardColor, validateDiscard } = window.YanivGameLogic;
const byId = id => document.getElementById(id);
const lessons = [...document.querySelectorAll('article section')];
const links = [...document.querySelectorAll('nav a')];
const suits = { '♥': 'Hearts', '♦': 'Diamonds', '♠': 'Spades', '♣': 'Clubs' };

function card(label) {
  if (label === 'Joker') return { rank: label, suit: null };
  return { rank: label.slice(0, -1), suit: suits[label.at(-1)] };
}

function showCards(id, labels, choose) {
  const tiles = labels.map((label, i) => {
    const { rank, suit } = card(label);
    const el = document.createElement(choose ? 'button' : 'span');
    el.className = 'tile ' + cardColor({ suit });
    el.setAttribute('aria-label', suit ? rank + ' of ' + suit : rank);
    el.innerHTML = suit ? `<b>${rank}</b><span>${suitSymbol(suit)}</span>` : '<b>★</b><small>Joker</small>';
    if (choose) {
      el.setAttribute('aria-pressed', 'false');
      el.onclick = () => choose(i, el);
    }
    return el;
  });
  byId(id).replaceChildren(...tiles);
  return tiles;
}

function result(id, text, tone = '') {
  const el = byId(id);
  el.textContent = text;
  el.className = 'result ' + tone;
}

function selectable(id, labels, onChange) {
  const tiles = showCards(id, labels, (i, tile) => {
    tile.ariaPressed = String(tile.ariaPressed !== 'true');
    onChange(labels.filter((_, index) => tiles[index].ariaPressed === 'true'));
  });
  onChange([]);
}

function goal() {
  showCards('goal-you', ['2♥', 'A♣']);
  showCards('goal-otis', ['9♠']);
  byId('goal-result').hidden = true;
  function answer(correct) {
    byId('goal-result').hidden = false;
    const intro = correct ? 'You win the round!' : 'Smaller wins! An ace is 1, so you have 3.';
    result('goal-result', intro + ' You add 0. Otis adds 9. If he had 3 or less, you’d get 30 for calling.', 'good');
  }
  byId('pick-you').disabled = false;
  byId('pick-otis').disabled = false;
  byId('pick-you').onclick = () => answer(true);
  byId('pick-otis').onclick = () => answer(false);
}

function firstTurn() {
  const cards = ['7♥', '7♣', 'A♠', '2♦', 'A♣'];
  const play = byId('play-turn');
  const deck = byId('deck');
  const [ace] = showCards('pile', ['A♦'], () => chooseDraw(true));
  let pair = false;
  let fromPile = false;
  byId('hand-label').textContent = 'Your hand · 18 points';
  deck.disabled = false;
  deck.ariaPressed = 'true';
  deck.onclick = () => chooseDraw(false);
  play.textContent = 'Play Turn';

  function chooseDraw(faceUp) {
    fromPile = faceUp;
    deck.ariaPressed = String(!faceUp);
    ace.ariaPressed = String(faceUp);
    if (pair) promptMove();
  }
  function promptMove() {
    result('discard-result', fromPile ? 'Great set! Tap Play Turn to take the ace.' : 'That’s a set! Tap A♦ above for a 1-point draw.', 'good');
  }

  selectable('discard-checker', cards, chosen => {
    pair = chosen.length === 2 && chosen.every(label => label.startsWith('7'));
    play.disabled = !pair;
    if (pair) promptMove();
    else if (chosen.some(label => !label.startsWith('7'))) {
      result('discard-result', 'Tap again to undo. For this move, pick just the two 7s.');
    } else result('discard-result', chosen.length ? 'Now tap the other 7.' : 'Tap both 7s to drop 14 points at once.');
  });

  play.onclick = () => {
    showCards('discard-checker', [...cards.slice(2), fromPile ? 'A♦' : '9♣']);
    showCards('pile', cards.slice(0, 2));
    deck.disabled = true;
    deck.ariaPressed = 'false';
    byId('hand-label').textContent = fromPile ? 'Hand · 18 → 5' : 'Hand · 18 → 13';
    result('discard-result', fromPile ? 'You drew an ace. You can call Yaniv on your next turn!' : 'You drew a 9. Try again and pick the face-up ace to reach 5.', 'good');
    play.textContent = 'Try again';
    play.onclick = firstTurn;
  };
}

function combinations() {
  selectable('combos', ['7♥', '7♣', '4♥', 'Joker', '6♥'], labels => {
    const cards = labels.map(card);
    if (!cards.length) return result('combo-result', 'Try both 7s, then build a run with the Joker.');
    if (cards.length === 1) return result('combo-result', 'A single works. Can you add more?', 'good');
    if (!validateDiscard(cards).valid) return result('combo-result', 'Match the ranks or make a run of 3+ in one suit.', 'bad');
    const ranks = new Set(cards.filter(c => c.suit).map(c => c.rank));
    result('combo-result', ranks.size <= 1 ? 'A set! You can play these together.' : 'A run! The Joker completes the sequence.', 'good');
  });
}
byId('clear-combo').onclick = combinations;

function calling() {
  byId('my-total').value = 4;
  byId('opponent-total').value = 6;
  byId('my-total').oninput();
  showCards('caller', ['2♣', '3♥']);
  const call = byId('call');
  const rival = byId('rival');
  rival.innerHTML = '<span class="tile back" aria-label="Hidden card"></span>';
  result('reveal', 'You have 5. Can you beat Jax?');
  call.textContent = 'Call Yaniv!';
  call.onclick = () => {
    showCards('rival', ['9♥']);
    result('reveal', 'Yaniv! Your 5 beats 9. You add zero and Jax adds 9.', 'good');
    call.textContent = 'What if Jax has 5?';
    call.onclick = () => {
      showCards('rival', ['5♠']);
      result('reveal', 'Assaf! Jax ties you. You add 30 and Jax adds zero.', 'bad');
      call.textContent = 'Try again';
      call.onclick = calling;
    };
  };
}

let frame;
function slamdown() {
  byId('race-controls').hidden = true;
  const race = byId('race');
  showCards('slam-pile', ['5♥']);
  const hand = showCards('slam-hand', ['2♠', '5♣'], i => {
    if (i === 1) race.click();
    else result('slam-result', 'The 2 stays in your hand. Slam the matching 5♣.');
  });
  hand[1].classList.add('glow');
  result('slam-result', 'You drew 5♣. Tap it to slam. No timer yet!');
  race.disabled = false;
  race.textContent = 'Slamdown!';
  race.onclick = () => {
    showCards('slam-pile', ['5♥', '5♣']);
    showCards('slam-hand', ['2♠']);
    result('slam-result', 'Slamdown! You dropped 5 more points. Now try stopping a rival.', 'good');
    race.textContent = 'Practice blocking';
    race.onclick = practiceBlock;
  };
}

function practiceBlock() {
  const race = byId('race');
  const level = byId('race-level');
  const bar = byId('race-time');
  byId('race-controls').hidden = false;
  level.disabled = false;
  bar.value = 1;
  showCards('slam-pile', ['8♠']);
  result('slam-result', 'Pick your 9 before starting the race. Then hit Play to Block.');
  race.textContent = 'Start race';
  race.disabled = false;
  let ready = false;
  let deadline = 0;
  const tiles = showCards('slam-hand', ['9♣', 'A♥'], (i, tile) => {
    if (i === 1) return result('slam-result', 'Keep the ace. Select the 9 to drop more points.');
    ready = !ready;
    tile.ariaPressed = String(ready);
    if (deadline) race.disabled = !ready;
    result('slam-result', !ready ? 'Select the 9 to prepare your discard.' : deadline ? 'Quick! Play to Block now.' : 'Ready! Start the race, then press the same button to block.');
  });

  function finish(won) {
    cancelAnimationFrame(frame);
    if (won) showCards('slam-pile', ['9♣']);
    else showCards('slam-pile', ['8♠', '8♥']);
    showCards('slam-hand', won ? ['A♥', '4♣'] : ['9♣', 'A♥']);
    result('slam-result', won ? 'Blocked! You played the 9 and drew a 4 before the slam.' : 'The 8 landed first. You still have your turn. Try preselecting the 9.', won ? 'good' : 'bad');
    race.disabled = false;
    race.textContent = 'Try again';
    race.onclick = practiceBlock;
  }

  race.onclick = () => {
    const duration = Number(level.value);
    deadline = performance.now() + duration;
    level.disabled = true;
    race.disabled = !ready;
    race.textContent = 'Play to Block';
    result('slam-result', ready ? 'Play now!' : 'Select the 9, then play!');
    tiles[0].classList.add('glow');
    race.onclick = () => finish(ready && performance.now() < deadline);
    function tick() {
      bar.value = Math.max(0, (deadline - performance.now()) / duration);
      if (bar.value > 0) frame = requestAnimationFrame(tick);
      else finish(false);
    }
    tick();
  };
}

function numbers(a, b, output, update) {
  const fields = [byId(a), byId(b)];
  function calculate() {
    if (fields.every(field => field.value !== '' && field.validity.valid)) {
      update(...fields.map(field => field.valueAsNumber));
    } else result(output, 'Use whole numbers within the allowed range.');
  }
  fields.forEach(field => { field.oninput = calculate; });
  calculate();
}

numbers('my-total', 'opponent-total', 'yaniv-result', (mine, other) => {
  if (mine > 5) result('yaniv-result', 'Keep playing until your hand is 5 or less.');
  else if (other <= mine) result('yaniv-result', 'Assaf! Your rival ties or beats you. Add 30.', 'bad');
  else result('yaniv-result', 'Yaniv! You have the lowest hand. Add zero.', 'good');
});

function scoring() {
  byId('current-score').value = 44;
  byId('round-points').value = 6;
  numbers('current-score', 'round-points', 'score-result', (score, added) => {
    const total = score + added;
    const sum = `${score} + ${added} = ${total}.`;
    if (added && (total === 50 || total === 100)) result('score-result', sum + ' Reset! Your score drops to ' + (total - 50) + '.', 'good');
    else if (total > 100) result('score-result', sum + ' Over 100. You’re out!', 'bad');
    else result('score-result', sum + ' Keep playing.');
  });
}
document.querySelectorAll('.presets button').forEach(btn => {
  btn.onclick = () => {
    const [score, gain] = btn.textContent.split(' + ');
    byId('current-score').value = score;
    byId('round-points').value = gain;
    byId('round-points').oninput();
  };
});

function strategy() {
  showCards('your-four', ['4♣']);
  showCards('their-ace', ['A♠']);
  result('strategy-result', 'Think about what Nyx is holding.');
  byId('call-four').onclick = () => result('strategy-result', 'Assaf! Nyx has 3. Calling with 4 costs you 30. Try the ace.', 'bad');
  byId('take-ace').onclick = () => {
    showCards('your-four', ['A♠']);
    showCards('their-ace', ['4♣']);
    result('strategy-result', 'Good read! You have 1. If Nyx calls with 3 now, she takes 30.', 'good');
    byId('call-four').disabled = true;
    byId('take-ace').textContent = 'Replay';
    byId('take-ace').onclick = strategy;
  };
  byId('call-four').disabled = false;
  byId('take-ace').textContent = 'Take the ace';
}

function showLesson() {
  cancelAnimationFrame(frame);
  document.querySelectorAll('details[open]').forEach(el => { el.open = false; });
  let index = lessons.findIndex(el => el.id === location.hash.slice(1));
  if (index < 0) index = 0;
  lessons.forEach((section, i) => {
    section.hidden = i !== index;
    if (i === index) links[i].setAttribute('aria-current', 'step');
    else links[i].removeAttribute('aria-current');
  });
  const next = links[index + 1];
  byId('progress').style.setProperty('--portrait', Math.floor(index / 3) * 50 + '%');
  byId('progress').textContent = `Lesson ${index + 1} of ${lessons.length}`;
  byId('next').textContent = next ? 'Next · ' + next.textContent + ' ›' : 'Main menu ›';
  byId('next').href = next?.hash || '/';
  byId('previous').disabled = index === 0;
  byId('previous').onclick = () => { location.hash = links[index - 1].hash; };
  [goal, firstTurn, combinations, calling, slamdown, scoring, strategy][index]();
  window.scrollTo(0, 0);
}
byId('retry').disabled = false;
byId('reference').disabled = false;
byId('retry').onclick = showLesson;
byId('reference').onclick = () => byId('rules').showModal();
byId('rules').querySelectorAll('button').forEach(btn => { btn.onclick = () => byId('rules').close(); });
window.addEventListener('hashchange', showLesson);
showLesson();
