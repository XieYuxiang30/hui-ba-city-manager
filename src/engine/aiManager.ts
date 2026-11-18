import { isRivalryMatch } from './homeCourt';
import { generatePlayer } from './playerGenerator';
import { createRng, deriveSeed, type RNG } from './rng';
import type {
  AIConfig, AIStrategy, AIStrategyProfile, DefensiveTactic, ForeignBid, ForeignMarket,
  ForeignMarketTarget, Match, OffensiveTactic, Player, PlayerConfig, PlayerAttributes,
  RoleType, StandingRow, Tactics, TacticsConfig, Team,
} from './types';

export interface MidseasonPlan {
  teamId: string;
  strategy: AIStrategy;
  wantsForeign: boolean;
  maxBid: number;
  reserveSpace: number;
  acceptLuxuryTax: boolean;
  youngFocus: boolean;
  localShareTarget: number;
  note: string;
}

export interface TargetingAdjustment {
  active: boolean;
  marker: string;
  tactics: Tactics | null;
  offenseModifier: number;
  defenseModifier: number;
  physicalityBonus: number;
  notes: string[];
}

export interface DerbyAdjustment {
  active: boolean;
  moraleBonus: number;
  physicalityBonus: number;
  efficiencyModifier: number;
  note: string;
}

function round(value: number, digits = 2): number {
  const factor = 10 ** digits;
  return Math.round(value * factor) / factor;
}

export function getStrategyProfile(team: Pick<Team, 'aiStrategy'>, config: AIConfig): AIStrategyProfile {
  return config.strategies[team.aiStrategy ?? 'balanced'] ?? config.strategies.balanced;
}

export function getRecord(standings: StandingRow[], teamId: string): { wins: number; losses: number } {
  const row = standings.find((item) => item.teamId === teamId);
  return row ? { wins: row.wins, losses: row.losses } : { wins: 0, losses: 0 };
}

/** 中期决策：读取球队策略与当前战绩/财务状态，得到外援意向、出价上限与保留空间。 */
export function decideMidseasonPlan(input: {
  team: Team;
  standings: StandingRow[];
  salarySoftCap: number;
  config: AIConfig;
  baselineWinRate?: number;
}): MidseasonPlan {
  const { team, standings, salarySoftCap, config } = input;
  const profile = getStrategyProfile(team, config);
  const baseline = input.baselineWinRate ?? 0.5;
  const { wins, losses } = getRecord(standings, team.teamId);
  const played = wins + losses;
  const winRate = played > 0 ? wins / played : baseline;
  const needBoost = winRate < baseline;
  const foreignCount = team.roster.filter((player) => player.eligibility === 'foreign').length;
  const capSpace = Math.max(0, salarySoftCap - team.salaryUsed);
  const reserve = salarySoftCap * profile.salarySpaceReserve;
  const wantsForeign = foreignCount < team.foreignQuota &&
    (profile.foreignPriority > config.planning.aggressivePriorityThreshold ||
      (profile.foreignPriority > config.planning.opportunisticPriorityThreshold &&
        needBoost && capSpace > reserve));
  const [minPrice, maxPrice] = config.market.basePriceRange;
  const referencePrice = (minPrice + maxPrice) / 2;
  const maxBid = Math.round(referencePrice * (1 + profile.maxBidOverBase) *
    (config.planning.maxBidBaseFactor + profile.foreignPriority));
  const reserveSpace = profile.acceptLuxuryTax
    ? Math.max(0, capSpace - maxBid)
    : Math.max(reserve, capSpace - maxBid);

  return {
    teamId: team.teamId,
    strategy: team.aiStrategy ?? 'balanced',
    wantsForeign,
    maxBid,
    reserveSpace: round(reserveSpace),
    acceptLuxuryTax: profile.acceptLuxuryTax,
    youngFocus: profile.youngPreference > 0.5,
    localShareTarget: profile.localShareTarget,
    note: `${profile.label}：${wantsForeign ? '寻求补强外援' : '暂不追逐外援'}，保留薪资空间 ${round(reserveSpace)}`,
  };
}

