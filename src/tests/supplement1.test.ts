import { describe, expect, it } from 'vitest';
import {
  cities, league, players, recommendation, teams, tutorial, visualization,
} from '../config';
import { validateAllConfig } from '../config/validator';
import {
  buildTermCard, findTermById, getGlossaryLabels, searchGlossary,
} from '../engine/glossary';
import { createTutorialSession, getTutorialSteps } from '../engine/tutorial';
import {
  buildCalendarEntries, buildFinanceTrend, buildRadarSeries, buildRankingTrend,
  getTravelTier,
} from '../engine/visualization';
import { useGameStore } from '../store/gameStore';

function resolvePending(): void {
  let guard = 0;
  while (useGameStore.getState().pendingEvent && guard < 20) {
    const pending = useGameStore.getState().pendingEvent!;
    useGameStore.getState().resolveEvent(pending.event.options[0].optionId);
    guard += 1;
  }
}

function playRounds(seed: string, rounds: number) {
  const store = useGameStore;
  store.getState().setSeed(seed);
  store.getState().selectTeam('hefei');
  store.getState().startSeason();
  for (let round = 0; round < rounds; round += 1) {
    store.getState().prepareMatch();
    resolvePending();
    store.getState().advanceRound();
  }
  const state = store.getState();
  return {
    rankingHistory: state.rankingHistory,
    financeHistory: state.financeHistory,
    schedule: state.schedule,
    teams: state.teams,
  };
}

describe('补充改进 1/3：新手引导与信息可读性', () => {
  it('1. 教学关卡步骤顺序固定，可完整走完并标记 tutorialCompleted', () => {
    expect(getTutorialSteps().map((step) => step.stepId)).toEqual([
      'lineup', 'tactics', 'scout', 'simulation', 'review',
    ]);
    useGameStore.getState().startTutorial();
    expect(useGameStore.getState().tutorialActive).toBe(true);
    useGameStore.getState().completeTutorial();
    expect(useGameStore.getState().tutorialActive).toBe(false);
    expect(useGameStore.getState().tutorialCompleted).toBe(true);
    const save = JSON.parse(useGameStore.getState().exportSave());
    expect(save.state.tutorialCompleted).toBe(true);
  });

  it('2. 教学比赛使用固定种子、固定事件与固定四节数据', () => {
    const first = createTutorialSession();
    const second = createTutorialSession();
    expect(first.config.seed).toBe(tutorial.seed);
    expect(first.event?.eventId).toBe(tutorial.eventId);
    expect(first.match.quarters).toHaveLength(league.simulation.quarters);
    expect(first.match.quarters).toEqual(second.match.quarters);
    expect(first.economy.budget).toBe(second.economy.budget);
    expect(first.attributions).toEqual(second.attributions);
  });

  it('3. 术语词典可搜索，解释卡片含定义、系统与配置字段', () => {
    expect(searchGlossary('调节').map((term) => term.termId)).toContain('luxuryTax');
    expect(searchGlossary('homeCourt.ts').map((term) => term.termId)).toContain('devilHomeCourt');
    expect(searchGlossary('').length).toBeGreaterThanOrEqual(10);
    const card = buildTermCard(findTermById('devilHomeCourt')!);
    expect(card.definition.length).toBeGreaterThan(0);
    expect(card.systems).toContain('homeCourt.ts');
    expect(card.configFields).toContain('homeCourt.devil');
    expect(getGlossaryLabels().searchPlaceholder.length).toBeGreaterThan(0);
  });

  it('4. 推荐标签与配置一致，新手推荐满足预算与主场门槛', () => {
    expect(validateAllConfig()).toHaveLength(0);
    const levels = Object.keys(recommendation.levels);
    teams.forEach((team) => {
      expect(levels).toContain(team.recommendedFor!);
      expect(team.recommendationReason?.length).toBeGreaterThan(0);
    });
    const beginner = teams.filter((team) => team.recommendedFor === 'beginner');
    expect(beginner.map((team) => team.teamId)).toContain('hefei');
    const criteria = recommendation.beginnerCriteria;
    beginner.forEach((team) => {
      expect(team.initialBudget).toBeGreaterThanOrEqual(criteria.minBudget);
      expect(team.initialStrengthRange[0]).toBeGreaterThanOrEqual(criteria.minStrength);
      expect(team.initialStrengthRange[1]).toBeLessThanOrEqual(criteria.maxStrength);
      const city = cities.find((item) => item.cityId === team.cityId)!;
      expect(criteria.forbiddenHomeCourtLevels).not.toContain(city.homeCourtLevel);
    });
  });

  it('5. 赛程日历正确标记德比、背靠背与远途客场', () => {
    const { schedule, teams: gameTeams } = playRounds('calendar-seed', 0);
    const entries = buildCalendarEntries({ schedule, teams: gameTeams, selectedTeamId: 'hefei' });
    expect(entries).toHaveLength(league.regularSeason.rounds);
    expect(entries.some((entry) => entry.isRivalry)).toBe(true);
    expect(entries.filter((entry) => entry.isBackToBack)).toHaveLength(league.regularSeason.rounds - 1);
    expect(entries.some((entry) => getTravelTier(entry.travelCostCoeff) === 'long')).toBe(true);
    expect(entries.every((entry) => entry.travelFatigue >= 0)).toBe(true);
    expect(entries.every((entry) => ['easy', 'normal', 'hard'].includes(entry.difficultyLevel))).toBe(true);
  });

  it('6. 雷达图数据与球员七维属性一致', () => {
    const player = useGameStore.getState().teams[0].roster[0];
    const series = buildRadarSeries(player);
    expect(series.map((point) => point.key)).toEqual(players.attributeKeys);
    series.forEach((point) => {
      expect(point.value).toBe(player.attributes[point.key]);
      expect(point.label).toBe(visualization.attributeLabels[point.key]);
    });
  });

  it('7. 积分榜趋势与财务趋势在相同种子下可复现', () => {
    const first = playRounds('trend-seed', 4);
    const second = playRounds('trend-seed', 4);
    expect(first.rankingHistory).toEqual(second.rankingHistory);
    expect(first.financeHistory).toEqual(second.financeHistory);
    const ranking = buildRankingTrend(first.rankingHistory, 'hefei');
    const finance = buildFinanceTrend(first.financeHistory, 'hefei');
    expect(ranking.map((point) => point.round)).toEqual([1, 2, 3, 4]);
    expect(finance).toHaveLength(4);
    expect(finance[0]).toHaveProperty('gateRevenue');
    expect(finance[0]).toHaveProperty('sponsorIncome');
    expect(finance[0]).toHaveProperty('travelCost');
    expect(finance[0]).toHaveProperty('luxuryTax');
  });

  it('8. 存档导入后保留教学标记与趋势数据', () => {
    playRounds('save-seed', 2);
    useGameStore.getState().completeTutorial();
    const json = useGameStore.getState().exportSave();
    const before = useGameStore.getState();
    useGameStore.getState().resetSeason();
    useGameStore.getState().importSave(json);
    const after = useGameStore.getState();
    expect(after.tutorialCompleted).toBe(true);
    expect(after.rankingHistory).toEqual(before.rankingHistory);
    expect(after.financeHistory).toEqual(before.financeHistory);
    expect(after.seed).toBe('save-seed');
  });
});
