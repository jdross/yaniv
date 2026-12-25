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

function travel(card, from, delay = 0, duration = 240) {
  if (!card || !from || ui.reducedMotion()) return;
  const src = from.getBoundingClientRect();
  const dest = card.getBoundingClientRect();
  const x = src.left + src.width / 2 - dest.left - dest.width / 2;
  const y = src.top + src.height / 2 - dest.top - dest.height / 2;
  card.animate([
    { transform: `translate(${x}px, ${y}px) scale(.55) rotate(-20deg)`, opacity: 0 },
    { opacity: 1, offset: .32 },
    { transform: getComputedStyle(card).transform, opacity: 1 },
  ], { duration, delay, easing: 'cubic-bezier(.22,.75,.35,1)', fill: 'backwards' });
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
  const el = document.createElement('div');
  el.className = 'burst' + (bad ? ' bad' : '');
  el.textContent = title;
  const line = document.createElement('small');
  line.textContent = detail;
  el.appendChild(line);
  document.getElementById('feedback').replaceChildren(el);
  const recap = document.createElement('small');
  recap.textContent = [title, detail].filter(Boolean).join(' · ');
  $turnLog.firstElementChild.appendChild(recap);
  if (big) celebrate(el);
  if (bad) ui.effect('loss');
  if (bad && !ui.reducedMotion()) {
    $hand.animate([0, -5, 5, -2, 0].map(x => ({ translate: x + 'px' })), 180);
  }
  setTimeout(() => el.remove(), 3600);
}

function animateOpponentDraw(turn, actor) {
  if (ui.reducedMotion() || !actor) return;
  const card = document.createElement('div');
  card.className = 'flying-card';
  card.setAttribute('aria-hidden', 'true');
  if (turn.drawnCard) {
    card.className += ' card ' + cardColor(turn.drawnCard);
    card.innerHTML = cardFace(turn.drawnCard);
  } else {
    card.classList.add('back');
  }
  const from = (turn.drawnCard ? $drawOptions : $deckBtn).getBoundingClientRect();
  const to = actor.querySelector('.fan').getBoundingClientRect();
  const center = rect => `translate(${rect.left + rect.width / 2}px, ${rect.top + rect.height / 2}px) translate(-50%, -50%)`;
  document.body.appendChild(card);
  const flight = card.animate([
    { transform: center(from) + ' scale(.8)', opacity: 0 },
    { transform: center(from) + ' scale(1)', opacity: 1, offset: .18 },
    { transform: center(to) + ' scale(.48) rotate(8deg)', opacity: 1 },
  ], { duration: 480, delay: 390, fill: 'backwards', easing: 'ease-in-out' });
  // Keep the departing player lit until the draw lands. Never delay human controls.
  const next = $scoreBar.querySelector('.current');
  next?.classList.remove('current');
  actor.classList.add('current');
  actor.querySelector('.fan').lastElementChild.style.visibility = 'hidden';
  if (next) $turnStatus.textContent = turn.player + ' plays';
  flight.onfinish = () => {
    card.remove();
    if (!actor.isConnected) return;
    actor.querySelector('.fan').lastElementChild.style.visibility = '';
    actor.classList.remove('current');
    next?.classList.add('current');
    if (next) updatePlayBtn();
  };
  const note = $latest.querySelector('.draw-note');
  note?.animate([{ opacity: 0 }, { opacity: 1 }], { delay: 390, duration: 180, fill: 'backwards' });
}

function animateTurn(turn, prev) {
  const mine = turn.player === getSelfPlayer()?.name;
  const actor = Array.from($scoreBar.children).find(el => el.querySelector('.nameplate span').textContent === turn.player);
  const racing = state.game.canSlamdown || state.game.slamdownMs > 0;
  ui.effect('deal');
  for (const c of turn.discarded) {
    const i = state.game.discardTop.findIndex(d => d.id === c.id);
    travel($drawOptions.children[i], mine ? $hand : actor, 0, mine || racing ? 240 : 365);
  }
  if (!turn.isSlamdown) {
    if (mine) travel($hand.querySelector('.fresh'), turn.drawnFrom === 'deck' ? $deckBtn : $drawOptions, 40);
    else if (!racing) animateOpponentDraw(turn, actor);
  }
  const before = handTotal(getSelfHand(prev) || []);
  const after = handTotal(getSelfHand() || []);
  const delta = after - before;
  const points = `Hand ${before} → ${after}`;
  if (racing) ui.effect('select');
  if (turn.isSlamdown) {
    burst('Slamdown!', mine ? points : turn.player + ' dropped ' + cardShort(turn.discarded[0]), !mine, mine);
  } else if (prev.game.canSlamdown) {
    burst('Blocked!', turn.player + ' beat you to it', true);
  } else if (mine && (!racing || prev.game.slamdownMs > 0)) {
    const count = turn.discarded.length;
    const block = prev.game.slamdownMs > 0;
    let title = '';
    if (block) title = 'You blocked it!';
    else if (count > 3) title = count + ' in one!';
    else if (count === 3) title = 'Triple!';
    else if (count === 2) title = 'Double!';
    else if (delta <= -6) title = 'Sweet!';
    else if (delta > 4) title = 'Ouch!';
    const change = (delta > 0 ? '+' : '−') + Math.abs(delta);
    if (delta || title) {
      const headline = [title, delta && !block ? change : ''].filter(Boolean).join(' ');
      burst(headline, points, delta > 0 && !block, block || count >= 2 || delta <= -6);
    }
  }
}
