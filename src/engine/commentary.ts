import { createRng, deriveSeed } from './rng';
import type {
  AudioCueEvent, AudioConfig, CommentaryConfig, CommentaryEntry, Match, Team,
} from './types';

export interface CommentaryInput {
  match: Match;
  home: Team;
  away: Team;
  config: CommentaryConfig;
  audio: AudioConfig;
  seed: string;
  homeCrowdIntensity?: number;
  devilActive?: boolean;
}

function render(template: string, variables: Record<string, string | number>): string {
  return template.replace(/\{(\w+)\}/g, (match, key: string) =>
    key in variables ? String(variables[key]) : match);
}

function pickTemplate(templates: string[] | undefined, index: number, rng: { nextInt(min: number, max: number): number }): string {
  if (!templates || templates.length === 0) {
    return '';
  }
  return templates[rng.nextInt(0, templates.length - 1)] ?? templates[index % templates.length];
}

export function generateCommentary(input: CommentaryInput): CommentaryEntry[] {
  const { match, home, away, config, seed } = input;
  const rng = createRng(deriveSeed(seed, `${match.matchId}:commentary`));
  const entries: CommentaryEntry[] = [];
  const devilActive = Boolean(input.devilActive || match.environment.home.devilActive);
  const intensity = input.homeCrowdIntensity ?? match.environment.home.homeCrowdIntensity ?? 0;
  const cueByCategory = new Map(input.audio.events?.map((event) => [event.triggerCategory, event.cueId]) ?? []);
  const push = (quarter: number, category: string, variables: Record<string, string | number>) => {
    const template = pickTemplate(config.categories[category], entries.length, rng);
    if (!template) {
      return;
    }
    entries.push({
      matchId: match.matchId,
      quarter,
      category,
      text: render(template, variables),
      audioCue: cueByCategory.get(category) ?? null,
    });
  };

  let homeRunning = 0;
  let awayRunning = 0;
  match.quarters.forEach((quarterScore, quarterIndex) => {
    const quarter = quarterScore.quarter;
    const count = rng.nextInt(config.perQuarterMin, config.perQuarterMax);
    const pace = match.details[home.teamId]?.paceWeights?.[quarterIndex] ?? 1;
    const base = {
      quarter,
      quarterLabel: render(config.labels.quarter ?? '第 {quarter} 节', { quarter }),
      homeTeam: home.name,
      awayTeam: away.name,
      pace,
      intensity: intensity.toFixed(2),
    };
    push(quarter, 'opening', base);
    const leadingTeam = quarterScore.home >= quarterScore.away ? home : away;
    const quarterPoints = quarterScore.home >= quarterScore.away ? quarterScore.home : quarterScore.away;
    homeRunning += quarterScore.home;
    awayRunning += quarterScore.away;
    const diff = Math.abs(homeRunning - awayRunning);
    const playerId = match.details[leadingTeam.teamId]?.mvpPlayerId ?? leadingTeam.roster[0]?.playerId ?? '';
    for (let index = 1; index < count; index += 1) {
      push(quarter, index % 4 === 0 ? 'foul' : index % 3 === 0 ? 'turnover' : 'scoringRun', {
        ...base,
        team: leadingTeam.name,
        player: playerId,
        points: quarterPoints,
        quarterPoints,
        diff,
        fouls: index + 1,
      });
    }
    if (devilActive && quarterIndex === 0) {
      push(quarter, 'devil', {
        ...base,
        team: away.name,
        reason: match.environment.home.devilReason ?? '主场条件',
      });
    }
    if (quarter === match.quarters.length) {
      const clutchEvents = (match.keyPossessions ?? []).slice(0, config.clutchMax);
      const extra = rng.nextInt(config.clutchMin, Math.max(config.clutchMin, config.clutchMax));
      for (let index = 0; index < extra; index += 1) {
        const event = clutchEvents[index];
        push(quarter, 'clutch', {
          ...base,
          player: event?.playerId ?? playerId,
          deficit: event?.scoreDiff ?? diff,
          modifier: `${((event?.modifier ?? 0) * 100).toFixed(1)}%`,
          narrative: event?.narrative ?? '关键回合的攻防切换决定了最后两分钟',
        });
      }
      if (match.garbageTime?.triggered) {
        push(quarter, 'garbage', {
          ...base,
          team: leadingTeam.name,
          benchCount: match.garbageTime.benchPlayerIds.length,
        });
      }
    }
  });

  const winnerName = match.winnerTeamId === home.teamId ? home.name
    : match.winnerTeamId === away.teamId ? away.name : '双方';
  push(match.quarters.length, 'final', {
    homeTeam: home.name,
    awayTeam: away.name,
    winner: winnerName,
    homeScore: match.homeScore,
    awayScore: match.awayScore,
    diff: Math.abs(match.homeScore - match.awayScore),
  });
  return entries;
}

export function filterAudioCues(cues: AudioCueEvent[], enabled: boolean): AudioCueEvent[] {
  return enabled ? cues : [];
}

export function generateAudioCues(
  entries: CommentaryEntry[],
  config: AudioConfig,
  homeCrowdIntensity = 0,
  devilActive = false,
): AudioCueEvent[] {
  return entries.flatMap((entry) => {
    if (!entry.audioCue) {
      return [];
    }
    const definition = config.events.find((item) => item.cueId === entry.audioCue);
    if (!definition) {
      return [];
    }
    const intensity = Math.min(1, Math.max(0,
      definition.baseIntensity + homeCrowdIntensity * config.crowdWeight +
      (devilActive ? config.devilBonus : 0)));
    return [{
      cueId: definition.cueId,
      matchId: entry.matchId,
      quarter: entry.quarter,
      intensity: Number(intensity.toFixed(2)),
    }];
  });
}
