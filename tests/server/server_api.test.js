const { beforeEach, test } = require('node:test');
const assert = require('node:assert/strict');

const {
  app,
  rooms,
  sseClients,
  registerSseClient,
  unregisterSseClient,
  applyYanivOutcome,
  roomState,
  pushState,
} = require('../../server/src/server');
const { Card } = require('../../server/src/card');
const { YanivGame } = require('../../server/src/yaniv');

beforeEach(() => {
  rooms.clear();
  sseClients.clear();
});

function routeHandler(method, path) {
  const routeLayer = app._router.stack.find(
    (layer) => layer.route && layer.route.path === path && layer.route.methods[method],
  );
  if (!routeLayer) {
    throw new Error(`Route not found for ${method.toUpperCase()} ${path}`);
  }
  return routeLayer.route.stack[0].handle;
}

function mockResponse() {
  return {
    statusCode: 200,
    headers: {},
    jsonBody: null,
    status(code) {
      this.statusCode = code;
      return this;
    },
    json(body) {
      this.jsonBody = body;
      return this;
    },
    set(headers) {
      this.headers = { ...this.headers, ...headers };
      return this;
    },
    sendFile(filePath) {
      this.filePath = filePath;
      return this;
    },
  };
}

async function callRoute(method, path, { body = {}, params = {}, query = {} } = {}) {
  const handler = routeHandler(method, path);
  const req = {
    body,
    params,
    query,
    on: () => {},
  };
  const res = mockResponse();
  await handler(req, res);
  return { status: res.statusCode, body: res.jsonBody };
}

async function createStartedGame() {
  const create = await callRoute('post', '/api/create', {
    body: {
    name: 'P1',
    pid: 'pid-1',
    aiCount: 0,
    },
  });
  assert.equal(create.status, 200);
  const code = create.body.code;

  const join = await callRoute('post', '/api/join', {
    body: {
    name: 'P2',
    pid: 'pid-2',
    code,
    },
  });
  assert.equal(join.status, 200);

  const start = await callRoute('post', '/api/start', {
    body: { code, pid: 'pid-1' },
  });
  assert.equal(start.status, 200);

  return code;
}

async function currentTurnIdentity(code) {
  const roomView = await callRoute('get', '/api/room/:code', {
    params: { code },
    query: { pid: 'pid-1' },
  });
  assert.equal(roomView.status, 200);

  const current = roomView.body.game.players.find((player) => player.isCurrent);
  assert.ok(current, 'Expected a current player in room state');
  assert.ok(current.pid, 'Expected current player PID in room state');
  return current.pid;
}

test('action with non-integer draw returns 400', async () => {
  const code = await createStartedGame();
  const currentPid = await currentTurnIdentity(code);

  const state = await callRoute('get', '/api/room/:code', {
    params: { code },
    query: { pid: currentPid },
  });
  assert.equal(state.status, 200);
  const me = state.body.game.players.find((player) => player.isSelf);
  const firstCard = me.hand[0].id;

  const action = await callRoute('post', '/api/action', {
    body: {
      code,
      pid: currentPid,
      discard: [firstCard],
      draw: 'not-a-number',
    },
  });

  assert.equal(action.status, 400);
  assert.ok(action.body.error);
});

test('valid action sets last turn', async () => {
  const code = await createStartedGame();
  const currentPid = await currentTurnIdentity(code);

  const state = await callRoute('get', '/api/room/:code', {
    params: { code },
    query: { pid: currentPid },
  });
  const me = state.body.game.players.find((player) => player.isSelf);
  const firstCard = me.hand[0].id;

  const action = await callRoute('post', '/api/action', {
    body: {
      code,
      pid: currentPid,
      discard: [firstCard],
      draw: 'deck',
    },
  });

  assert.equal(action.status, 200);
  assert.deepEqual(action.body, { ok: true });

  const room = rooms.get(code);
  assert.ok(room.lastTurn);
  assert.ok(['P1', 'P2'].includes(room.lastTurn.player));
  assert.ok(Object.prototype.hasOwnProperty.call(room.lastTurn, 'discarded'));
});

