import { describe, expect, it } from 'vitest';
import {
  briefingTemplates, cities, economy, evaluation as evaluationConfig, evaluationComments,
  league, matchPace, playerProgress, players, tactics, teams as teamConfigs,
} from '../config';
import { generateMatchBriefing } from '../engine/briefing';
import { evaluateSeason } from '../engine/evaluation';
import {
  applyGarbageTimeProgress, computeComebackProbability, computePlayerFouls,
  isGarbageTime, resolveKeyPossessions,
} from '../engine/matchPace';
import { createMatchEnvironment, simulateMatch } from '../engine/matchSimulator';
import { buildTeams } from '../engine/playerGenerator';
import { allocatePlayerStats } from '../engine/playerStatsAllocator';
import { createRng } from '../engine/rng';
import { buildSeasonTimeline } from '../engine/seasonTimeline';
import type {
  EvaluationInput, Fixture, GarbageTimeInfo, Match, PlayoffSeries, TeamSeasonStats,
} from '../engine/types';

const SEED = 'improvement-1-seed';
const teams = buildTeams({ seed: SEED, league, teamConfigs, cities, playerConfig: players });
const home = teams[0];
const away = teams[1];
const fixture: Fixture = {
  matchId: 'IMP-R1-M1',
  round: 1,
  homeTeamId: home.teamId,
  awayTeamId: away.teamId,
};

function simulate(pace = matchPace, seed = SEED): Match {
  return simulateMatch({
    fixture,
    home,
    away,
    homeEnvironment: createMatchEnvironment(home, true),
    awayEnvironment: createMatchEnvironment(away, false),
    league,
    tacticsConfig: tactics,
    playerConfig: players,
    rng: createRng(seed),
    matchPaceConfig: pace,
    briefingTemplatesConfig: briefingTemplates,
  });
}

function emptyStats(): TeamSeasonStats {
  return {
    homeGames: 0, homeWins: 0, homeRevenue: 0, homeAttendance: 0, devilActivations: 0,
    positiveEvents: 0, injuredGames: 0, totalLuxuryTax: 0, playoffDividend: 0,
    localShareSum: 0, trackedGames: 0,
  };
}

