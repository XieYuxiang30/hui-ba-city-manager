import type {
  Fixture,
  GameEventContext,
  HomeCourtConfig,
  MatchEnvironment,
  Player,
  Team,
} from './types';
import { getAvailablePlayers } from './roster';

export interface MatchRecord {
  wins: number;
  losses: number;
}

export interface MatchEnvironmentContext {
  round: number;
  home: Team;
  away: Team;
  homeRecord: MatchRecord;
  homeStreak: number;
  isBackToBack: boolean;
  attendance: number;
  isCritical?: boolean;
  devilCooldown?: number;
  fixture?: Fixture;
  eventIds?: string[];
}

export interface MatchEnvironmentPair {
  home: MatchEnvironment;
  away: MatchEnvironment;
  travelDistance: number;
  homeCrowdIntensity: number;
  devilActive: boolean;
  devilReason: string;
  climateMod: number;
  rivalryMod: number;
  travelFatigue: number;
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

export function computeAwayAdaptation(team: Team, config: HomeCourtConfig): number {
  const roster = getAvailablePlayers(team);
  if (roster.length === 0) {
    return 0;
  }
  const travel = config.travel;
  const physique = roster.reduce((sum, player) => sum + player.attributes.sta, 0) / roster.length;
  const experience = roster.reduce((sum, player) => sum + player.attributes.exp, 0) / roster.length;
  const score = physique * travel.staAdaptationWeight + experience * travel.expAdaptationWeight;
  return (score - config.away.experienceBaseline) * travel.adaptationWeight;
}

export function computePlayerVolatility(
  player: Player,
  environment: MatchEnvironment,
  config: HomeCourtConfig,
): number {
  const volatility = config.volatility;
  const inexperience = clamp(1 - player.attributes.exp / volatility.experienceDivisor, 0, 1);
  const crowd = (environment.homeCrowdIntensity ?? 0) / config.caps.efficiencyDivisor;
  const devil = environment.devilActive ? volatility.devilMultiplier : 1;
  return clamp(
    volatility.base * (1 + crowd * devil) *
      (1 + inexperience * volatility.inexperienceWeight * config.caps.efficiencyDivisor),
    0,
    volatility.max,
  );
}

export function isRivalryMatch(home: Team, away: Team): boolean {
  return home.city.rivalryTags.includes(away.city.name) || away.city.rivalryTags.includes(home.city.name);
}

export function computeTravelDistance(home: Team, away: Team, config: HomeCourtConfig): number {
  const weighted = home.city.travelCostCoeff * config.travel.homeCostWeight +
    away.city.travelCostCoeff * config.travel.awayCostWeight;
  const regionFactor = home.city.region === away.city.region ? 1 - config.travel.sameRegionDiscount : 1;
  return weighted * config.travel.distancePerCostCoeff * regionFactor;
}

function evaluateDevilCondition(condition: string, streak: number, context: MatchEnvironmentContext, rival: boolean, config: HomeCourtConfig): boolean {
  if (condition.includes('任何一场主场比赛')) {
    return true;
  }
  const streakPattern = new RegExp(config.devil.streakPattern);
  const streakMatch = streakPattern.exec(condition);
  const conditions: boolean[] = [];
  if (streakMatch) {
    conditions.push(streak >= Number(streakMatch[1]));
  }
  if (condition.includes('德比')) {
    conditions.push(rival);
  }
  if (condition.includes('卡位战') || condition.includes('季后赛') || condition.includes('省运')) {
    conditions.push(Boolean(context.isCritical) || context.round >= config.critical.minRound);
  }
  return conditions.some(Boolean);
}

export function evaluateDevilTrigger(
  home: Team,
  away: Team,
  context: MatchEnvironmentContext,
  config: HomeCourtConfig,
): { active: boolean; reason: string } {
  const trigger = home.city.devilTrigger;
  const rival = isRivalryMatch(home, away);
  const isDevilLevel = home.city.homeCourtLevel.includes('魔鬼');
  if (!trigger) {
    return { active: false, reason: '无魔鬼主场触发配置' };
  }
  if (!isDevilLevel) {
    return { active: false, reason: '主场类型非魔鬼主场' };
  }
  if (home.fanMood < trigger.fanMoodMin) {
    return { active: false, reason: `球迷情绪不足 ${trigger.fanMoodMin}` };
  }
  if (context.attendance < trigger.attendanceMin) {
    return { active: false, reason: `上座率不足 ${trigger.attendanceMin}` };
  }
  if ((context.devilCooldown ?? 0) > 0) {
    return { active: false, reason: `魔鬼主场冷却中（剩余 ${context.devilCooldown} 轮）` };
  }
  const played = context.homeRecord.wins + context.homeRecord.losses;
  const winRate = played > 0 ? context.homeRecord.wins / played : config.crowd.homeRecordBaseline;
  if (home.fanMood < config.devil.lowFanMood || winRate <= config.devil.collapseWinRateMax) {
    return { active: false, reason: '战绩崩盘或球迷情绪过低，主场降级' };
  }
  if (!evaluateDevilCondition(trigger.condition, context.homeStreak, context, rival, config)) {
    return { active: false, reason: '未满足连胜/关键战/德比条件' };
  }
  return { active: true, reason: `${home.city.name}魔鬼主场触发：${trigger.condition}` };
}

export function computeHomeCrowdIntensity(
  home: Team,
  context: MatchEnvironmentContext,
  config: HomeCourtConfig,
): number {
  const { crowd } = config;
  const played = context.homeRecord.wins + context.homeRecord.losses;
  const winRate = played > 0 ? context.homeRecord.wins / played : crowd.homeRecordBaseline;
  const recordDelta = (winRate - crowd.homeRecordBaseline) * crowd.homeRecordScale;
  const raw = home.city.homeCourtPower * crowd.homeCourtPowerWeight +
    home.city.fanPassion * crowd.fanPassionWeight +
    context.attendance * crowd.attendanceScale * crowd.attendanceWeight +
    recordDelta * crowd.homeRecordWeight +
    (home.city.cultureTags.length > 0 ? crowd.cultureTagBonus : 0);
  return clamp(raw, 0, config.caps.efficiencyDivisor);
}

export function buildMatchEnvironment(
  context: MatchEnvironmentContext,
  config: HomeCourtConfig,
): MatchEnvironmentPair {
  const { home, away, round, attendance } = context;
  const travelDistance = computeTravelDistance(home, away, config);
  const rival = isRivalryMatch(home, away);
  const devil = evaluateDevilTrigger(home, away, context, config);
  const crowdIntensity = computeHomeCrowdIntensity(home, context, config);
  const climateMod = (home.city.climateFactor - config.climate.neutralFactor) * config.climate.modifierWeight;
  const rivalryMod = rival
    ? config.rivalry.modifier + (home.city.cultureTags.length > 0 ? config.rivalry.cultureTagBonus : 0)
    : 0;

  const adaptation = computeAwayAdaptation(away, config);
  const travelFatigue = config.travel.baseFatigue +
    travelDistance * config.travel.distanceFatigueWeight +
    (context.isBackToBack ? config.travel.backToBackPenalty : 0) +
    (home.city.climateFactor - config.climate.neutralFactor) * config.travel.climateFatigueWeight -
    adaptation;

  const devilExtra = devil.active
    ? Math.min(config.devil.bonus, config.devil.maxExtra, config.caps.devilExtraCap)
    : 0;
  const rawHome = crowdIntensity * config.pressure.crowdWeight +
    devilExtra +
    rivalryMod * config.pressure.rivalryWeight -
    config.pressure.homePressurePenalty;
  const rawAway = -crowdIntensity * config.away.crowdWeight -
    travelDistance * config.away.travelWeight -
    climateMod * config.away.climateWeight -
    rivalryMod * config.away.rivalryWeight -
    home.city.awayPenalty * config.travel.awayPenaltyWeight +
    adaptation;

  const cap = config.caps.efficiencyDivisor * config.caps.maxModifierRate;
  const homeModifier = clamp(rawHome, -cap, cap);
  const awayModifier = clamp(rawAway, -cap, cap);

  const eventContext: GameEventContext = {
    eventIds: context.eventIds ?? [],
    isRivalry: rival,
    isCriticalGame: Boolean(context.isCritical) || round >= config.critical.minRound,
    homeWinStreak: context.homeStreak,
    attendance,
  };

  const baseEnv = {
    homeCityId: home.cityId,
    awayCityId: away.cityId,
    travelDistance,
    isBackToBack: context.isBackToBack,
    homeCrowdIntensity: crowdIntensity,
    devilActive: devil.active,
    devilReason: devil.reason,
    devilCooldownRemaining: context.devilCooldown ?? 0,
    climateMod,
    rivalryMod,
    homeModifier,
    awayModifier,
    attendance,
    travelFatigue,
    devilTriggerActive: devil.active,
    homeCourtLevel: home.city.homeCourtLevel,
    homeCourtPower: home.city.homeCourtPower,
    awayPenalty: home.city.awayPenalty,
    travelCostCoeff: away.city.travelCostCoeff,
    climateFactor: home.city.climateFactor,
    eventContext,
  };

  return {
    home: { ...baseEnv, teamId: home.teamId, cityId: home.cityId, isHome: true },
    away: { ...baseEnv, teamId: away.teamId, cityId: away.cityId, isHome: false },
    travelDistance,
    homeCrowdIntensity: crowdIntensity,
    devilActive: devil.active,
    devilReason: devil.reason,
    climateMod,
    rivalryMod,
    travelFatigue,
  };
}

export function computeYoungPlayerVolatility(
  team: Team,
  environment: MatchEnvironment,
  config: HomeCourtConfig,
): number {
  const roster = getAvailablePlayers(team);
  if (roster.length === 0) {
    return config.volatility.base;
  }
  return roster.reduce(
    (sum, player) => sum + computePlayerVolatility(player, environment, config),
    0,
  ) / roster.length;
}
