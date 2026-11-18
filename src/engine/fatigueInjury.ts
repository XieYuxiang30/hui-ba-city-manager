import { bodyFatigueModifier, bodyInjuryModifier } from './bodyMapping';
import type { RNG } from './rng';
import { getSubAttribute } from './subAttributes';
import type {
  FacilityEffects,
  HomeCourtConfig,
  Match,
  Player,
  PlayerAttributes,
  PlayerAttributesConfig,
  PlayerChangeRecord,
  PlayerGameStats,
  PlayerProgressConfig,
  Team,
} from './types';

export interface ProgressInput {
  team: Team;
  match: Match;
  stats: PlayerGameStats[];
  isHome: boolean;
  isBackToBack: boolean;
  devilActive: boolean;
  config: PlayerProgressConfig;
  rng: RNG;
  extraFatigue?: number;
  extraInjuryRisk?: number;
  devilFatigueCost?: number;
  climateFactor?: number;
  homeCourtConfig?: HomeCourtConfig;
  isRivalry?: boolean;
  rivalryPressureWeight?: number;
  bodyConfig?: PlayerAttributesConfig;
  facilityEffects?: FacilityEffects;
}

export interface ProgressResult {
  team: Team;
  changes: PlayerChangeRecord[];
  localShare: number;
  notes: string[];
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

export function computeLocalShare(stats: PlayerGameStats[], roster: Player[]): number {
  const total = stats.reduce((sum, stat) => sum + stat.usageShare, 0);
  if (total <= 0) {
    return 0;
  }
  const local = stats.reduce((sum, stat) => {
    const player = roster.find((item) => item.playerId === stat.playerId);
    return sum + (player?.eligibility === 'local' ? stat.usageShare : 0);
  }, 0);
  return local / total;
}

export function computeFatigueGain(
  player: Player,
  minutes: number,
  intensity: number,
  config: PlayerProgressConfig,
  bodyConfig?: PlayerAttributesConfig,
  facilityEffects?: FacilityEffects,
): number {
  const fatigue = config.fatigue;
  const bodyFactor = bodyConfig ? bodyFatigueModifier(player.rosterInfo, bodyConfig) : 1;
  return (minutes * intensity) / (player.attributes.sta * fatigue.staScale + fatigue.staBase) *
    bodyFactor * (facilityEffects?.fatigueMultiplier ?? 1);
}

export function computeRestRecovery(
  player: Player,
  baseRecovery: number,
  config: PlayerProgressConfig,
  facilityEffects?: FacilityEffects,
): number {
  const fatigue = config.fatigue;
  return baseRecovery * (fatigue.recoveryStaBase + (player.attributes.sta / fatigue.max) * fatigue.recoveryStaWeight) *
    (facilityEffects?.recoveryMultiplier ?? 1);
}

export interface InjuryRiskOptions {
  devilActive?: boolean;
  extra?: number;
  bodyConfig?: PlayerAttributesConfig;
  facilityEffects?: FacilityEffects;
}

export function computeInjuryRisk(
  player: Player,
  fatigue: number,
  config: PlayerProgressConfig,
  options: InjuryRiskOptions = {},
): number {
  const injury = config.injury;
  const fatigueConfig = config.fatigue;
  const over = Math.max(0, fatigue - fatigueConfig.threshold);
  const fatigueCoeff = 1 + over * injury.fatigueRiskWeight;
  const ageCoeff = 1 + Math.max(0, player.age - injury.ageBaseline) * injury.ageWeight;
  const attributeRisk = clamp(
    1 -
      (player.attributes.sta / fatigueConfig.max) * injury.staRiskWeight -
      (player.attributes.exp / fatigueConfig.max) * injury.expRiskWeight,
    injury.riskFloor,
    1,
  );
  let risk = injury.baseProbability * fatigueCoeff * ageCoeff * attributeRisk *
    (options.facilityEffects?.injuryMultiplier ?? 1);
  if (options.bodyConfig) {
    risk *= bodyInjuryModifier(player.rosterInfo, options.bodyConfig);
  }
  risk += Math.max(0, player.injury) * injury.physicalityWeight;
  if (options.devilActive) {
    risk *= injury.devilMultiplier;
  }
  return Math.max(0, risk + (options.extra ?? 0));
}

export function computeSeasonGrowth(
  player: Player,
  minutes: number,
  points: number,
  config: PlayerProgressConfig,
  facilityEffects?: FacilityEffects,
): number {
  const development = config.development;
  const share = Math.min(1, minutes / config.minutes.teamMinutes);
  const moraleCoeff = development.moraleCoeffBase +
    (player.morale / config.sentiment.max) * development.moraleCoeffWeight;
  const performanceCoeff = development.performanceCoeffBase + points * development.performanceCoeffWeight;
  const benchFactor = minutes < development.minutesThreshold ? development.benchGrowthFactor : 1;
  return Math.min(
    development.maxGrowthPerGame,
    player.attributes.pot * share * moraleCoeff * performanceCoeff * development.growthScale * benchFactor *
      (facilityEffects?.growthMultiplier ?? 1),
  );
}

export function computeSeasonDecline(player: Player, config: PlayerProgressConfig): number {
  const development = config.development;
  const base = development.declinePerGame +
    Math.max(0, player.age - development.veteranAgeMin) * development.declinePerAgeYear;
  return base * (1 - (player.attributes.sta / config.fatigue.max) * development.declineStaWeight);
}

export function computeClimateRecoveryFactor(
  player: Player,
  climateFactor: number,
  config: HomeCourtConfig,
): number {
  const climate = config.climate;
  if (player.age < climate.veteranAgeMin) {
    return 1;
  }
  const discomfort = Math.max(0, climateFactor - climate.neutralFactor);
  const expOffset = (player.attributes.exp / config.caps.efficiencyDivisor) * climate.expRecoveryOffset;
  const penalty = discomfort * climate.veteranRecoveryPenalty * Math.max(0.2, 1 - expOffset);
  return clamp(1 - penalty, climate.recoveryFloor, climate.recoveryCap);
}

export function applyPostMatchProgress(input: ProgressInput): ProgressResult {
  const { team, match, stats, isBackToBack, devilActive, config, rng } = input;
  const won = match.winnerTeamId === team.teamId;
  const statMap = new Map(stats.map((stat) => [stat.playerId, stat]));
  const notes: string[] = [];
  const changes: PlayerChangeRecord[] = [];
  const fatigueConfig = config.fatigue;
  const development = config.development;
  const sentiment = config.sentiment;
  const intensity = fatigueConfig.intensityBase +
    ((match.homeScore + match.awayScore) / 2) * fatigueConfig.intensityScoreWeight;

  const roster = team.roster.map((player): Player => {
    const stat = statMap.get(player.playerId);
    const minutes = stat?.minutes ?? 0;
    const played = minutes > 0;
    const baseRecovery = isBackToBack
      ? fatigueConfig.restRecoveryBackToBack
      : fatigueConfig.restRecoveryPerGame;

    let fatigue: number;
    if (played) {
      fatigue = player.fatigue + computeFatigueGain(
        player, minutes, intensity, config, input.bodyConfig, input.facilityEffects,
      );
      if (devilActive) {
        fatigue += input.devilFatigueCost ?? 0;
      }
    } else {
      const climateFactor = input.climateFactor ?? input.homeCourtConfig?.climate.neutralFactor ?? 1;
      const recovery = computeRestRecovery(player, baseRecovery, config, input.facilityEffects);
      const climateAdjust = input.homeCourtConfig
        ? computeClimateRecoveryFactor(player, climateFactor, input.homeCourtConfig)
        : 1;
      fatigue = player.fatigue - recovery * climateAdjust;
    }
    fatigue = clamp(fatigue + (input.extraFatigue ?? 0), 0, fatigueConfig.max);

    const injuryRisk = computeInjuryRisk(player, fatigue, config, {
      devilActive,
      extra: input.extraInjuryRisk ?? 0,
      bodyConfig: input.bodyConfig,
      facilityEffects: input.facilityEffects,
    });
    let injuredGames = player.injuredGamesRemaining;
    let injury = player.injury;
    let injured = false;
    if (played && injuredGames <= 0 && rng.next() < injuryRisk) {
      injuredGames = rng.nextInt(config.injury.minGames, config.injury.maxGames);
      injury += config.injury.injuryAttributeDelta;
      injured = true;
      notes.push(`${player.playerId} 出现伤病，预计缺阵 ${injuredGames} 场`);
    }

    const attributes: PlayerAttributes = { ...player.attributes };
    const attributeDeltas: Partial<PlayerAttributes> = {};
    if (player.age <= development.youngAgeMax) {
      const growth = computeSeasonGrowth(player, minutes, stat?.points ?? 0, config, input.facilityEffects);
      development.growthKeys.forEach((key) => {
        const next = clamp(attributes[key] + growth, development.attributeFloor, development.attributeCap);
        attributeDeltas[key] = next - attributes[key];
        attributes[key] = next;
      });
    } else if (player.age >= development.veteranAgeMin) {
      const decline = computeSeasonDecline(player, config);
      development.declineKeys.forEach((key) => {
        const next = clamp(attributes[key] - decline, development.attributeFloor, development.attributeCap);
        attributeDeltas[key] = next - attributes[key];
        attributes[key] = next;
      });
    }

    const minutesShare = minutes / config.minutes.teamMinutes;
    const chemistryTerm =
      (player.attributes.plm - sentiment.expStableBaseline) * sentiment.playerPlmWeight +
      (player.attributes.exp - sentiment.expStableBaseline) * sentiment.playerExpWeight;
    let moraleDelta =
      (won ? development.moraleWinDelta : development.moraleLossDelta) +
      minutesShare * sentiment.playerMinutesWeight +
      chemistryTerm * sentiment.playerChemistryWeight;
    if (input.isRivalry) {
      const pressure = getSubAttribute(player, 'pressure');
      moraleDelta += ((pressure - player.attributes.plm) / fatigueConfig.max) *
        (input.rivalryPressureWeight ?? 0);
    }
    const morale = clamp(player.morale + moraleDelta, sentiment.min, sentiment.max);

    changes.push({
      playerId: player.playerId,
      fatigueDelta: fatigue - player.fatigue,
      moraleDelta: morale - player.morale,
      injured,
      injuredGames,
      attributeDeltas,
    });

    return {
      ...player,
      attributes,
      fatigue,
      injury,
      morale,
      injuredGamesRemaining: injuredGames,
    };
  });

  return {
    team: { ...team, roster },
    changes,
    localShare: computeLocalShare(stats, team.roster),
    notes,
  };
}

export interface SentimentResult {
  fanMoodDelta: number;
  cityBondDelta: number;
}

export function updateSentimentAfterMatch(
  team: Team,
  match: Match,
  localShare: number,
  config: PlayerProgressConfig,
  extraFanMood = 0,
  extraCityBond = 0,
): SentimentResult {
  const sentiment = config.sentiment;
  const won = match.winnerTeamId === team.teamId;
  const isHome = match.homeTeamId === team.teamId;
  let fanMoodDelta = won ? sentiment.winDelta : sentiment.lossDelta;
  if (isHome) {
    fanMoodDelta += won ? sentiment.homeWinBonus : sentiment.homeLossPenalty;
  }
  if (isHome && !won && team.roster.length > 0) {
    const averageExp = team.roster.reduce((sum, player) => sum + player.attributes.exp, 0) / team.roster.length;
    const stability = clamp(
      (averageExp - sentiment.expStableBaseline) / sentiment.expStableBaseline,
      0,
      1,
    );
    fanMoodDelta += sentiment.expStableWeight * stability;
  }
  fanMoodDelta += (localShare - sentiment.localShareBaseline) * sentiment.localShareWeight + extraFanMood;

  const cityBondDelta =
    (localShare - sentiment.localShareBaseline) * sentiment.cityBondWeight +
    team.fanMood * sentiment.fanMoodToBondWeight +
    extraCityBond;

  return {
    fanMoodDelta: clamp(fanMoodDelta, -100, 100),
    cityBondDelta: clamp(cityBondDelta, -100, 100),
  };
}

export function applySentimentDeltas(team: Team, deltas: SentimentResult, config: PlayerProgressConfig): Team {
  return {
    ...team,
    fanMood: clamp(team.fanMood + deltas.fanMoodDelta, config.sentiment.min, config.sentiment.max),
    cityBond: clamp(team.cityBond + deltas.cityBondDelta, config.sentiment.min, config.sentiment.max),
  };
}
