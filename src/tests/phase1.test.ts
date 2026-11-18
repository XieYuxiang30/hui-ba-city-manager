import { describe, expect, it } from 'vitest';
import { cities, league, players, tactics, teams as teamConfigs, validateConfig } from '../config';
import { createMatchEnvironment, computeTeamEfficiency, simulateMatch } from '../engine/matchSimulator';
import { allocatePlayerStats, calculateForeignUsageImpact } from '../engine/playerStatsAllocator';
import { assertForeignQuota, buildTeams, countForeignPlayers } from '../engine/playerGenerator';
import { createRng } from '../engine/rng';
import { generateSchedule } from '../engine/schedule';
import { buildStandings } from '../engine/standings';
import type { Fixture, Match, MatchEnvironment, OffensiveTactic, Team } from '../engine/types';

const TEST_SEED = 'phase1-deterministic-seed';

function makeTeams(seed: string | number = TEST_SEED): Team[] {
  return buildTeams({ seed, league, teamConfigs, cities, playerConfig: players });
}

const allTeams = makeTeams();
const teamMap = new Map(allTeams.map((team) => [team.teamId, team]));
const homeTeam = allTeams[0];
const awayTeam = allTeams[1];
const testFixture: Fixture = {
  matchId: 'TEST-R1-M1',
  round: 1,
  homeTeamId: homeTeam.teamId,
  awayTeamId: awayTeam.teamId,
};

function simulate(seed: string | number = TEST_SEED): Match {
  return simulateMatch({
    fixture: testFixture,
    home: homeTeam,
    away: awayTeam,
    homeEnvironment: createMatchEnvironment(homeTeam, true),
    awayEnvironment: createMatchEnvironment(awayTeam, false),
    league,
    tacticsConfig: tactics,
    playerConfig: players,
    rng: createRng(seed),
  });
}

function fakeMatch(home: string, away: string, homeScore: number, awayScore: number): Match {
  const neutralEnvironment: MatchEnvironment = {
    teamId: home,
    cityId: home,
    isHome: true,
    homeCourtPower: 0,
    awayPenalty: 0,
    travelCostCoeff: 0,
    climateFactor: 1,
    homeCourtLevel: '测试',
    devilTriggerActive: false,
    eventContext: { eventIds: [], isRivalry: false, isCriticalGame: false, homeWinStreak: 0, attendance: 0 },
  };
  return {
    matchId: `${home}-${away}-${homeScore}-${awayScore}`,
    round: 1,
    homeTeamId: home,
    awayTeamId: away,
    quarters: [],
    homeScore,
    awayScore,
    winnerTeamId: homeScore === awayScore ? null : homeScore > awayScore ? home : away,
    playerStats: {},
    details: {},
    environment: { home: neutralEnvironment, away: { ...neutralEnvironment, teamId: away, isHome: false } },
    tactics: {
      home: { offense: '均衡分享', defense: '换防施压' },
      away: { offense: '均衡分享', defense: '换防施压' },
    },
  };
}

