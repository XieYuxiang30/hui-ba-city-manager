import { describe, expect, it } from 'vitest';
import { cities, economy, events, homeCourt, league, playerProgress, players, tactics, teams as teamConfigs, validateConfig } from '../config';
import { settleTeamEconomy } from '../engine/economy';
import { selectEvent } from '../engine/events';
import { applyPostMatchProgress, updateSentimentAfterMatch } from '../engine/fatigueInjury';
import { buildMatchEnvironment, type MatchEnvironmentContext } from '../engine/homeCourt';
import { createMatchEnvironment, simulateMatch } from '../engine/matchSimulator';
import { buildTeams } from '../engine/playerGenerator';
import { createRng } from '../engine/rng';
import { decrementInjuries, getAvailablePlayers } from '../engine/roster';
import { useGameStore } from '../store/gameStore';
import type { Match, Team } from '../engine/types';

const SEED = 'phase2-test-seed';
const teams = buildTeams({ seed: SEED, league, teamConfigs, cities, playerConfig: players });
const teamMap = new Map(teams.map((team) => [team.teamId, team]));
const huaibei = teamMap.get('huaibei') as Team;
const suzhou = teamMap.get('suzhou') as Team;

function baseContext(home: Team = huaibei, away: Team = suzhou): MatchEnvironmentContext {
  return {
    round: 10,
    home,
    away,
    homeRecord: { wins: 5, losses: 2 },
    homeStreak: 2,
    isBackToBack: false,
    attendance: 0.8,
    isCritical: false,
    devilCooldown: 0,
  };
}

function fakeMatch(teamId: string): Match {
  return {
    matchId: 'TEST-P2',
    round: 1,
    homeTeamId: teamId,
    awayTeamId: 'opponent',
    quarters: [],
    homeScore: 100,
    awayScore: 92,
    winnerTeamId: teamId,
    playerStats: {},
    details: {},
    environment: {
      home: createMatchEnvironment(huaibei, true),
      away: createMatchEnvironment(suzhou, false),
    },
    tactics: { home: { offense: '均衡分享', defense: '换防施压' }, away: { offense: '均衡分享', defense: '换防施压' } },
  };
}

function economyInput(team: Team, isHome = true) {
  const env = buildMatchEnvironment(baseContext(), homeCourt);
  return {
    team,
    match: fakeMatch(team.teamId),
    environment: isHome ? env.home : env.away,
    economy,
    league,
    localShare: playerProgress.sentiment.localShareBaseline,
    record: { wins: 5, losses: 2 },
    injuredCount: 0,
  };
}