test('waiting room options persist across join and start', async () => {
  const create = await callRoute('post', '/api/create', {
    body: {
      name: 'P1',
      pid: 'pid-1',
      aiCount: 0,
      aiDifficulty: 'easy',
    },
  });
  const code = create.body.code;

  const options = await callRoute('post', '/api/options', {
    body: {
      code,
      pid: 'pid-1',
      slamdownsAllowed: true,
    },
  });
  assert.equal(options.status, 200);
  assert.equal(options.body.options.slamdownsAllowed, true);
  assert.equal(options.body.options.aiDifficulty, 'easy');

  const join = await callRoute('post', '/api/join', {
    body: {
      name: 'P2',
      pid: 'pid-2',
      code,
    },
  });
  assert.equal(join.status, 200);

  const state = await callRoute('get', '/api/room/:code', {
    params: { code },
    query: { pid: 'pid-2' },
  });
  assert.equal(state.body.options.slamdownsAllowed, true);
  assert.equal(state.body.options.aiDifficulty, 'easy');

  const start = await callRoute('post', '/api/start', {
    body: {
      code,
      pid: 'pid-1',
    },
  });
  assert.equal(start.status, 200);
  assert.equal(rooms.get(code).options.slamdownsAllowed, true);
  assert.equal(rooms.get(code).options.aiDifficulty, 'easy');
});

test('new rooms default slamdowns to enabled and AI difficulty to hard', async () => {
  const create = await callRoute('post', '/api/create', {
    body: {
      name: 'P1',
      pid: 'pid-1',
      aiCount: 0,
    },
  });
  assert.equal(create.status, 200);

  const state = await callRoute('get', '/api/room/:code', {
    params: { code: create.body.code },
    query: { pid: 'pid-1' },
  });
  assert.equal(state.status, 200);
  assert.equal(state.body.options.slamdownsAllowed, true);
  assert.equal(state.body.options.aiDifficulty, 'hard');
  assert.equal(rooms.get(create.body.code).options.slamdownsAllowed, true);
  assert.equal(rooms.get(create.body.code).options.aiDifficulty, 'hard');
});

test('only creator can change waiting options', async () => {
  const create = await callRoute('post', '/api/create', {
    body: {
      name: 'P1',
      pid: 'pid-1',
      aiCount: 0,
    },
  });
  const code = create.body.code;

  const join = await callRoute('post', '/api/join', {
    body: {
      name: 'P2',
      pid: 'pid-2',
      code,
    },
  });
  assert.equal(join.status, 200);

  const options = await callRoute('post', '/api/options', {
    body: {
      code,
      pid: 'pid-2',
      slamdownsAllowed: true,
    },
  });
  assert.equal(options.status, 400);
  assert.ok(options.body.error);
});

test('join in active room can claim an existing human player', async () => {
  const code = await createStartedGame();

  const claim = await callRoute('post', '/api/join', {
    body: {
      code,
      pid: 'observer-pid',
      name: 'Observer',
      playAsPid: 'pid-2',
    },
  });
  assert.equal(claim.status, 200);
  assert.equal(claim.body.pid, 'pid-2');

  const room = rooms.get(code);
  assert.equal(room.members.filter((member) => !member.isAi).length, 2);
  assert.equal(room.members.some((member) => member.pid === 'observer-pid'), false);
});

test('join in active room rejects invalid claim selection', async () => {
  const code = await createStartedGame();

  const missingSelection = await callRoute('post', '/api/join', {
    body: {
      code,
      pid: 'observer-pid',
      name: 'Observer',
    },
  });
  assert.equal(missingSelection.status, 400);
  assert.equal(missingSelection.body.error, 'Select a player to continue');

  const invalidSelection = await callRoute('post', '/api/join', {
    body: {
      code,
      pid: 'observer-pid',
      name: 'Observer',
      playAsPid: 'missing-player-pid',
    },
  });
  assert.equal(invalidSelection.status, 400);
  assert.equal(invalidSelection.body.error, 'Invalid player selection');
});

