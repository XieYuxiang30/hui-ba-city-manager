import { cities, homeCourt, players, visualization as visualizationConfig } from '../config';
import { buildMatchEnvironment, isRivalryMatch } from './homeCourt';
import type {
  AttributeKey, CalendarEntry, FinanceTrendPoint, Player, RankingTrendPoint,
  Schedule, Team, TeamConfig, VisualizationConfig,
} from './types';

export interface RadarPoint {
  key: AttributeKey;
  label: string;
  value: number;
}

export function buildRadarSeries(
  player: Player,
  config: VisualizationConfig = visualizationConfig,
): RadarPoint[] {
  return players.attributeKeys.map((key) => ({
    key,
    label: config.attributeLabels[key] ?? key,
    value: player.attributes[key],
  }));
}

export function buildRankingTrend(
  history: Record<string, RankingTrendPoint[]>,
  teamId: string,
): RankingTrendPoint[] {
  return [...(history[teamId] ?? [])]
    .map((point) => ({ round: point.round, rank: point.rank }))
    .sort((a, b) => a.round - b.round);
}

export function buildFinanceTrend(
  history: Record<string, FinanceTrendPoint[]>,
  teamId: string,
): FinanceTrendPoint[] {
  return [...(history[teamId] ?? [])]
    .map((point) => ({ ...point }))
    .sort((a, b) => a.round - b.round);
}

export function getTravelTier(
  coefficient: number,
  config: VisualizationConfig = visualizationConfig,
): 'short' | 'medium' | 'long' {
  if (coefficient <= config.thresholds.travel.shortMax) {
    return 'short';
  }
  if (coefficient <= config.thresholds.travel.mediumMax) {
    return 'medium';
  }
  return 'long';
}

export function getDifficultyLevel(
  strength: number,
  config: VisualizationConfig = visualizationConfig,
): 'easy' | 'normal' | 'hard' {
  if (strength <= config.thresholds.difficulty.easyMax) {
    return 'easy';
  }
  if (strength >= config.thresholds.difficulty.hardMin) {
    return 'hard';
  }
  return 'normal';
}

export function buildCalendarEntries(input: {
  schedule: Schedule;
  teams: Team[];
  teamConfigs?: TeamConfig[];
  selectedTeamId: string;
  config?: VisualizationConfig;
}): CalendarEntry[] {
  const { schedule, teams, selectedTeamId } = input;
  const config = input.config ?? visualizationConfig;
  const configs = input.teamConfigs ?? teams;
  const teamById = new Map(teams.map((team) => [team.teamId, team]));
  const configById = new Map(configs.map((team) => [team.teamId, team]));
  const cityById = new Map(cities.map((city) => [city.cityId, city]));
  const entries: CalendarEntry[] = [];

  schedule.forEach((fixtures, index) => {
    const round = index + 1;
    const fixture = fixtures.find((item) =>
      item.homeTeamId === selectedTeamId || item.awayTeamId === selectedTeamId);
    if (!fixture) {
      return;
    }
    const home = teamById.get(fixture.homeTeamId);
    const away = teamById.get(fixture.awayTeamId);
    if (!home || !away) {
      return;
    }
    const isHome = fixture.homeTeamId === selectedTeamId;
    const opponent = isHome ? away : home;
    const opponentConfig = configById.get(opponent.teamId);
    const strengthRange = opponentConfig?.initialStrengthRange ?? opponent.initialStrengthRange ?? [0, 100];
    const difficultyScore = (strengthRange[0] + strengthRange[1]) / 2;
    const previous = schedule[index - 1] ?? [];
    const isBackToBack = previous.some((item) =>
      item.homeTeamId === selectedTeamId || item.awayTeamId === selectedTeamId);
    const environment = buildMatchEnvironment({
      round, home, away, homeRecord: { wins: 0, losses: 0 }, homeStreak: 0,
      isBackToBack, attendance: 0.7, fixture,
    }, homeCourt);
    const homeCity = cityById.get(home.cityId);
    const awayCity = cityById.get(away.cityId);
    const isRivalry = isRivalryMatch(home, away);
    const travelCoeff = isHome
      ? (awayCity?.travelCostCoeff ?? away.city.travelCostCoeff)
      : (homeCity?.travelCostCoeff ?? home.city.travelCostCoeff);
    entries.push({
      round,
      matchId: fixture.matchId,
      homeTeamId: fixture.homeTeamId,
      awayTeamId: fixture.awayTeamId,
      isHome,
      opponentId: opponent.teamId,
      opponentName: opponent.name,
      opponentStrength: difficultyScore,
      isRivalry,
      isBackToBack,
      travelCostCoeff: travelCoeff,
      travelFatigue: isHome ? 0 : Math.max(0, Math.round((environment.away.travelFatigue ?? 0) * 10) / 10),
      difficultyScore,
      difficultyLevel: getDifficultyLevel(difficultyScore, config),
    });
  });
  return entries;
}

export function renderTemplate(
  template: string,
  values: Record<string, string | number>,
): string {
  return template.replace(/\{(\w+)\}/g, (match, key: string) =>
    key in values ? String(values[key]) : match);
}
