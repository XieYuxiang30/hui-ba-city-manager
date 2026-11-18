import { describe, expect, it } from 'vitest';
import {
  aiConfig, balance, cities, difficulty as difficultyConfig, eventTemplates,
  events as eventConfig, evaluation as evaluationConfig, economy,
  league, players, roster2026, seasonGoals, situations, tactics, teams as teamConfigs,
} from '../config';
import { formatValidationIssues, validateAllConfig } from '../config/validator';
import {
  createForeignMarket, decideMidseasonPlan, getDerbyAdjustment, getTargetingAdjustment,
  placeBid, resolveMarket,
} from '../engine/aiManager';
import {
  buildImprovedBalanceReport, emptyStrategyRecords,
  renderAsciiHistogram, renderAsciiScatter, renderImprovedBalanceMarkdown,
  type ImprovedBalanceSample,
} from '../engine/balanceImproved';
import {
  getDifficultyPreset, getEventWeightModifier, resolveForeignPremium,
  resolveInitialBudget, resolveSalarySoftCap,
} from '../engine/difficulty';
import { evaluateSeason } from '../engine/evaluation';
import { selectEvent } from '../engine/events';
import { generateEvents } from '../engine/eventGenerator';
import { collectGoalMetrics, evaluateAllGoals, evaluateGoal, sumGoalRewards } from '../engine/goals';
import { buildTeams } from '../engine/playerGenerator';
import { createRng, deriveSeed } from '../engine/rng';
import { createSaveFile, parseSave, serializeSave } from '../engine/saveManager';
import { buildSeasonSchedule } from '../engine/season';
import { buildStandings } from '../engine/standings';
import { useGameStore } from '../store/gameStore';
import type {
  AIStrategy, EconomySnapshot, EventContextValues, ForeignBid, ForeignMarket,
  TemplatedEventDefinition, Team,
} from '../engine/types';

const SEED = 'improvement-3-seed';
const teams = buildTeams({
  seed: SEED, league, teamConfigs, cities, playerConfig: players, rosterConfig: roster2026,
});
const standings = buildStandings([], teams.map((team) => team.teamId));

function withStrategy(team: Team, strategy: AIStrategy): Team {
  return { ...team, aiStrategy: strategy };
}

