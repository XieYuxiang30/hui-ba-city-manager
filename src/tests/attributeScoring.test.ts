import { describe, expect, it } from 'vitest';
import {
  balance, cities, economy, evaluation as evaluationConfig, homeCourt,
  league, playerAttributes, playerProgress, players, tactics, teams as teamConfigs,
} from '../config';
import { buildAttributeBalanceReport, type AttributeSeasonSample } from '../engine/balanceAttributes';
import { computeAttributeSummaries } from '../engine/attributeEvaluation';
import { calculateTeamChemistry } from '../engine/chemistry';
import { computeFatigueGain, computeRestRecovery, computeSeasonGrowth } from '../engine/fatigueInjury';
import { evaluateSeason } from '../engine/evaluation';
import { computePlayerVolatility } from '../engine/homeCourt';
import { computeTeamEfficiency, createMatchEnvironment, simulateMatch } from '../engine/matchSimulator';
import { buildTeams } from '../engine/playerGenerator';
import { createRng } from '../engine/rng';
import { calculatePlayerSalary } from '../engine/salary';
import { generateSubAttributes, getSubAttribute } from '../engine/subAttributes';
import { useGameStore } from '../store/gameStore';
import type {
  AttributeKey, AttributePerformanceSummary, EconomySnapshot, EvaluationInput,
  Player, StandingRow, SubAttributeKey, Team, TeamSeasonStats,
} from '../engine/types';

const SEED = 'attribute-scoring-seed';
const teams = buildTeams({ seed: SEED, league, teamConfigs, cities, playerConfig: players });
const team = teams[0];
const opponent = teams[1];

function withAttribute(player: Player, key: AttributeKey, value: number): Player {
  return { ...player, attributes: { ...player.attributes, [key]: value } };
}

function withTeamAttribute(target: Team, key: AttributeKey, value: number): Team {
  return { ...target, roster: target.roster.map((player) => withAttribute(player, key, value)) };
}

const baseAttributes = { off: 60, def: 60, reb: 60, plm: 60, sta: 60, exp: 60, pot: 60 };

function salaryOf(patch: Partial<typeof baseAttributes> = {}, eligibility: 'local' | 'foreign' = 'local'): number {
  return calculatePlayerSalary({
    attributes: { ...baseAttributes, ...patch },
    roleType: 'localRotation',
    eligibility,
    marketSize: 60,
    config: players,
  });
}

function baseEvaluationInput(): EvaluationInput {
  const standings: StandingRow[] = teams.map((item, index) => ({
    rank: index + 1,
    teamId: item.teamId,
    gamesPlayed: league.regularSeason.gamesPerTeam,
    wins: league.regularSeason.gamesPerTeam - index,
    losses: index,
    pointsFor: 2000 - index * 10,
    pointsAgainst: 1700 + index * 10,
    pointDiff: 300 - index * 20,
    headToHead: {},
  }));
  const teamSnapshots = Object.fromEntries(teams.map((item) => [item.teamId, {
    budget: 10000,
    salaryUsed: 10000,
    gateRevenue: 2000,
    sponsorIncome: 1500,
    operatingCost: 1000,
    netCashFlow: 500,
    travelCost: 100,
    luxuryTax: 0,
    attendance: 6.5,
    localShare: 0.6,
    playoffDividend: 0,
  } as EconomySnapshot]));
  const seasonStats = Object.fromEntries(teams.map((item) => [item.teamId, {
    homeGames: 8,
    homeWins: 6,
    homeRevenue: 3000,
    homeAttendance: 6.5,
    devilActivations: 0,
    positiveEvents: 0,
    injuredGames: 0,
    totalLuxuryTax: 0,
    playoffDividend: 0,
    localShareSum: 5.6,
    trackedGames: 8,
  } satisfies TeamSeasonStats]));
  return {
    standings,
    teams,
    teamSnapshots,
    seasonStats,
    foreignShare: Object.fromEntries(teams.map((item) => [item.teamId, 0.3])),
    playoffRound: Object.fromEntries(teams.map((item) => [item.teamId, 0])),
    initialBudgets: Object.fromEntries(teams.map((item) => [item.teamId, 10000])),
    economy,
    config: evaluationConfig,
    league,
  };
}

function summaryOf(patch: Partial<AttributePerformanceSummary> = {}): AttributePerformanceSummary {
  return {
    teamId: team.teamId,
    localMinutesShare: 0.6,
    localDepthMinutesShare: 0.4,
    localCorePlmExp: 70,
    localCorePoints: 18,
    foreignSalaryShare: 0.3,
    foreignOffRebImpact: 30,
    foreignPoints: 20,
    youngPotMinutes: 18,
    youngMinutesShare: 0.2,
    localCoreText: '本土核心发挥',
    foreignHardSolveText: '外援硬解效率',
    youngGrowthText: '年轻球员成长',
    ...patch,
  };
}

