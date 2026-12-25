// Keep preselection and keyboard focus across opponent turns and SSE reconnects.
function onState(s) {
  if (s.error) {
    location.replace('/');
    return;
  }
  if (s.nextRoom) {
    location.replace('/game/' + s.nextRoom);
    return;
  }
  const prev = state;
  state = s;
  actionInFlight = false;
  hide($connection);
  if (!s.members.some(m => m.pid === pid)) return showJoin(s);
  if (s.status === 'waiting') return showLobby(s);

  if (prev?.status === 'waiting') document.getElementById('invite').close();
  const newRound = s.lastRound && roundResultKey(s.lastRound) !== roundResultKey(prev?.lastRound);
  const newTurn = s.lastTurn && turnKey(s.lastTurn) !== turnKey(prev?.lastTurn);
  const dealing = prev?.status !== 'playing' || newRound;
  if (newTurn || dealing) document.querySelector('.flying-card')?.remove();
  const changed = dealing || handKey(prev) !== handKey(s);
  const oldHand = getSelfHand(prev) || [];
  const hand = getSelfHand(s) || [];
  if (changed) {
    selectedCards = dealing ? [] : selectedCards.filter(id => hand.some(c => c.id === id));
    newCardId = !dealing ? hand.find(c => !oldHand.some(old => old.id === c.id))?.id : null;
  }

  if (s.status === 'finished') {
    if (localStorage.getItem('yanivRoom') === code) localStorage.removeItem('yanivRoom');
    showGameOver(s);
  } else {
    localStorage.setItem('yanivRoom', code);
    if (!s.game.isMyTurn || changed) selectedDraw = 'deck';
    if (selectedDraw !== 'deck') {
      const previousPick = prev.game.drawOptions[selectedDraw]?.id;
      const index = s.game.drawOptions.findIndex(c => c.id === previousPick);
      selectedDraw = index < 0 ? 'deck' : index;
    }
    if (s.game.slamdownMs) $roundResultModal.close();
    if (newTurn || dealing) renderTurnLog(s.lastTurn, dealing);
    showBoard(s, changed);
    if (dealing && !newRound) animateDeal();
    if (newTurn && !dealing) animateTurn(s.lastTurn, prev);
  }
  if (newRound && prev?.status === 'playing') {
    document.querySelectorAll('dialog[open]').forEach(d => d.close());
    showRoundResult(s.lastRound);
  }
}

bindEventHandlers();
$roundResultModal.onclose = () => {
  if (state.status === 'playing') animateDeal();
  else if (state.members.some(m => m.pid === pid && m.name === state.winner)) celebrate($gameover);
};

function connect() {
  const events = new EventSource(`/api/events/${code}/${encodeURIComponent(pid)}`);
  events.onmessage = e => onState(JSON.parse(e.data));
  events.onerror = () => {
    $connection.textContent = 'Reconnecting…';
    show($connection);
  };
  return events;
}

let stream = connect();
window.addEventListener('pagehide', () => stream.close());
window.addEventListener('pageshow', e => { if (e.persisted) stream = connect(); });