function targetAttributes(
  template: PlayerConfig['roleTemplates'][RoleType],
  jitter: number,
  rng: RNG,
): PlayerAttributes {
  const attributes = {} as PlayerAttributes;
  (Object.keys(template.attributes) as Array<keyof PlayerAttributes>).forEach((key) => {
    if (key === 'sub') {
      return;
    }
    const [min, max] = template.attributes[key as keyof typeof template.attributes];
    attributes[key] = Math.round((min + max) / 2) + rng.nextInt(-jitter, jitter);
  });
  return attributes;
}

/** 生成中期外援市场：多名 AI 依据策略竞逐同一批目标，出价受薪资空间约束。 */
export function createForeignMarket(input: {
  seed: string | number;
  round: number;
  teams: Team[];
  standings: StandingRow[];
  salarySoftCap: number;
  config: AIConfig;
  playerConfig: PlayerConfig;
  playerTeamId?: string;
  aiStrength?: number;
}): ForeignMarket {
  const { seed, round, teams, standings, salarySoftCap, config, playerConfig } = input;
  const strength = input.aiStrength ?? 1;
  const marketConfig = config.market;
  const rng = createRng(deriveSeed(seed, `foreign-market:${round}`));
  const targets: ForeignMarketTarget[] = [];

  for (let index = 0; index < marketConfig.targetCount; index += 1) {
    const roleType = marketConfig.targetRoles[index % marketConfig.targetRoles.length];
    const template = playerConfig.roleTemplates[roleType];
    const rawPrice = rng.nextInt(marketConfig.basePriceRange[0], marketConfig.basePriceRange[1]);
    const basePrice = Math.round(rawPrice / marketConfig.bidIncrement) * marketConfig.bidIncrement;
    targets.push({
      targetId: `fm-${round}-${index + 1}`,
      label: `外援目标 ${String.fromCharCode(65 + index)}-${round}`,
      roleType,
      eligibility: 'foreign',
      attributes: targetAttributes(template, marketConfig.attributeJitter, rng),
      basePrice,
      requestedSalary: Math.round(basePrice * (1 - marketConfig.marketFeeRate)),
    });
  }

  const bids: ForeignBid[] = [];
  teams.forEach((team) => {
    if (team.teamId === input.playerTeamId) {
      return;
    }
    const plan = decideMidseasonPlan({ team, standings, salarySoftCap, config });
    const profile = getStrategyProfile(team, config);
    if (!plan.wantsForeign || rng.next() > profile.marketParticipation * strength) {
      return;
    }
    const target = targets[rng.nextInt(0, targets.length - 1)];
    if (!target) {
      return;
    }
    const rawBid = target.basePrice * (1 + rng.next() * profile.maxBidOverBase);
    const bid = Math.round(rawBid / marketConfig.bidIncrement) * marketConfig.bidIncrement;
    const foreignCount = team.roster.filter((player) => player.eligibility === 'foreign').length;
    const capSpace = Math.max(0, salarySoftCap - team.salaryUsed);
    bids.push({
      teamId: team.teamId,
      targetId: target.targetId,
      amount: bid,
      affordable: foreignCount < team.foreignQuota &&
        bid <= capSpace && bid <= plan.maxBid * (1 + marketConfig.marketFeeRate),
      strategy: plan.strategy,
    });
  });

  return { round, targets, bids, resolved: false, results: [] };
}

