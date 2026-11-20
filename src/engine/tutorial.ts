import {
  cities, economy, eventTemplates, events as eventConfig, homeCourt, league,
  matchPace, players, roster2026, tactics, teams as teamConfigs,
  briefingTemplates, playerProgress, tutorial,
} from '../config';
import { buildEconomyAttribution } from './economyAttribution';
import { settleTeamEconomy, type EconomyInput } from './economy';
import { buildMatchEnvironment, type MatchEnvironmentPair } from './homeCourt';
import { generateEvents } from './eventGenerator';
import { createRng, deriveSeed } from './rng';
import { buildTeams } from './playerGenerator';
import { simulateMatch, selectStarters } from './matchSimulator';
import { checkStarterPositions } from './positionRules';
import type {
  DefensiveTactic, EconomyAttributionItem, EconomySnapshot, EventConfig, LeagueConfig, Match,
  MatchEnvironment, OffensiveTactic, PlayerConfig, Roster2026Config, TacticsConfig, Team,
  TeamConfig, TutorialConfig, TutorialStepConfig,
} from './types';

export interface TutorialSession {
  config: TutorialConfig;
  home: Team;
  away: Team;
  fixture: { matchId: string; round: number; homeTeamId: string; awayTeamId: string };
  environments: MatchEnvironmentPair;
  event: EventConfig[number] | undefined;
  match: Match;
  economy: EconomySnapshot;
  attributions: EconomyAttributionItem[];
  starters: { home: ReturnType<typeof selectStarters>; away: ReturnType<typeof selectStarters> };
  positionCheck: ReturnType<typeof checkStarterPositions>;
}

export interface TutorialSessionInput {
  config?: TutorialConfig;
  leagueConfig?: LeagueConfig;
  teamConfigList?: TeamConfig[];
  playerConfig?: PlayerConfig;
  rosterConfig?: Roster2026Config;
  tacticsConfig?: TacticsConfig;
}

export function getTutorialSteps(config: TutorialConfig = tutorial): TutorialStepConfig[] {
  return config.steps.map((step) => ({ ...step }));
}

export function getTutorialStep(
  index: number,
  config: TutorialConfig = tutorial,
): TutorialStepConfig | undefined {
  return config.steps[index] ? { ...config.steps[index] } : undefined;
}

export function renderTutorialLabel(template: string, values: Record<string, string | number>): string {
  return template.replace(/\{(\w+)\}/g, (match, key: string) =>
    key in values ? String(values[key]) : match);
}

export function buildCounterHint(
  offense: string,
  defense: string,
  tacticsConfig: TacticsConfig,
  template: string,
): string {
  const value = tacticsConfig.offenseVsDefense[offense as OffensiveTactic]?.[defense as DefensiveTactic] ?? 0;
  return renderTutorialLabel(template, { offense, defense, value });
}

export function createTutorialSession(input: TutorialSessionInput = {}): TutorialSession {
  const config = input.config ?? tutorial;
  const leagueConfig = input.leagueConfig ?? league;
  const teamConfigList = input.teamConfigList ?? teamConfigs;
  const playerConfig = input.playerConfig ?? players;
  const rosterConfig = input.rosterConfig ?? roster2026;
  const tacticsConfig = input.tacticsConfig ?? tactics;

  const teams = buildTeams({
    seed: config.seed, league: leagueConfig, teamConfigs: teamConfigList,
    cities, playerConfig, rosterConfig,
  });
  const homeSource = teams.find((team) => team.teamId === config.homeTeamId) ?? teams[0];
  const awaySource = teams.find((team) => team.teamId === config.awayTeamId) ?? teams[1];
  const home: Team = { ...homeSource, tactics: { ...config.homeTactics } };
  const away: Team = { ...awaySource, tactics: { ...config.awayTactics } };
  const fixture = {
    matchId: 'TUTORIAL-M1', round: 1, homeTeamId: home.teamId, awayTeamId: away.teamId,
  };
  const environments = buildMatchEnvironment({
    round: 1, home, away, homeRecord: { wins: 0, losses: 0 }, homeStreak: 0,
    isBackToBack: false, attendance: config.attendance, fixture,
  }, homeCourt);
  const rng = createRng(deriveSeed(config.seed, 'tutorial-match'));
  const match = simulateMatch({
    fixture, home, away,
    homeEnvironment: environments.home as MatchEnvironment,
    awayEnvironment: environments.away as MatchEnvironment,
    league: leagueConfig,
    tacticsConfig,
    playerConfig,
    rng,
    homeCourtConfig: homeCourt,
    playerProgress,
    matchPaceConfig: matchPace,
    briefingTemplatesConfig: briefingTemplates,
  });
  const generatedEvents: EventConfig = generateEvents(eventConfig, eventTemplates);
  const event = generatedEvents.find((item) => item.eventId === config.eventId);
  const starters = {
    home: selectStarters(home, playerConfig, leagueConfig),
    away: selectStarters(away, playerConfig, leagueConfig),
  };
  const positionCheck = checkStarterPositions(starters.home, playerConfig);
  const economyInput: EconomyInput = {
    team: home, match, environment: environments.home as MatchEnvironment,
    economy, league: leagueConfig, localShare: config.localShare,
    record: { wins: 1, losses: 0 }, injuredCount: 0, facilityAttendanceBonus: 0,
  };
  const settlement = settleTeamEconomy(economyInput);
  const attributions = buildEconomyAttribution(economyInput);

  return {
    config, home, away, fixture, environments, event, match,
    economy: settlement.snapshot, attributions, starters, positionCheck,
  };
}
