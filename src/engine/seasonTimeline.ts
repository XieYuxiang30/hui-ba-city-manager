import type { Match, PlayoffSeries, SeasonTimelineEntry } from './types';

export interface SeasonTimelineInput {
  matches: Match[];
  eventLog: string[];
  playoffSeries: PlayoffSeries[];
  regularSeasonRounds: number;
}

function describeEvent(line: string): Pick<SeasonTimelineEntry, 'type' | 'description' | 'impact'> | null {
  if (line.includes('→') || line.includes('新增') || line.includes('离队')) {
    return { type: 'rosterChange', description: line, impact: '名单变化影响轮换深度' };
  }
  if (line.includes('伤病') || line.includes('缺阵')) {
    return { type: 'injuryWave', description: line, impact: '伤病累积影响可用阵容' };
  }
  if (line.includes('：') && !line.includes('完赛')) {
    return { type: 'eventChoice', description: line, impact: '事件选择改变球队状态' };
  }
  return null;
}

export function buildSeasonTimeline(input: SeasonTimelineInput): SeasonTimelineEntry[] {
  const { matches, eventLog, playoffSeries, regularSeasonRounds } = input;
  const entries: SeasonTimelineEntry[] = [];

  matches.forEach((match) => {
    if (match.environment.home.devilActive) {
      entries.push({
        round: match.round,
        type: 'devilActivation',
        description: `${match.homeTeamId} 魔鬼主场激活：${match.environment.home.devilReason ?? ''}`,
        impact: '主场效率提升，客队适应压力上升',
      });
    }
    if (match.garbageTime?.triggered) {
      entries.push({
        round: match.round,
        type: 'garbageTime',
        description: `${match.matchId} 进入垃圾时间，替补获得 ${match.garbageTime.benchPlayerIds.length} 个锻炼名额`,
        impact: '主力疲劳降低，年轻潜力获得成长系数',
      });
    }
  });

  eventLog.forEach((line, index) => {
    const parsed = describeEvent(line);
    if (parsed) {
      entries.push({ round: Math.min(index + 1, regularSeasonRounds), ...parsed });
    }
  });

  playoffSeries.forEach((series) => {
    series.games.forEach((game, index) => {
      entries.push({
        round: regularSeasonRounds + series.round,
        type: 'playoffGame',
        description: `${series.roundName} 第 ${index + 1} 场：${game.homeTeamId} ${game.homeScore}:${game.awayScore} ${game.awayTeamId}`,
        impact: game.winnerTeamId ? `${game.winnerTeamId} 拿下关键场次` : '双方战平',
      });
    });
  });

  return entries.sort((a, b) => a.round - b.round);
}
