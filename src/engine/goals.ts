import type {
  GoalResult, SeasonGoal, SeasonGoalConfig, StandingRow, Team, TeamSeasonStats,
} from './types';

export interface GoalMetricInput {
  standings: StandingRow[];
  teams: Team[];
  seasonStats: Record<string, TeamSeasonStats>;
  defaultRank?: number;
}

function emptyStats(): TeamSeasonStats {
  return {
    homeGames: 0, homeWins: 0, homeRevenue: 0, homeAttendance: 0,
    devilActivations: 0, positiveEvents: 0, injuredGames: 0, totalLuxuryTax: 0,
    playoffDividend: 0, localShareSum: 0, trackedGames: 0,
  };
}

export function collectGoalMetrics(input: GoalMetricInput): Record<string, Record<string, number>> {
  const { standings, teams, seasonStats, defaultRank = teams.length } = input;
  return Object.fromEntries(teams.map((team) => {
    const row = standings.find((item) => item.teamId === team.teamId);
    const stats = seasonStats[team.teamId] ?? emptyStats();
    return [team.teamId, {
      finalRank: row?.rank ?? defaultRank,
      wins: row?.wins ?? 0,
      localShare: stats.trackedGames > 0 ? stats.localShareSum / stats.trackedGames : 0,
      luxuryTax: stats.totalLuxuryTax,
      devilActivations: stats.devilActivations,
      fanMood: team.fanMood,
    }];
  }));
}

export function evaluateGoal(goal: SeasonGoal, actual: number): GoalResult {
  const completed = goal.comparator === 'gte' ? actual >= goal.target : actual <= goal.target;
  return {
    goalId: goal.goalId,
    label: goal.label,
    description: goal.description,
    completed,
    actual: Number(actual.toFixed(3)),
    target: goal.target,
    comparator: goal.comparator,
    budgetReward: completed ? goal.reward.budget : 0,
    gradeBonus: completed ? goal.reward.gradeBonus : 0,
  };
}

export function evaluateTeamGoals(
  _teamId: string,
  goalIds: string[],
  metrics: Record<string, number>,
  config: SeasonGoalConfig,
): GoalResult[] {
  return goalIds
    .map((goalId) => config.goals[goalId])
    .filter((goal): goal is SeasonGoal => Boolean(goal))
    .map((goal) => evaluateGoal(goal, metrics[goal.metric] ?? 0));
}

export function evaluateAllGoals(
  context: {
    goalsByTeam: Record<string, string[]>;
    metricsByTeam: Record<string, Record<string, number>>;
  },
  config: SeasonGoalConfig,
): Record<string, GoalResult[]> {
  return Object.fromEntries(Object.entries(context.goalsByTeam).map(([teamId, goalIds]) => [
    teamId,
    evaluateTeamGoals(teamId, goalIds, context.metricsByTeam[teamId] ?? {}, config),
  ]));
}

export function sumGoalRewards(results: GoalResult[]): { budget: number; gradeBonus: number } {
  return results.reduce((total, result) => ({
    budget: total.budget + result.budgetReward,
    gradeBonus: total.gradeBonus + result.gradeBonus,
  }), { budget: 0, gradeBonus: 0 });
}
