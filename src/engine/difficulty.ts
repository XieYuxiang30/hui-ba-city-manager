import type {
  DifficultyConfig, DifficultyId, DifficultyLevel, LeagueConfig, PlayerConfig, TeamConfig,
} from './types';

export function normalizeDifficulty(value: string | undefined, config: DifficultyConfig): DifficultyId {
  if (value === 'easy' || value === 'normal' || value === 'hard') {
    return value;
  }
  return config.default;
}

export function getDifficultyPreset(config: DifficultyConfig, id: DifficultyId): DifficultyLevel {
  return config.levels[id] ?? config.levels[config.default];
}

export function resolveSalarySoftCap(league: LeagueConfig, config: DifficultyConfig, id: DifficultyId): number {
  return Math.round(league.salarySoftCap * getDifficultyPreset(config, id).salarySoftCapMultiplier);
}

export function resolveForeignPremium(playerConfig: PlayerConfig, config: DifficultyConfig, id: DifficultyId): number {
  const premium = playerConfig.foreignPremium * getDifficultyPreset(config, id).foreignPremiumMultiplier;
  return Number(premium.toFixed(3));
}

export function resolveInitialBudget(team: Pick<TeamConfig, 'initialBudget'>, config: DifficultyConfig, id: DifficultyId): number {
  return Math.round(team.initialBudget * getDifficultyPreset(config, id).initialBudgetMultiplier);
}

export function resolveDifficultyLeague(league: LeagueConfig, config: DifficultyConfig, id: DifficultyId): LeagueConfig {
  return { ...league, salarySoftCap: resolveSalarySoftCap(league, config, id) };
}

export function resolveDifficultyPlayerConfig(
  playerConfig: PlayerConfig,
  config: DifficultyConfig,
  id: DifficultyId,
): PlayerConfig {
  return { ...playerConfig, foreignPremium: resolveForeignPremium(playerConfig, config, id) };
}

export function resolveDifficultyTeamConfigs(
  teamConfigs: TeamConfig[],
  config: DifficultyConfig,
  id: DifficultyId,
): TeamConfig[] {
  return teamConfigs.map((team) => ({ ...team, initialBudget: resolveInitialBudget(team, config, id) }));
}

export function getEventWeightModifier(
  config: DifficultyConfig,
  id: DifficultyId,
  category: string,
): number {
  const preset = getDifficultyPreset(config, id);
  return config.negativeCategories.includes(category) ? preset.negativeEventWeight : 1;
}
