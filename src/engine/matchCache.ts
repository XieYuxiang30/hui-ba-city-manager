import type { EfficiencyContext } from './matchSimulator';
import type { TeamEfficiency } from './types';

export interface EfficiencyCache {
  get(context: EfficiencyContext): TeamEfficiency | undefined;
  set(context: EfficiencyContext, value: TeamEfficiency): void;
  clear(): void;
  readonly size: number;
}

export function buildEfficiencyCacheKey(context: EfficiencyContext): string {
  const { team, opponent, environment, tacticsConfig, playerConfig, league, temporaryModifier } = context;
  return JSON.stringify({
    team: {
      teamId: team.teamId,
      tactics: team.tactics,
      cityBond: team.cityBond,
      foreignQuota: team.foreignQuota,
      roster: team.roster.map((player) => [
        player.playerId, player.roleType, player.eligibility,
        player.attributes.off, player.attributes.def, player.attributes.reb,
        player.morale, player.fatigue, player.injury, player.usageWeight,
      ]),
    },
    opponentOffense: opponent.tactics.offense,
    environment: {
      isHome: environment.isHome,
      homeModifier: environment.homeModifier,
      awayModifier: environment.awayModifier,
      awayPenalty: environment.awayPenalty,
      homeCourtPower: environment.homeCourtPower,
      homeCrowdIntensity: environment.homeCrowdIntensity,
      devilActive: environment.devilActive,
      rivalryMod: environment.rivalryMod,
      climateMod: environment.climateMod,
    },
    impact: context.impact,
    temporaryModifier,
    progressThreshold: context.playerProgress?.fatigue.threshold ?? null,
    tactics: {
      offenseWeights: tacticsConfig.roleOffenseWeight[team.tactics.offense],
      defenseWeights: tacticsConfig.roleDefenseWeight[team.tactics.defense],
      counter: tacticsConfig.offenseVsDefense[opponent.tactics.offense]?.[team.tactics.defense],
    },
    positionFit: playerConfig.positionFit,
    divisor: league.simulation.efficiencyDivisor,
  });
}

export function createEfficiencyCache(): EfficiencyCache {
  const entries = new Map<string, TeamEfficiency>();
  return {
    get(context) {
      return entries.get(buildEfficiencyCacheKey(context));
    },
    set(context, value) {
      entries.set(buildEfficiencyCacheKey(context), value);
    },
    clear() {
      entries.clear();
    },
    get size() {
      return entries.size;
    },
  };
}
