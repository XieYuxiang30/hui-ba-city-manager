import { sumGoalRewards } from './goals';
import type { EvaluationInput, EvaluationScore, GoalResult, TeamSeasonStats } from './types';

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function renderComment(template: string, variables: Record<string, string | number>): string {
  return template.replace(/\{(\w+)\}/g, (match, key: string) =>
    key in variables ? String(variables[key]) : match);
}

function emptyStats(): TeamSeasonStats {
  return {
    homeGames: 0,
    homeWins: 0,
    homeRevenue: 0,
    homeAttendance: 0,
    devilActivations: 0,
    positiveEvents: 0,
    injuredGames: 0,
    totalLuxuryTax: 0,
    playoffDividend: 0,
    localShareSum: 0,
    trackedGames: 0,
  };
}

export function evaluateSeason(input: EvaluationInput): EvaluationScore[] {
  const {
    standings, teams, teamSnapshots, seasonStats, foreignShare,
    playoffRound, initialBudgets, economy, config, league, attributeSummaries, commentsConfig, goalContext,
  } = input;
  const decimals = config.scoreDecimals;
  const round = (value: number) => Number(value.toFixed(decimals));
  const rankWeightSum = config.recordMetrics.rankWeight +
    config.recordMetrics.winRateWeight + config.recordMetrics.playoffResultWeight;

  return teams.map((team): EvaluationScore => {
    const stats = seasonStats[team.teamId] ?? emptyStats();
    const snapshot = teamSnapshots[team.teamId];
    const standing = standings.find((row) => row.teamId === team.teamId);
    const rank = standing?.rank ?? league.teamCount;
    const achievedRound = playoffRound[team.teamId] ?? 0;

    const rankScore = clamp(
      ((league.teamCount - rank) / (league.teamCount - 1)) * 100,
      0,
      100,
    );
    const winRateScore = standing && standing.gamesPlayed > 0
      ? (standing.wins / standing.gamesPlayed) * 100
      : 0;
    const playoffScore = config.recordMetrics.playoffRoundScores[String(achievedRound)] ?? 0;
    const record = (
      config.recordMetrics.rankWeight * rankScore +
      config.recordMetrics.winRateWeight * winRateScore +
      config.recordMetrics.playoffResultWeight * playoffScore
    ) / rankWeightSum;

    const salaryRate = snapshot?.salaryUsed / league.salarySoftCap;
    const budgetScore = clamp(
      100 + ((snapshot?.budget ?? 0) - (initialBudgets[team.teamId] ?? 0)) /
        config.operationMetrics.budgetDeltaDivisor * 100,
      0,
      100,
    );
    const salaryScore = clamp(
      100 - Math.max(0, salaryRate - config.operationMetrics.salaryIdealRate) *
        config.operationMetrics.salaryPenaltyPerExcess,
      0,
      100,
    );
    const taxScore = clamp(
      100 - stats.totalLuxuryTax / config.operationMetrics.luxuryTaxDivisor * 100,
      0,
      100,
    );
    const injuryScore = clamp(
      100 - stats.injuredGames * config.operationMetrics.injuryGamesPenalty,
      0,
      100,
    );
    const attributes = attributeSummaries?.[team.teamId];
    const metrics = config.attributeMetrics;
    const salaryStructurePenalty = attributes
      ? Math.max(0, attributes.foreignSalaryShare - metrics.foreignSalaryShareThreshold) *
        metrics.foreignSalaryPenaltyPerExcess *
        (1 + Math.max(0, metrics.localDepthMinShare - attributes.localDepthMinutesShare) *
          metrics.thinDepthPenaltyFactor)
      : 0;
    const operationHealth = clamp(
      config.operationMetrics.budgetBalanceWeight * budgetScore +
        config.operationMetrics.salaryEfficiencyWeight * salaryScore +
        config.operationMetrics.luxuryTaxWeight * taxScore +
        config.operationMetrics.injuryManagementWeight * injuryScore -
        salaryStructurePenalty,
      0,
      100,
    );

    const fanScore = clamp(team.fanMood, 0, 100);
    const averageLocalShare = stats.trackedGames > 0
      ? stats.localShareSum / stats.trackedGames
      : config.cityMetrics.localShareTarget;
    const localDeficit = Math.max(0, config.cityMetrics.localShareTarget - averageLocalShare);
    const foreignExcess = Math.max(0, (foreignShare[team.teamId] ?? 0) - config.cityMetrics.foreignShareTarget);
    const localScore = clamp(
      100 - localDeficit * config.cityMetrics.localSharePenaltyPerDeficit -
        foreignExcess * config.cityMetrics.foreignSharePenaltyPerExcess,
      0,
      100,
    );
    const averageAttendance = stats.homeGames > 0 ? stats.homeAttendance / stats.homeGames : 0;
    const attendanceGrowth = Math.max(0, averageAttendance - economy.ticket.attendanceBaseline) *
      config.cityMetrics.cultureWeights.attendanceGrowth;
    const expectedHomeRevenue = team.city.marketSize * economy.ticket.priceCoeff *
      economy.ticket.attendanceBaseline * stats.homeGames;
    const revenueGrowth = Math.max(0, stats.homeRevenue - expectedHomeRevenue);
    const revenueScore = clamp(
      revenueGrowth / config.cityMetrics.revenueGrowthDivisor * 100,
      0,
      100,
    );
    const eventScore = clamp(
      stats.positiveEvents / config.cityMetrics.positiveEventDivisor * 100,
      0,
      100,
    );
    const cultureRaw =
      stats.devilActivations * config.cityMetrics.cultureWeights.devil +
      attendanceGrowth +
      stats.positiveEvents * config.cityMetrics.cultureWeights.positiveEvent;
    const cultureScore = clamp(
      cultureRaw / config.cityMetrics.cultureDivisor * 100,
      0,
      100,
    );
    const localContributionBonus = attributes
      ? Math.min(
        metrics.localContributionMaxBonus,
        Math.max(0, (attributes.localMinutesShare - metrics.localMinutesTarget) *
          metrics.localContributionBonusPerShare) +
          Math.max(0, (attributes.localCorePlmExp - metrics.localCorePlmExpBaseline) *
            metrics.localCoreBonusScale),
      )
      : 0;
    const cityGrowthBonus = attributes
      ? Math.min(
        metrics.youngGrowthMaxBonus,
        Math.max(0, (attributes.youngPotMinutes - metrics.youngPotMinutesTarget) *
          metrics.youngGrowthBonusScale),
      )
      : 0;
    const cityBond = clamp(
      config.cityMetrics.fanSentimentWeight * fanScore +
        config.cityMetrics.localIdentityWeight * localScore +
        config.cityMetrics.homeRevenueWeight * revenueScore +
        config.cityMetrics.positiveEventWeight * eventScore +
        config.cityMetrics.homeCultureWeight * cultureScore +
        localContributionBonus + cityGrowthBonus,
      0,
      100,
    );

    const goals: GoalResult[] = goalContext?.resultsByTeam?.[team.teamId] ?? [];
    const goalBonus = Number(sumGoalRewards(goals).gradeBonus.toFixed(decimals));
    const total = clamp(
      config.weights.record * record +
        config.weights.operationHealth * operationHealth +
        config.weights.cityBond * cityBond +
        goalBonus,
      0,
      100,
    );
    const grade = config.gradeThresholds.find((threshold) => total >= threshold.min)?.grade ?? 'D';
    const comments = commentsConfig ? (() => {
      const thresholds = commentsConfig.thresholds;
      const level = (value: number) => value >= thresholds.high ? 'high' : value >= thresholds.low ? 'mid' : 'low';
      return {
        record: renderComment(commentsConfig.record[level(record)], {
          score: round(record),
          rank,
          winRate: standing && standing.gamesPlayed > 0
            ? (standing.wins / standing.gamesPlayed * 100).toFixed(1) : '0.0',
          playoffRound: achievedRound,
        }),
        operationHealth: renderComment(commentsConfig.operationHealth[level(operationHealth)], {
          score: round(operationHealth),
          salaryRatio: (salaryRate * 100).toFixed(1),
          foreignSalaryRatio: ((attributes?.foreignSalaryShare ?? 0) * 100).toFixed(1),
          luxuryTaxCount: stats.totalLuxuryTax > 0
            ? Math.max(1, Math.round(stats.totalLuxuryTax / 100)) : 0,
          injuredGames: stats.injuredGames,
        }),
        cityBond: renderComment(commentsConfig.cityBond[level(cityBond)], {
          score: round(cityBond),
          fanMood: Math.round(fanScore),
          localShare: (averageLocalShare * 100).toFixed(1),
          devilActivations: stats.devilActivations,
          positiveEvents: stats.positiveEvents,
        }),
      };
    })() : undefined;

    return {
      teamId: team.teamId,
      record: round(record),
      operationHealth: round(operationHealth),
      cityBond: round(cityBond),
      total: round(total),
      grade,
      comment: config.gradeComments[grade] ?? '',
      comments,
      breakdown: {
        rankScore: round(rankScore),
        winRateScore: round(winRateScore),
        playoffScore: round(playoffScore),
        budgetScore: round(budgetScore),
        salaryScore: round(salaryScore),
        taxScore: round(taxScore),
        injuryScore: round(injuryScore),
        fanScore: round(fanScore),
        localScore: round(localScore),
        revenueScore: round(revenueScore),
        eventScore: round(eventScore),
        cultureScore: round(cultureScore),
        cultureDetails: {
          devilActivations: stats.devilActivations,
          attendanceGrowth: round(attendanceGrowth),
          positiveEvents: stats.positiveEvents,
        },
        attributeSummary: attributes,
        salaryStructurePenalty: round(salaryStructurePenalty),
        localContributionBonus: round(localContributionBonus),
        cityGrowthBonus: round(cityGrowthBonus),
        goalBonus,
        goals,
      },
    };
  });
}