export function placeBid(input: {
  market: ForeignMarket;
  team: Team;
  targetId: string;
  amount: number;
  salarySoftCap: number;
}): ForeignMarket {
  const { market, team, targetId, amount, salarySoftCap } = input;
  const target = market.targets.find((item) => item.targetId === targetId);
  if (!target || !Number.isFinite(amount) || amount <= 0 || market.resolved) {
    return market;
  }
  const foreignCount = team.roster.filter((player) => player.eligibility === 'foreign').length;
  const capSpace = Math.max(0, salarySoftCap - team.salaryUsed);
  const bid: ForeignBid = {
    teamId: team.teamId,
    targetId,
    amount: Math.round(amount),
    affordable: foreignCount < team.foreignQuota && amount <= capSpace,
    strategy: team.aiStrategy ?? 'balanced',
  };
  const others = market.bids.filter((item) => !(item.teamId === team.teamId && item.targetId === targetId));
  return { ...market, bids: [...others, bid] };
}

export function resolveMarket(input: {
  market: ForeignMarket;
  teams: Team[];
  playerConfig: PlayerConfig;
  config: AIConfig;
  seed: string | number;
}): { market: ForeignMarket; teams: Team[]; notes: string[] } {
  const { market, teams, playerConfig, config, seed } = input;
  const notes: string[] = [];
  const results: ForeignMarket['results'] = [];
  const signings: Array<{ teamId: string; player: Player; amount: number }> = [];

  market.targets.forEach((target) => {
    const candidates = market.bids
      .filter((bid) => bid.targetId === target.targetId && bid.affordable)
      .sort((a, b) => b.amount - a.amount || a.teamId.localeCompare(b.teamId));
    const winner = candidates[0];
    if (!winner) {
      const note = `${target.label} 流拍：无有效报价`;
      notes.push(note);
      results.push({ targetId: target.targetId, winnerTeamId: null, amount: 0, note });
      return;
    }
    const team = teams.find((item) => item.teamId === winner.teamId);
    if (!team) {
      const note = `${target.label} 流拍：报价球队不存在`;
      notes.push(note);
      results.push({ targetId: target.targetId, winnerTeamId: null, amount: 0, note });
      return;
    }
    const rng = createRng(deriveSeed(seed, `${target.targetId}:${winner.teamId}:sign`));
    const player = generatePlayer({
      team: { teamId: team.teamId, initialStrengthRange: team.initialStrengthRange },
      index: team.roster.length + 1,
      roleType: target.roleType,
      config: playerConfig,
      marketSize: team.cityMarket,
      rng,
      overrides: {
        attributes: target.attributes,
        eligibility: 'foreign',
        annualSalary: target.requestedSalary,
      },
    });
    signings.push({ teamId: team.teamId, player, amount: winner.amount });
    const fee = Math.round(winner.amount * config.market.marketFeeRate);
    const note = `${target.label} 由 ${team.name} 以 ${winner.amount} 签下，年薪 ${target.requestedSalary}，市场手续费 ${fee}`;
    notes.push(note);
    results.push({ targetId: target.targetId, winnerTeamId: team.teamId, amount: winner.amount, note });
  });

  const updatedTeams = teams.map((team) => {
    const signing = signings.find((item) => item.teamId === team.teamId);
    if (!signing) {
      return team;
    }
    return {
      ...team,
      roster: [...team.roster, signing.player],
      salaryUsed: team.salaryUsed + signing.player.contract.annualSalary,
      budget: team.budget - signing.amount,
    };
  });

  return { market: { ...market, resolved: true, results }, teams: updatedTeams, notes };
}

export function trackCommonTactic(
  matches: Match[],
  teamId: string,
  lookback: number,
): { offense: OffensiveTactic | null; defense: DefensiveTactic | null } {
  const recent = matches.filter((match) =>
    match.homeTeamId === teamId || match.awayTeamId === teamId).slice(-lookback);
  const countTactics = <T extends string>(values: T[]): T | null => {
    const counts = new Map<T, number>();
    values.forEach((value) => counts.set(value, (counts.get(value) ?? 0) + 1));
    return [...counts.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))[0]?.[0] ?? null;
  };
  return {
    offense: countTactics(recent.map((match) =>
      match.homeTeamId === teamId ? match.tactics.home.offense : match.tactics.away.offense)),
    defense: countTactics(recent.map((match) =>
      match.homeTeamId === teamId ? match.tactics.home.defense : match.tactics.away.defense)),
  };
}

