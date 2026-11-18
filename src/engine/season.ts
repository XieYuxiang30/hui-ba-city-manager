import { createMatchEnvironment, simulateMatch } from './matchSimulator';
import { createRng, deriveSeed } from './rng';
import { generateSchedule } from './schedule';
import { buildStandings } from './standings';
import type {
  Fixture,
  LeagueConfig,
  Match,
  PlayerConfig,
  Schedule,
  StandingRow,
  TacticsConfig,
  Team,
} from './types';

export interface SeasonInput {
  seed: string | number;
  league: LeagueConfig;
  teams: Team[];
  tacticsConfig: TacticsConfig;
  playerConfig: PlayerConfig;
}

export interface SeasonResult {
  schedule: Schedule;
  matches: Match[];
  standings: StandingRow[];
}

export function buildSeasonSchedule(seed: string | number, teams: Team[], homeAwayFlipChance = 0): Schedule {
  return generateSchedule(
    teams.map((team) => team.teamId),
    createRng(deriveSeed(seed, 'schedule')),
    homeAwayFlipChance,
  );
}

export function findTeamFixtures(schedule: Schedule, teamId: string): Fixture[] {
  return schedule
    .flat()
    .filter((fixture) => fixture.homeTeamId === teamId || fixture.awayTeamId === teamId)
    .sort((a, b) => a.round - b.round || a.matchId.localeCompare(b.matchId));
}

export function simulateRegularSeason({
  seed,
  league,
  teams,
  tacticsConfig,
  playerConfig,
}: SeasonInput): SeasonResult {
  const teamMap = new Map(teams.map((team) => [team.teamId, team]));
  const schedule = buildSeasonSchedule(seed, teams);
  const matches = schedule.flat().map((fixture) => {
    const home = teamMap.get(fixture.homeTeamId);
    const away = teamMap.get(fixture.awayTeamId);
    if (!home || !away) {
      throw new Error(`赛程引用了不存在的球队：${fixture.homeTeamId} / ${fixture.awayTeamId}`);
    }
    return simulateMatch({
      fixture,
      home,
      away,
      homeEnvironment: createMatchEnvironment(home, true),
      awayEnvironment: createMatchEnvironment(away, false),
      league,
      tacticsConfig,
      playerConfig,
      rng: createRng(deriveSeed(seed, fixture.matchId)),
    });
  });

  return {
    schedule,
    matches,
    standings: buildStandings(matches, teams.map((team) => team.teamId)),
  };
}
