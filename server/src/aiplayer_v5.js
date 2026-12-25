const { AIPlayerV4 } = require('./aiplayer_v4');

// Heuristic values for totals 0 through 5. Lower hands are safer to call with.
const CALL_RATE = [1, 0.98, 0.95, 0.9, 0.8, 0.65];
const CALL_BONUS = [12, 11, 10, 9, 7, 6];
const LOW_CARD_COST = [5, 2, 0.8, 0.4];

function points(cards) {
  return cards.reduce((sum, card) => sum + card.value, 0);
}

// Approximate the probability of each callable total. Treat unknowns as
// independent, biasing retained cards toward low values as the round goes on.
// A fresh blind draw has not been through that selection yet.
function callableTotals(opponent, unseen) {
  let totals = new Float64Array(6);
  const known = points(opponent.known_cards);
  if (known > 5) return totals;
  totals[known] = 1;

  const unknown = opponent.hand_count - opponent.known_cards.length;
  for (let i = 0; i < unknown; i += 1) {
    const fresh = i === 0 && opponent.blindDrawCount === opponent.hand_count;
    const tilt = fresh ? 0 : Math.min(0.36, opponent.turns_taken * 0.075);
    const next = new Float64Array(6);
    let totalWeight = 0;
    for (const { value } of unseen) {
      const weight = Math.exp(-tilt * value);
      totalWeight += weight;
      for (let sum = value; sum <= 5; sum += 1) {
        next[sum] += totals[sum - value] * weight;
      }
    }
    totals = next.map(weight => weight / totalWeight);
  }
  return totals;
}

// A call ends the round immediately. Only players reached in turn order
// can call, and a tie gives the caller an Assaf (which can itself reset).
function roundRisk(opponents, unseen, score) {
  const cost = new Float64Array(51); // A five-card hand can total 0 through 50.
  let playOn = 1;
  for (const opponent of opponents) {
    const totals = callableTotals(opponent, unseen);
    const assaf = [20, 70].includes(opponent.current_score) ? -20 : 30;
    let callChance = 0;
    for (let caller = 0; caller <= 5; caller += 1) {
      const chance = totals[caller] * CALL_RATE[caller];
      if (!chance) continue;
      callChance += chance;
      for (let total = 0; total < cost.length; total += 1) {
        const projected = score + total;
        const reset = projected === 50 || projected === 100;
        const loss = total + (projected > 100 ? 25 : 0) - (reset ? 50 : 0);
        cost[total] += playOn * chance * (total <= caller ? -0.6 * assaf : loss);
      }
    }
    playOn *= 1 - callChance;
  }
  return { cost, playOn };
}

// Keep V4's call search. For moves, average over all possible draws and
// evaluate our best next discard separately for each resulting hand.
class AIPlayerV5 extends AIPlayerV4 {
  constructor(name, rolloutSamples, options) {
    super(name, rolloutSamples, options);
    this.policy_id = 'v5';
    this.exchanges = 0;
  }

  observe_round(players) {
    super.observe_round(players);
    this.exchanges = 0;
    this.reshuffleSize = null;
  }

  observe_turn(turn, discardPile, drawOptions) {
    this.exchanges = this.public_discard_pile.length === discardPile.length ? this.exchanges + 1 : 0;
    super.observe_turn(turn, discardPile, drawOptions);
    this.reshuffleSize = discardPile.length - turn.discarded_cards.length;
    // A subsequent slamdown changes the public count and removes that draw.
    const opponent = this.other_players[turn.player.name];
    if (opponent) opponent.blindDrawCount = turn.drawn_card ? null : turn.hand_count;
  }

  decide_action() {
    const unseen = this._get_unseen_cards();
    const opponents = this._opponent_order().map(name => this.other_players[name]);
    const { cost, playOn } = roundRisk(opponents, unseen, this.score);
    const unknown = opponents.reduce((n, p) => n + p.hand_count - p.known_cards.length, 0);
    // When the stock runs out the whole last discard stays on the table,
    // including any interior cards of a run.
    const deck = unseen.length > unknown ? unseen : this.public_discard_pile.slice(
      0, this.reshuffleSize ?? -this.draw_options.length,
    );
    const draws = [{ draw: 'deck', cards: deck }];
    // Tied hands can trade aces or jokers indefinitely. Seek a hidden
    // card after repeated exchanges or a long round.
    const stalled = this.exchanges >= 3 || this._turn_counter >= 20 * Math.max(1, opponents.length);
    if (!stalled || !deck.length) {
      this.draw_options.forEach((card, draw) => draws.push({ draw, cards: [card] }));
    }

    let best;
    let bestCost = Infinity;
    for (const discard of this._get_discard_options_cached(this.hand)) {
      const kept = this.hand.filter(card => !discard.some(d => d.id === card.id));
      const held = points(kept);
      const exposed = this._sim_draw_options(discard);
      const feed = Math.max(...exposed.map(card => LOW_CARD_COST[card.value] || 0));
      for (const { draw, cards } of draws) {
        if (!cards.length) continue;
        let expected = 0;
        for (const card of cards) {
          const total = held + card.value;
          const residual = this._best_residual_points([...kept, card]);
          const nextBonus = residual <= 5 ? 0.75 * (7 - residual) : 0;
          const future = feed + 0.35 * total + 0.6 * residual - nextBonus - (CALL_BONUS[total] || 0);
          expected += cost[total] + playOn * future;
        }
        expected /= cards.length;
        if (expected < bestCost) {
          best = { discard, draw };
          bestCost = expected;
        }
      }
    }
    return best;
  }
}

module.exports = { AIPlayerV5 };
