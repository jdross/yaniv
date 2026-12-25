// API helpers, user actions, and event bindings.
async function post(url, body, error = showError) {
  try {
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ code, pid, ...body }),
    });
    const data = await res.json();
    if (data.error) error(data.error);
    else return data;
  } catch {
    error('Connection lost. Try again.');
  }
  return null;
}

function selectDraw(value) {
  if (!state.game.isMyTurn || actionInFlight) return;
  selectedDraw = value;
  markDraw();
  ui.effect('select');
  updatePlayBtn();
}

function toggleCard(id) {
  if (actionInFlight && !state.game.canSlamdown) return;
  selectedCards = selectedCards.includes(id)
    ? selectedCards.filter(x => x !== id)
    : [...selectedCards, id];
  for (const el of $hand.children) {
    el.setAttribute('aria-pressed', String(selectedCards.includes(Number(el.dataset.id))));
  }
  ui.effect('select');
  updatePlayBtn();
}

function updatePlayBtn() {
  const g = state.game;
  const me = getSelfPlayer();
  const cards = me?.hand.filter(c => selectedCards.includes(c.id)) || [];
  const { valid } = validateDiscard(cards);
  const blocking = g.isMyTurn && g.slamdownMs > 0;
  $playBtn.disabled = !g.isMyTurn || !valid || actionInFlight;
  $yanivBtn.disabled = $slamdownBtn.disabled = actionInFlight;
  $playBtn.textContent = blocking ? 'Play to Block' : 'Play Turn';
  $turnStatus.classList.toggle('urgent', blocking || g.canSlamdown);
  $instruction.classList.toggle('invalid', !!cards.length && !valid && !g.canSlamdown);

  if (!me) {
    $turnStatus.textContent = 'Spectating';
    $instruction.textContent = 'You’re out. Watch the remaining players.';
    return;
  }
  if (g.canSlamdown) {
    $turnStatus.textContent = 'Slam it down!';
    $instruction.textContent = 'Tap ' + cardShort(g.slamdownCard) + ' or Slamdown before the next play';
    return;
  }
  $turnStatus.textContent = blocking ? 'Block the slam!' : g.isMyTurn ? 'Your turn' : g.currentPlayerName + '’s turn';
  if (!cards.length) {
    if (blocking) $instruction.textContent = 'Play a card before the timer runs out';
    else if (g.isMyTurn && me.canYaniv) $instruction.textContent = 'Call Yaniv now or keep playing';
    else $instruction.textContent = g.isMyTurn ? 'Select cards to discard' : 'You can select cards now';
  } else if (!valid) {
    $instruction.textContent = cards.length === 2 ? 'Match ranks or add a third card for a run' : 'Choose matching ranks or a run in one suit';
  } else {
    const draw = g.drawOptions[selectedDraw];
    const left = handTotal(me.hand) - handTotal(cards);
    const preview = draw ? 'Draw ' + cardShort(draw) + ' → ' + (left + draw.value) + ' pts'
      : 'Draw from deck · ' + left + ' + ? pts';
    $instruction.textContent = g.isMyTurn ? preview : 'Ready to discard ' + cards.length;
  }
}

async function submitAction(payload) {
  if (actionInFlight || document.querySelector('dialog[open]')) return;
  const before = state;
  actionInFlight = true;
  updatePlayBtn();
  const result = await post('/api/action', payload);
  if (state !== before) return;
  if (!result) {
    actionInFlight = false;
    updatePlayBtn();
    return;
  }
  // Recover a missed event with a fresh snapshot instead of leaving input locked.
  setTimeout(() => {
    if (state !== before || !actionInFlight) return;
    stream.close();
    stream = connect();
  }, 350);
}

function playTurn() {
  if ($playBtn.disabled || !state.game.isMyTurn) return;
  const drawCardId = state.game.drawOptions[selectedDraw]?.id;
  submitAction({ discard: selectedCards, draw: selectedDraw, drawCardId });
}