test('sse unregister old stream keeps new reconnect', () => {
  const code = 'abcde';
  const pid = 'pid-1';
  const oldClient = { id: 'old' };
  const newClient = { id: 'new' };

  registerSseClient(code, pid, oldClient);
  registerSseClient(code, pid, newClient);
  unregisterSseClient(code, pid, oldClient);

  assert.equal(sseClients.has(code), true);
  assert.equal(sseClients.get(code).get(pid), newClient);
});

test('sse unregister current stream removes client', () => {
  const code = 'vwxyz';
  const pid = 'pid-2';
  const client = { id: 'only' };

  registerSseClient(code, pid, client);
  unregisterSseClient(code, pid, client);

  assert.equal(sseClients.has(code), false);
});

test('yaniv round payload includes final hands before redeal', async () => {
  const code = await createStartedGame();
  const room = rooms.get(code);
  const game = room.game;
  const declarer = game.getCurrentPlayer();
  const opponent = game.players.find((player) => player !== declarer);

  declarer.hand = [new Card('A', 'Clubs')];
  opponent.hand = [new Card('K', 'Spades'), new Card('Q', 'Spades')];

  applyYanivOutcome(room, game, declarer);
  const lastRound = room.lastRound;

  const changes = Object.fromEntries(lastRound.scoreChanges.map((change) => [change.name, change]));
  const declarerChange = changes[declarer.name];
  const opponentChange = changes[opponent.name];

  assert.deepEqual(declarerChange.finalHand.map((card) => card.rank), ['A']);
  assert.deepEqual(opponentChange.finalHand.map((card) => card.rank), ['K', 'Q']);
});

test('easy AI rooms instantiate v3 AI players and preserve difficulty on rematch', async () => {
  const create = await callRoute('post', '/api/create', {
    body: {
      name: 'P1',
      pid: 'pid-1',
      aiCount: 1,
      aiDifficulty: 'easy',
    },
  });
  assert.equal(create.status, 200);

  const code = create.body.code;
  const start = await callRoute('post', '/api/start', {
    body: { code, pid: 'pid-1' },
  });
  assert.equal(start.status, 200);

  const room = rooms.get(code);
  const aiPlayer = room.game.players.find((player) => player.is_ai);
  assert.ok(aiPlayer);
  assert.equal(aiPlayer.policy_id, 'v3');
  assert.equal(aiPlayer.aiDifficulty, 'easy');

  room.status = 'finished';

  const rematch = await callRoute('post', '/api/playAgain', {
    body: { code, pid: 'pid-1' },
  });
  assert.equal(rematch.status, 200);

  const nextRoom = rooms.get(rematch.body.nextRoom);
  const rematchAi = nextRoom.game.players.find((player) => player.is_ai);
  assert.ok(rematchAi);
  assert.equal(nextRoom.options.aiDifficulty, 'easy');
  assert.equal(rematchAi.policy_id, 'v3');
  assert.equal(rematchAi.aiDifficulty, 'easy');
});

async function setupRace(aiDifficulty, botDraws, slamdownsAllowed = true) {
  const pid = 'sam';
  const create = await callRoute('post', '/api/create', {
    body: { name: 'Sam', pid, aiCount: 1, aiDifficulty },
  });
  const code = create.body.code;
  await callRoute('post', '/api/start', { body: { code, pid, slamdownsAllowed } });
  const room = rooms.get(code);
  const game = room.game;
  const [human, bot] = game.players;
  const drawer = botDraws ? bot : human;
  const next = botDraws ? human : bot;
  game.currentPlayerIndex = game.players.indexOf(drawer);
  drawer.hand = [new Card('6', 'Hearts'), new Card('J', 'Diamonds')];
  next.hand = [new Card('K', 'Clubs'), new Card('9', 'Hearts')];
  game.deck = [new Card('3', 'Spades'), new Card('6', 'Spades')];
  game.lastDiscard = [new Card('A', 'Clubs')];
  game.discardPile = [...game.lastDiscard];
  game.playTurn(drawer, { discard: [drawer.hand[0]], draw: 'deck' });
  await pushState(code);
  return { room, drawer, next, pid, code };
}

