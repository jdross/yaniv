// People get a seat relative to the viewer. Bots keep their own portrait.
function avatar(name) {
  const seats = state.members.filter(m => m.pid !== pid);
  const seat = seats.findIndex(m => m.name === name) + 1;
  const member = seats[seat - 1];
  if (member?.isAi) {
    const tier = esc(state.options.aiDifficulty);
    const i = member.portrait;
    return `<span class="avatar bot ${tier}" role="img" aria-label="${tier} AI"
      style="background-position:${(i % 3) * 50}% ${Math.floor(i / 3) * 50}%"></span>`;
  }
  return `<span class="avatar" data-seat="${seat}" aria-hidden="true"></span>`;
}

function lobbyPlayers(s) {
  const host = s.members.find(m => !m.isAi);
  return s.members.map(m => `
    <div class="lobby-player">${avatar(m.name)}
      <span class="player-name">${esc(m.name)}${m.pid === pid ? ' (you)' : ''}</span>
      <span class="hint">${m.isAi ? esc(s.options.aiDifficulty) : m === host ? 'Host' : ''}</span>
    </div>`).join('');
}

function showJoin(s) {
  showScreen($joinScreen);
  $joinCode.textContent = s.code;
  $joinPlayers.innerHTML = lobbyPlayers(s);
  const full = s.status === 'waiting' && s.members.length >= 4;
  $joinForm.classList.toggle('hidden', s.status !== 'waiting' || full);
  $joinFullMsg.classList.toggle('hidden', !full);
  $joinStartedMsg.classList.toggle('hidden', s.status === 'waiting');
  $joinClaimForm.classList.toggle('hidden', s.status !== 'playing');
  if (s.status === 'playing') {
    $joinStartedMsg.textContent = 'Game in progress. Choose your original seat.';
    const humans = s.members.filter(m => !m.isAi);
    const previous = $joinPlayerSelect.value;
    $joinPlayerSelect.replaceChildren(...humans.map(m => new Option(m.name, m.pid)));
    if (humans.some(m => m.pid === previous)) $joinPlayerSelect.value = previous;
  } else {
    $joinStartedMsg.textContent = 'This game has ended.';
  }
}

function showLobby(s) {
  showScreen($lobby);
  $lobbyCode.textContent = s.code;
  document.getElementById('open-invite').classList.toggle('hidden', s.members.length >= 4);
  $lobbyPlayers.innerHTML = lobbyPlayers(s);
  const host = s.members.find(m => !m.isAi)?.pid === pid;
  $slamdownsCheckbox.checked = s.options.slamdownsAllowed;
  $slamdownsCheckbox.disabled = !host;
  $startBtn.disabled = s.members.length < 2;
  $startBtn.textContent = $startBtn.disabled ? 'Waiting for players…' : 'Start Game';
}

function showBoard(s, handChanged) {
  showScreen($board);
  const g = s.game;
  const me = getSelfPlayer(s);
  document.getElementById('table-code').textContent = 'Room ' + s.code.toUpperCase();
  document.getElementById('rules').textContent = [
    s.members.some(m => m.isAi) ? s.options.aiDifficulty + ' AI' : '',
    g.slamdownsAllowed ? 'Slamdowns on' : 'Slamdowns off',
  ].filter(Boolean).join(' · ');
  document.getElementById('slam-help').classList.toggle('hidden', !g.slamdownsAllowed);

  $scoreBar.innerHTML = g.players.filter(p => !p.isSelf).map(p => {
    const cards = Array.from({ length: p.handCount }, (_, i) =>
      `<i class="back" style="--index:${i - (p.handCount - 1) / 2}"></i>`).join('');
    return `<div class="opponent ${p.isCurrent ? 'current' : ''}">
      ${avatar(p.name)}
      <div class="nameplate"><span>${esc(p.name)}</span><b aria-label="${p.score} points">${p.score}</b></div>
      <div class="fan" role="img" aria-label="${p.handCount} cards">${cards}</div>
    </div>`;
  }).join('');

  $deckSizeLabel.textContent = g.deckSize;
  renderDrawOptions(g);

  if (handChanged) {
    const hand = sortHand(me?.hand || []);
    $hand.innerHTML = hand.map((c, i) => `
      <button class="card ${cardColor(c)} ${c.id === newCardId ? 'fresh' : ''}" data-id="${c.id}"
        aria-label="${cardName(c)}" aria-pressed="${selectedCards.includes(c.id)}" style="--index:${i - (hand.length - 1) / 2}">
        ${cardFace(c)}
      </button>`).join('');
  }
  $hand.querySelectorAll('.card').forEach(el => {
    el.classList.toggle('slammable', g.slamdownCard?.id === Number(el.dataset.id));
  });
  document.getElementById('my-score').textContent = me?.score ?? 'Out';
  $handValue.textContent = me ? handTotal(me.hand) : '–';
  $board.classList.toggle('spectator', !me);
  $yanivBtn.classList.toggle('hidden', !g.isMyTurn || !me?.canYaniv);
  $slamdownBtn.classList.toggle('hidden', !g.canSlamdown);
  $playBtn.classList.toggle('hidden', g.canSlamdown || !me);
  startCountdown(g.slamdownMs);
  updatePlayBtn();
}

function renderDrawOptions(g) {
  const options = g.drawOptions;
  $pileHint.textContent = !options.length || g.discardTop.length < 2
    ? '' : g.discardTop.length > options.length ? 'Ends only' : 'Pick one';
  $drawOptions.style.setProperty('--count', g.discardTop.length);
  $drawOptions.innerHTML = g.discardTop.map(c => {
    const index = options.findIndex(o => o.id === c.id);
    return `<button class="card ${cardColor(c)}" data-draw="${index}" aria-label="Draw ${cardName(c)}"
      ${index < 0 ? 'disabled' : ''}>${cardFace(c)}</button>`;
  }).join('');
  $deckBtn.disabled = !g.isMyTurn;
  markDraw();
}