describe('第 2 阶段：主客场、状态、经济与事件', () => {
  it('魔鬼主场触发条件与冷却', () => {
    const active = buildMatchEnvironment(baseContext(), homeCourt);
    expect(active.devilActive).toBe(true);
    expect(active.home.devilActive).toBe(true);
    expect(active.home.devilReason).toContain('触发');

    const cooling = buildMatchEnvironment({ ...baseContext(), devilCooldown: 1 }, homeCourt);
    expect(cooling.devilActive).toBe(false);
    expect(cooling.home.devilReason).toContain('冷却');

    const lowMood = buildMatchEnvironment({ ...baseContext(), home: { ...huaibei, fanMood: 30 } }, homeCourt);
    expect(lowMood.devilActive).toBe(false);

    const collapse = buildMatchEnvironment({
      ...baseContext(),
      homeRecord: { wins: 1, losses: 8 },
    }, homeCourt);
    expect(collapse.devilActive).toBe(false);
  });

  it('差旅疲劳随 travelCostCoeff 单调变化', () => {
    const shortTrip = buildMatchEnvironment(baseContext(), homeCourt);
    const longTravelTeam: Team = {
      ...suzhou,
      city: { ...suzhou.city, travelCostCoeff: suzhou.city.travelCostCoeff + 60 },
    };
    const longTrip = buildMatchEnvironment(baseContext(huaibei, longTravelTeam), homeCourt);
    expect(longTrip.travelDistance).toBeGreaterThan(shortTrip.travelDistance);
    expect(longTrip.travelFatigue).toBeGreaterThan(shortTrip.travelFatigue);
    expect(longTrip.away.awayModifier!).toBeLessThan(shortTrip.away.awayModifier!);
  });

  it('薪资超限产生调节费', () => {
    const richTeam: Team = { ...huaibei, salaryUsed: league.salarySoftCap + 2000 };
    const result = settleTeamEconomy(economyInput(richTeam));
    expect(result.snapshot.luxuryTax).toBeGreaterThan(0);
    const normal = settleTeamEconomy(economyInput(huaibei));
    expect(normal.snapshot.luxuryTax).toBe(0);
  });

  it('本土出场占比影响赞助与城市联结', () => {
    const highLocal = settleTeamEconomy({ ...economyInput(huaibei), localShare: 0.8 });
    const lowLocal = settleTeamEconomy({ ...economyInput(huaibei), localShare: 0.3 });
    expect(highLocal.snapshot.sponsorIncome).toBeGreaterThan(lowLocal.snapshot.sponsorIncome);

    const match = fakeMatch(huaibei.teamId);
    const highBond = updateSentimentAfterMatch(huaibei, match, 0.8, playerProgress);
    const lowBond = updateSentimentAfterMatch(huaibei, match, 0.3, playerProgress);
    expect(highBond.cityBondDelta).toBeGreaterThan(lowBond.cityBondDelta);
  });

  it('事件选项至少影响两个维度', () => {
    expect(events.length).toBeGreaterThanOrEqual(20);
    expect(events.length).toBeLessThanOrEqual(60);
    events.forEach((event) => {
      event.options.forEach((option) => {
        const dimensions = Object.values(option.effects).filter((value) => value !== 0);
        expect(dimensions.length).toBeGreaterThanOrEqual(2);
      });
    });
  });

  it('疲劳按出场时间累积，休息可恢复', () => {
    const match = simulateMatch({
      fixture: { matchId: 'TEST-FATIGUE', round: 1, homeTeamId: huaibei.teamId, awayTeamId: suzhou.teamId },
      home: huaibei,
      away: suzhou,
      homeEnvironment: createMatchEnvironment(huaibei, true),
      awayEnvironment: createMatchEnvironment(suzhou, false),
      league,
      tacticsConfig: tactics,
      playerConfig: players,
      rng: createRng(SEED),
      playerProgress,
    });
    const played = applyPostMatchProgress({
      team: huaibei,
      match,
      stats: match.playerStats[huaibei.teamId],
      isHome: true,
      isBackToBack: false,
      devilActive: false,
      config: playerProgress,
      rng: createRng(SEED),
    });
    const rested = applyPostMatchProgress({
      team: huaibei,
      match,
      stats: [],
      isHome: true,
      isBackToBack: false,
      devilActive: false,
      config: playerProgress,
      rng: createRng(SEED),
    });
    expect(played.changes.some((change) => change.fatigueDelta > 0)).toBe(true);
    expect(rested.changes.some((change) => change.fatigueDelta < 0)).toBe(true);
  });

  it('伤病产生缺阵场次并在恢复后回归', () => {
    const match = simulateMatch({
      fixture: { matchId: 'TEST-INJURY', round: 1, homeTeamId: huaibei.teamId, awayTeamId: suzhou.teamId },
      home: huaibei,
      away: suzhou,
      homeEnvironment: createMatchEnvironment(huaibei, true),
      awayEnvironment: createMatchEnvironment(suzhou, false),
      league,
      tacticsConfig: tactics,
      playerConfig: players,
      rng: createRng(SEED),
      playerProgress,
    });
    const limitedStats = match.playerStats[huaibei.teamId].map((stat, index) => ({
      ...stat,
      minutes: index === 0 ? stat.minutes : 0,
    }));
    const result = applyPostMatchProgress({
      team: huaibei,
      match,
      stats: limitedStats,
      isHome: true,
      isBackToBack: false,
      devilActive: false,
      config: playerProgress,
      rng: createRng(SEED),
      extraInjuryRisk: 1,
    });
    const injured = result.team.roster.filter((player) => player.injuredGamesRemaining > 0);
    expect(injured.length).toBeGreaterThan(0);
    expect(getAvailablePlayers(result.team).some((player) => player.playerId === injured[0].playerId)).toBe(false);
    let recovered = result.team;
    for (let index = 0; index < playerProgress.injury.maxGames; index += 1) {
      recovered = decrementInjuries(recovered);
    }
    expect(getAvailablePlayers(recovered).some((player) => player.playerId === injured[0].playerId)).toBe(true);
  });

  it('主场收入随市场体量与上座率变化', () => {
    const smallMarket = settleTeamEconomy(economyInput(huaibei));
    const bigMarket = settleTeamEconomy(economyInput({ ...huaibei, cityMarket: huaibei.cityMarket + 50, city: { ...huaibei.city, marketSize: huaibei.city.marketSize + 50 } }));
    expect(bigMarket.snapshot.gateRevenue).toBeGreaterThan(smallMarket.snapshot.gateRevenue);

    const lowAttendance = settleTeamEconomy({ ...economyInput(huaibei), attendance: 0.4 });
    const highAttendance = settleTeamEconomy({ ...economyInput(huaibei), attendance: 0.9 });
    expect(highAttendance.snapshot.gateRevenue).toBeGreaterThan(lowAttendance.snapshot.gateRevenue);
  });

  it('主客场总修正受限，魔鬼主场额外修正不超过 5 点', () => {
    const active = buildMatchEnvironment(baseContext(), homeCourt);
    const inactive = buildMatchEnvironment({ ...baseContext(), devilCooldown: 1 }, homeCourt);
    const cap = homeCourt.caps.efficiencyDivisor * homeCourt.caps.maxModifierRate;
    expect(Math.abs(active.home.homeModifier!)).toBeLessThanOrEqual(cap);
    expect(Math.abs(active.away.awayModifier!)).toBeLessThanOrEqual(cap);
    expect(active.home.homeModifier! - inactive.home.homeModifier!).toBeLessThanOrEqual(homeCourt.caps.devilExtraCap);
  });

  it('事件选择遵守冷却', () => {
    const values = {
      round: 10, isHome: true, isAway: false, devilActive: true, isRivalry: false,
      isBackToBack: false, isCritical: false, travelDistance: 50, climateFactor: 1,
      winRate: 0.6, streak: 2, streakAbs: 2, fanMood: 80, cityBond: 80, budget: 10000,
      injuredCount: 0, foreignShare: 0.3, localShare: 0.6, hasCultureTag: [], region: '皖北',
      opponentRegion: '皖北', won: false, pointDiff: 0, attendance: 0.8,
    };
    const allCooling = Object.fromEntries(events.map((event) => [event.eventId, 1]));
    expect(selectEvent({ values, phase: 'pre', cooldowns: allCooling, eventConfig: events, rng: createRng(SEED) })).toBeNull();

    const onlyDevil = Object.fromEntries(events.map((event) => [event.eventId, event.eventId === 'devil_night' ? 0 : 1]));
    const selected = selectEvent({ values, phase: 'pre', cooldowns: onlyDevil, eventConfig: events, rng: createRng(SEED) });
    expect(selected?.eventId).toBe('devil_night');
  });

  it('常规赛状态机可完整走完 15 轮', () => {
    const store = useGameStore;
    store.getState().setSeed('ui-flow-test');
    store.getState().selectTeam('huaibei');
    store.getState().startSeason();

    for (let round = 1; round <= league.regularSeason.rounds; round += 1) {
      store.getState().prepareMatch();
      let guard = 0;
      while (store.getState().pendingEvent && guard < 10) {
        const pending = store.getState().pendingEvent;
        expect(pending).not.toBeNull();
        store.getState().resolveEvent(pending!.event.options[0].optionId);
        guard += 1;
      }
      expect(guard).toBeLessThan(10);
      expect(store.getState().lastSettlement?.match.round).toBe(round);
      store.getState().advanceRound();
    }

    const finalState = store.getState();
    expect(finalState.matches).toHaveLength(league.regularSeason.rounds * (league.teamCount / 2));
    expect(finalState.standings.every((row) => row.gamesPlayed === league.regularSeason.gamesPerTeam)).toBe(true);
    expect(finalState.regularSeasonComplete).toBe(true);
    expect(finalState.stage).toBe('playoff');
  });

  it('新增配置通过统一校验', () => {
    expect(validateConfig()).toEqual([]);
  });
});