describe('改进阶段 3/3：AI 竞争、难度与工程健壮性', () => {
  it('1. AI 策略分化：激进型更愿追外援且出价更高，稳健型保留更多薪资空间', () => {
    const base = {
      ...teams[0],
      roster: teams[0].roster.filter((player) => player.eligibility !== 'foreign'),
    };
    const aggressive = decidePlan(base, 'aggressive');
    const steady = decidePlan(base, 'steady');
    const local = decidePlan(base, 'local');
    expect(aggressive.wantsForeign).toBe(true);
    expect(aggressive.maxBid).toBeGreaterThan(steady.maxBid);
    expect(aggressive.acceptLuxuryTax).toBe(true);
    expect(steady.acceptLuxuryTax).toBe(false);
    expect(steady.reserveSpace).toBeGreaterThan(aggressive.reserveSpace);
    expect(local.wantsForeign).toBe(false);
  });

  it('2. 外援市场：出价高者得，超出薪资空间的报价无效', () => {
    const teamA = { ...teams[0], teamId: 'bid-a', name: '报价队 A' };
    const teamB = { ...teams[1], teamId: 'bid-b', name: '报价队 B' };
    const target = {
      targetId: 'fm-test-1', label: '外援目标 A-8', roleType: 'foreignBig' as const,
      eligibility: 'foreign' as const, attributes: teams[0].roster[0].attributes,
      basePrice: 1000, requestedSalary: 900,
    };
    const bids: ForeignBid[] = [
      { teamId: 'bid-a', targetId: target.targetId, amount: 1500, affordable: true, strategy: 'aggressive' },
      { teamId: 'bid-b', targetId: target.targetId, amount: 2000, affordable: false, strategy: 'aggressive' },
    ];
    const market: ForeignMarket = {
      round: 8, targets: [target], bids, resolved: false, results: [],
    };
    const cappedBid = placeBid({ market, team: teamA, targetId: target.targetId, amount: 5000, salarySoftCap: league.salarySoftCap });
    expect(cappedBid.bids.find((bid) => bid.teamId === 'bid-a')?.affordable).toBe(false);
    const result = resolveMarket({ market, teams: [teamA, teamB], playerConfig: players, config: aiConfig, seed: SEED });
    expect(result.market.results[0].winnerTeamId).toBe('bid-a');
    expect(result.teams[0].roster.length).toBe(teamA.roster.length + 1);
    expect(result.teams[0].salaryUsed).toBe(teamA.salaryUsed + 900);
    expect(result.teams[0].budget).toBe(teamA.budget - 1500);
  });

  it('3. 玩家 3 连胜后触发针对性调整，且选择克制常用战术的防守', () => {
    const opponent = withStrategy(teams[1], 'balanced');
    const base = {
      playerTeamId: teams[0].teamId,
      opponent,
      playerTactics: { offense: '外援单点' as const, defense: '换防施压' as const },
      playerCommonTactic: '外援单点' as const,
      playerCommonDefense: '换防施压' as const,
      playerForeignInjured: false,
      config: aiConfig,
      tacticsConfig: tactics,
    };
    const active = getTargetingAdjustment({ ...base, playerWinStreak: 3 });
    const inactive = getTargetingAdjustment({ ...base, playerWinStreak: 2 });
    expect(active.active).toBe(true);
    expect(active.marker).toContain('针对性调整');
    expect(active.tactics?.defense).toBe(
      Object.entries(tactics.offenseVsDefense['外援单点']).sort((a, b) => a[1] - b[1])[0][0],
    );
    expect(active.offenseModifier).toBeGreaterThan(0);
    expect(inactive.active).toBe(false);
    expect(inactive.marker).toBe('');
  });

  it('4. 德比战 AI 获得士气与对抗强度修正，非德比不生效', () => {
    const hefei = teams.find((team) => team.teamId === 'hefei')!;
    const wuhu = teams.find((team) => team.teamId === 'wuhu')!;
    const chizhou = teams.find((team) => team.teamId === 'chizhou')!;
    const derby = getDerbyAdjustment({ team: hefei, opponent: wuhu, config: aiConfig });
    const normal = getDerbyAdjustment({ team: hefei, opponent: chizhou, config: aiConfig });
    expect(derby.active).toBe(true);
    expect(derby.moraleBonus).toBeGreaterThan(0);
    expect(derby.physicalityBonus).toBeGreaterThan(0);
    expect(derby.efficiencyModifier).toBeLessThanOrEqual(
      aiConfig.derby.aiEfficiencyModifier,
    );
    expect(normal.active).toBe(false);
    expect(normal.moraleBonus).toBe(0);
  });

  it('5. 三档难度按配置改变薪资帽、外援溢价、初始预算与事件权重', () => {
    const caps = ['easy', 'normal', 'hard'].map((id) =>
      resolveSalarySoftCap(league, difficultyConfig, id as 'easy' | 'normal' | 'hard'));
    const premiums = ['easy', 'normal', 'hard'].map((id) =>
      resolveForeignPremium(players, difficultyConfig, id as 'easy' | 'normal' | 'hard'));
    const budgets = ['easy', 'normal', 'hard'].map((id) =>
      resolveInitialBudget(teamConfigs[0], difficultyConfig, id as 'easy' | 'normal' | 'hard'));
    expect(caps[0]).toBeGreaterThan(caps[1]);
    expect(caps[1]).toBeGreaterThan(caps[2]);
    expect(premiums[0]).toBeGreaterThan(premiums[1]);
    expect(premiums[2]).toBeLessThan(premiums[1]);
    expect(budgets[0]).toBeGreaterThan(budgets[1]);
    expect(budgets[1]).toBeGreaterThan(budgets[2]);
    expect(getEventWeightModifier(difficultyConfig, 'easy', '舆论'))
      .toBeLessThan(getEventWeightModifier(difficultyConfig, 'hard', '舆论'));
    expect(getDifficultyPresetValue('hard')).toBeGreaterThan(getDifficultyPresetValue('normal'));
  });

  it('6. 处境标签影响初始球迷情绪、城市联结与赛季目标', () => {
    const delta = situations.profiles.highExpectationHighBudget;
    const hefei = teamConfigs.find((team) => team.teamId === 'hefei')!;
    expect(hefei.situationTag).toBe('highExpectationHighBudget');
    expect(hefei.seasonGoals).toEqual(['topFour', 'noLuxuryTax']);
    expect(delta.fanMoodDelta).toBeLessThan(0);
    useGameStore.getState().setDifficulty('normal');
    const stored = useGameStore.getState().teams.find((team) => team.teamId === 'hefei')!;
    expect(stored.fanMood).toBe(Math.max(0, hefei.initialFanMood + delta.fanMoodDelta));
    expect(stored.cityBond).toBe(Math.min(100, hefei.initialCityBond + delta.cityBondDelta));
    expect(stored.seasonGoals).toEqual(hefei.seasonGoals);
    expect(delta.negativeEventWeight).toBeGreaterThan(1);
  });

  it('7. 赛季目标完成情况可计算并进入结算评级与奖励', () => {
    const result = evaluateGoal(seasonGoals.goals.localShare60, 0.65);
    expect(result.completed).toBe(true);
    expect(result.budgetReward).toBe(seasonGoals.goals.localShare60.reward.budget);
    const metrics = collectGoalMetrics({ standings, teams, seasonStats: {} });
    const results = evaluateAllGoals({
      goalsByTeam: { [teams[0].teamId]: ['localShare60', 'noLuxuryTax'] },
      metricsByTeam: { [teams[0].teamId]: { ...metrics[teams[0].teamId], localShare: 0.65, luxuryTax: 0 } },
    }, seasonGoals);
    expect(results[teams[0].teamId].every((item) => item.completed)).toBe(true);
    expect(sumGoalRewards(results[teams[0].teamId]).gradeBonus).toBeCloseTo(3.5, 2);
    const snapshot = Object.fromEntries(teams.map((team) => [team.teamId, {
      budget: team.budget, salaryUsed: team.salaryUsed, gateRevenue: 0, sponsorIncome: 0,
      operatingCost: 0, netCashFlow: 0, travelCost: 0, luxuryTax: 0, attendance: 0,
      localShare: 0.7, playoffDividend: 0,
    } as EconomySnapshot]));
    const baseInput = {
      standings,
      teamSnapshots: snapshot,
      teams,
      seasonStats: {},
      foreignShare: {},
      playoffRound: {},
      initialBudgets: Object.fromEntries(teams.map((team) => [team.teamId, team.budget])),
      economy,
      config: evaluationConfig,
      league,
    };
    const plain = evaluateSeason(baseInput)[0];
    const withGoals = evaluateSeason({
      ...baseInput,
      goalContext: { resultsByTeam: { [teams[0].teamId]: results[teams[0].teamId] } },
    })[0];
    expect(withGoals.total).toBeCloseTo(plain.total + 3.5, 2);
    expect(withGoals.breakdown.goalBonus).toBeCloseTo(3.5, 2);
    expect(withGoals.breakdown.goals).toHaveLength(2);
  });

  it('8. 同一种子下球员属性、事件顺序与赛程主客场分布可复现', () => {
    const other = buildTeams({
      seed: SEED, league, teamConfigs, cities, playerConfig: players, rosterConfig: roster2026,
    });
    expect(other.map((team) => team.roster)).toEqual(teams.map((team) => team.roster));
    expect(buildSeasonSchedule(SEED, teams, 0.12)).toEqual(buildSeasonSchedule(SEED, other, 0.12));
    expect(buildSeasonSchedule(SEED, teams, 0.12)).not.toEqual(
      buildSeasonSchedule(`${SEED}-other`, teams, 0.12),
    );
    const values: EventContextValues = {
      round: 3, isHome: true, isAway: false, devilActive: false, isRivalry: false,
      isBackToBack: false, isCritical: false, travelDistance: 40, climateFactor: 1,
      winRate: 0.5, streak: 0, streakAbs: 0, fanMood: 50, cityBond: 50, budget: 1000,
      injuredCount: 0, foreignShare: 0.3, localShare: 0.6, hasCultureTag: [],
      cityId: 'hefei', region: '皖中', opponentRegion: '皖南', won: true, pointDiff: 4,
      attendance: 0.7,
    };
    const generated = generateEvents(eventConfig as TemplatedEventDefinition[], eventTemplates);
    const pick = () => selectEvent({
      values, phase: 'pre', cooldowns: {}, eventConfig: generated,
      rng: createRng(deriveSeed(SEED, 'repro:pre')), orderSeed: deriveSeed(SEED, 'repro:order'),
    })?.eventId;
    expect(pick()).toBe(pick());
  });

  it('9. 配置热校验捕获字段缺失、数值越界与引用不一致', () => {
    expect(validateAllConfig()).toHaveLength(0);
    const brokenTeams = teamConfigs.map((team) => team.teamId === 'hefei'
      ? { ...team, initialBudget: -100, aiStrategy: 'unknown' as AIStrategy, cityId: 'missing-city' }
      : team);
    const teamIssues = validateAllConfig({ teams: brokenTeams });
    expect(teamIssues.some((issue) => issue.field.includes('initialBudget'))).toBe(true);
    expect(teamIssues.some((issue) => issue.field.includes('aiStrategy'))).toBe(true);
    expect(teamIssues.some((issue) => issue.field.includes('cityId'))).toBe(true);
    const brokenDifficulty = JSON.parse(JSON.stringify(difficultyConfig));
    brokenDifficulty.levels.easy.salarySoftCapMultiplier = -1;
    expect(validateAllConfig({ difficulty: brokenDifficulty })
      .some((issue) => issue.file.includes('difficulty.json'))).toBe(true);
    const brokenEvents = eventConfig.map((event) => event.eventId === 'derby_week'
      ? { ...event, cityNarrative: 'missing-city' } : event);
    const eventIssues = validateAllConfig({ events: brokenEvents });
    expect(eventIssues.some((issue) => issue.field.includes('cityNarrative'))).toBe(true);
    expect(formatValidationIssues(teamIssues)).toContain('src/config/teams.json');
  });

  it('10. 事件模板生成的事件与手写事件结构一致', () => {
    const templated = eventConfig.filter((event) => (event as TemplatedEventDefinition).templateId);
    expect(templated.length).toBeGreaterThanOrEqual(10);
    const generated = generateEvents(eventConfig as TemplatedEventDefinition[], eventTemplates);
    templated.forEach((raw) => {
      const generatedEvent = generated.find((event) => event.eventId === raw.eventId)!;
      expect(Object.keys(generatedEvent).sort()).toEqual(
        Object.keys(raw).filter((key) => key !== 'templateId' && key !== 'params').sort(),
      );
      expect(generatedEvent.options).toEqual(raw.options);
    });
    const derby = generated.find((event) => event.eventId === 'derby_week')!;
    expect(derby.title).toBe(eventTemplates.templates.find((item) => item.templateId === 'derbyWeek')!.title);
  });

  it('11. 平衡脚本统计包含分布图与散点且可复现', () => {
    const sample: ImprovedBalanceSample = {
      seed: 'balance-sample',
      scores: teams.slice(0, 4).map((team, index) => ({
        teamId: team.teamId, grade: index < 2 ? 'A' : 'B', total: 60 + index,
        salaryOver: index === 0, localShare: 0.6 + index * 0.1,
      })),
      devilGames: 10, devilHomeWins: 8,
      championStrategy: 'balanced',
      strategyRecords: {
        ...emptyStrategyRecords(),
        balanced: { wins: 12, games: 20 },
        aggressive: { wins: 8, games: 20 },
      },
    };
    const report = buildImprovedBalanceReport([sample], balance);
    expect(buildImprovedBalanceReport([sample], balance)).toEqual(report);
    expect(report.gradeDistribution.A).toBe(2);
    expect(report.salaryOverRatio).toBeCloseTo(0.25, 2);
    expect(report.devilWinRate).toBeCloseTo(0.8, 2);
    expect(report.strategyWinRates.balanced).toBeCloseTo(0.6, 2);
    const markdown = renderImprovedBalanceMarkdown(report, balance, [{ x: 0.6, y: 60 }, { x: 0.9, y: 72 }]);
    expect(markdown).toContain('评级分布');
    expect(markdown).toContain('本土占比 × 综合评级相关性散点');
    expect(markdown).toContain('AI 策略胜率对比');
    expect(markdown).toContain('调参建议');
    expect(renderAsciiHistogram([{ label: 'A', value: 4 }])[0]).toContain('####');
    expect(renderAsciiScatter([{ x: 1, y: 2 }]).length).toBeGreaterThan(10);
  });

  it('12. 存档导入导出后状态完整、种子一致且可继续模拟', () => {
    const state = {
      seed: SEED, currentRound: 5, teams, finances: {}, eventLog: ['note'],
      standings, matches: [], cooldowns: {}, foreignMarket: null,
      replayLog: [], aiState: { plans: {} },
    };
    const save = createSaveFile({
      seed: SEED, difficulty: 'hard', state, savedAt: '2026-01-01T00:00:00.000Z',
    });
    const loaded = parseSave(serializeSave(save));
    expect(loaded.seed).toBe(SEED);
    expect(loaded.difficulty).toBe('hard');
    expect(loaded.state.teams).toEqual(teams);
    expect(buildSeasonSchedule(loaded.seed, teams as Team[])).toEqual(buildSeasonSchedule(SEED, teams));
    expect(() => parseSave('{not json')).toThrow();
    expect(() => parseSave(JSON.stringify({ ...save, version: 99 }))).toThrow();
  });

  it('13. 外援市场由种子生成且 AI 会围绕同一目标竞逐', () => {
    const input = {
      seed: SEED, round: aiConfig.market.openRound, teams, standings,
      salarySoftCap: league.salarySoftCap, config: aiConfig, playerConfig: players,
      playerTeamId: teams[0].teamId,
    };
    const marketA = createForeignMarket(input);
    const marketB = createForeignMarket(input);
    expect(marketA).toEqual(marketB);
    expect(marketA.targets).toHaveLength(aiConfig.market.targetCount);
    expect(marketA.bids.every((bid) => bid.teamId !== teams[0].teamId)).toBe(true);
    expect(marketA.bids.every((bid) => Boolean(bid.strategy))).toBe(true);
  });

  it('14. 商店导出/导入保留难度、种子与复盘时间线', () => {
    useGameStore.getState().setSeed('save-store-seed');
    useGameStore.getState().setDifficulty('easy');
    useGameStore.getState().startSeason();
    const before = useGameStore.getState();
    const json = before.exportSave();
    useGameStore.getState().resetSeason();
    useGameStore.getState().importSave(json);
    const after = useGameStore.getState();
    expect(after.seed).toBe('save-store-seed');
    expect(after.difficulty).toBe('easy');
    expect(after.teams).toHaveLength(16);
    expect(after.replayLog).toEqual(before.replayLog);
    expect(after.effectiveSalaryCap).toBe(
      resolveSalarySoftCap(league, difficultyConfig, 'easy'),
    );
  });
});

function decidePlan(team: Team, strategy: AIStrategy) {
  return decideMidseasonPlan({
    team: withStrategy(team, strategy),
    standings,
    salarySoftCap: league.salarySoftCap,
    config: aiConfig,
  });
}

function getDifficultyPresetValue(id: 'easy' | 'normal' | 'hard'): number {
  return getDifficultyPreset(difficultyConfig, id).aiStrength;
}