describe('改进阶段 1/3：比赛体感与反馈可读性', () => {
  it('节间节奏曲线生效，同种子下四节权重按配置变化', () => {
    const base = simulate();
    expect(base.details[home.teamId].paceWeights).toEqual(matchPace.quarters.map((q) => q.efficiencyWeight));
    expect(base.details[home.teamId].quarterVolatility).toEqual(matchPace.quarters.map((q) => q.volatilityScale));
    const fasterFirstQuarter = {
      ...matchPace,
      quarters: matchPace.quarters.map((quarter, index) =>
        index === 0 ? { ...quarter, efficiencyWeight: 1.5 } : quarter),
    };
    const adjusted = simulate(fasterFirstQuarter);
    expect(adjusted.quarters[0].home + adjusted.quarters[0].away)
      .toBeGreaterThan(base.quarters[0].home + base.quarters[0].away);
  });

  it('末节落后方反扑概率随 exp 上升而提高，大比分落后时降低', () => {
    const young = computeComebackProbability(8, 30, 40, matchPace);
    const veteran = computeComebackProbability(8, 90, 40, matchPace);
    expect(veteran).toBeGreaterThan(young);
    const hugeDeficit = computeComebackProbability(25, 90, 90, matchPace);
    expect(hugeDeficit).toBeLessThan(computeComebackProbability(8, 90, 90, matchPace));
    expect(isGarbageTime(25, 300, matchPace)).toBe(true);
    expect(isGarbageTime(10, 300, matchPace)).toBe(false);
  });

  it('垃圾时间增加替补出场时间、降低主力疲劳', () => {
    const base = allocatePlayerStats({
      team: home, teamScore: 100, offense: home.tactics.offense,
      tacticsConfig: tactics, league, playerProgress,
    });
    const starterId = base.stats[0].playerId;
    const benchId = base.stats[base.stats.length - 1].playerId;
    const garbageTime: GarbageTimeInfo = {
      triggered: true,
      scoreDiff: 25,
      remainingSeconds: 300,
      affectedPlayerIds: [starterId],
      benchPlayerIds: [benchId],
      youngPlayerIds: [],
      starterFatigueReduction: matchPace.garbageTime.starterFatigueReduction,
      youngGrowthFactor: matchPace.garbageTime.youngGrowthFactor,
    };
    const withGarbage = allocatePlayerStats({
      team: home, teamScore: 100, offense: home.tactics.offense,
      tacticsConfig: tactics, league, playerProgress,
      garbageTime, matchPaceConfig: matchPace,
    });
    expect(withGarbage.stats[0].minutes).toBeLessThan(base.stats[0].minutes);
    const benchIndex = base.stats.findIndex((stat) => stat.playerId === benchId);
    expect(withGarbage.stats[benchIndex].minutes).toBeGreaterThan(base.stats[benchIndex].minutes);
    const changes = [{
      playerId: starterId, fatigueDelta: 5, moraleDelta: 0,
      injured: false, injuredGames: 0, attributeDeltas: {},
    }];
    applyGarbageTimeProgress(changes, garbageTime);
    expect(changes[0].fatigueDelta).toBe(5 - matchPace.garbageTime.starterFatigueReduction);
  });

  it('关键回合判定可复现且修正幅度不超过配置上限', () => {
    const input = {
      home, away,
      homeEnvironment: createMatchEnvironment(home, true),
      awayEnvironment: createMatchEnvironment(away, false),
      homeScore: 100, awayScore: 98,
      config: matchPace,
    };
    const first = resolveKeyPossessions({ ...input, rng: createRng(`${SEED}:clutch`) });
    const second = resolveKeyPossessions({ ...input, rng: createRng(`${SEED}:clutch`) });
    expect(first).toEqual(second);
    expect(first.events.length).toBeGreaterThan(0);
    first.events.forEach((event) => {
      expect(Math.abs(event.modifier)).toBeLessThanOrEqual(matchPace.clutch.maxSingleModifier);
      expect(event.narrative).toMatch(/秒/);
    });
    Object.values(first.modifiers).forEach((modifier) => {
      expect(Math.abs(modifier)).toBeLessThanOrEqual(matchPace.clutch.maxTotalModifier);
    });
  });

  it('犯规累积影响内线出场时间且 def 高者犯规更少', () => {
    const inner = {
      ...home.roster[0],
      rosterInfo: { ...home.roster[0].rosterInfo!, position: 'center' as const },
    };
    const highDef = { ...inner, attributes: { ...inner.attributes, def: 95 } };
    const lowDef = { ...inner, attributes: { ...inner.attributes, def: 25 } };
    let highFouls = 0;
    let lowFouls = 0;
    for (let seed = 0; seed < 40; seed += 1) {
      highFouls += computePlayerFouls([highDef], matchPace, createRng(`high-${seed}`))[inner.playerId];
      lowFouls += computePlayerFouls([lowDef], matchPace, createRng(`low-${seed}`))[inner.playerId];
    }
    expect(highFouls).toBeLessThan(lowFouls);
    const base = allocatePlayerStats({
      team: home, teamScore: 100, offense: home.tactics.offense,
      tacticsConfig: tactics, league, playerProgress,
    });
    const penalized = allocatePlayerStats({
      team: home, teamScore: 100, offense: home.tactics.offense,
      tacticsConfig: tactics, league, playerProgress,
      fouls: { [base.stats[0].playerId]: matchPace.fouls.threshold },
      matchPaceConfig: matchPace,
    });
    expect(penalized.stats[0].minutes).toBeLessThan(base.stats[0].minutes);
    expect(penalized.stats[0].fouls).toBe(matchPace.fouls.threshold);
    expect(penalized.stats[0].freeThrows).toBeGreaterThan(0);
  });

  it('赛后简报包含四节比分、关键回合叙事与 MVP', () => {
    const match = simulate();
    const withClutch: Match = {
      ...match,
      keyPossessions: [{
        teamId: home.teamId,
        playerId: match.details[home.teamId].mvpPlayerId ?? home.roster[0].playerId,
        remainingSeconds: 90,
        scoreDiff: 2,
        modifier: 0.02,
        narrative: '末节最后 90 秒，客队老将稳住罚球，魔鬼主场声浪未能改写结局',
      }],
    };
    const briefing = generateMatchBriefing(withClutch, [home, away], briefingTemplates).join('\n');
    expect(briefing).toContain('四节比分');
    expect(briefing).toContain('末节最后 90 秒');
    expect(briefing).toContain(withClutch.details[home.teamId].mvpPlayerId ?? '');
    expect(briefing.length).toBeGreaterThan(0);
  });

  it('赛季时间线包含至少 5 个关键节点类型', () => {
    const match = simulate();
    const devilMatch: Match = {
      ...match,
      environment: {
        ...match.environment,
        home: { ...match.environment.home, devilActive: true, devilReason: '德比战' },
      },
      garbageTime: {
        triggered: true, scoreDiff: 22, remainingSeconds: 300,
        affectedPlayerIds: [], benchPlayerIds: ['p1', 'p2'], youngPlayerIds: [],
        starterFatigueReduction: 2, youngGrowthFactor: 1.3,
      },
    };
    const series: PlayoffSeries = {
      seriesId: 'S1', round: 1, roundName: '首轮',
      higherSeedId: home.teamId, lowerSeedId: away.teamId,
      games: [match], wins: { [home.teamId]: 1, [away.teamId]: 0 },
      completed: true, winnerTeamId: home.teamId,
    };
    const timeline = buildSeasonTimeline({
      matches: [devilMatch],
      eventLog: ['罗智豪→余晨', '事件卡：选择稳定军心', '3 名球员进入伤病名单'],
      playoffSeries: [series],
      regularSeasonRounds: league.regularSeason.rounds,
    });
    expect(new Set(timeline.map((entry) => entry.type)).size).toBeGreaterThanOrEqual(5);
    expect(timeline.every((entry) => typeof entry.round === 'number' && entry.impact.length > 0)).toBe(true);
  });

  it('结算评语在评分偏低时给出具体原因', () => {
    const score = evaluateSeason({
      standings: [{
        rank: 16, teamId: home.teamId, gamesPlayed: 15, wins: 1, losses: 14,
        pointsFor: 900, pointsAgainst: 1300, pointDiff: -400, headToHead: {},
      }],
      teams: [home],
      teamSnapshots: {
        [home.teamId]: {
          budget: -1200, salaryUsed: league.salarySoftCap * 1.5,
          gateRevenue: 0, attendance: 0, localShare: 0, playoffDividend: 0,
        },
      },
      seasonStats: {
        [home.teamId]: {
          ...emptyStats(), totalLuxuryTax: 500, injuredGames: 20, trackedGames: 15,
        },
      },
      foreignShare: { [home.teamId]: 0.9 },
      playoffRound: { [home.teamId]: 0 },
      initialBudgets: Object.fromEntries(teamConfigs.map((team) => [team.teamId, team.initialBudget])),
      economy,
      config: evaluationConfig,
      league,
      commentsConfig: evaluationComments,
    } as unknown as EvaluationInput)[0];
    expect(score.comments).toBeDefined();
    expect(score.comments!.operationHealth).toContain('调节费触发');
    expect(score.comments!.record).toContain('第 16 名');
    expect(score.comments!.cityBond).toContain('本土出场占比');
  });
});
