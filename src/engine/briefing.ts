import type { BriefingTemplatesConfig, Match, Team } from './types';

function fill(template: string, variables: Record<string, string | number>): string {
  return template.replace(/\{(\w+)\}/g, (match, key: string) =>
    key in variables ? String(variables[key]) : match);
}

export interface BriefingContext {
  injuredCount?: number;
  highFatigueCount?: number;
  teamName?: string;
}

export function generateMatchBriefing(
  match: Match,
  teams: Team[],
  config: BriefingTemplatesConfig,
): string[] {
  const nameMap = new Map(teams.map((team) => [team.teamId, team.name]));
  const lines: string[] = [];
  const quarters = match.quarters;

  if (match.homeScore === match.awayScore && config.result[1]) {
    lines.push(fill(config.result[1], { homeScore: match.homeScore, awayScore: match.awayScore }));
  } else if (config.result[0]) {
    const winnerId = match.winnerTeamId;
    lines.push(fill(config.result[0], {
      winner: nameMap.get(winnerId ?? '') ?? winnerId ?? '',
      diff: Math.abs(match.homeScore - match.awayScore),
    }));
  }

  const allStats = [
    ...(match.playerStats[match.homeTeamId] ?? []).map((stat) => ({ ...stat, teamId: match.homeTeamId })),
    ...(match.playerStats[match.awayTeamId] ?? []).map((stat) => ({ ...stat, teamId: match.awayTeamId })),
  ];
  const mvp = allStats.sort((a, b) =>
    (b.points + b.rebounds + b.assists) - (a.points + a.rebounds + a.assists))[0];
  if (mvp && config.mvp[0]) {
    lines.push(fill(config.mvp[0], {
      team: nameMap.get(mvp.teamId) ?? mvp.teamId,
      player: mvp.playerId,
      points: mvp.points,
      rebounds: mvp.rebounds,
      assists: mvp.assists,
    }));
  }

  if (quarters.length > 0 && config.quarterLine[0]) {
    lines.push(fill(config.quarterLine[0], {
      scores: quarters.map((quarter) => `${quarter.home}:${quarter.away}`).join(' / '),
    }));
  }

  match.keyPossessions?.forEach((event) => {
    if (config.clutch[0]) {
      lines.push(fill(config.clutch[0], { text: event.narrative }));
    }
  });
  if (match.environment.home.devilActive && config.devil[0]) {
    lines.push(fill(config.devil[0], { team: nameMap.get(match.homeTeamId) ?? match.homeTeamId }));
  }
  if (match.garbageTime?.triggered && config.garbage[0]) {
    lines.push(fill(config.garbage[0], { benchCount: match.garbageTime.benchPlayerIds.length }));
  }
  if (quarters.length > 0) {
    const swing = quarters.reduce((best, quarter) =>
      Math.abs(quarter.home - quarter.away) > Math.abs(best.home - best.away) ? quarter : best, quarters[0]);
    const leader = swing.home >= swing.away
      ? nameMap.get(match.homeTeamId) ?? match.homeTeamId
      : nameMap.get(match.awayTeamId) ?? match.awayTeamId;
    const template = config.quarter[Math.min(swing.quarter - 1, config.quarter.length - 1)];
    if (template) {
      lines.push(fill(template, { leader, diff: Math.abs(swing.home - swing.away) }));
    }
  }
  return lines.slice(0, config.maxSentences);
}

export function appendSettlementBriefing(
  briefing: string[],
  context: BriefingContext,
  config: BriefingTemplatesConfig,
): string[] {
  const lines = [...briefing];
  if (context.highFatigueCount && context.highFatigueCount > 0 && config.fatigue[0]) {
    lines.push(fill(config.fatigue[0], { team: context.teamName ?? '本队' }));
  }
  if (context.injuredCount && context.injuredCount > 0 && config.injury[0]) {
    lines.push(fill(config.injury[0], { count: context.injuredCount, team: context.teamName ?? '本队' }));
  }
  const minimum = Math.min(config.minSentences, config.maxSentences);
  while (lines.length < minimum && config.result[0]) {
    lines.push(config.result[0]);
  }
  return lines.slice(0, config.maxSentences);
}