function markDraw() {
  $deckBtn.setAttribute('aria-pressed', String(!$deckBtn.disabled && selectedDraw === 'deck'));
  for (const el of $drawOptions.children) {
    el.setAttribute('aria-pressed', String(!el.disabled && Number(el.dataset.draw) === selectedDraw));
  }
}

function cardName(c) {
  return c.suit ? `${c.rank} of ${c.suit}` : 'Joker';
}

function cardFace(c) {
  if (!c.suit) return '<span class="joker">★<small>Joker</small></span>';
  const suit = suitSymbol(c.suit);
  const corner = `<span class="corner">${esc(c.rank)}<small>${suit}</small></span>`;
  return corner + `<span class="pip">${suit}</span>` + corner;
}

function cardShort(c) {
  return c ? esc(c.rank) + suitSymbol(c.suit) : '?';
}

function shortHtml(c) {
  return `<b class="${cardColor(c)}">${cardShort(c)}</b>`;
}

function renderTurnLog(turn, newRound) {
  if (newRound) {
    document.getElementById('feedback').replaceChildren();
    $latest.textContent = 'Turn history';
    if ($turnLog.childElementCount && state.lastRound) {
      const divider = document.createElement('p');
      const round = state.lastRound;
      divider.className = 'round-break';
      divider.textContent = round.assaf
        ? `${round.assaf.by} beat ${round.declarer}’s call · Assaf!`
        : `${round.declarer} called Yaniv with ${round.declarerHandValue}`;
      $turnLog.prepend(divider);
    }
  }
  if (!turn) return;
  const mine = turn.player === getSelfPlayer()?.name;
  const who = mine ? 'You' : esc(turn.player);
  const cards = turn.discarded.map(shortHtml).join(' ');
  const privateDraw = mine && getSelfHand().find(card => card.id === newCardId);
  const draw = turn.drawnCard ? shortHtml(turn.drawnCard) + ' from pile'
    : (privateDraw ? shortHtml(privateDraw) + ' ' : '') + 'from deck';
  const item = document.createElement('p');
  item.innerHTML = `<strong>${who}</strong> ` + (turn.isSlamdown
    ? `slammed ${cards}`
    : `played ${cards}<span class="draw-note"> · drew ${draw}</span>`);
  const line = document.createElement('span');
  line.innerHTML = item.innerHTML;
  if (turn.discarded.length >= 3) line.className = 'combo';
  if (!$latest.childElementCount) $latest.replaceChildren();
  $latest.prepend(line);
  if ($latest.childElementCount > 3) $latest.lastChild.remove();
  $turnLog.prepend(item);
  while ($turnLog.childElementCount > 30) $turnLog.lastChild.remove();
}

function showRoundResult(round) {
  const myName = state.members.find(m => m.pid === pid)?.name;
  const you = name => name === myName ? 'You' : esc(name);
  const winner = round.assaf?.by || round.declarer;
  const title = round.assaf ? 'Assaf!' : winner === myName ? 'You win!' : 'Yaniv!';
  const why = round.assaf
    ? `${you(winner)} matched or beat ${round.declarer === myName ? 'your' : esc(round.declarer) + '’s'} call at ${round.declarerHandValue}.<br>${you(round.declarer)} ${round.declarer === myName ? 'take' : 'takes'} 30 points.`
    : `${you(winner)} called Yaniv with ${round.declarerHandValue}!`;
  const rows = [...round.scoreChanges].sort((a, b) => a.newScore - b.newScore).map((sc, i) => {
    const impact = sc.added ? '+' + sc.added : sc.name === winner ? 'Won' : '0';
    const cards = sc.finalHand.map(shortHtml).join('');
    return `<div class="result-row" style="--i:${i}">
      ${avatar(sc.name)}
      <div class="result-player"><strong>${you(sc.name)}</strong><div class="revealed">${cards}</div></div>
      <div class="impact ${sc.added && !sc.reset ? 'loss' : ''}">${impact}${sc.reset ? '<small>Reset −50</small>' : ''}${sc.eliminated ? '<small>Out</small>' : ''}</div>
      <b>${sc.newScore}</b>
    </div>`;
  }).join('');
  $roundResultContent.innerHTML = `<h2 class="${round.assaf ? 'assaf' : ''}">${title}</h2>
    <p>${why}</p>${rows}`;
  $roundResultContinue.textContent = state.status === 'finished' ? 'See Results' : 'Next Round';
  $roundResultModal.showModal();
  const change = round.scoreChanges.find(sc => sc.name === myName);
  if (myName === winner || change?.reset) celebrate($roundResultModal);
  else ui.effect('loss');
}

function showGameOver(s) {
  showScreen($gameover);
  const me = s.members.find(m => m.pid === pid)?.name;
  $winnerText.textContent = s.winner === me ? 'You won the game!' : s.winner + ' wins!';
  const scores = s.lastRound?.scoreChanges || [];
  $finalScores.innerHTML = [s.winner, ...s.members.map(m => m.name).filter(n => n !== s.winner)].map(name => {
    const score = scores.find(sc => sc.name === name)?.newScore;
    return `<div class="lobby-player">${avatar(name)}<span class="player-name">${esc(name)}</span>
      <b>${score == null ? 'Out' : score + ' pts'}</b></div>`;
  }).join('');
}
