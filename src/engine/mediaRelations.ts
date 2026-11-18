import type { MediaOptionConfig, MediaRelationsConfig, Team } from './types';

export interface MediaResult {
  team: Team;
  opponent: Team;
  option: MediaOptionConfig;
}

export function applyMediaChoice(
  team: Team,
  opponent: Team,
  optionId: string,
  config: MediaRelationsConfig,
): MediaResult | null {
  const option = config.options.find((item) => item.id === optionId);
  if (!option) {
    return null;
  }
  const max = 100;
  const clamp = (value: number) => Math.min(max, Math.max(0, value));
  const updateRoster = (roster: Team['roster'], delta: number) =>
    roster.map((player) => ({ ...player, morale: clamp(player.morale + delta) }));
  return {
    team: {
      ...team,
      fanMood: clamp(team.fanMood + option.effects.fanMood),
      roster: updateRoster(team.roster, option.effects.ownMorale),
    },
    opponent: {
      ...opponent,
      roster: updateRoster(opponent.roster, option.effects.opponentMorale),
    },
    option,
  };
}
