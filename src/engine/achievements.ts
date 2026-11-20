import type {
  AchievementConfig, FinalResult, GoalResult, Match, SeasonRecords,
  StandingRow, Team, TeamSeasonStats, UnlockedAchievement,
} from './types';

export interface AchievementInput {
  config: AchievementConfig;
  team: Team;
  seed: string;
  standings: StandingRow[];
  matches: Match[];
  seasonStats: Record<string, TeamSeasonStats>;
  finalResult: FinalResult | null;
  goalResults: GoalResult[];
  playoffReached: boolean;
  champion: boolean;
  teams: Team[];
}

const GRADE_POINTS: Record<string, number> = { S: 5, A: 4, B: 3, C: 2, D: 1 };

export function buildAchievementMetrics(input: AchievementInput): Record<string, number> {
  const { team, matches, standings, seasonStats, finalResult, teams, goalResults } = input;
  const teamMatches = matches.filter((match) =>
    match.homeTeamId === team.teamId || match.awayTeamId === team.teamId);
  const teamById = new Map(teams.map((item) => [item.teamId, item]));
  let homeWins = 0;
  let rivalryWins = 0;
  let homeStreak = 0;
  let maxHomeStreak = 0;
  let winStreak = 0;
  let maxWinStreak = 0;
  let devilStreak = 0;
  let maxDevilStreak = 0;
  let maxScore = 0;
  let maxComeback = 0;
  let foreignShareSum = 0;
  let foreignShareCount = 0;

  teamMatches.forEach((match) => {
    const isHome = match.homeTeamId === team.teamId;
    const won = match.winnerTeamId === team.teamId;
    const ownScore = isHome ? match.homeScore : match.awayScore;
    const opponentId = isHome ? match.awayTeamId : match.homeTeamId;
    const opponent = teamById.get(opponentId);
    maxScore = Math.max(maxScore, ownScore);
    const halftimeDiff = match.quarters.slice(0, 2).reduce((sum, quarter) =>
      sum + (isHome ? quarter.home - quarter.away : quarter.away - quarter.home), 0);
    const finalDiff = isHome ? match.homeScore - match.awayScore : match.awayScore - match.homeScore;
    if (halftimeDiff < 0 && finalDiff > 0) {
      maxComeback = Math.max(maxComeback, Math.abs(halftimeDiff) + finalDiff);
    }
    const foreignShare = match.details[team.teamId]?.foreignUsageImpact.foreignShare;
    if (typeof foreignShare === 'number') {
      foreignShareSum += foreignShare;
      foreignShareCount += 1;
    }
    if (isHome) {
      homeWins += won ? 1 : 0;
      homeStreak = won ? homeStreak + 1 : 0;
      maxHomeStreak = Math.max(maxHomeStreak, homeStreak);
      const devilActive = Boolean(match.environment.home.devilActive);
      devilStreak = devilActive && won ? devilStreak + 1 : 0;
      maxDevilStreak = Math.max(maxDevilStreak, devilStreak);
    }
    if (won && opponent && team.city.rivalryTags.includes(opponent.city.name)) {
      rivalryWins += 1;
    }
    winStreak = won ? winStreak + 1 : 0;
    maxWinStreak = Math.max(maxWinStreak, winStreak);
  });

  const stats = seasonStats[team.teamId];
  const standing = standings.find((row) => row.teamId === team.teamId);
  const score = finalResult?.scores.find((item) => item.teamId === team.teamId);
  const wins = standing?.wins ?? 0;
  const tracked = stats?.trackedGames ?? 0;
  return {
    playoffReached: input.playoffReached ? 1 : 0,
    champion: input.champion ? 1 : 0,
    wins,
    losses: standing?.losses ?? 0,
    homeWins,
    homeWinsMax: maxHomeStreak,
    awayWins: Math.max(0, wins - homeWins),
    devilHomeStreakMax: maxDevilStreak,
    devilWins: teamMatches.filter((match) =>
      match.homeTeamId === team.teamId && match.winnerTeamId === team.teamId &&
      match.environment.home.devilActive).length,
    localShareFinal: tracked > 0 ? (stats?.localShareSum ?? 0) / tracked : 0,
    luxuryTaxTotal: stats?.totalLuxuryTax ?? 0,
    maxComeback,
    maxScore,
    rivalryWins,
    maxWinStreak,
    goalsCompleted: goalResults.filter((goal) => goal.completed).length,
    gradePoints: GRADE_POINTS[score?.grade ?? ''] ?? 0,
    finalFanMood: team.fanMood,
    noInjuryGames: teamMatches.length - (stats?.injuredGames ?? 0),
    foreignShare: foreignShareCount > 0 ? foreignShareSum / foreignShareCount : 0,
    perfectHome: stats && stats.homeGames > 0 && stats.homeWins === stats.homeGames ? 1 : 0,
  };
}

function matchesCondition(metric: number, op: 'gte' | 'lte' | 'eq', value: number): boolean {
  if (op === 'gte') {
    return metric >= value;
  }
  if (op === 'lte') {
    return metric <= value;
  }
  return metric === value;
}

export function evaluateAchievements(input: AchievementInput): UnlockedAchievement[] {
  const metrics = buildAchievementMetrics(input);
  const unlockedAt = new Date().toISOString();
  return input.config.definitions
    .filter((definition) => definition.conditions.every((condition) =>
      matchesCondition(metrics[condition.metric] ?? 0, condition.op, condition.value)))
    .map((definition) => ({
      id: definition.id,
      teamId: input.team.teamId,
      seasonSeed: input.seed,
      unlockedAt,
    }));
}

export function defaultRecords(): SeasonRecords {
  return {
    bestWins: 0,
    bestGrade: '—',
    highestSingleScore: 0,
    longestWinStreak: 0,
    bestLocalShare: 0,
    seasonsPlayed: 0,
  };
}

export function updateRecords(
  current: SeasonRecords,
  metrics: Record<string, number>,
  finalResult: FinalResult | null,
  teamId: string,
): SeasonRecords {
  const grade = finalResult?.scores.find((score) => score.teamId === teamId)?.grade ?? current.bestGrade;
  return {
    bestWins: Math.max(current.bestWins, metrics.wins ?? 0),
    bestGrade: grade,
    highestSingleScore: Math.max(current.highestSingleScore, metrics.maxScore ?? 0),
    longestWinStreak: Math.max(current.longestWinStreak, metrics.maxWinStreak ?? 0),
    bestLocalShare: Math.max(current.bestLocalShare, metrics.localShareFinal ?? 0),
    seasonsPlayed: current.seasonsPlayed + 1,
  };
}

const RECORDS_STORAGE_KEY = 'hui-ba-city-manager:records:v1';

export function loadRecords(): SeasonRecords {
  try {
    if (typeof localStorage === 'undefined') {
      return defaultRecords();
    }
    const raw = localStorage.getItem(RECORDS_STORAGE_KEY);
    return raw ? { ...defaultRecords(), ...JSON.parse(raw) as SeasonRecords } : defaultRecords();
  } catch {
    return defaultRecords();
  }
}

export function saveRecords(records: SeasonRecords): boolean {
  try {
    if (typeof localStorage === 'undefined') {
      return false;
    }
    localStorage.setItem(RECORDS_STORAGE_KEY, JSON.stringify(records));
    return true;
  } catch {
    return false;
  }
}
