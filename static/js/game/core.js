// Shared state, DOM refs, and utility helpers for the game client.
const code = location.pathname.split('/').pop().toLowerCase();
const pid = getYanivPid();
const { sortHand, suitSymbol, cardColor, validateDiscard } = window.YanivGameLogic;

let state = null;
let selectedCards = [];
let selectedDraw = 'deck';
let actionInFlight = false;
let newCardId = null;
let errorTimeout;

// ── DOM refs ──────────────────────────────────────────────────────────────────
const $joinScreen = document.getElementById('join-screen');
const $joinCode = document.getElementById('join-code');
const $joinPlayers = document.getElementById('join-players');
const $joinForm = document.getElementById('join-form');
const $joinBtn = document.getElementById('join-btn');
const $joinNameInput = document.getElementById('join-name-input');
const $joinClaimForm = document.getElementById('join-claim-form');
const $joinPlayerSelect = document.getElementById('join-player-select');
const $joinClaimBtn = document.getElementById('join-claim-btn');
const $joinFullMsg = document.getElementById('join-full-msg');
const $joinStartedMsg = document.getElementById('join-started-msg');
const $joinError = document.getElementById('join-error');
const $lobby = document.getElementById('lobby');
const $board = document.getElementById('board');
const $gameover = document.getElementById('gameover');
const $lobbyCode = document.getElementById('lobby-code');
const $shareBtn = document.getElementById('share-btn');
const $lobbyPlayers = document.getElementById('lobby-players');
const $startBtn = document.getElementById('start-btn');
const $slamdownsCheckbox = document.getElementById('slamdowns-checkbox');
const $scoreBar = document.getElementById('score-bar');
const $turnLog = document.getElementById('turn-log');
const $turnStatus = document.getElementById('turn-status');
const $instruction = document.getElementById('instruction');
const $timer = document.getElementById('timer');
const $connection = document.getElementById('connection');
const $latest = document.getElementById('latest-text');
const $drawOptions = document.getElementById('draw-options');
const $deckBtn = document.getElementById('deck-btn');
const $deckSizeLabel = document.getElementById('deck-size-label');
const $pileHint = document.getElementById('pile-hint');
const $hand = document.getElementById('hand');
const $handValue = document.getElementById('hand-value');
const $yanivBtn = document.getElementById('yaniv-btn');
const $slamdownBtn = document.getElementById('slamdown-btn');
const $playBtn = document.getElementById('play-btn');
const $gameError = document.getElementById('game-error');
const $winnerText = document.getElementById('winner-text');
const $finalScores = document.getElementById('final-scores');
const $playAgainBtn = document.getElementById('play-again-btn');
const $roundResultModal = document.getElementById('round-result-modal');
const $roundResultContent = document.getElementById('round-result-content');
const $roundResultContinue = document.getElementById('round-result-continue');

const SCREEN_ELEMENTS = [$joinScreen, $lobby, $board, $gameover];

function getSelfPlayer(st = state) {
  return st?.game?.players?.find(p => p.isSelf) ?? null;
}

function getSelfHand(st = state) {
  return getSelfPlayer(st)?.hand ?? null;
}

function handKey(st) {
  const hand = getSelfHand(st);
  return hand ? hand.map(c => c.id).sort((a, b) => a - b).join(',') : null;
}

function roundResultKey(round) {
  if (!round) return null;
  return [
    round.declarer,
    (round.scoreChanges || []).map(sc => `${sc.name}:${sc.newScore}`).sort().join(','),
  ].join('|');
}

function showScreen(activeScreen) {
  SCREEN_ELEMENTS.forEach(el => {
    if (el === activeScreen) show(el);
    else hide(el);
  });
}

// Field order can differ between SSE snapshots and restored JSONB.
function turnKey(turn) {
  if (!turn) return null;
  return [turn.player, turn.discarded.map(c => c.id).join(','), turn.drawnFrom, turn.drawnCard?.id].join('|');
}

function handTotal(hand) {
  return hand.reduce((sum, c) => sum + c.value, 0);
}

function esc(s) {
  return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

function show(el) { el.classList.remove('hidden'); }
function hide(el) { el.classList.add('hidden'); }
function showError(msg) {
  clearTimeout(errorTimeout);
  $gameError.textContent = msg;
  errorTimeout = setTimeout(clearError, 3200);
}
function clearError() { $gameError.textContent = ''; }
