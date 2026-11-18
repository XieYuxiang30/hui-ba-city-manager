import type {
  AllocationInput,
  AllocationResult,
  ForeignUsageImpact,
  GarbageTimeInfo,
  LeagueConfig,
  MatchPaceConfig,
  OffensiveTactic,
  Player,
  PlayerProgressConfig,
  TacticsConfig,
} from './types';
import { getAvailablePlayers } from './roster';

type AllocatorConfig = LeagueConfig['simulation']['allocator'];

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function baseUsageWeight(
  player: Player,
  offense: OffensiveTactic,
  tacticsConfig: TacticsConfig,
  allocator: AllocatorConfig,
  divisor: number,
): number {
  const roleWeight = player.usageWeight;
  const tacticWeight = tacticsConfig.usageTendency[offense][player.roleType];
  const staminaFactor = allocator.staminaBase + (player.attributes.sta / divisor) * allocator.staminaScale;
  const moraleFactor = allocator.moraleBase + (player.morale / divisor) * allocator.moraleScale;
  return roleWeight * tacticWeight * staminaFactor * moraleFactor;
}

export function calculateForeignUsageImpact(
  team: Pick<AllocationInput['team'], 'roster'>,
  offense: OffensiveTactic,
  tacticsConfig: TacticsConfig,
  league: LeagueConfig,
): ForeignUsageImpact {
  const allocator = league.simulation.allocator;
  const divisor = league.simulation.efficiencyDivisor;
  const weights = team.roster.map((player) => baseUsageWeight(player, offense, tacticsConfig, allocator, divisor));
  const total = weights.reduce((sum, weight) => sum + weight, 0);
  const foreignTotal = team.roster.reduce(
    (sum, player, index) => sum + (player.eligibility === 'foreign' ? weights[index] : 0),
    0,
  );
  const foreignShare = total > 0 ? foreignTotal / total : 0;
  const excess = Math.max(0, foreignShare - allocator.foreignShareThreshold);
  const localMultiplier = clamp(
    1 - excess * allocator.foreignOverusePenalty,
    allocator.localMultiplierFloor,
    1,
  );
  return { foreignShare, localMultiplier };
}

function distribute(total: number, weights: number[]): number[] {
  const safeTotal = Math.max(0, Math.round(total));
  if (weights.length === 0) {
    return [];
  }
  const weightSum = weights.reduce((sum, weight) => sum + Math.max(0, weight), 0);
  const effectiveWeights = weightSum > 0
    ? weights.map((weight) => Math.max(0, weight))
    : weights.map(() => 1);
  const denominator = effectiveWeights.reduce((sum, weight) => sum + weight, 0);

  const exact = effectiveWeights.map((weight) => (safeTotal * weight) / denominator);
  const result = exact.map((value) => Math.floor(value));
  let remainder = safeTotal - result.reduce((sum, value) => sum + value, 0);

  const order = exact
    .map((value, index) => ({ index, fraction: value - Math.floor(value) }))
    .sort((a, b) => b.fraction - a.fraction || a.index - b.index);

  for (let cursor = 0; remainder > 0 && order.length > 0; cursor += 1, remainder -= 1) {
    result[order[cursor % order.length].index] += 1;
  }

  return result;
}

function allocateMinutes(
  roster: Player[],
  usageWeights: number[],
  league: LeagueConfig,
  progress: PlayerProgressConfig | undefined,
  garbageTime: GarbageTimeInfo | undefined,
  matchPaceConfig: MatchPaceConfig | undefined,
): number[] {
  if (!progress) {
    return roster.map(() => 0);
  }
  const starterCount = Math.min(league.roster.startersCount, roster.length);
  const starterIndexes = usageWeights
    .map((weight, index) => ({ weight, index }))
    .sort((a, b) => b.weight - a.weight)
    .slice(0, starterCount)
    .map((entry) => entry.index);
  const minuteWeights = usageWeights.map((weight, index) =>
    weight + (starterIndexes.includes(index) ? progress.minutes.starterBonus : 0),
  );
  const minutes = distribute(progress.minutes.teamMinutes, minuteWeights).map((value) =>
    Math.min(value, progress.minutes.maxMinutes),
  );
  if (!garbageTime?.triggered || !matchPaceConfig) {
    return minutes;
  }
  const affected = new Set(garbageTime.affectedPlayerIds);
  const bench = new Set(garbageTime.benchPlayerIds);
  const { starterMinutesReduction, benchMinutesBonus } = matchPaceConfig.garbageTime;
  return minutes.map((value, index) => {
    if (affected.has(roster[index].playerId)) {
      return Math.max(0, Math.round(value * (1 - starterMinutesReduction)));
    }
    if (bench.has(roster[index].playerId)) {
      return Math.min(progress.minutes.maxMinutes, Math.round(value * (1 + benchMinutesBonus)));
    }
    return value;
  });
}

export function allocatePlayerStats(input: AllocationInput): AllocationResult {
  const { team, teamScore, offense, tacticsConfig, league, garbageTime, clutchModifiers, matchPaceConfig } = input;
  const allocator = league.simulation.allocator;
  const divisor = league.simulation.efficiencyDivisor;
  const roster = getAvailablePlayers(team);
  const impact = input.impact ?? calculateForeignUsageImpact({ roster }, offense, tacticsConfig, league);
  const foulCounts = input.fouls ?? {};

  const usageWeights = roster.map((player) => {
    const weight = baseUsageWeight(player, offense, tacticsConfig, allocator, divisor);
    const localWeight = player.eligibility === 'foreign' ? weight : weight * impact.localMultiplier;
    return localWeight * (1 + (clutchModifiers?.[player.playerId] ?? 0));
  });
  const usageTotal = usageWeights.reduce((sum, weight) => sum + weight, 0);
  const usageShares = usageWeights.map((weight) => (usageTotal > 0 ? weight / usageTotal : 0));
  const minutes = allocateMinutes(roster, usageWeights, league, input.playerProgress, garbageTime, matchPaceConfig);

  const points = distribute(teamScore, usageWeights);
  const rebounds = distribute(
    league.simulation.rebounding.teamRebounds,
    usageWeights.map((weight, index) =>
      weight * (roster[index].attributes.reb / divisor) * allocator.reboundAttributeWeight,
    ),
  );
  const assists = distribute(
    league.simulation.rebounding.teamAssists,
    usageWeights.map((weight, index) =>
      weight * (roster[index].attributes.plm / divisor) * allocator.assistAttributeWeight,
    ),
  );
  const totalFouls = Object.values(foulCounts).reduce((sum, value) => sum + value, 0);
  const freeThrows = distribute(
    totalFouls * (matchPaceConfig?.fouls.freeThrowsPerFoul ?? 0),
    usageWeights,
  );

  const stats = roster.map((player, index) => {
    const fouls = foulCounts[player.playerId] ?? 0;
    const foulPenalty = matchPaceConfig && fouls >= matchPaceConfig.fouls.threshold
      ? (fouls - matchPaceConfig.fouls.threshold + 1) * matchPaceConfig.fouls.minutesPenaltyPerFoul
      : 0;
    return {
      playerId: player.playerId,
      roleType: player.roleType,
      points: points[index],
      rebounds: rebounds[index],
      assists: assists[index],
      minutes: Math.max(0, minutes[index] - foulPenalty),
      usageShare: usageShares[index],
      fouls,
      freeThrows: freeThrows[index],
    };
  });

  return { stats, impact };
}
