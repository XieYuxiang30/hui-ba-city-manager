import type { HeadToHeadRecord, Match, StandingRow } from './types';

function emptyHeadToHead(): HeadToHeadRecord {
  return { wins: 0, losses: 0, pointDiff: 0 };
}

function h2h(row: StandingRow, opponentId: string): HeadToHeadRecord {
  return row.headToHead[opponentId] ?? emptyHeadToHead();
}

function compareInTiedGroup(a: StandingRow, b: StandingRow): number {
  const aVsB = h2h(a, b.teamId);
  const bVsA = h2h(b, a.teamId);

  if (aVsB.wins !== bVsA.wins) {
    return bVsA.wins - aVsB.wins;
  }
  if (aVsB.pointDiff !== bVsA.pointDiff) {
    return bVsA.pointDiff - aVsB.pointDiff;
  }
  if (a.pointDiff !== b.pointDiff) {
    return b.pointDiff - a.pointDiff;
  }
  if (a.pointsFor !== b.pointsFor) {
    return b.pointsFor - a.pointsFor;
  }
  return a.teamId.localeCompare(b.teamId);
}

export function buildStandings(matches: Match[], teamIds: string[]): StandingRow[] {
  const rows = new Map<string, StandingRow>();

  teamIds.forEach((teamId) => {
    rows.set(teamId, {
      rank: 0,
      teamId,
      gamesPlayed: 0,
      wins: 0,
      losses: 0,
      pointsFor: 0,
      pointsAgainst: 0,
      pointDiff: 0,
      headToHead: {},
    });
  });

  matches.forEach((match) => {
    const home = rows.get(match.homeTeamId);
    const away = rows.get(match.awayTeamId);
    if (!home || !away) {
      return;
    }

    const homeRecord = home.headToHead[away.teamId] ?? emptyHeadToHead();
    const awayRecord = away.headToHead[home.teamId] ?? emptyHeadToHead();

    home.gamesPlayed += 1;
    away.gamesPlayed += 1;
    home.pointsFor += match.homeScore;
    home.pointsAgainst += match.awayScore;
    away.pointsFor += match.awayScore;
    away.pointsAgainst += match.homeScore;

    if (match.homeScore > match.awayScore) {
      home.wins += 1;
      away.losses += 1;
      homeRecord.wins += 1;
      awayRecord.losses += 1;
    } else if (match.awayScore > match.homeScore) {
      away.wins += 1;
      home.losses += 1;
      awayRecord.wins += 1;
      homeRecord.losses += 1;
    }

    homeRecord.pointDiff += match.homeScore - match.awayScore;
    awayRecord.pointDiff += match.awayScore - match.homeScore;
    home.headToHead[away.teamId] = homeRecord;
    away.headToHead[home.teamId] = awayRecord;
  });

  rows.forEach((row) => {
    row.pointDiff = row.pointsFor - row.pointsAgainst;
  });

  const groups = new Map<number, StandingRow[]>();
  rows.forEach((row) => {
    const group = groups.get(row.wins) ?? [];
    group.push(row);
    groups.set(row.wins, group);
  });

  const sorted: StandingRow[] = [];
  [...groups.keys()]
    .sort((a, b) => b - a)
    .forEach((wins) => {
      sorted.push(...(groups.get(wins) ?? []).sort(compareInTiedGroup));
    });

  sorted.forEach((row, index) => {
    row.rank = index + 1;
  });
  return sorted;
}
