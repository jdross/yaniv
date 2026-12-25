let countdown;

function startCountdown(ms) {
  clearInterval(countdown);
  $timer.classList.toggle('hidden', !ms);
  if (!ms) return;
  const end = performance.now() + ms;
  const tick = () => {
    const left = Math.max(0, end - performance.now());
    $timer.textContent = (Math.ceil(left / 100) / 10).toFixed(1) + 's';
    $timer.style.setProperty('--remaining', left / ms);
    if (!left) clearInterval(countdown);
  };
  tick();
  countdown = setInterval(tick, 50);
}

function travel(card, from, delay = 0) {
  if (!card || !from || ui.reducedMotion()) return;
  const src = from.getBoundingClientRect();
  const dest = card.getBoundingClientRect();
  const x = src.left + src.width / 2 - dest.left - dest.width / 2;
  const y = src.top + src.height / 2 - dest.top - dest.height / 2;
  card.animate([
    { transform: `translate(${x}px, ${y}px) scale(.55) rotate(-20deg)`, opacity: 0 },
    { opacity: 1, offset: .32 },
    { transform: getComputedStyle(card).transform, opacity: 1 },
  ], { duration: 240, delay, easing: 'cubic-bezier(.22,.75,.35,1)', fill: 'backwards' });
}

function animateDeal() {
  ui.effect('deal');
  Array.from($hand.children).forEach((card, i) => travel(card, $deckBtn, 38 * i));
}

function celebrate(parent) {
  ui.effect('win');
  if (ui.reducedMotion()) return;
  const colors = ['#ffdd35', '#ff5477', '#80ffea', '#54baff', '#fff7b6'];
  for (let i = 0; i < 28; i++) {
    const piece = document.createElement('i');
    piece.className = 'confetti';
    piece.style.background = colors[i % colors.length];
    parent.appendChild(piece);
    const x = (Math.random() - .5) * 390;
    const y = Math.random() * 120 + 42;
    piece.animate([
      { transform: 'scale(0)' },
      { transform: `translate(${x}px, -${y}px) rotate(160deg)`, offset: .38, opacity: 1 },
      { transform: `translate(${x * 1.25}px, 120px) rotate(540deg)`, opacity: 0 },
    ], { duration: 650 + Math.random() * 400, easing: 'ease-out' }).onfinish = () => piece.remove();
  }
}

function burst(title, detail, bad = false, big = false) {
  document.querySelector('.burst')?.remove();
  const el = document.createElement('div');
  el.className = 'burst' + (bad ? ' bad' : '');
  el.textContent = title;
  const line = document.createElement('small');
  line.textContent = detail;
  el.appendChild(line);
  $board.appendChild(el);
  if (big) celebrate(el);
  if (bad) ui.effect('loss');
  if (bad && !ui.reducedMotion()) {
    $hand.animate([0, -5, 5, -2, 0].map(x => ({ translate: x + 'px' })), 180);
  }
  setTimeout(() => el.remove(), 900);
}

function animateTurn(turn, prev) {
  const mine = turn.player === getSelfPlayer()?.name;
  const actor = Array.from($scoreBar.children).find(el => el.querySelector('.nameplate span').textContent === turn.player);
  const origin = mine ? $hand : actor;
  ui.effect('deal');
  for (const c of turn.discarded) {
    const i = state.game.discardTop.findIndex(d => d.id === c.id);
    travel($drawOptions.children[i], origin);
  }
  if (!turn.isSlamdown) {
    const drawn = mine ? $hand.querySelector('.fresh') : actor?.querySelector('.fan i');
    travel(drawn, turn.drawnFrom === 'deck' ? $deckBtn : $drawOptions, 40);
  }
  const delta = handTotal(getSelfHand() || []) - handTotal(getSelfHand(prev) || []);
  const points = (delta > 0 ? '+' : '') + delta + ' hand pts';
  if (state.game.canSlamdown || state.game.slamdownMs) {
    document.querySelector('.burst')?.remove();
    ui.effect('select');
    return;
  }
  if (turn.isSlamdown) {
    burst('Slamdown!', mine ? points : turn.player + ' dropped ' + cardShort(turn.discarded[0]), !mine, mine);
  } else if (prev.game.canSlamdown) {
    burst('Blocked!', turn.player + ' beat you to it', true);
  } else if (mine) {
    const count = turn.discarded.length;
    const block = prev.game.slamdownMs > 0;
    let title = '';
    if (block) title = 'Blocked!';
    else if (count > 3) title = count + ' in one!';
    else if (count === 3) title = 'Triple!';
    else if (count === 2) title = 'Double!';
    else if (delta <= -6) title = 'Sweet!';
    else if (delta > 4) title = 'Ouch!';
    if (delta || title) burst(title || points, title ? points : '', delta > 0 && !block, block || count >= 2 || delta <= -6);
  }
}
