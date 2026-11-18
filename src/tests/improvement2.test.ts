import { describe, expect, it } from 'vitest';
import {
  cities, contracts, economy, events as eventConfig, facilities, fanOperations, league,
  mediaRelations, narrativeChains, playerProgress, players, roster2026, teams as teamConfigs,
} from '../config';
import {
  buyoutPlayer, checkRoleCommitment, computeRenewalAsk, negotiateRenewal,
} from '../engine/contracts';
import { settleTeamEconomy, type EconomyInput } from '../engine/economy';
import { buildEconomyAttribution } from '../engine/economyAttribution';
import { selectEvent } from '../engine/events';
import { getFacilityEffects, upgradeFacility } from '../engine/facilities';
import { runFanOperation } from '../engine/fanOperations';
import { computeFatigueGain } from '../engine/fatigueInjury';
import { applyMediaChoice } from '../engine/mediaRelations';
import { createMatchEnvironment } from '../engine/matchSimulator';
import {
  applyPersonalStoryOption, isChainDue, selectPersonalStory, setNarrativeFlag,
} from '../engine/narratives';
import { buildTeams } from '../engine/playerGenerator';
import { createRng } from '../engine/rng';
import type { EventContextValues, Team } from '../engine/types';

const SEED = 'improvement-2-seed';
const teams = buildTeams({
  seed: SEED, league, teamConfigs, cities, playerConfig: players, rosterConfig: roster2026,
});
const home = teams[0];
const away = teams[1];

function values(overrides: Partial<EventContextValues> = {}): EventContextValues {
  return {
    round: 1, isHome: true, isAway: false, devilActive: false, isRivalry: false,
    isBackToBack: false, isCritical: false, travelDistance: 40, climateFactor: 1,
    winRate: 0.5, streak: 0, streakAbs: 0, fanMood: 50, cityBond: 50, budget: 1000,
    injuredCount: 0, foreignShare: 0.3, localShare: 0.6, hasCultureTag: [],
    cityId: 'huaibei', region: 'north', opponentRegion: 'south', won: true, pointDiff: 4,
    attendance: 0.7, ...overrides,
  };
}