function bindEventHandlers() {
  $joinNameInput.value = localStorage.getItem('yanivName') || '';
  const joinError = msg => { $joinError.textContent = msg; };
  const lobbyError = msg => { document.getElementById('lobby-error').textContent = msg; };
  $joinBtn.onclick = async () => {
    const name = $joinNameInput.value.trim();
    if (!name) return joinError('Enter your name');
    const data = await post('/api/join', { name }, joinError);
    if (data) localStorage.setItem('yanivName', name);
  };
  $joinNameInput.onkeydown = e => { if (e.key === 'Enter') $joinBtn.click(); };
  $joinClaimBtn.onclick = async () => {
    const data = await post('/api/join', { playAsPid: $joinPlayerSelect.value }, joinError);
    if (data?.pid) {
      localStorage.setItem('yanivPid', data.pid);
      location.reload();
    }
  };

  bindSharing();

  document.getElementById('leave-btn').onclick = async () => {
    if (await post('/api/leave', {}, lobbyError)) location.assign('/');
  };
  $startBtn.onclick = async () => {
    $startBtn.disabled = true;
    if (!await post('/api/start', {}, lobbyError)) $startBtn.disabled = false;
  };
  $slamdownsCheckbox.onchange = async () => {
    $startBtn.disabled = true;
    const result = await post('/api/options', { slamdownsAllowed: $slamdownsCheckbox.checked }, lobbyError);
    if (!result) {
      $slamdownsCheckbox.checked = state.options.slamdownsAllowed;
      $startBtn.disabled = state.members.length < 2;
    }
  };
  function pressCard(e) {
    const card = e.target.closest('button');
    if (!card) return;
    const id = Number(card.dataset.id);
    if (state.game.slamdownCard?.id === id) $slamdownBtn.click();
    else toggleCard(id);
  }
  // Register a mouse press before the pointer moves toward Play or the hand shifts.
  // Touch, keyboard and assistive activation still use the native button click.
  let mousePress = false;
  $hand.onpointerdown = e => {
    mousePress = e.pointerType === 'mouse' && e.button === 0 && !e.ctrlKey;
    if (mousePress) pressCard(e);
  };
  $hand.onclick = e => {
    if (!mousePress || e.detail === 0) pressCard(e);
  };
  $drawOptions.onclick = e => {
    const card = e.target.closest('button');
    if (card && !card.disabled) selectDraw(Number(card.dataset.draw));
  };
  $deckBtn.onclick = () => selectDraw('deck');
  $playBtn.onclick = playTurn;
  $yanivBtn.onclick = () => submitAction({ declareYaniv: true });
  $slamdownBtn.onclick = () => submitAction({ declareSlamdown: true });
  $playAgainBtn.onclick = async () => {
    $playAgainBtn.disabled = true;
    const data = await post('/api/playAgain', {}, msg => { document.getElementById('rematch-error').textContent = msg; });
    if (data?.nextRoom) location.assign('/game/' + data.nextRoom);
    else $playAgainBtn.disabled = false;
  };
  $roundResultContinue.onclick = () => $roundResultModal.close();

  document.addEventListener('keydown', e => {
    if (document.querySelector('dialog[open]') || state?.status !== 'playing' || !getSelfHand()) return;
    if (e.metaKey || e.ctrlKey || e.altKey || e.isComposing) return;
    const key = e.key.toLowerCase();
    // Enter is the table shortcut even when a previous click left a button focused.
    if (key === 'enter') {
      e.preventDefault();
      if (!e.repeat) playTurn();
      return;
    }
    if (e.repeat) return;
    const g = state.game;
    const card = sortHand(getSelfHand())[Number(key) - 1];
    if (card) toggleCard(card.id);
    else if (key === 's' && g.canSlamdown) $slamdownBtn.click();
    else if (key === 'y' && g.isMyTurn && getSelfPlayer().canYaniv) $yanivBtn.click();
    else if (key === 'd' && g.isMyTurn) {
      const next = selectedDraw === 'deck' ? 0 : selectedDraw + 1;
      selectDraw(next < g.drawOptions.length ? next : 'deck');
    } else return;
    e.preventDefault();
  });
}
