import { describe, expect, it } from 'vitest';
import {
  cities, economy, evaluation as evaluationConfig, league,
  players, teams as teamConfigs,
} from '../config';
import { applyPlayoffDividend, getPlayoffDividend } from '../engine/economy';
import { evaluateSeason } from '../engine/evaluation';
import { buildTeams } from '../engine/playerGenerator';
import {
  createInitialPlayoffSeries, createNextRoundSeries, getPlayoffChampion,
  recordPlayoffGame,
} from '../engine/playoffs';
import { createMatchEnvironment } from '../engine/matchSimulator';
import { useGameStore } from '../store/gameStore';
import type {
  EconomySnapshot, EvaluationInput, Match, StandingRow, TeamSeasonStats,
} from '../engine/types';

const SEED = 'phase3-test-seed';
const allTeams = buildTeams({ seed: SEED, league, teamConfigs, cities, playerConfig: players });
const teamMap = new Map(allTeams.map((team) => [team.teamId, team]));

function makeStandings(): StandingRow[] {
  return allTeams.map((team, index) => ({
    rank: index + 1,
    teamId: team.teamId,
    gamesPlayed: league.regularSeason.gamesPerTeam,
    wins: league.regularSeason.gamesPerTeam - index,
    losses: index,
    pointsFor: 1600 - index * 10,
    pointsAgainst: 1400 + index * 10,
    pointDiff: 200 - index * 20,
    headToHead: {},
  }));
}

function fakeMatch(matchId: string, homeTeamId: string, awayTeamId: string, winnerTeamId: string): Match {
  const home = teamMap.get(homeTeamId) as typeof allTeams[number];
  const away = teamMap.get(awayTeamId) as typeof allTeams[number];
  return {
    matchId,
    round: league.regularSeason.rounds + 1,
    homeTeamId,
    awayTeamId,
    quarters: [],
    homeScore: winnerTeamId === homeTeamId ? 100 : 90,
    awayScore: winnerTeamId === homeTeamId ? 90 : 100,
    winnerTeamId,
    playerStats: {},
    details: {},
    environment: { home: createMatchEnvironment(home, true), away: createMatchEnvironment(away, false) },
    tactics: { home: { offense: '均衡分享', defense: '换防施压' }, away: { offense: '均衡分享', defense: '换防施压' } },
  };
}

function emptyTeamStats(): TeamSeasonStats {
  return {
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
  };
}

function emptySnapshots(): Record<string, EconomySnapshot> {
  return Object.fromEntries(allTeams.map((team, index) => [team.teamId, {
    budget: teamConfigs[index].initialBudget + (index % 3) * 500,
    salaryUsed: teamConfigs[index].initialSalaryUsed,
    gateRevenue: 400,
    sponsorIncome: 300,
    operatingCost: 600,
    netCashFlow: 100,
    luxuryTax: 0,
    playoffDividend: 0,
  }]));
}

function baseEvaluationInput(overrides: Partial<EvaluationInput> = {}): EvaluationInput {
  const standings = makeStandings();
  return {
    standings,
    teams: allTeams,
    teamSnapshots: emptySnapshots(),
    seasonStats: Object.fromEntries(allTeams.map((team) => [team.teamId, emptyTeamStats()])),
    foreignShare: Object.fromEntries(allTeams.map((team) => [team.teamId, 0.3])),
    playoffRound: Object.fromEntries(allTeams.map((team, index) => [team.teamId, index === 0 ? 3 : 0])),
    initialBudgets: Object.fromEntries(teamConfigs.map((team) => [team.teamId, team.initialBudget])),
    economy,
    config: evaluationConfig,
    league,
    ...overrides,
  };
}

function resolveAllEvents(): void {
  let guard = 0;
  while (useGameStore.getState().pendingEvent && guard < 20) {
    const pending = useGameStore.getState().pendingEvent;
    useGameStore.getState().resolveEvent(pending!.event.options[0].optionId);
    guard += 1;
  }
  expect(guard).toBeLessThan(20);
}

