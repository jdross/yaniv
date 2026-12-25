const { AIPlayerV3 } = require('./aiplayer_v3');
const { AIPlayerV4 } = require('./aiplayer_v4');
const { AIPlayerV5 } = require('./aiplayer_v5');

const AI_DIFFICULTY = Object.freeze({
  EASY: 'easy',
  HARD: 'hard',
  EXPERT: 'expert',
});

function normalizeAiDifficulty(rawAiDifficulty) {
  return Object.values(AI_DIFFICULTY).includes(rawAiDifficulty) ? rawAiDifficulty : AI_DIFFICULTY.HARD;
}

function createAIPlayer(name, options = null) {
  const resolvedOptions = options && typeof options === 'object' ? options : {};
  const aiDifficulty = normalizeAiDifficulty(
    typeof options === 'string' ? options : resolvedOptions.aiDifficulty,
  );

  const Policy = {
    easy: AIPlayerV3,
    hard: AIPlayerV4,
    expert: AIPlayerV5,
  }[aiDifficulty];
  const player = new Policy(name, resolvedOptions.rolloutSamples, resolvedOptions.learnedOptions);

  player.aiDifficulty = aiDifficulty;
  if (aiDifficulty === AI_DIFFICULTY.EASY) player.policy_id = 'v3';
  return player;
}

module.exports = {
  AIPlayer: AIPlayerV4,
  AI_DIFFICULTY,
  normalizeAiDifficulty,
  createAIPlayer,
};