/** 针对玩家：连胜达到阈值后选择克制其常用战术的攻防倾向，并给出轻量对抗修正。 */
export function getTargetingAdjustment(input: {
  playerTeamId: string;
  opponent: Team;
  playerTactics: Tactics;
  playerWinStreak: number;
  playerCommonTactic: OffensiveTactic | null;
  playerCommonDefense: DefensiveTactic | null;
  playerForeignInjured: boolean;
  config: AIConfig;
  tacticsConfig: TacticsConfig;
  aiStrength?: number;
  rng?: RNG;
}): TargetingAdjustment {
  const { opponent, playerTactics, playerWinStreak, config, tacticsConfig } = input;
  const strength = input.aiStrength ?? 1;
  const profile = getStrategyProfile(opponent, config);
  const threshold = config.targeting.winStreakThreshold;
  if (playerWinStreak < threshold) {
    return {
      active: false, marker: '', tactics: null, offenseModifier: 0, defenseModifier: 0,
      physicalityBonus: 0, notes: [],
    };
  }

  const offenses = tacticsConfig.offenses.map((item) => item.id);
  const defenses = tacticsConfig.defenses.map((item) => item.id);
  const playerOffense = input.playerCommonTactic ?? playerTactics.offense;
  const playerDefense = input.playerCommonDefense ?? playerTactics.defense;
  const counterDefense = [...defenses].sort((a, b) =>
    tacticsConfig.offenseVsDefense[playerOffense][a] - tacticsConfig.offenseVsDefense[playerOffense][b])[0];
  const counterOffense = [...offenses].sort((a, b) =>
    tacticsConfig.offenseVsDefense[b][playerDefense] - tacticsConfig.offenseVsDefense[a][playerDefense])[0];
  const weight = profile.tacticCounterWeight;

  let physicalityBonus = 0;
  const notes = [
    `${opponent.name} 针对性调整：防守改用 ${counterDefense} 限制 ${playerOffense}，进攻改用 ${counterOffense} 针对 ${playerDefense}`,
  ];
  if (input.playerForeignInjured) {
    const roll = input.rng ? input.rng.next() : 0;
    if (roll < config.targeting.foreignInjuryChance) {
      physicalityBonus = round(config.targeting.foreignInjuryPhysicalityBonus * strength, 4);
      notes.push('对手察觉外援伤情，提升对抗强度（轻量修正）');
    }
  }

  return {
    active: true,
    marker: `针对性调整 · 克制 ${playerOffense}`,
    tactics: { offense: counterOffense, defense: counterDefense },
    offenseModifier: round(config.targeting.counterOffenseModifier * weight * strength),
    defenseModifier: round(config.targeting.counterDefenseModifier * weight * strength),
    physicalityBonus,
    notes,
  };
}

export function getDerbyAdjustment(input: {
  team: Team;
  opponent: Team;
  config: AIConfig;
  aiStrength?: number;
  isDerby?: boolean;
}): DerbyAdjustment {
  const { team, opponent, config } = input;
  const active = input.isDerby ?? isRivalryMatch(team, opponent);
  if (!active) {
    return { active: false, moraleBonus: 0, physicalityBonus: 0, efficiencyModifier: 0, note: '' };
  }
  const strength = input.aiStrength ?? 1;
  return {
    active: true,
    moraleBonus: round(config.derby.aiMoraleBonus * strength),
    physicalityBonus: round(config.derby.aiPhysicalityBonus * strength, 4),
    efficiencyModifier: Math.min(config.derby.aiEfficiencyModifier, config.derby.aiEfficiencyModifier * strength),
    note: `${team.name} 德比战士气与对抗强度提升`,
  };
}
