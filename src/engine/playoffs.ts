import type { Fixture, LeagueConfig, Match, PlayoffSeries, StandingRow } from './types';

function findByRank(standings: StandingRow[], rank: number): StandingRow | undefined {
  return standings.find((row) => row.rank === rank);
}

function buildSeries(seriesId: string, round: number, higher: string, lower: string, league: LeagueConfig): PlayoffSeries {
  return {
    seriesId,
    round,
    roundName: league.playoffs.roundNames[round - 1] ?? `第 ${round} 轮`,
    higherSeedId: higher,
    lowerSeedId: lower,
    games: [],
    wins: { [higher]: 0, [lower]: 0 },
    completed: false,
    winnerTeamId: null,
  };
}

export function createInitialPlayoffSeries(standings: StandingRow[], league: LeagueConfig): PlayoffSeries[] {
  return league.playoffs.pairings.map(([highRank, lowRank], index) => {
    const higher = findByRank(standings, highRank);
    const lower = findByRank(standings, lowRank);
    if (!higher || !lower) {
      throw new Error(`季后赛对阵无法找到常规赛第 ${highRank} / ${lowRank} 名`);
    }
    return buildSeries(`P-R1-S${index + 1}`, 1, higher.teamId, lower.teamId, league);
  });
}

export function createNextRoundSeries(
  completedSeries: PlayoffSeries[],
  standings: StandingRow[],
  league: LeagueConfig,
): PlayoffSeries[] {
  const winners = completedSeries
    .map((series) => series.winnerTeamId)
    .filter((teamId): teamId is string => Boolean(teamId))
    .sort((a, b) => {
      const rankA = standings.find((row) => row.teamId === a)?.rank ?? standings.length;
      const rankB = standings.find((row) => row.teamId === b)?.rank ?? standings.length;
      return rankA - rankB;
    });
  const round = completedSeries[0].round + 1;
  const series: PlayoffSeries[] = [];

  for (let index = 0; index < winners.length / 2; index += 1) {
    const higher = winners[index];
    const lower = winners[winners.length - 1 - index];
    if (higher !== lower) {
      series.push(buildSeries(`P-R${round}-S${index + 1}`, round, higher, lower, league));
    }
  }
  return series;
}

export function getPlayoffFixture(series: PlayoffSeries, league: LeagueConfig): Fixture {
  const gameIndex = series.games.length;
  const pattern = league.playoffs.homePattern;
  const homeSide = pattern[gameIndex % pattern.length];
  const homeTeamId = homeSide === 'higher' ? series.higherSeedId : series.lowerSeedId;
  const awayTeamId = homeSide === 'higher' ? series.lowerSeedId : series.higherSeedId;
  return {
    matchId: `${series.seriesId}-G${gameIndex + 1}`,
    round: league.regularSeason.rounds + series.round,
    homeTeamId,
    awayTeamId,
  };
}

export function recordPlayoffGame(series: PlayoffSeries, match: Match, league: LeagueConfig): PlayoffSeries {
  if (series.completed) {
    return series;
  }
  const games = [...series.games, match];
  const wins = { ...series.wins };
  if (match.winnerTeamId && wins[match.winnerTeamId] !== undefined) {
    wins[match.winnerTeamId] += 1;
  }
  const seriesComplete = Object.values(wins).some((count) => count >= league.playoffs.winsNeeded) ||
    games.length >= league.playoffs.homePattern.length;
  let winnerTeamId = Object.entries(wins).find(([, count]) => count >= league.playoffs.winsNeeded)?.[0] ?? null;
  if (seriesComplete && !winnerTeamId && league.playoffs.tieBreak === 'higherSeed') {
    winnerTeamId = series.higherSeedId;
  }
  return {
    ...series,
    games,
    wins,
    completed: seriesComplete,
    winnerTeamId,
  };
}

export function getPlayoffRoundForTeam(teamId: string, allSeries: PlayoffSeries[]): number {
  return allSeries.reduce((round, series) => {
    const participated = series.higherSeedId === teamId || series.lowerSeedId === teamId;
    return participated ? Math.max(round, series.round) : round;
  }, 0);
}

export function getPlayoffChampion(allSeries: PlayoffSeries[]): string | null {
  const finalRound = allSeries.reduce((round, series) => Math.max(round, series.round), 0);
  return allSeries.find((series) => series.round === finalRound && series.winnerTeamId)?.winnerTeamId ?? null;
}

export function getTeamPlayoffSeries(teamId: string, allSeries: PlayoffSeries[]): PlayoffSeries[] {
  return allSeries.filter((series) => series.higherSeedId === teamId || series.lowerSeedId === teamId);
}