describe('改进阶段 2/3：运营深度与叙事张力', () => {
  it('决策归因复用 economy 公式，因子可追溯', () => {
    const environment = createMatchEnvironment(home, true);
    const input: EconomyInput = {
      team: home, match: {} as EconomyInput['match'], environment, economy, league,
      localShare: 0.6, record: { wins: 5, losses: 2 }, injuredCount: 1,
      facilityAttendanceBonus: 0.02,
    };
    const snapshot = settleTeamEconomy(input).snapshot;
    const attribution = buildEconomyAttribution(input);
    const gate = attribution.find((item) => item.category === 'gateRevenue')!;
    expect(gate.delta).toBeCloseTo(snapshot.gateRevenue, 2);
    expect(gate.factors.map((factor) => factor.name)).toContain('attendance');
    expect(gate.factors.map((factor) => factor.name)).toContain('fanMood');
    const net = attribution.find((item) => item.category === 'netCashFlow')!;
    expect(net.delta).toBeCloseTo(snapshot.netCashFlow, 2);
  });

  it('设施升级降低疲劳累积且效果随等级变化', () => {
    const levelZero = getFacilityEffects(undefined, facilities);
    const levelThree = getFacilityEffects({ training: 3, medical: 3, atmosphere: 3 }, facilities);
    expect(levelThree.fatigueMultiplier).toBeLessThan(levelZero.fatigueMultiplier);
    expect(levelThree.growthMultiplier).toBeGreaterThan(levelZero.growthMultiplier);
    expect(levelThree.injuryMultiplier).toBeLessThan(levelZero.injuryMultiplier);
    expect(levelThree.recoveryMultiplier).toBeGreaterThan(levelZero.recoveryMultiplier);
    expect(levelThree.attendanceBonus).toBeGreaterThan(0);
    expect(levelThree.devilThresholdReduction).toBeGreaterThan(0);
    const player = home.roster[0];
    const baseFatigue = computeFatigueGain(player, 30, 1, playerProgress);
    const trainedFatigue = computeFatigueGain(player, 30, 1, playerProgress, undefined, levelThree);
    expect(trainedFatigue).toBeLessThan(baseFatigue);
    const upgraded = upgradeFacility(home, 'training', facilities, 0);
    expect(upgraded.success).toBe(true);
    expect(upgraded.team.facilities!.training).toBe(1);
    expect(upgraded.cooldown).toBe(facilities.upgradeCooldownRounds);
  });

  it('球迷运营有冷却且连续使用效果减半', () => {
    const first = runFanOperation(home, 'home_event', fanOperations, {}, {});
    expect(first.success).toBe(true);
    expect(first.effectScale).toBe(1);
    const second = runFanOperation(first.team, 'home_event', fanOperations, first.cooldowns, first.uses);
    expect(second.success).toBe(false);
    expect(second.team.fanMood).toBe(first.team.fanMood);
    const third = runFanOperation(first.team, 'home_event', fanOperations, {}, first.uses);
    expect(third.success).toBe(true);
    expect(third.effectScale).toBe(fanOperations.diminishFactor);
    expect(third.team.fanMood - first.team.fanMood).toBeLessThan(first.team.fanMood - home.fanMood);
  });

  it('媒体关系三选项各有一正一负，无无脑最优解', () => {
    mediaRelations.options.forEach((option) => {
      const values = [option.effects.ownMorale, option.effects.opponentMorale, option.effects.fanMood];
      expect(values.some((value) => value > 0)).toBe(true);
      expect(values.some((value) => value < 0)).toBe(true);
    });
    const result = applyMediaChoice(home, away, 'tough', mediaRelations)!;
    expect(result.option.effects.ownMorale).toBeGreaterThan(0);
    expect(result.option.effects.opponentMorale).toBeLessThan(0);
    expect(result.team.roster[0].morale).toBeGreaterThan(home.roster[0].morale);
    expect(result.opponent.roster[0].morale).toBeLessThan(away.roster[0].morale);
  });

  it('续约谈判谈成薪资上涨，失败则士气下降', () => {
    const player = home.roster[0];
    const asking = computeRenewalAsk(player, 18, 60, contracts);
    expect(asking).toBeGreaterThan(player.contract.annualSalary);
    const accepted = negotiateRenewal(player, asking, 'accept', contracts, createRng('accept'));
    expect(accepted.success).toBe(true);
    expect(accepted.salary).toBe(asking);
    let failed = false;
    for (let seed = 0; seed < 30 && !failed; seed += 1) {
      failed = negotiateRenewal(player, asking, 'press', contracts, createRng(`press-${seed}`)).failed;
    }
    expect(failed).toBe(true);
    const pressed = negotiateRenewal(player, asking, 'press', contracts, createRng('press-0'));
    if (pressed.failed) {
      expect(pressed.player.morale).toBeLessThan(player.morale);
    }
  });

  it('本土角色承诺违约触发士气惩罚与更衣室事件标识', () => {
    const player = home.roster[0];
    const check = checkRoleCommitment(
      player, 18,
      { playerId: player.playerId, minMinutes: contracts.commitment.minutesThreshold, promisedRound: 1 },
      contracts,
    );
    expect(check?.breached).toBe(true);
    expect(check?.moralePenalty).toBe(contracts.commitment.moralePenalty);
    expect(check?.eventId).toBe(contracts.commitment.lockerRoomEventId);
    const satisfied = checkRoleCommitment(
      player, 30,
      { playerId: player.playerId, minMinutes: contracts.commitment.minutesThreshold, promisedRound: 1 },
      contracts,
    );
    expect(satisfied?.breached).toBe(false);
  });

  it('买断释放薪资空间且损失预算', () => {
    const foreign = home.roster.find((player) => player.eligibility === 'foreign') ?? home.roster[0];
    const result = buyoutPlayer(home, foreign.playerId, contracts);
    expect(result.success).toBe(true);
    expect(result.releasedSalary).toBe(foreign.contract.annualSalary);
    expect(result.team.salaryUsed).toBeLessThan(home.salaryUsed);
    expect(result.team.budget).toBeLessThan(home.budget);
    expect(result.team.fanMood).toBeLessThan(home.fanMood);
    expect(result.team.roster.some((player) => player.playerId === foreign.playerId)).toBe(false);
  });

  it('事件链第二环在设定轮次后触发，隐藏 flag 正确写入', () => {
    const chain = narrativeChains.chains[0];
    const flagged: Team = setNarrativeFlag(home, chain.flag);
    expect(flagged.eventFlags?.[chain.flag]).toBe(true);
    expect(isChainDue(chain, 1, 1 + chain.delayRounds - 1)).toBe(false);
    expect(isChainDue(chain, 1, 1 + chain.delayRounds)).toBe(true);
    expect(eventConfig.some((event) => event.eventId === chain.nextEventId)).toBe(true);
  });

  it('城市叙事线事件优先在对应城市主场轮次触发', () => {
    const narrative = narrativeChains.cityNarratives.find((entry) => entry.cityId === 'huaibei')!;
    const selected = Array.from({ length: 20 }, (_, index) => selectEvent({
      values: values({ cityId: 'huaibei', isHome: true }), phase: 'pre', cooldowns: {},
      eventConfig, rng: createRng(`city-${index}`),
    }));
    expect(selected.every((event) => event?.cityNarrative === 'huaibei')).toBe(true);
    expect(selected.every((event) => narrative.eventIds.includes(event!.eventId))).toBe(true);
  });

  it('球员个人故事线影响球员状态与球队士气', () => {
    const player = { ...home.roster[0], morale: 45, fatigue: 30 };
    const story = selectPersonalStory(player, 10, narrativeChains, createRng('story'))!;
    expect(story).not.toBeNull();
    const result = applyPersonalStoryOption(player, home, story, story.options[0].optionId);
    expect(result.player.morale).not.toBe(player.morale);
    expect(result.team.roster.some((item) => item.morale !== home.roster.find((r) => r.playerId === item.playerId)!.morale))
      .toBe(true);
  });
});
