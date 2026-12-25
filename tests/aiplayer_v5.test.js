const test = require('node:test');
const assert = require('node:assert/strict');

const { AI_DIFFICULTY, createAIPlayer } = require('../server/src/aiplayer');
const { AIPlayerV5 } = require('../server/src/aiplayer_v5');
const { Card } = require('../server/src/card');
const { YanivGame } = require('../server/src/yaniv');

function setup(hand, score = 0) {
  const expert = createAIPlayer('Expert', AI_DIFFICULTY.EXPERT);
  expert.score = score;
  expert.hand = hand;
  expert.observe_round([{ name: expert.name, score }, { name: 'Opponent', score: 0 }]);
  return expert;
}

function observePickup(expert, discard, pickup) {
  expert.observe_turn({
    player: {
      name: 'Opponent',
      get hand() { throw new Error('Opponent hand is private'); },
    },
    action: { draw: 0 },
    hand_count: 1,
    discarded_cards: [discard],
    drawn_card: pickup,
  }, [discard], [discard]);
}

test('Expert persists across a saved game and other levels keep their policies', () => {
  const players = ['easy', 'hard', 'expert'].map(level => createAIPlayer(level, { aiDifficulty: level }));
  const game = new YanivGame(players);
  game.startGame();
  const restored = YanivGame.fromDict(game.toDict());

  assert.deepEqual(restored.players.map(player => player.policy_id), ['v3', 'v4', 'v5']);
  assert.ok(restored.players[2] instanceof AIPlayerV5);
  assert.equal(restored.players[2].aiDifficulty, 'expert');
  assert.equal(createAIPlayer('Default').policy_id, 'v4');
});

test('Expert keeps the higher card when the resulting hand earns a reset', () => {
  const three = new Card('3', 'Clubs');
  const queen = new Card('Q', 'Clubs');
  for (const score of [0, 36, 86]) {
    const bot = setup([three, queen], score);
    observePickup(bot, new Card('4', 'Diamonds'), new Card('A', 'Hearts'));

    // At 36 or 86 the queen plus four reaches 50 or 100 if the opponent calls.
    const expected = { discard: [score === 0 ? queen : three], draw: 0 };
    assert.deepEqual(bot.decide_action(), expected);
    assert.deepEqual(bot.decide_action(), expected);
    assert.deepEqual(bot.hand, [three, queen]);
  }
});

test('Expert plays for a tie against a known four and avoids calling into it', () => {
  const queen = new Card('Q', 'Clubs');
  const four = new Card('4', 'Diamonds');
  const two = new Card('2', 'Hearts');
  const bot = setup([new Card('2', 'Clubs'), queen]);
  observePickup(bot, two, four);
  assert.deepEqual(bot.decide_action(), { discard: [queen], draw: 0 });

  const tied = setup([new Card('2', 'Clubs'), two]);
  observePickup(tied, queen, four);
  assert.equal(tied.should_declare_yaniv(), false);
});

test('Expert returns to the deck when the same cards keep circling the table', () => {
  const cards = [new Card('4', 'Hearts'), new Card('7', 'Clubs'), new Card('A', 'Spades')];
  const bot = setup([cards[1]]);
  bot.public_discard_pile = [cards[2]];
  for (let i = 0; i < 3; i += 1) {
    bot.hand = [cards[(i + 2) % 3]];
    observePickup(bot, cards[i], cards[(i + 1) % 3]);
  }
  assert.equal(bot.decide_action().draw, 'deck');
});
