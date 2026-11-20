import type { EvaluationScore, Match, ShareCardConfig, Team, TeamSeasonStats } from './types';

export interface ShareCardInput {
  config: ShareCardConfig;
  team: Team;
  score: EvaluationScore | undefined;
  matches: Match[];
  stats: TeamSeasonStats | undefined;
  seed: string;
  difficultyLabel: string;
  seasonLabel: string;
  playoffRoundLabel?: string;
}

function escapeXml(value: string): string {
  return value.replace(/[<>&"']/g, (char) => ({
    '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;', "'": '&apos;',
  }[char] ?? char));
}

function render(template: string, variables: Record<string, string | number>): string {
  return template.replace(/\{(\w+)\}/g, (match, key: string) =>
    key in variables ? String(variables[key]) : match);
}

export function buildShareCardSvg(input: ShareCardInput): string {
  const { config, team, score, matches, stats } = input;
  const ownMatches = matches.filter((match) =>
    match.homeTeamId === team.teamId || match.awayTeamId === team.teamId);
  const wins = ownMatches.filter((match) => match.winnerTeamId === team.teamId).length;
  const localShare = stats && stats.trackedGames > 0
    ? (stats.localShareSum / stats.trackedGames) * 100 : 0;
  const variables: Record<string, string | number> = {
    team: team.name,
    seasonLabel: input.seasonLabel,
    grade: score?.grade ?? config.variables.unknown,
    wins,
    losses: Math.max(0, ownMatches.length - wins),
    playoffRound: input.playoffRoundLabel ?? config.variables.playoffRound,
    recordScore: score?.record ?? 0,
    operationScore: score?.operationHealth ?? 0,
    cityScore: score?.cityBond ?? 0,
    localShare: localShare.toFixed(1),
    devilActivations: stats?.devilActivations ?? 0,
    seed: input.seed,
    difficulty: input.difficultyLabel,
  };
  const palette = config.palette;
  const lineHeight = 42;
  const lines = config.lines.map((template, index) => {
    const y = config.padding + 120 + index * lineHeight;
    return `<text x="${config.padding}" y="${y}" fill="${palette.text}" font-size="20">${escapeXml(render(template, variables))}</text>`;
  }).join('\n');
  return [
    `<svg xmlns="http://www.w3.org/2000/svg" width="${config.width}" height="${config.height}" viewBox="0 0 ${config.width} ${config.height}">`,
    `<rect width="${config.width}" height="${config.height}" rx="18" fill="${palette.background}"/>`,
    `<rect x="${config.padding / 2}" y="${config.padding / 2}" width="${config.width - config.padding}" height="${config.height - config.padding}" rx="14" fill="${palette.panel}" stroke="${palette.accent}"/>`,
    `<text x="${config.padding}" y="${config.padding + 52}" fill="${palette.accent}" font-size="30" font-weight="bold">${escapeXml(config.title)}</text>`,
    `<text x="${config.padding}" y="${config.padding + 88}" fill="${palette.gold}" font-size="22">${escapeXml(team.name)}</text>`,
    lines,
    `<text x="${config.padding}" y="${config.height - config.padding + 6}" fill="${palette.muted}" font-size="14">${escapeXml(config.footer)}</text>`,
    '</svg>',
  ].join('\n');
}