test('Expert bots have unique faces and names that stay consistent through a rematch', async () => {
  const pid = 'owner';
  const created = await callRoute('post', '/api/create', {
    body: { name: 'NYX', pid, aiCount: 3, aiDifficulty: 'expert' },
  });
  const code = created.body.code;
  const room = rooms.get(code);
  const lobby = roomState(room, pid).members;
  assert.equal(new Set(lobby.map(m => m.name.toLowerCase())).size, 4);
  const bots = lobby.filter(m => m.isAi);
  assert.equal(new Set(bots.map(m => m.portrait)).size, 3);
  for (const bot of bots) {
    assert.doesNotMatch(bot.name, /^AI /);
    assert.ok(Number.isInteger(bot.portrait) && bot.portrait >= 0 && bot.portrait < 9);
  }
  await callRoute('post', '/api/start', { body: { code, pid } });
  assert.deepEqual(roomState(room, pid).members, lobby);
  assert.ok(room.game.players.slice(1).every(p => p.policy_id === 'v5'));
  room.status = 'finished';
  const rematch = await callRoute('post', '/api/playAgain', { body: { code, pid } });
  const next = roomState(rooms.get(rematch.body.nextRoom), pid);
  assert.deepEqual(next.members, lobby);
  assert.equal(next.options.aiDifficulty, 'expert');
});

test('bots see the opening discard and restored public piles and hand sizes', async () => {
  const pid = 'owner';
  const created = await callRoute('post', '/api/create', { body: { name: 'Sam', pid, aiCount: 1 } });
  const code = created.body.code;
  await callRoute('post', '/api/start', { body: { code, pid } });
  const game = rooms.get(code).game;
  const [human, bot] = game.players;
  assert.deepEqual(bot.draw_options, game.lastDiscard);
  assert.deepEqual(bot.public_discard_pile, game.discardPile);
  human.hand = [new Card(0), new Card(1), new Card(14)];
  bot.hand = [new Card(24), new Card(27)];
  game.deck = [new Card(17)];
  game.discardPile = [new Card(19)];
  game.lastDiscard = [...game.discardPile];
  game.currentPlayerIndex = 0;
  game.playTurn(human, { discard: human.hand.slice(0, 2), draw: 'deck' });
  const restored = YanivGame.fromDict(game.toDict());
  const observer = restored.players[1];
  assert.deepEqual(observer.draw_options, game.lastDiscard);
  assert.deepEqual(observer.public_discard_pile, game.discardPile);
  assert.equal(observer.other_players.Sam.hand_count, 2);
  assert.deepEqual(observer.other_players.Sam.known_cards, []);
});

test('ordinary AI turns leave time to read the previous move', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const { room, drawer, next } = await setupRace('expert', false, false);
  t.mock.timers.tick(1849);
  assert.equal(room.game.getCurrentPlayer(), next);
  t.mock.timers.tick(302);
  assert.equal(room.game.getCurrentPlayer(), drawer);
  assert.equal(room.lastTurn.player, next.name);
});

