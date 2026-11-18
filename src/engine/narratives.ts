import type { RNG } from './rng';
import type { NarrativeConfig, NarrativeChainConfig, PersonalStoryConfig, Player, Team } from './types';

export function setNarrativeFlag(team: Team, flag: string): Team {
  return { ...team, eventFlags: { ...(team.eventFlags ?? {}), [flag]: true } };
}

export function hasNarrativeFlag(team: Team, flag: string): boolean {
  return Boolean(team.eventFlags?.[flag]);
}

export function isChainDue(chain: NarrativeChainConfig, setRound: number, currentRound: number): boolean {
  return hasFlagRoundReached(setRound + chain.delayRounds, currentRound);
}

function hasFlagRoundReached(dueRound: number, currentRound: number): boolean {
  return currentRound >= dueRound;
}

export function selectCityNarrative(cityId: string, config: NarrativeConfig): string[] {
  return config.cityNarratives.find((entry) => entry.cityId === cityId)?.eventIds ?? [];
}

export function selectPersonalStory(
  player: Player,
  round: number,
  config: NarrativeConfig,
  rng: RNG,
): PersonalStoryConfig | null {
  const candidates = config.personalStories.filter((story) => {
    const [minMorale, maxMorale] = story.moraleRange;
    return round >= story.minRound && player.morale >= minMorale && player.morale <= maxMorale;
  });
  if (candidates.length === 0) {
    return null;
  }
  const total = candidates.reduce((sum, story) => sum + story.weight, 0);
  let roll = rng.next() * total;
  for (const story of candidates) {
    roll -= story.weight;
    if (roll <= 0) {
      return story;
    }
  }
  return candidates[candidates.length - 1];
}

export function applyPersonalStoryOption(
  player: Player,
  team: Team,
  story: PersonalStoryConfig,
  optionId: string,
): { player: Player; team: Team; message: string } {
  const option = story.options.find((item) => item.optionId === optionId);
  if (!option) {
    return { player, team, message: '无效选项' };
  }
  const clamp = (value: number) => Math.min(100, Math.max(0, value));
  const effects = option.effects;
  return {
    player: {
      ...player,
      morale: clamp(player.morale + (effects.playerMorale ?? 0)),
      fatigue: clamp(player.fatigue + (effects.fatigue ?? 0)),
      injuredGamesRemaining: Math.max(0, player.injuredGamesRemaining + (effects.injuredGames ?? 0)),
    },
    team: {
      ...team,
      budget: team.budget + (effects.budget ?? 0),
      fanMood: clamp(team.fanMood + (effects.fanMood ?? 0)),
      roster: team.roster.map((item) => item.playerId === player.playerId
        ? { ...item, morale: clamp(item.morale + (effects.playerMorale ?? 0)) }
        : { ...item, morale: clamp(item.morale + (effects.teamMorale ?? 0)) }),
    },
    message: `${story.title}：${option.label}`,
  };
}