describe('第 1 阶段：配置、赛程与模拟引擎', () => {
  it('单循环每队 15 场且对手不重复', () => {
    const schedule = generateSchedule(allTeams.map((team) => team.teamId), createRng(TEST_SEED));
    expect(schedule).toHaveLength(league.regularSeason.rounds);
    schedule.forEach((round) => expect(round).toHaveLength(league.teamCount / 2));

    const flat = schedule.flat();
    allTeams.forEach((team) => {
      const fixtures = flat.filter(
        (fixture) => fixture.homeTeamId === team.teamId || fixture.awayTeamId === team.teamId,
      );
      const opponents = fixtures.map((fixture) =>
        fixture.homeTeamId === team.teamId ? fixture.awayTeamId : fixture.homeTeamId,
      );
      expect(fixtures).toHaveLength(league.regularSeason.gamesPerTeam);
      expect(new Set(opponents).size).toBe(league.regularSeason.gamesPerTeam);
    });
  });

  it('积分榜按胜场、胜负关系与净胜分排序', () => {
    const ids = ['A', 'B', 'C', 'D'];
    const matches = [
      fakeMatch('A', 'B', 110, 90),
      fakeMatch('B', 'A', 100, 95),
      fakeMatch('A', 'C', 100, 80),
      fakeMatch('B', 'C', 100, 80),
      fakeMatch('C', 'D', 100, 70),
      fakeMatch('D', 'C', 70, 100),
    ];
    const standings = buildStandings(matches, ids);
    expect(standings.map((row) => row.teamId)).toEqual(['A', 'B', 'C', 'D']);
    expect(standings[0].wins).toBe(2);
    expect(standings[0].pointDiff).toBe(35);
    expect(standings[1].headToHead['A'].pointDiff).toBe(-15);
  });

  it('外援报名上限生效', () => {
    allTeams.forEach((team) => {
      expect(countForeignPlayers(team.roster)).toBe(league.roster.foreignQuotaDefault);
      expect(countForeignPlayers(team.roster)).toBeLessThanOrEqual(team.foreignQuota);
    });

    const overloaded = {
      teamId: 'overloaded',
      foreignQuota: league.roster.foreignQuotaDefault,
      roster: [0, 1, 2].map((index) => ({
        ...homeTeam.roster[index],
        playerId: `TEST-FOREIGN-${index}`,
        eligibility: 'foreign' as const,
      })),
    } as unknown as Team;
    expect(() => assertForeignQuota(overloaded, league)).toThrow(/超过报名上限/);
  });

  it('比赛比分为四节之和', () => {
    const match = simulate();
    expect(match.quarters).toHaveLength(league.simulation.quarters);
    expect(match.homeScore).toBe(match.quarters.reduce((sum, quarter) => sum + quarter.home, 0));
    expect(match.awayScore).toBe(match.quarters.reduce((sum, quarter) => sum + quarter.away, 0));
  });

  it('球员数据分配总和与球队得分一致', () => {
    const match = simulate();
    [homeTeam, awayTeam].forEach((team) => {
      const stats = match.playerStats[team.teamId];
      expect(stats).toHaveLength(team.roster.length);
      expect(stats.reduce((sum, stat) => sum + stat.points, 0)).toBe(match[`${team.teamId === homeTeam.teamId ? 'home' : 'away'}Score`]);
      expect(stats.reduce((sum, stat) => sum + stat.rebounds, 0)).toBe(league.simulation.rebounding.teamRebounds);
      expect(stats.reduce((sum, stat) => sum + stat.assists, 0)).toBe(league.simulation.rebounding.teamAssists);
    });
  });

  it('同一种子模拟结果可复现', () => {
    expect(simulate()).toEqual(simulate());
    expect(JSON.stringify(makeTeams())).toBe(JSON.stringify(makeTeams()));
  });

  it('战术克制修正生效', () => {
    const fixedDefense = '换防施压' as const;
    const fixedTeam: Team = { ...homeTeam, tactics: { ...homeTeam.tactics, defense: fixedDefense } };
    const baseContext = {
      team: fixedTeam,
      environment: createMatchEnvironment(fixedTeam, true),
      tacticsConfig: tactics,
      playerConfig: players,
      league,
    };
    const withCounter: Team = {
      ...awayTeam,
      tactics: { offense: '外援单点' as OffensiveTactic, defense: awayTeam.tactics.defense },
    };
    const withoutCounter: Team = {
      ...awayTeam,
      tactics: { offense: '均衡分享' as OffensiveTactic, defense: awayTeam.tactics.defense },
    };
    const counterDefense = computeTeamEfficiency({ ...baseContext, opponent: withCounter }).defense;
    const neutralDefense = computeTeamEfficiency({ ...baseContext, opponent: withoutCounter }).defense;
    const expectedDelta =
      (tactics.offenseVsDefense['外援单点'][fixedDefense] - tactics.offenseVsDefense['均衡分享'][fixedDefense]) *
      league.simulation.defense.tacticCounterScale;
    expect(counterDefense - neutralDefense).toBeCloseTo(expectedDelta, 6);
  });

  it('外援使用率过高时降低本土球员模拟贡献', () => {
    const overloadedRoster = homeTeam.roster.map((player) =>
      player.eligibility === 'foreign' ? { ...player, usageWeight: player.usageWeight * 20 } : { ...player },
    );
    const overloadedTeam: Team = { ...homeTeam, roster: overloadedRoster };
    const impact = calculateForeignUsageImpact(overloadedTeam, homeTeam.tactics.offense, tactics, league);
    expect(impact.foreignShare).toBeGreaterThan(league.simulation.allocator.foreignShareThreshold);
    expect(impact.localMultiplier).toBeLessThan(1);

    const withPenalty = allocatePlayerStats({
      team: overloadedTeam,
      teamScore: 100,
      offense: homeTeam.tactics.offense,
      tacticsConfig: tactics,
      league,
      impact,
    });
    const withoutPenalty = allocatePlayerStats({
      team: overloadedTeam,
      teamScore: 100,
      offense: homeTeam.tactics.offense,
      tacticsConfig: tactics,
      league,
      impact: { foreignShare: 0, localMultiplier: 1 },
    });
    const localPoints = (stats: ReturnType<typeof allocatePlayerStats>['stats']) =>
      stats
        .filter((stat) => overloadedRoster.find((player) => player.playerId === stat.playerId)?.eligibility === 'local')
        .reduce((sum, stat) => sum + stat.points, 0);
    expect(localPoints(withPenalty.stats)).toBeLessThan(localPoints(withoutPenalty.stats));
  });

  it('配置加载与类型校验通过', () => {
    expect(validateConfig()).toEqual([]);
    expect(cities).toHaveLength(16);
    expect(cities.find((city) => city.cityId === 'huaibei')?.homeCourtPower).toBe(86);
    expect(teamMap.size).toBe(16);
  });
});