for (const [level, min, max] of [['easy', 1600, 2100], ['hard', 950, 1300], ['expert', 850, 1050]]) {
  test(`${level} AI leaves a human slam window and can block a late slam`, async t => {
    t.mock.timers.enable({ apis: ['setTimeout'] });
    const { room, drawer, next, pid, code } = await setupRace(level, false);
    const view = roomState(room, pid).game;
    assert.equal(view.canSlamdown, true);
    assert.equal(view.slamdownCard.rank, '6');
    assert.ok(view.slamdownMs > min - 50 && view.slamdownMs <= max);
    t.mock.timers.tick(500);
    const slam = await callRoute('post', '/api/action', { body: { code, pid, declareSlamdown: true } });
    assert.equal(slam.status, 200);
    assert.equal(drawer.hand.length, 1);
    assert.equal(next.draw_options.length, 2);
    assert.equal(room.game.getCurrentPlayer(), next);
    t.mock.timers.tick(2400);
    assert.equal(room.game.getCurrentPlayer(), drawer);

    const late = await setupRace(level, false);
    t.mock.timers.tick(2400);
    const miss = await callRoute('post', '/api/action', { body: { code: late.code, pid, declareSlamdown: true } });
    assert.equal(miss.status, 400);
    assert.equal(late.drawer.hand.length, 2);
  });

  test(`${level} AI slam can be blocked or land without taking the human turn`, async t => {
    t.mock.timers.enable({ apis: ['setTimeout'] });
    const { room, drawer, next, pid, code } = await setupRace(level, true);
    const view = roomState(room, pid).game;
    assert.equal(view.isMyTurn, true);
    assert.equal(view.slamdownCard, null);
    assert.ok(view.slamdownMs > min + 150 && view.slamdownMs <= max + 200);
    t.mock.timers.tick(650);
    const play = await callRoute('post', '/api/action', {
      body: { code, pid, discard: [next.hand[0].id], draw: 0, drawCardId: view.drawOptions[0].id },
    });
    assert.equal(play.status, 200);
    assert.equal(room.game.slamdownPlayer, null);
    assert.equal(drawer.hand.length, 2);
    t.mock.timers.tick(2500);
    assert.equal(room.game.getCurrentPlayer(), next);

    const late = await setupRace(level, true);
    t.mock.timers.tick(2400);
    assert.equal(late.room.lastTurn.isSlamdown, true);
    assert.equal(late.drawer.hand.length, 1);
    assert.equal(late.room.game.getCurrentPlayer(), late.next);
    assert.equal(roomState(late.room, pid).game.slamdownMs, 0);
  });
}

test('disabled slamdowns start no race and a stale pile pick leaves the hand intact', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const { room, pid, code, next, drawer } = await setupRace('hard', true, false);
  t.mock.timers.tick(3000);
  assert.equal(roomState(room, pid).game.slamdownMs, 0);
  assert.equal(drawer.hand.length, 2);
  const stale = await callRoute('post', '/api/action', {
    body: { code, pid, discard: [next.hand[0].id], draw: 0, drawCardId: 1 },
  });
  assert.equal(stale.status, 400);
  assert.equal(next.hand.length, 2);
  assert.equal(room.game.getCurrentPlayer(), next);
});

test('room links have a public preview and a QR image without exposing player details', async t => {
  const { once } = require('node:events');
  const server = app.listen(0, '127.0.0.1');
  t.after(() => server.close());
  await once(server, 'listening');
  const base = 'http://127.0.0.1:' + server.address().port;
  const created = await callRoute('post', '/api/create', {
    body: { name: 'PrivateName', pid: 'secret-id', aiCount: 1 },
  });
  const code = created.body.code;
  const html = await (await fetch(base + '/game/' + code + '?pid=secret-id')).text();
  assert.ok(html.includes('Join me for Yaniv · ' + code.toUpperCase()));
  assert.ok(html.includes('/game/' + code + '"'));
  assert.match(html, /property="og:image" content="https?:\/\/[^"]+\/art\/invite.jpg"/);
  assert.doesNotMatch(html, /secret-id|PrivateName/);
  const qr = await fetch(base + '/invite/' + code + '.png');
  assert.equal(qr.headers.get('content-type'), 'image/png');
  const image = Buffer.from(await qr.arrayBuffer());
  assert.equal(image.toString('ascii', 1, 4), 'PNG');
  assert.equal((await fetch(base + '/invite/bad.png')).status, 404);
});