describe('第 3 阶段：季后赛、结算与平衡', () => {
  it('季后赛对阵与三局两胜晋级正确', () => {
    const standings = makeStandings();
    const series = createInitialPlayoffSeries(standings, league);
    expect(series).toHaveLength(league.playoffs.qualifyingTeams / 2);
    expect(series.map((item) => [item.higherSeedId, item.lowerSeedId])).toEqual([
      [standings[0].teamId, standings[7].teamId],
      [standings[1].teamId, standings[6].teamId],
      [standings[2].teamId, standings[5].teamId],
      [standings[3].teamId, standings[4].teamId],
    ]);

    const first = series[0];
    let updated = recordPlayoffGame(
      first,
      fakeMatch('G1', first.higherSeedId, first.lowerSeedId, first.higherSeedId),
      league,
    );
    expect(updated.completed).toBe(false);
    updated = recordPlayoffGame(
      updated,
      fakeMatch('G2', first.lowerSeedId, first.higherSeedId, first.higherSeedId),
      league,
    );
    expect(updated.completed).toBe(true);
    expect(updated.winnerTeamId).toBe(first.higherSeedId);
    expect(updated.wins[first.higherSeedId]).toBe(league.playoffs.winsNeeded);

    const next = createNextRoundSeries([updated, ...series.slice(1).map((item) => ({
      ...item,
      completed: true,
      winnerTeamId: item.higherSeedId,
    }))], standings, league);
    expect(next).toHaveLength(2);
    expect(next[0].round).toBe(2);
  });

  it('季后赛分红按轮次发放', () => {
    const dividends = league.playoffs.roundNames.map((_, index) => getPlayoffDividend(index + 1, economy));
    expect(dividends[0]).toBeGreaterThan(0);
    expect(dividends[1]).toBeGreaterThan(dividends[0]);
    expect(dividends[2]).toBeGreaterThan(dividends[1]);
    const base = emptySnapshots()[allTeams[0].teamId];
    const updated = applyPlayoffDividend(base, 1, economy);
    expect(updated.budget).toBe(base.budget + dividends[0]);
    expect(updated.playoffDividend).toBe(dividends[0]);
  });

  it('三项评分可复现', () => {
    const input = baseEvaluationInput();
    expect(evaluateSeason(input)).toEqual(evaluateSeason(input));
  });

  it('评级计算正确', () => {
    const eliteStats = Object.fromEntries(allTeams.map((team) => [team.teamId, {
      ...emptyTeamStats(),
      devilActivations: 10,
      positiveEvents: 10,
      homeAttendance: 7.5,
    }]));
    const input = baseEvaluationInput({
      teams: allTeams.map((team) => ({ ...team, fanMood: 100 })),
      seasonStats: eliteStats,
    });
    const scores = evaluateSeason(input);
    const top = scores.find((score) => score.teamId === allTeams[0].teamId);
    expect(top?.grade).toBe('S');

    const lowSnapshots = emptySnapshots();
    const lowTeam = allTeams[allTeams.length - 1].teamId;
    lowSnapshots[lowTeam] = {
      ...lowSnapshots[lowTeam],
      budget: 0,
      salaryUsed: league.salarySoftCap * 2,
      luxuryTax: 9000,
      netCashFlow: -1000,
    };
    const lowStats = Object.fromEntries(allTeams.map((team) => [team.teamId, emptyTeamStats()]));
    lowStats[lowTeam] = {
      ...emptyTeamStats(),
      homeRevenue: 0,
      homeAttendance: 0,
      localShareSum: 0,
      trackedGames: 8,
      totalLuxuryTax: 9000,
      injuredGames: 20,
    };
    const low = evaluateSeason(baseEvaluationInput({
      teamSnapshots: lowSnapshots,
      seasonStats: lowStats,
      foreignShare: Object.fromEntries(allTeams.map((team) => [team.teamId, team.teamId === lowTeam ? 0.9 : 0.3])),
      playoffRound: Object.fromEntries(allTeams.map((team) => [team.teamId, 0])),
    })).find((score) => score.teamId === lowTeam);
    expect(low?.grade).toBe('D');
  });

  it('主场文化分计入城市联结', () => {
    const target = allTeams[0].teamId;
    const base = emptyTeamStats();
    const stats = Object.fromEntries(allTeams.map((team) => [team.teamId, base]));
    stats[target] = { ...base, devilActivations: 8, positiveEvents: 5, homeAttendance: 7.2 };
    const withCulture = evaluateSeason(baseEvaluationInput({ seasonStats: stats }))
      .find((score) => score.teamId === target);
    const withoutCulture = evaluateSeason(baseEvaluationInput())
      .find((score) => score.teamId === target);
    expect(withCulture!.breakdown.cultureScore).toBeGreaterThan(withoutCulture!.breakdown.cultureScore);
    expect(withCulture!.cityBond).toBeGreaterThan(withoutCulture!.cityBond);
  });

  it('外援使用率过高导致城市联结分下降', () => {
    const target = allTeams[0].teamId;
    const lowForeign = evaluateSeason(baseEvaluationInput())
      .find((score) => score.teamId === target);
    const highForeign = evaluateSeason(baseEvaluationInput({
      foreignShare: Object.fromEntries(allTeams.map((team) => [team.teamId, team.teamId === target ? 0.85 : 0.3])),
    })).find((score) => score.teamId === target);
    expect(highForeign!.breakdown.localScore).toBeLessThan(lowForeign!.breakdown.localScore);
    expect(highForeign!.cityBond).toBeLessThan(lowForeign!.cityBond);
  });

  it('薪资超限导致运营健康分下降', () => {
    const target = allTeams[0].teamId;
    const snapshots = emptySnapshots();
    snapshots[target] = {
      ...snapshots[target],
      salaryUsed: league.salarySoftCap + 3000,
      luxuryTax: 1800,
      budget: snapshots[target].budget - 1800,
    };
    const stats = Object.fromEntries(allTeams.map((team) => [team.teamId, emptyTeamStats()]));
    stats[target] = { ...emptyTeamStats(), totalLuxuryTax: 1800 };
    const overloaded = evaluateSeason(baseEvaluationInput({ teamSnapshots: snapshots, seasonStats: stats }))
      .find((score) => score.teamId === target);
    const normal = evaluateSeason(baseEvaluationInput()).find((score) => score.teamId === target);
    expect(overloaded!.operationHealth).toBeLessThan(normal!.operationHealth);
  });

  it('完整赛季从选队到结算可跑通', () => {
    const store = useGameStore;
    store.getState().setSeed('phase3-full-season');
    store.getState().selectTeam('huaibei');
    store.getState().startSeason();

    for (let round = 0; round < league.regularSeason.rounds; round += 1) {
      store.getState().prepareMatch();
      resolveAllEvents();
      store.getState().advanceRound();
    }
    expect(store.getState().stage).toBe('playoff');

    let guard = 0;
    while (store.getState().stage !== 'finished' && guard < 30) {
      store.getState().prepareMatch();
      resolveAllEvents();
      guard += 1;
    }
    expect(guard).toBeLessThan(30);

    const final = store.getState();
    expect(final.isSeasonOver).toBe(true);
    expect(final.finalResult).not.toBeNull();
    expect(final.finalResult!.scores).toHaveLength(league.teamCount);
    expect(final.playoffChampionId).not.toBeNull();
    expect(final.playoffSeries.every((series) => series.completed)).toBe(true);
    expect(final.finances[final.playoffChampionId!].playoffDividend ?? 0).toBeGreaterThan(0);
    expect(getPlayoffChampion(final.playoffSeries)).toBe(final.playoffChampionId);
  });

  it('完整赛季结算数值在相同种子下可复现', () => {
    const run = (seed: string) => {
      const store = useGameStore;
      store.getState().setSeed(seed);
      store.getState().selectTeam('fuyang');
      store.getState().startSeason();
      for (let round = 0; round < league.regularSeason.rounds; round += 1) {
        store.getState().prepareMatch();
        resolveAllEvents();
        store.getState().advanceRound();
      }
      let guard = 0;
      while (store.getState().stage !== 'finished' && guard < 30) {
        store.getState().prepareMatch();
        resolveAllEvents();
        guard += 1;
      }
      return store.getState().finalResult!;
    };
    expect(run('repeatable-season')).toEqual(run('repeatable-season'));
  });
});