function sampleOf(seed: string): AttributeSeasonSample {
  const roleAttributes = Object.fromEntries(
    ['localCore', 'localRotation', 'foreignBig', 'foreignGuard', 'youngProspect', 'veteran']
      .map((role) => [role, { off: 70, def: 70, reb: 70, plm: 70, sta: 70, exp: 70, pot: 70 }]),
  );
  return {
    seed,
    championForeignShare: 0.4,
    salaryOverRatio: 0.1,
    roleAttributes,
    foreignWinContribution: 30,
    foreignSalaryShare: 0.35,
    youngPot: 85,
    youngGrowthRate: 0.6,
    cityBond: 70,
    localShare: 0.6,
    operationHealth: 75,
    summaries: {},
  };
}

describe('球员属性系统 3/3：评分联动、平衡与完整交付', () => {
  it('同种子下高 off 阵容胜率更高', () => {
    let wins = 0;
    const trials = 10;
    for (let index = 0; index < trials; index += 1) {
      const strong = withTeamAttribute(team, 'off', 100);
      const weak = withTeamAttribute(opponent, 'off', 30);
      const match = simulateMatch({
        fixture: { matchId: `off-${index}`, round: 1, homeTeamId: strong.teamId, awayTeamId: weak.teamId },
        home: strong,
        away: weak,
        homeEnvironment: createMatchEnvironment(strong, true),
        awayEnvironment: createMatchEnvironment(weak, false),
        league,
        tacticsConfig: tactics,
        playerConfig: players,
        rng: createRng(`off-seed-${index}`),
      });
      if (match.winnerTeamId === strong.teamId) {
        wins += 1;
      }
    }
    expect(wins).toBeGreaterThan(trials / 2);
  });

  it('薪资随 off/reb/pot 单调递增且外援溢价生效', () => {
    expect(salaryOf({ off: 95 })).toBeGreaterThan(salaryOf());
    expect(salaryOf({ reb: 95 })).toBeGreaterThan(salaryOf());
    expect(salaryOf({ pot: 95 })).toBeGreaterThan(salaryOf());
    expect(salaryOf({}, 'foreign')).toBeGreaterThan(salaryOf({}, 'local'));
  });

  it('子属性生成范围与 clamp 正确', () => {
    const subject = team.roster[0];
    Object.entries(playerAttributes.attributeSchema.sub).forEach(([parent, keys]) => {
      const base = parent === 'mental'
        ? (subject.attributes.plm + subject.attributes.exp) / 2
        : subject.attributes[parent as AttributeKey];
      (keys as SubAttributeKey[]).forEach((key) => {
        const value = getSubAttribute(subject, key);
        expect(value).toBeGreaterThanOrEqual(Math.max(0, Math.round(base - 8)));
        expect(value).toBeLessThanOrEqual(Math.min(100, Math.round(base + 8)));
      });
    });
    const low = generateSubAttributes(
      { ...baseAttributes, off: 0, def: 0, reb: 0, plm: 0, sta: 0, exp: 0, pot: 0 },
      createRng('sub-low'),
      players,
    );
    Object.values(low).forEach((value) => expect(value).toBeGreaterThanOrEqual(0));
  });

  it('sta 同时影响疲劳累积与休息恢复', () => {
    const low = withAttribute(team.roster[0], 'sta', 30);
    const high = withAttribute(team.roster[0], 'sta', 95);
    expect(computeFatigueGain(low, 32, 16, playerProgress))
      .toBeGreaterThan(computeFatigueGain(high, 32, 16, playerProgress));
    expect(computeRestRecovery(high, 6, playerProgress))
      .toBeGreaterThan(computeRestRecovery(low, 6, playerProgress));
  });

  it('exp 越高魔鬼主场波动概率越低', () => {
    const environment = {
      ...createMatchEnvironment(team, true),
      devilActive: true,
      homeCrowdIntensity: 100,
    };
    expect(computePlayerVolatility(withAttribute(team.roster[0], 'exp', 95), environment, homeCourt))
      .toBeLessThan(computePlayerVolatility(withAttribute(team.roster[0], 'exp', 20), environment, homeCourt));
  });

  it('pot 与赛季内成长幅度正相关', () => {
    const young = team.roster.find((player) => player.roleType === 'youngProspect') ?? team.roster[0];
    const low = computeSeasonGrowth(withAttribute(young, 'pot', 40), 24, 12, playerProgress);
    const high = computeSeasonGrowth(withAttribute(young, 'pot', 95), 24, 12, playerProgress);
    expect(high).toBeGreaterThan(low);
  });

  it('plm 同时影响化学反应与团队效率', () => {
    const low = withTeamAttribute(team, 'plm', 40);
    const high = withTeamAttribute(team, 'plm', 90);
    expect(calculateTeamChemistry(high, players).rating).toBeGreaterThan(calculateTeamChemistry(low, players).rating);
    const context = (target: Team) => ({
      team: target,
      opponent,
      environment: createMatchEnvironment(target, true),
      tacticsConfig: tactics,
      playerConfig: players,
      league,
    });
    expect(computeTeamEfficiency(context(high)).offense)
      .toBeGreaterThan(computeTeamEfficiency(context(low)).offense);
  });

  it('本土贡献与年轻成长提升城市联结分', () => {
    const normal = evaluateSeason(baseEvaluationInput()).find((item) => item.teamId === team.teamId)!;
    const boosted = evaluateSeason({
      ...baseEvaluationInput(),
      attributeSummaries: {
        [team.teamId]: summaryOf({ localMinutesShare: 0.9, localDepthMinutesShare: 0.5, localCorePlmExp: 85, youngPotMinutes: 25 }),
      },
    }).find((item) => item.teamId === team.teamId)!;
    expect(boosted.cityBond).toBeGreaterThan(normal.cityBond);
    expect(boosted.breakdown.localContributionBonus!).toBeGreaterThan(0);
    expect(boosted.breakdown.cityGrowthBonus!).toBeGreaterThan(0);
  });

  it('外援薪资占比过高且本土深度薄时运营健康分下降', () => {
    const normal = evaluateSeason({
      ...baseEvaluationInput(),
      attributeSummaries: { [team.teamId]: summaryOf() },
    }).find((item) => item.teamId === team.teamId)!;
    const overloaded = evaluateSeason({
      ...baseEvaluationInput(),
      attributeSummaries: {
        [team.teamId]: summaryOf({ foreignSalaryShare: 0.8, localDepthMinutesShare: 0.1 }),
      },
    }).find((item) => item.teamId === team.teamId)!;
    expect(overloaded.operationHealth).toBeLessThan(normal.operationHealth);
    expect(overloaded.breakdown.salaryStructurePenalty!).toBeGreaterThan(0);
  });

  it('平衡报告同种子可复现且识别外援溢价失衡', () => {
    const samples = [sampleOf('a'), sampleOf('b')];
    const first = buildAttributeBalanceReport(samples, balance);
    expect(first).toEqual(buildAttributeBalanceReport(samples, balance));
    expect(first.roleAttributeAverages.localCore.off).toBe(70);
    const dominant = samples.map((sample) => ({ ...sample, championForeignShare: 0.8 }));
    expect(buildAttributeBalanceReport(dominant, balance, players).foreignPremiumImbalance).toBe(true);
  });

  it('属性摘要从比赛数据计算且完整赛季可跑通', () => {
    const store = useGameStore;
    store.getState().setSeed('attribute-scoring-full');
    store.getState().selectTeam('huaibei');
    store.getState().startSeason();
    const resolve = () => {
      let guard = 0;
      while (store.getState().pendingEvent && guard < 30) {
        const pending = store.getState().pendingEvent!;
        store.getState().resolveEvent(pending.event.options[0].optionId);
        guard += 1;
      }
    };
    for (let round = 0; round < league.regularSeason.rounds; round += 1) {
      store.getState().prepareMatch();
      resolve();
      store.getState().advanceRound();
    }
    let guard = 0;
    while (store.getState().stage !== 'finished' && guard < 30) {
      store.getState().prepareMatch();
      resolve();
      guard += 1;
    }
    const state = store.getState();
    const summaries = computeAttributeSummaries(state.matches, state.teams);
    expect(Object.keys(summaries)).toHaveLength(state.teams.length);
    expect(summaries[team.teamId].localCoreText).toContain('本土核心');
    expect(summaries[team.teamId].foreignHardSolveText).toContain('外援硬解');
    expect(summaries[team.teamId].youngGrowthText).toContain('年轻球员成长');
    const score = state.finalResult?.scores.find((item) => item.teamId === 'huaibei');
    expect(score?.breakdown.attributeSummary?.localCoreText).toBeTruthy();
  });
});
