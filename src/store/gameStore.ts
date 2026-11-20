import { create } from 'zustand';
import {
  achievements as achievementConfig, aiConfig, audio as audioConfig, briefingTemplates,
  cities, commentary as commentaryConfig, contracts, difficulty as difficultyConfig,
  economy, evaluation as evaluationConfig, evaluationComments, eventTemplates,
  events as eventConfig, facilities, fanOperations, homeCourt, league, matchPace, mediaRelations,
  narrativeChains, playerAttributes, playerProgress, players, relationshipsConfig, roster2026,
  seasonGoals, situations, tactics, teams as teamConfigs, tutorial as tutorialConfig,
} from '../config';
import {
  createForeignMarket, getDerbyAdjustment, getTargetingAdjustment,
  placeBid, resolveMarket, trackCommonTactic,
} from '../engine/aiManager';
import { buildAchievementMetrics, evaluateAchievements, loadRecords, saveRecords, updateRecords } from '../engine/achievements';
import { appendSettlementBriefing } from '../engine/briefing';
import { selectEasterEgg } from '../engine/easterEggs';
import { computeAttributeSummaries } from '../engine/attributeEvaluation';
import { buyoutPlayer, checkRoleCommitment, computeRenewalAsk, negotiateRenewal } from '../engine/contracts';
import {
  normalizeDifficulty, resolveDifficultyPlayerConfig, resolveDifficultyTeamConfigs,
  resolveSalarySoftCap, getEventWeightModifier,
} from '../engine/difficulty';
import { generateEvents } from '../engine/eventGenerator';
import { collectGoalMetrics, evaluateAllGoals, sumGoalRewards } from '../engine/goals';
import { calculateTeamChemistry } from '../engine/chemistry';
import {
  applyPlayoffDividend, calculateAttendance, getPlayoffDividend, settleTeamEconomy,
  type EconomyInput,
} from '../engine/economy';
import { buildEconomyAttribution } from '../engine/economyAttribution';
import { getFacilityEffects, upgradeFacility } from '../engine/facilities';
import { runFanOperation } from '../engine/fanOperations';
import { applyMediaChoice } from '../engine/mediaRelations';
import { evaluateSeason } from '../engine/evaluation';
import {
  applyEventOption, decrementCooldowns, selectEvent,
} from '../engine/events';
import {
  applyPostMatchProgress, applySentimentDeltas, updateSentimentAfterMatch,
} from '../engine/fatigueInjury';
import { buildMatchEnvironment, type MatchEnvironmentPair } from '../engine/homeCourt';
import { applyGarbageTimeProgress } from '../engine/matchPace';
import { createMatchEnvironment, simulateMatch } from '../engine/matchSimulator';
import {
  isChainDue, selectPersonalStory, setNarrativeFlag,
} from '../engine/narratives';
import { calculateForeignUsageImpact } from '../engine/playerStatsAllocator';
import { buildTeams } from '../engine/playerGenerator';
import {
  createInitialPlayoffSeries, createNextRoundSeries, getPlayoffChampion,
  getPlayoffFixture, getPlayoffRoundForTeam, recordPlayoffGame,
} from '../engine/playoffs';
import { propagateMorale, selectLockerRoomEvent } from '../engine/relationships';
import { createRng, deriveSeed } from '../engine/rng';
import { decrementInjuries } from '../engine/roster';
import { createSaveFile, saveToLocalStorage } from '../engine/saveManager';
import { loadFromSlot, parseSaveWithMigration, saveToSlot } from '../engine/saveSlots';
import { buildSeasonSchedule } from '../engine/season';
import { buildSeasonTimeline } from '../engine/seasonTimeline';
import { buildStandings } from '../engine/standings';
import type {
  DifficultyId, EconomyAttributionItem, EconomySnapshot, EventConfig, EventContextValues,
  FacilityType, FinanceTrendPoint, FinalResult, Fixture, ForeignMarket, GoalResult, Match,
  MatchEnvironment, PendingEvent, PlayoffSeries, RankingTrendPoint, ReplayEntry, RoundSettlement,
  Schedule, SeasonRecords, SeasonTimelineEntry, StandingRow, Tactics, Team, TemporaryModifiers,
  TeamSeasonStats, UnlockedAchievement,
} from '../engine/types';

interface PreparedMatch {
  stage: 'regular' | 'playoff';
  mainFixture: Fixture;
  fixtures: Fixture[];
  environments: Record<string, MatchEnvironmentPair>;
  eventValues: EventContextValues;
  modifiers: Record<string, TemporaryModifiers>;
  playerInvolved: boolean;
  seriesByFixture: Record<string, PlayoffSeries>;
}

interface AIState {
  plans: Record<string, string>;
  targeting: {
    active: boolean;
    marker: string;
    notes: string[];
  };
  derbyNotes: string[];
  physicalityByTeam: Record<string, number>;
  lastMarketRound: number;
}

interface GameState {
  phase: 'setup' | 'season';
  stage: 'regular' | 'playoff' | 'finished';
  seed: string;
  difficulty: DifficultyId;
  effectiveSalaryCap: number;
  teams: Team[];
  selectedTeamId: string;
  schedule: Schedule;
  currentRound: number;
  matches: Match[];
  standings: StandingRow[];
  tactics: Tactics;
  lastSettlement: RoundSettlement | null;
  pendingEvent: PendingEvent | null;
  prepared: PreparedMatch | null;
  eventLog: string[];
  cooldowns: Record<string, number>;
  devilCooldowns: Record<string, number>;
  lastPlayedRound: Record<string, number>;
  finances: Record<string, EconomySnapshot>;
  seasonStats: Record<string, TeamSeasonStats>;
  playoffSeries: PlayoffSeries[];
  playoffRoundIndex: number;
  playoffChampionId: string | null;
  regularSeasonComplete: boolean;
  finalResult: FinalResult | null;
  isSeasonOver: boolean;
  facilities: Record<FacilityType, number>;
  facilityCooldown: number;
  fanCooldowns: Record<string, number>;
  fanUses: Record<string, number>;
  mediaChoice: string | null;
  chainSchedules: Record<string, number>;
  attributions: EconomyAttributionItem[];
  foreignMarket: ForeignMarket | null;
  aiState: AIState;
  replayLog: ReplayEntry[];
  goalResults: Record<string, GoalResult[]>;
  rankingHistory: Record<string, RankingTrendPoint[]>;
  financeHistory: Record<string, FinanceTrendPoint[]>;
  tutorialCompleted: boolean;
  tutorialActive: boolean;
  audioEnabled: boolean;
  achievements: UnlockedAchievement[];
  records: SeasonRecords;
  easterEggs: Record<string, string>;
  activeSlot: number;
  autoSaveEnabled: boolean;
  lastAutoSaveAt: string | null;
  upgradeFacility: (type: FacilityType) => void;
  runFanOperation: (operationId: string) => void;
  setMediaChoice: (optionId: string) => void;
  negotiateRenewal: (playerId: string, choice: 'accept' | 'press' | 'defer') => void;
  buyoutPlayer: (playerId: string) => void;
  setSeed: (seed: string) => void;
  setDifficulty: (difficulty: DifficultyId) => void;
  selectTeam: (teamId: string) => void;
  startSeason: () => void;
  setTactic: (patch: Partial<Tactics>) => void;
  prepareMatch: () => void;
  resolveEvent: (optionId: string) => void;
  advanceRound: () => void;
  resetSeason: () => void;
  openForeignMarket: () => void;
  placeForeignBid: (targetId: string, amount: number) => void;
  resolveForeignMarket: () => void;
  exportSave: () => string;
  importSave: (json: string) => void;
  setActiveSlot: (slot: number) => void;
  toggleAutoSave: () => void;
  saveToCurrentSlot: () => boolean;
  loadFromCurrentSlot: () => string[];
  startTutorial: () => void;
  completeTutorial: () => void;
  exitTutorial: () => void;
  toggleAudio: () => void;
}

const generatedEvents: EventConfig = generateEvents(eventConfig, eventTemplates);
const initialDifficulty = normalizeDifficulty(undefined, difficultyConfig);

function clampScore(value: number): number {
  return Math.min(100, Math.max(0, value));
}

const SNAPSHOT_KEYS = [
  'phase', 'stage', 'seed', 'difficulty', 'effectiveSalaryCap', 'teams', 'selectedTeamId',
  'schedule', 'currentRound', 'matches', 'standings', 'tactics', 'lastSettlement', 'pendingEvent',
  'prepared', 'eventLog', 'cooldowns', 'devilCooldowns', 'lastPlayedRound', 'finances',
  'seasonStats', 'playoffSeries', 'playoffRoundIndex', 'playoffChampionId',
  'regularSeasonComplete', 'finalResult', 'isSeasonOver', 'facilities', 'facilityCooldown',
  'fanCooldowns', 'fanUses', 'mediaChoice', 'chainSchedules', 'attributions', 'foreignMarket',
  'aiState', 'replayLog', 'goalResults', 'rankingHistory', 'financeHistory',
  'tutorialCompleted', 'tutorialActive', 'audioEnabled', 'achievements', 'records',
  'easterEggs', 'activeSlot', 'autoSaveEnabled',
] as const;

function buildSaveSnapshot(state: GameState): Record<string, unknown> {
  const snapshot: Record<string, unknown> = {};
  SNAPSHOT_KEYS.forEach((key) => { snapshot[key] = state[key]; });
  return snapshot;
}

function performAutoSave(state: GameState): string | null {
  if (!state.autoSaveEnabled || state.phase !== 'season') {
    return null;
  }
  const save = createSaveFile({
    seed: state.seed, difficulty: state.difficulty, state: buildSaveSnapshot(state),
  });
  return saveToSlot(state.activeSlot, save) ? save.savedAt : null;
}

function createInitialAIState(): AIState {
  return {
    plans: {},
    targeting: { active: false, marker: '', notes: [] },
    derbyNotes: [],
    physicalityByTeam: {},
    lastMarketRound: 0,
  };
}

function createTeams(seed: string, difficulty: DifficultyId): Team[] {
  const adjustedConfigs = resolveDifficultyTeamConfigs(teamConfigs, difficultyConfig, difficulty);
  const adjustedPlayers = resolveDifficultyPlayerConfig(players, difficultyConfig, difficulty);
  return buildTeams({
    seed, league, teamConfigs: adjustedConfigs, cities, playerConfig: adjustedPlayers,
    rosterConfig: roster2026,
  }).map((team) => {
    const profile = team.situationTag ? situations.profiles[team.situationTag] : undefined;
    return {
      ...team,
      fanMood: clampScore(team.fanMood + (profile?.fanMoodDelta ?? 0)),
      cityBond: clampScore(team.cityBond + (profile?.cityBondDelta ?? 0)),
      facilities: { training: 0, medical: 0, atmosphere: 0 },
      eventFlags: {},
    };
  });
}

function createFinances(teams: Team[], salaryCap: number): Record<string, EconomySnapshot> {
  return Object.fromEntries(teams.map((team) => [team.teamId, {
    budget: team.budget,
    salaryUsed: team.salaryUsed,
    gateRevenue: 0,
    sponsorIncome: 0,
    operatingCost: 0,
    netCashFlow: 0,
    travelCost: 0,
    luxuryTax: Math.max(0, team.salaryUsed - salaryCap),
    attendance: 0,
    localShare: playerProgress.sentiment.localShareBaseline,
    playoffDividend: 0,
  }]));
}

const initialSeed = league.seasonLabel;
const initialTeams = createTeams(initialSeed, initialDifficulty);
const initialSalaryCap = resolveSalarySoftCap(league, difficultyConfig, initialDifficulty);

function getRecord(standings: StandingRow[], teamId: string): { wins: number; losses: number } {
  const row = standings.find((item) => item.teamId === teamId);
  return row ? { wins: row.wins, losses: row.losses } : { wins: 0, losses: 0 };
}

function getStreak(matches: Match[], teamId: string): number {
  const teamMatches = matches
    .filter((match) => match.homeTeamId === teamId || match.awayTeamId === teamId)
    .sort((a, b) => a.round - b.round);
  let streak = 0;
  for (let index = teamMatches.length - 1; index >= 0; index -= 1) {
    const won = teamMatches[index].winnerTeamId === teamId;
    if (index === teamMatches.length - 1) {
      streak = won ? 1 : -1;
    } else if ((won && streak > 0) || (!won && streak < 0)) {
      streak += won ? 1 : -1;
    } else {
      break;
    }
  }
  return streak;
}

function createInitialSeasonStats(teamIds: string[]): Record<string, TeamSeasonStats> {
  return Object.fromEntries(teamIds.map((teamId) => [teamId, {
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
  }]));
}

function isPositiveEvent(effects: Record<string, number>): boolean {
  const positiveKeys = ['fanMood', 'cityBond', 'morale', 'offense', 'defense', 'attendance', 'localShare', 'budget'];
  return positiveKeys.some((key) => (effects[key] ?? 0) > 0);
}

function computeForeignShares(matches: Match[], teamIds: string[]): Record<string, number> {
  return Object.fromEntries(teamIds.map((teamId) => {
    const shares = matches
      .map((match) => match.details[teamId]?.foreignUsageImpact.foreignShare)
      .filter((value): value is number => typeof value === 'number');
    const average = shares.length > 0 ? shares.reduce((sum, value) => sum + value, 0) / shares.length : 0;
    return [teamId, average];
  }));
}

function buildFinalResult(input: {
  seed: string;
  teams: Team[];
  matches: Match[];
  standings: StandingRow[];
  finances: Record<string, EconomySnapshot>;
  seasonStats: Record<string, TeamSeasonStats>;
  playoffSeries: PlayoffSeries[];
  timeline: SeasonTimelineEntry[];
  salaryCap: number;
  difficulty: DifficultyId;
  goalResults?: Record<string, GoalResult[]>;
}): FinalResult {
  const { seed, teams, matches, standings, finances, seasonStats, playoffSeries, timeline } = input;
  const salaryCap = input.salaryCap;
  const effectiveLeague = { ...league, salarySoftCap: salaryCap };
  const adjustedBudgets = new Map(resolveDifficultyTeamConfigs(
    teamConfigs, difficultyConfig, input.difficulty,
  ).map((team) => [team.teamId, team.initialBudget]));
  const scores = evaluateSeason({
    standings,
    teams,
    teamSnapshots: finances,
    seasonStats,
    foreignShare: computeForeignShares(matches, teams.map((team) => team.teamId)),
    playoffRound: Object.fromEntries(teams.map((team) => [
      team.teamId,
      getPlayoffRoundForTeam(team.teamId, playoffSeries),
    ])),
    initialBudgets: Object.fromEntries(teams.map((team) => [
      team.teamId, adjustedBudgets.get(team.teamId) ?? teamConfigs.find((item) => item.teamId === team.teamId)?.initialBudget ?? 0,
    ])),
    economy,
    config: evaluationConfig,
    league: effectiveLeague,
    attributeSummaries: computeAttributeSummaries(matches, teams),
    commentsConfig: evaluationComments,
    goalContext: input.goalResults ? { resultsByTeam: input.goalResults } : undefined,
  });
  return {
    scores,
    championTeamId: getPlayoffChampion(playoffSeries),
    generatedAtSeed: seed,
    timeline,
  };
}

function buildEventValues(input: {
  team: Team;
  opponent: Team;
  fixture: Fixture;
  environments: MatchEnvironmentPair;
  standings: StandingRow[];
  matches: Match[];
  finances: Record<string, EconomySnapshot>;
  currentRound: number;
}): EventContextValues {
  const { team, opponent, fixture, environments, standings, matches, finances, currentRound } = input;
  const record = getRecord(standings, team.teamId);
  const played = record.wins + record.losses;
  const winRate = played > 0 ? record.wins / played : economy.sponsor.winRateBaseline;
  const streak = getStreak(matches, team.teamId);
  const foreignShare = calculateForeignUsageImpact(team, team.tactics.offense, tactics, league).foreignShare;
  const isHome = fixture.homeTeamId === team.teamId;
  const environment: MatchEnvironment = isHome ? environments.home : environments.away;
  const chemistry = calculateTeamChemistry(team, playerAttributes);

  return {
    round: currentRound,
    isHome,
    isAway: !isHome,
    devilActive: environments.devilActive,
    isRivalry: environment.eventContext.isRivalry,
    isBackToBack: Boolean(environments.home.isBackToBack),
    isCritical: environment.eventContext.isCriticalGame,
    travelDistance: environments.travelDistance,
    climateFactor: environment.climateFactor,
    winRate,
    streak,
    streakAbs: Math.abs(streak),
    fanMood: team.fanMood,
    cityBond: team.cityBond,
    budget: team.budget,
    injuredCount: team.roster.filter((player) => player.injuredGamesRemaining > 0).length,
    foreignShare,
    localShare: finances[team.teamId]?.localShare ?? playerProgress.sentiment.localShareBaseline,
    hasCultureTag: team.city.cultureTags,
    cityId: team.city.cityId,
    region: team.city.region,
    opponentRegion: opponent.city.region,
    won: false,
    pointDiff: 0,
    attendance: environments.home.attendance ?? economy.ticket.attendanceBaseline,
    chemistry: chemistry.rating,
    lockerRoomRisk: chemistry.lockerRoomRisk,
  };
}

function buildKeyMoments(match: Match, teams: Team[], settlements: RoundSettlement['settlements']): string[] {
  const nameMap = new Map(teams.map((team) => [team.teamId, team.name]));
  const swings = match.quarters.map((quarter) => ({
    quarter: quarter.quarter,
    diff: Math.abs(quarter.home - quarter.away),
    leader: quarter.home >= quarter.away ? match.homeTeamId : match.awayTeamId,
  })).sort((a, b) => b.diff - a.diff);
  const best = swings[0];
  const moments = [
    `${nameMap.get(best.leader)} 在第 ${best.quarter} 节打出 ${best.diff} 分净胜`,
  ];
  [match.homeTeamId, match.awayTeamId].forEach((teamId) => {
    const top = [...match.playerStats[teamId]].sort((a, b) => b.points - a.points)[0];
    if (top) {
      moments.push(`${nameMap.get(teamId)} 得分最高：${top.playerId} ${top.points} 分`);
    }
  });
  if (match.environment.home.devilActive) {
    moments.push(match.environment.home.devilReason ?? '魔鬼主场生效');
  }
  Object.values(settlements).forEach((settlement) => {
    settlement.notes.forEach((note) => moments.push(note));
  });
  return moments;
}

export const useGameStore = create<GameState>((set, get) => ({
  phase: 'setup',
  stage: 'regular',
  seed: initialSeed,
  difficulty: initialDifficulty,
  effectiveSalaryCap: initialSalaryCap,
  teams: initialTeams,
  selectedTeamId: initialTeams[0].teamId,
  schedule: [],
  currentRound: 1,
  matches: [],
  standings: buildStandings([], initialTeams.map((team) => team.teamId)),
  tactics: { ...initialTeams[0].tactics },
  lastSettlement: null,
  pendingEvent: null,
  prepared: null,
  eventLog: [],
  cooldowns: {},
  devilCooldowns: {},
  lastPlayedRound: {},
  finances: createFinances(initialTeams, initialSalaryCap),
  seasonStats: createInitialSeasonStats(initialTeams.map((team) => team.teamId)),
  playoffSeries: [],
  playoffRoundIndex: 0,
  playoffChampionId: null,
  regularSeasonComplete: false,
  finalResult: null,
  isSeasonOver: false,
  facilities: { training: 0, medical: 0, atmosphere: 0 },
  facilityCooldown: 0,
  fanCooldowns: {},
  fanUses: {},
  mediaChoice: null,
  chainSchedules: {},
  attributions: [],
  foreignMarket: null,
  aiState: createInitialAIState(),
  replayLog: [],
  goalResults: {},
  rankingHistory: {},
  financeHistory: {},
  tutorialCompleted: false,
  tutorialActive: false,
  audioEnabled: audioConfig.enabledByDefault,
  achievements: [],
  records: loadRecords(),
  easterEggs: {},
  activeSlot: 1,
  autoSaveEnabled: true,
  lastAutoSaveAt: null,

  upgradeFacility: (type) => {
    const state = get();
    const team = state.teams.find((item) => item.teamId === state.selectedTeamId);
    if (!team) {
      return;
    }
    const result = upgradeFacility(team, type, facilities, state.facilityCooldown);
    set({
      teams: state.teams.map((item) => (item.teamId === team.teamId ? result.team : item)),
      facilityCooldown: result.success ? state.facilityCooldown : state.facilityCooldown,
      eventLog: [...state.eventLog, result.message],
    });
    if (result.success) {
      set({ facilityCooldown: facilities.upgradeCooldownRounds });
    }
  },

  runFanOperation: (operationId) => {
    const state = get();
    const team = state.teams.find((item) => item.teamId === state.selectedTeamId);
    if (!team) {
      return;
    }
    const result = runFanOperation(team, operationId, fanOperations, state.fanCooldowns, state.fanUses);
    set({
      teams: state.teams.map((item) => (item.teamId === team.teamId ? result.team : item)),
      fanCooldowns: result.cooldowns,
      fanUses: result.uses,
      eventLog: [...state.eventLog, result.message],
    });
  },

  setMediaChoice: (optionId) => set({ mediaChoice: optionId }),

  negotiateRenewal: (playerId, choice) => {
    const state = get();
    const team = state.teams.find((item) => item.teamId === state.selectedTeamId);
    const offer = team?.renewalOffers?.find((item) => item.playerId === playerId && item.status === 'pending');
    const player = team?.roster.find((item) => item.playerId === playerId);
    if (!team || !offer || !player) {
      return;
    }
    const result = negotiateRenewal(player, offer.askingSalary, choice, contracts, createRng(
      deriveSeed(state.seed, `${playerId}:renewal:${state.currentRound}`),
    ));
    set({
      teams: state.teams.map((item) => item.teamId === team.teamId ? {
        ...item,
        roster: item.roster.map((rosterPlayer) =>
          rosterPlayer.playerId === playerId ? result.player : rosterPlayer),
        eventFlags: {
          ...(item.eventFlags ?? {}),
          ...(result.failed ? { [`renewalFailed_${playerId}`]: true } : {}),
        },
        renewalOffers: item.renewalOffers?.map((entry) => entry.playerId === playerId ? {
          ...entry,
          status: result.success ? 'accepted' : choice === 'defer' ? 'deferred' : 'failed',
        } : entry),
      } : item),
      eventLog: [...state.eventLog, result.message],
    });
  },

  buyoutPlayer: (playerId) => {
    const state = get();
    const team = state.teams.find((item) => item.teamId === state.selectedTeamId);
    if (!team) {
      return;
    }
    const result = buyoutPlayer(team, playerId, contracts);
    if (!result.success) {
      set({ eventLog: [...state.eventLog, result.message] });
      return;
    }
    set({
      teams: state.teams.map((item) => (item.teamId === team.teamId ? result.team : item)),
      eventLog: [...state.eventLog, result.message],
    });
  },

  setSeed: (seed) => {
    const normalized = seed.trim() || league.seasonLabel;
    const difficulty = get().difficulty;
    const rebuilt = createTeams(normalized, difficulty);
    set({
      seed: normalized,
      difficulty,
      effectiveSalaryCap: resolveSalarySoftCap(league, difficultyConfig, difficulty),
      teams: rebuilt,
      selectedTeamId: rebuilt[0].teamId,
      tactics: { ...rebuilt[0].tactics },
      standings: buildStandings([], rebuilt.map((team) => team.teamId)),
      phase: 'setup',
      stage: 'regular',
      schedule: [],
      currentRound: 1,
      matches: [],
      lastSettlement: null,
      pendingEvent: null,
      prepared: null,
      eventLog: [],
      cooldowns: {},
      devilCooldowns: {},
      lastPlayedRound: {},
      seasonStats: createInitialSeasonStats(rebuilt.map((team) => team.teamId)),
      playoffSeries: [],
      playoffRoundIndex: 0,
      playoffChampionId: null,
      regularSeasonComplete: false,
      finalResult: null,
      isSeasonOver: false,
      facilities: { training: 0, medical: 0, atmosphere: 0 },
      facilityCooldown: 0,
      fanCooldowns: {},
      fanUses: {},
      mediaChoice: null,
      chainSchedules: {},
      attributions: [],
      foreignMarket: null,
      aiState: createInitialAIState(),
      replayLog: [],
      goalResults: {},
      rankingHistory: {},
      financeHistory: {},
      tutorialActive: false,
      achievements: [],
      easterEggs: {},
      finances: createFinances(rebuilt, resolveSalarySoftCap(league, difficultyConfig, difficulty)),
    });
  },

  setDifficulty: (difficulty) => {
    const normalized = normalizeDifficulty(difficulty, difficultyConfig);
    const { seed } = get();
    const rebuilt = createTeams(seed, normalized);
    const cap = resolveSalarySoftCap(league, difficultyConfig, normalized);
    set({
      difficulty: normalized,
      effectiveSalaryCap: cap,
      teams: rebuilt,
      selectedTeamId: rebuilt[0].teamId,
      tactics: { ...rebuilt[0].tactics },
      standings: buildStandings([], rebuilt.map((team) => team.teamId)),
      phase: 'setup',
      stage: 'regular',
      schedule: [],
      currentRound: 1,
      matches: [],
      lastSettlement: null,
      pendingEvent: null,
      prepared: null,
      eventLog: [],
      cooldowns: {},
      devilCooldowns: {},
      lastPlayedRound: {},
      seasonStats: createInitialSeasonStats(rebuilt.map((team) => team.teamId)),
      playoffSeries: [],
      playoffRoundIndex: 0,
      playoffChampionId: null,
      regularSeasonComplete: false,
      finalResult: null,
      isSeasonOver: false,
      facilities: { training: 0, medical: 0, atmosphere: 0 },
      facilityCooldown: 0,
      fanCooldowns: {},
      fanUses: {},
      mediaChoice: null,
      chainSchedules: {},
      attributions: [],
      foreignMarket: null,
      aiState: createInitialAIState(),
      replayLog: [],
      goalResults: {},
      rankingHistory: {},
      financeHistory: {},
      tutorialActive: false,
      achievements: [],
      easterEggs: {},
      finances: createFinances(rebuilt, cap),
    });
  },

  selectTeam: (teamId) => {
    const team = get().teams.find((item) => item.teamId === teamId);
    set({ selectedTeamId: teamId, tactics: team ? { ...team.tactics } : get().tactics });
  },

  startSeason: () => {
    const { seed, teams, selectedTeamId } = get();
    const selected = teams.find((team) => team.teamId === selectedTeamId) ?? teams[0];
    set({
      phase: 'season',
      stage: 'regular',
      schedule: buildSeasonSchedule(seed, teams, league.seedSchedule?.homeAwayFlipChance ?? 0),
      currentRound: 1,
      matches: [],
      standings: buildStandings([], teams.map((team) => team.teamId)),
      selectedTeamId: selected.teamId,
      tactics: { ...selected.tactics },
      lastSettlement: null,
      pendingEvent: null,
      prepared: null,
      seasonStats: createInitialSeasonStats(teams.map((team) => team.teamId)),
      playoffSeries: [],
      playoffRoundIndex: 0,
      playoffChampionId: null,
      regularSeasonComplete: false,
      finalResult: null,
      isSeasonOver: false,
      facilities: { training: 0, medical: 0, atmosphere: 0 },
      facilityCooldown: 0,
      fanCooldowns: {},
      fanUses: {},
      mediaChoice: null,
      chainSchedules: {},
      attributions: [],
      foreignMarket: null,
      aiState: createInitialAIState(),
      goalResults: {},
      rankingHistory: {},
      financeHistory: {},
      tutorialActive: false,
      achievements: [],
      easterEggs: {},
      replayLog: [{
        round: 0,
        label: '赛季启动',
        detail: `选择 ${selected.name}，难度 ${difficultyConfig.levels[get().difficulty].label}，种子 ${seed}`,
        snapshot: `预算 ${selected.budget} · 薪资软上限 ${get().effectiveSalaryCap} · 赛季目标 ${(selected.seasonGoals ?? []).join('、')}`,
        type: 'savePoint',
      }],
      eventLog: [`赛季启动：${selected.name}`],
    });
  },

  setTactic: (patch) => set((state) => ({ tactics: { ...state.tactics, ...patch } })),

  prepareMatch: () => {
    const state = get();
    if (state.pendingEvent || state.isSeasonOver || state.phase !== 'season' || state.stage === 'finished') {
      return;
    }
    const { seed, teams, selectedTeamId, schedule, currentRound, standings, matches,
      finances, devilCooldowns, lastPlayedRound, cooldowns, tactics: chosenTactics,
      stage, playoffSeries, playoffRoundIndex } = state;

    const activeSeries = stage === 'playoff'
      ? playoffSeries.filter((series) => series.round === playoffRoundIndex && !series.completed)
      : [];
    const fixtures = stage === 'playoff'
      ? activeSeries.map((series) => getPlayoffFixture(series, league))
      : schedule[currentRound - 1] ?? [];
    if (fixtures.length === 0) {
      set({ isSeasonOver: true, stage: 'finished' });
      return;
    }
    const playerFixture = fixtures.find(
      (item) => item.homeTeamId === selectedTeamId || item.awayTeamId === selectedTeamId,
    );
    const playerInvolved = Boolean(playerFixture);
    const mainFixture = playerFixture ?? fixtures[0];
    const aiStrength = difficultyConfig.levels[state.difficulty].aiStrength;
    const opponentId = mainFixture.homeTeamId === selectedTeamId
      ? mainFixture.awayTeamId : mainFixture.homeTeamId;
    const opponentTeam = teams.find((team) => team.teamId === opponentId);
    const playerTeam = teams.find((team) => team.teamId === selectedTeamId);
    const commonTactics = trackCommonTactic(
      matches, selectedTeamId, aiConfig.targeting.commonTacticLookback,
    );
    const targeting = opponentTeam && playerInvolved
      ? getTargetingAdjustment({
        playerTeamId: selectedTeamId,
        opponent: opponentTeam,
        playerTactics: chosenTactics,
        playerWinStreak: Math.max(0, getStreak(matches, selectedTeamId)),
        playerCommonTactic: commonTactics.offense,
        playerCommonDefense: commonTactics.defense,
        playerForeignInjured: (playerTeam?.roster ?? []).some((player) =>
          player.eligibility === 'foreign' && player.injuredGamesRemaining > 0),
        config: aiConfig,
        tacticsConfig: tactics,
        aiStrength,
        rng: createRng(deriveSeed(seed, `${mainFixture.matchId}:targeting`)),
      })
      : {
        active: false, marker: '', tactics: null, offenseModifier: 0,
        defenseModifier: 0, physicalityBonus: 0, notes: [],
      };

    const updatedTactics = teams.map((team) => {
      if (team.teamId === selectedTeamId) {
        return { ...team, tactics: { ...chosenTactics } };
      }
      if (targeting.active && team.teamId === opponentId && targeting.tactics) {
        return { ...team, tactics: { ...targeting.tactics } };
      }
      return team;
    });
    let mediaTeams = updatedTactics;
    if (state.mediaChoice) {
      const selected = updatedTactics.find((team) => team.teamId === selectedTeamId);
      const opponentId = mainFixture.homeTeamId === selectedTeamId
        ? mainFixture.awayTeamId : mainFixture.homeTeamId;
      const opponent = updatedTactics.find((team) => team.teamId === opponentId);
      if (selected && opponent) {
        const result = applyMediaChoice(selected, opponent, state.mediaChoice, mediaRelations);
        if (result) {
          mediaTeams = updatedTactics.map((team) =>
            team.teamId === selectedTeamId ? result.team :
              team.teamId === opponentId ? result.opponent : team);
        }
      }
    }
    const derbyNotes: string[] = [];
    const physicalityByTeam: Record<string, number> = {};
    const modifierByTeam: Record<string, TemporaryModifiers> = {};
    if (targeting.active && opponentTeam) {
      modifierByTeam[opponentId] = {
        offense: targeting.offenseModifier,
        defense: targeting.defenseModifier,
      };
    }
    const aiTeams = mediaTeams.map((team) => {
      const fixture = fixtures.find((item) =>
        item.homeTeamId === team.teamId || item.awayTeamId === team.teamId);
      if (!fixture) {
        return team;
      }
      const rivalId = fixture.homeTeamId === team.teamId ? fixture.awayTeamId : fixture.homeTeamId;
      const rival = mediaTeams.find((item) => item.teamId === rivalId);
      if (!rival) {
        return team;
      }
      const derby = getDerbyAdjustment({ team, opponent: rival, config: aiConfig, aiStrength });
      if (!derby.active) {
        return team;
      }
      physicalityByTeam[rivalId] = (physicalityByTeam[rivalId] ?? 0) + derby.physicalityBonus;
      if (team.teamId === selectedTeamId) {
        return team;
      }
      derbyNotes.push(derby.note);
      modifierByTeam[team.teamId] = {
        offense: (modifierByTeam[team.teamId]?.offense ?? 0) + derby.efficiencyModifier,
        defense: (modifierByTeam[team.teamId]?.defense ?? 0) + derby.efficiencyModifier,
      };
      return {
        ...team,
        roster: team.roster.map((player) => ({
          ...player,
          morale: clampScore(player.morale + derby.moraleBonus),
        })),
      };
    });
    if (targeting.physicalityBonus > 0) {
      physicalityByTeam[selectedTeamId] = (physicalityByTeam[selectedTeamId] ?? 0) + targeting.physicalityBonus;
    }
    const teamMap = new Map(aiTeams.map((team) => [team.teamId, team]));
    const environments: Record<string, MatchEnvironmentPair> = {};
    const seriesByFixture: Record<string, PlayoffSeries> = {};

    fixtures.forEach((fixture) => {
      const home = teamMap.get(fixture.homeTeamId);
      const away = teamMap.get(fixture.awayTeamId);
      if (!home || !away) {
        return;
      }
      const homeRecord = getRecord(standings, home.teamId);
      const attendance = calculateAttendance(
        home,
        economy,
        homeRecord,
        createMatchEnvironment(home, true, { attendance: economy.ticket.attendanceBaseline }),
      );
      environments[fixture.matchId] = buildMatchEnvironment({
        round: stage === 'playoff' ? league.regularSeason.rounds + playoffRoundIndex : currentRound,
        home,
        away,
        homeRecord,
        homeStreak: getStreak(matches, home.teamId),
        isBackToBack: stage === 'playoff'
          ? playoffRoundIndex > 1
          : currentRound - (lastPlayedRound[home.teamId] ?? 0) <= 1,
        attendance,
        isCritical: stage === 'playoff' || currentRound >= homeCourt.critical.minRound,
        devilCooldown: devilCooldowns[home.teamId] ?? 0,
        fixture,
      }, homeCourt);
      const series = activeSeries.find(
        (item) => item.higherSeedId === fixture.homeTeamId || item.higherSeedId === fixture.awayTeamId,
      );
      if (series) {
        seriesByFixture[fixture.matchId] = series;
      }
    });

    const mainEnv = environments[mainFixture.matchId];
    const mainHome = teamMap.get(mainFixture.homeTeamId) as Team;
    const mainAway = teamMap.get(mainFixture.awayTeamId) as Team;
    const values = buildEventValues({
      team: teamMap.get(selectedTeamId) as Team,
      opponent: selectedTeamId === mainFixture.homeTeamId ? mainAway : mainHome,
      fixture: mainFixture,
      environments: mainEnv,
      standings,
      matches,
      finances,
      currentRound: stage === 'playoff' ? league.regularSeason.rounds + playoffRoundIndex : currentRound,
    });
    const selectedTeamForEvent = teamMap.get(selectedTeamId) as Team;
    const lockerRoomEvent = selectLockerRoomEvent({
      team: selectedTeamForEvent,
      values,
      config: relationshipsConfig,
      rng: createRng(deriveSeed(seed, `${mainFixture.matchId}:locker-room`)),
    });
    const event = lockerRoomEvent ?? (playerInvolved
      ? selectEvent({
        values,
        phase: 'pre',
        cooldowns,
        eventConfig: generatedEvents,
        rng: createRng(deriveSeed(seed, `${mainFixture.matchId}:pre`)),
        orderSeed: deriveSeed(seed, `${mainFixture.matchId}:${currentRound}:event-order`),
        weightModifier: (candidate) => getEventWeightModifier(
          difficultyConfig, state.difficulty, candidate.category,
        ),
      })
      : null);

    const prepared: PreparedMatch = {
      stage,
      mainFixture,
      fixtures,
      environments,
      eventValues: values,
      modifiers: modifierByTeam,
      playerInvolved,
      seriesByFixture,
    };
    const aiState: AIState = {
      plans: {},
      targeting: { active: targeting.active, marker: targeting.marker, notes: targeting.notes },
      derbyNotes,
      physicalityByTeam,
      lastMarketRound: state.aiState.lastMarketRound,
    };
    const replayEntries: ReplayEntry[] = [
      ...(targeting.active ? targeting.notes.map((note) => ({
        round: currentRound, label: 'AI 针对性调整', detail: note,
        snapshot: `连胜 ${getStreak(matches, selectedTeamId)} · 对手 ${opponentTeam?.name ?? ''}`,
        type: 'aiTargeting' as const,
      })) : []),
      ...derbyNotes.map((note) => ({
        round: currentRound, label: '德比 AI 加成', detail: note,
        snapshot: 'AI 获得士气与对抗强度修正', type: 'aiTargeting' as const,
      })),
    ];
    const nextReplay = replayEntries.length > 0
      ? [...state.replayLog, ...replayEntries] : state.replayLog;

    if (event) {
      set({
        teams: aiTeams,
        prepared,
        aiState,
        replayLog: nextReplay,
        pendingEvent: { event, values, phase: 'pre', fixture: mainFixture, environment: mainEnv.home },
      });
      return;
    }
    set({ teams: aiTeams, prepared, aiState, replayLog: nextReplay });
    get().resolveEvent('__none__');
  },

  resolveEvent: (optionId) => {
    const state = get();
    const { pendingEvent, prepared, selectedTeamId, teams, cooldowns, eventLog } = state;
    if (!prepared) {
      return;
    }
    const effectiveLeague = { ...league, salarySoftCap: state.effectiveSalaryCap };

    let currentTeams = teams;
    let nextChainSchedules = state.chainSchedules;
    let modifiers = prepared.modifiers;
    let nextCooldowns = cooldowns;
    let newLog = eventLog;
    let nextSeasonStats = { ...state.seasonStats };

    if (pendingEvent && optionId !== '__none__') {
      const team = teams.find((item) => item.teamId === selectedTeamId);
      if (!team) {
        return;
      }
      const result = applyEventOption({
        event: pendingEvent.event,
        optionId,
        team,
        values: pendingEvent.values,
        config: playerProgress,
        rng: createRng(deriveSeed(state.seed, `${prepared.mainFixture.matchId}:${pendingEvent.event.eventId}:${optionId}`)),
      });
      currentTeams = teams.map((item) => (item.teamId === selectedTeamId ? result.team : item));
      nextCooldowns = { ...cooldowns, [result.eventId]: result.cooldownRounds };
      newLog = [...eventLog, ...result.notes];
      const chain = narrativeChains.chains.find((item) => item.chainId === pendingEvent.event.chainId);
      if (chain) {
        currentTeams = currentTeams.map((item) =>
          item.teamId === selectedTeamId ? setNarrativeFlag(item, chain.flag) : item);
        nextChainSchedules = { ...nextChainSchedules, [chain.flag]: state.currentRound };
        newLog = [...newLog, `事件链 ${chain.chainId}：${chain.description}（${chain.delayRounds} 轮后）`];
      }
      if (isPositiveEvent(result.effects)) {
        nextSeasonStats = {
          ...nextSeasonStats,
          [selectedTeamId]: {
            ...nextSeasonStats[selectedTeamId],
            positiveEvents: nextSeasonStats[selectedTeamId].positiveEvents + 1,
          },
        };
      }
      if (pendingEvent.phase === 'pre') {
        modifiers = {
          ...modifiers,
          [selectedTeamId]: {
            offense: result.effects.offense ?? 0,
            defense: result.effects.defense ?? 0,
          },
        };
      }
    }

    if (pendingEvent?.phase === 'post') {
      set({
        teams: currentTeams,
        pendingEvent: null,
        prepared: null,
        cooldowns: nextCooldowns,
        eventLog: newLog,
        seasonStats: nextSeasonStats,
      });
      return;
    }

    const { mainFixture, fixtures, environments } = prepared;
    const teamMap = new Map(currentTeams.map((team) => [team.teamId, team]));
    const roundMatches: Match[] = [];
    const teamContexts = new Map<string, { match: Match; environment: MatchEnvironment }>();

    fixtures.forEach((fixture) => {
      const home = teamMap.get(fixture.homeTeamId);
      const away = teamMap.get(fixture.awayTeamId);
      const envPair = environments[fixture.matchId];
      if (!home || !away || !envPair) {
        return;
      }
      const match = simulateMatch({
        fixture,
        home,
        away,
        homeEnvironment: envPair.home,
        awayEnvironment: envPair.away,
        league: effectiveLeague,
        tacticsConfig: tactics,
        playerConfig: players,
        rng: createRng(deriveSeed(state.seed, fixture.matchId)),
        temporaryModifiers: {
          home: {
            offense: modifiers[fixture.homeTeamId]?.offense ?? 0,
            defense: modifiers[fixture.homeTeamId]?.defense ?? 0,
          },
          away: {
            offense: modifiers[fixture.awayTeamId]?.offense ?? 0,
            defense: modifiers[fixture.awayTeamId]?.defense ?? 0,
          },
        },
        homeCourtConfig: homeCourt,
        playerProgress,
        matchPaceConfig: matchPace,
        briefingTemplatesConfig: briefingTemplates,
        commentaryConfig,
        audioConfig,
        commentarySeed: `${state.seed}:${fixture.matchId}`,
      });
      roundMatches.push(match);
      teamContexts.set(home.teamId, { match, environment: envPair.home });
      teamContexts.set(away.teamId, { match, environment: envPair.away });
    });

    const mainMatch = roundMatches.find((match) => match.matchId === mainFixture.matchId);
    if (!mainMatch) {
      return;
    }
    const eggTeam = currentTeams.find((team) => team.teamId === selectedTeamId) ?? currentTeams[0];
    const opponentOfMain = teamMap.get(
      selectedTeamId === mainFixture.homeTeamId ? mainFixture.awayTeamId : mainFixture.homeTeamId,
    );
    const easterEggText = selectEasterEgg(eggTeam.city, {
      isHome: mainFixture.homeTeamId === selectedTeamId,
      devilActive: Boolean(environments[mainFixture.matchId]?.home.devilActive),
      rivalryWin: Boolean(opponentOfMain) &&
        mainMatch.winnerTeamId === selectedTeamId &&
        eggTeam.city.rivalryTags.includes(opponentOfMain!.city.name),
      homeStreak: mainFixture.homeTeamId === selectedTeamId ? getStreak(state.matches, selectedTeamId) : 0,
      goalComplete: (state.goalResults[selectedTeamId] ?? []).some((goal) => goal.completed),
    });
    if (easterEggText) {
      mainMatch.easterEgg = easterEggText;
    }
    const nextEasterEggs = easterEggText
      ? { ...state.easterEggs, [mainMatch.matchId]: easterEggText }
      : state.easterEggs;

    const settlements: RoundSettlement['settlements'] = {};
    const attributions: EconomyAttributionItem[] = [];
    const settledTeamsBase = currentTeams.map((team) => {
      const context = teamContexts.get(team.teamId);
      if (!context) {
        return team;
      }
      const { match, environment } = context;
      const stats = match.playerStats[team.teamId] ?? [];
      const facilityEffects = getFacilityEffects(team.facilities, facilities);
      const progress = applyPostMatchProgress({
        team,
        match,
        stats,
        isHome: environment.isHome,
        isBackToBack: Boolean(environment.isBackToBack),
        devilActive: environment.isHome && Boolean(environment.devilActive),
        config: playerProgress,
        rng: createRng(deriveSeed(state.seed, `${match.matchId}:${team.teamId}:progress`)),
        devilFatigueCost: homeCourt.devil.fatigueCost,
        climateFactor: environment.climateFactor,
        homeCourtConfig: homeCourt,
        isRivalry: environment.eventContext.isRivalry,
        rivalryPressureWeight: homeCourt.rivalry.pressureWeight,
        bodyConfig: players,
        facilityEffects,
        extraInjuryRisk: state.aiState.physicalityByTeam[team.teamId] ?? 0,
      });
      const garbage = match.garbageTime;
      applyGarbageTimeProgress(progress.changes, garbage);
      if (garbage?.triggered) {
        progress.notes.push(
          `垃圾时间：主力疲劳降低 ${garbage.starterFatigueReduction}，年轻潜力获得成长系数 ${garbage.youngGrowthFactor}`,
        );
      }
      (team.roleCommitments ?? []).forEach((commitment) => {
        const player = progress.team.roster.find((item) => item.playerId === commitment.playerId);
        if (!player) {
          return;
        }
        const minutes = stats.find((stat) => stat.playerId === commitment.playerId)?.minutes ?? 0;
        const check = checkRoleCommitment(player, minutes, commitment, contracts);
        if (check?.breached) {
          progress.notes.push(
            `角色承诺违约：${commitment.playerId} 本场 ${minutes} 分钟，低于 ${commitment.minMinutes} 分钟；士气 ${check.moralePenalty}`,
          );
          progress.changes = progress.changes.map((change) =>
            change.playerId === commitment.playerId
              ? { ...change, moraleDelta: change.moraleDelta + check.moralePenalty } : change);
          progress.team = {
            ...progress.team,
            roster: progress.team.roster.map((item) => item.playerId === commitment.playerId
              ? { ...item, morale: Math.max(0, item.morale + check.moralePenalty) } : item),
          };
        }
      });
      const sentimentDelta = updateSentimentAfterMatch(progress.team, match, progress.localShare, playerProgress);
      const sentimentTeam = applySentimentDeltas(progress.team, sentimentDelta, playerProgress);
      const economyInput: EconomyInput = {
        team: sentimentTeam,
        match,
        environment,
        economy,
        league: effectiveLeague,
        localShare: progress.localShare,
        record: getRecord(state.standings, team.teamId),
        injuredCount: progress.team.roster.filter((player) => player.injuredGamesRemaining > 0).length,
        attendance: environment.attendance ?? economy.ticket.attendanceBaseline,
        facilityAttendanceBonus: facilityEffects.attendanceBonus,
      };
      const economyResult = settleTeamEconomy(economyInput);
      if (team.teamId === selectedTeamId) {
        attributions.push(...buildEconomyAttribution(economyInput, state.finances[team.teamId]));
      }
      settlements[team.teamId] = {
        teamId: team.teamId,
        fanMoodDelta: sentimentDelta.fanMoodDelta,
        cityBondDelta: sentimentDelta.cityBondDelta,
        localShare: progress.localShare,
        playerChanges: progress.changes,
        economy: economyResult.snapshot,
        notes: [...progress.notes, ...economyResult.notes],
      };
      return { ...sentimentTeam, budget: economyResult.snapshot.budget };
    });
    const settledTeams = settledTeamsBase.map((team) =>
      propagateMorale(team, relationshipsConfig, `${state.seed}:${state.currentRound}:${team.teamId}`));

    const updatedStandings = buildStandings(
      [...state.matches, ...roundMatches],
      settledTeams.map((team) => team.teamId),
    );
    const keyMoments = buildKeyMoments(mainMatch, settledTeams, settlements);
    const selectedChanges = settlements[selectedTeamId]?.playerChanges ?? [];
    const briefing = mainMatch.briefing
      ? appendSettlementBriefing(mainMatch.briefing, {
        injuredCount: selectedChanges.filter((change) => change.injured).length,
        highFatigueCount: selectedChanges.filter((change) => change.fatigueDelta > 8).length,
        teamName: settledTeams.find((team) => team.teamId === selectedTeamId)?.name,
      }, briefingTemplates)
      : [];
    const nextDevilCooldowns = { ...state.devilCooldowns };
    const nextLastPlayed = { ...state.lastPlayedRound };
    fixtures.forEach((fixture) => {
      const envPair = environments[fixture.matchId];
      if (!envPair) {
        return;
      }
      if (envPair.home.devilActive) {
        nextDevilCooldowns[fixture.homeTeamId] = homeCourt.devil.cooldownRounds + 1;
      }
      nextLastPlayed[fixture.homeTeamId] = state.currentRound;
      nextLastPlayed[fixture.awayTeamId] = state.currentRound;
    });
    const updatedFinances = { ...state.finances };
    Object.values(settlements).forEach((settlement) => {
      updatedFinances[settlement.teamId] = settlement.economy;
    });
    const nextRankingHistory = { ...state.rankingHistory };
    const nextFinanceHistory = { ...state.financeHistory };
    if (prepared.stage === 'regular') {
      updatedStandings.forEach((row) => {
        const previous = nextRankingHistory[row.teamId] ?? [];
        if (previous.some((point) => point.round === state.currentRound)) {
          return;
        }
        nextRankingHistory[row.teamId] = [...previous, {
          round: state.currentRound,
          rank: row.rank,
        }].sort((a, b) => a.round - b.round);
      });
      Object.entries(settlements).forEach(([teamId, settlement]) => {
        const previous = nextFinanceHistory[teamId] ?? [];
        if (previous.some((point) => point.round === state.currentRound)) {
          return;
        }
        const snapshot = settlement.economy;
        nextFinanceHistory[teamId] = [...previous, {
          round: state.currentRound,
          gateRevenue: snapshot.gateRevenue,
          sponsorIncome: snapshot.sponsorIncome,
          travelCost: snapshot.travelCost ?? 0,
          luxuryTax: snapshot.luxuryTax ?? 0,
        }].sort((a, b) => a.round - b.round);
      });
    }

    nextSeasonStats = { ...nextSeasonStats };
    teamContexts.forEach((context, teamId) => {
      const existing = nextSeasonStats[teamId];
      const settlement = settlements[teamId];
      if (!existing || !settlement) {
        return;
      }
      const isHome = context.environment.isHome;
      nextSeasonStats[teamId] = {
        ...existing,
        homeGames: existing.homeGames + (isHome ? 1 : 0),
        homeWins: existing.homeWins + (isHome && context.match.winnerTeamId === teamId ? 1 : 0),
        homeRevenue: existing.homeRevenue + settlement.economy.gateRevenue,
        homeAttendance: existing.homeAttendance + (settlement.economy.attendance ?? 0),
        devilActivations: existing.devilActivations + (isHome && context.environment.devilActive ? 1 : 0),
        injuredGames: existing.injuredGames + settlement.playerChanges
          .filter((change) => change.injured)
          .reduce((sum, change) => sum + change.injuredGames, 0),
        totalLuxuryTax: existing.totalLuxuryTax + (settlement.economy.luxuryTax ?? 0),
        localShareSum: existing.localShareSum + settlement.localShare,
        trackedGames: existing.trackedGames + 1,
      };
    });

    const selectedTeamAfter = settledTeams.find((team) => team.teamId === selectedTeamId);
    const postValues: EventContextValues = {
      ...prepared.eventValues,
      won: mainMatch.winnerTeamId === selectedTeamId,
      pointDiff: mainMatch.homeTeamId === selectedTeamId
        ? mainMatch.homeScore - mainMatch.awayScore
        : mainMatch.awayScore - mainMatch.homeScore,
      fanMood: selectedTeamAfter?.fanMood ?? prepared.eventValues.fanMood,
      cityBond: selectedTeamAfter?.cityBond ?? prepared.eventValues.cityBond,
      budget: selectedTeamAfter?.budget ?? prepared.eventValues.budget,
      injuredCount: settlements[selectedTeamId]?.playerChanges.filter((change) => change.injured).length ?? 0,
    };
    const postEvent = prepared.playerInvolved
      ? selectEvent({
        values: postValues,
        phase: 'post',
        cooldowns: nextCooldowns,
        eventConfig: generatedEvents,
        rng: createRng(deriveSeed(state.seed, `${mainFixture.matchId}:post`)),
        orderSeed: deriveSeed(state.seed, `${mainFixture.matchId}:${state.currentRound}:post-order`),
        weightModifier: (candidate) => getEventWeightModifier(
          difficultyConfig, state.difficulty, candidate.category,
        ),
      })
      : null;

    let nextTeams = settledTeams;
    let nextFinances = updatedFinances;
    let nextSeries = state.playoffSeries;
    let nextPlayoffRoundIndex = state.playoffRoundIndex;
    let nextStage: GameState['stage'] = prepared.stage;
    let nextChampion = state.playoffChampionId;
    let nextFinalResult = state.finalResult;
    let nextRegularComplete = state.regularSeasonComplete;
    let logWithMatches = [...newLog, ...roundMatches.map((match) => `${match.matchId} 完赛：${match.homeScore}-${match.awayScore}`)];

    const dueChainEntry = Object.entries(nextChainSchedules).find(([flag, setRound]) => {
      const chain = narrativeChains.chains.find((item) => item.flag === flag);
      return chain && isChainDue(chain, setRound, state.currentRound);
    });
    let chainPendingEvent: PendingEvent | null = null;
    if (dueChainEntry) {
      const chain = narrativeChains.chains.find((item) => item.flag === dueChainEntry[0])!;
      const definition = generatedEvents.find((event) => event.eventId === chain.nextEventId);
      if (definition) {
        chainPendingEvent = {
          event: definition, values: postValues, phase: 'post',
          fixture: mainFixture, environment: environments[mainFixture.matchId]?.home,
        };
        nextChainSchedules = { ...nextChainSchedules, [dueChainEntry[0]]: -999 };
        logWithMatches = [...logWithMatches, `事件链触发：${definition.title}`];
      }
    }
    let personalPendingEvent: PendingEvent | null = null;
    if (!chainPendingEvent && !postEvent && selectedTeamAfter) {
      const candidate = [...selectedTeamAfter.roster]
        .sort((a, b) => b.attributes.pot - a.attributes.pot)[0];
      const story = candidate
        ? selectPersonalStory(candidate, state.currentRound, narrativeChains,
          createRng(deriveSeed(state.seed, `story:${selectedTeamId}:${state.currentRound}`)))
        : null;
      const definition = story ? generatedEvents.find((event) => event.eventId === story.eventId) : null;
      if (story && definition) {
        personalPendingEvent = {
          event: definition, values: postValues, phase: 'post',
          fixture: mainFixture, environment: environments[mainFixture.matchId]?.home,
        };
        logWithMatches = [...logWithMatches, `个人故事触发：${story.title}`];
      }
    }

    if (state.currentRound >= contracts.renewalRound && selectedTeamAfter &&
        !selectedTeamAfter.renewalOffers?.length) {
      const offers = selectedTeamAfter.roster
        .filter((player) => player.attributes.pot >= contracts.corePotThreshold)
        .slice(0, 2)
        .map((player) => ({
          playerId: player.playerId,
          askingSalary: computeRenewalAsk(
            player,
            mainMatch.playerStats[selectedTeamId]?.find((stat) => stat.playerId === player.playerId)?.points ?? 0,
            selectedTeamAfter.cityBond,
            contracts,
          ),
          round: state.currentRound,
          status: 'pending' as const,
        }));
      if (offers.length > 0) {
        nextTeams = nextTeams.map((team) =>
          team.teamId === selectedTeamId ? { ...team, renewalOffers: offers } : team);
        logWithMatches = [...logWithMatches, '续约窗口开启：核心球员可谈判'];
      }
    }

    const goalMetrics = collectGoalMetrics({
      standings: updatedStandings, teams: nextTeams, seasonStats: nextSeasonStats,
    });
    const goalResults = evaluateAllGoals({
      goalsByTeam: Object.fromEntries(nextTeams.map((team) => [team.teamId, team.seasonGoals ?? []])),
      metricsByTeam: goalMetrics,
    }, seasonGoals);
    const goalReplayEntries: ReplayEntry[] = [];

    let nextForeignMarket = state.foreignMarket;
    const marketRound = aiConfig.market.openRound;
    if (prepared.stage === 'regular' && state.currentRound === marketRound &&
        nextForeignMarket?.round !== marketRound) {
      nextForeignMarket = createForeignMarket({
        seed: state.seed,
        round: marketRound,
        teams: nextTeams,
        standings: updatedStandings,
        salarySoftCap: state.effectiveSalaryCap,
        config: aiConfig,
        playerConfig: resolveDifficultyPlayerConfig(players, difficultyConfig, state.difficulty),
        playerTeamId: selectedTeamId,
        aiStrength: difficultyConfig.levels[state.difficulty].aiStrength,
      });
      logWithMatches = [...logWithMatches, `外援市场开启：${nextForeignMarket.targets.length} 名外援目标`];
    }

    if (prepared.stage === 'playoff') {
      const previousSeries = new Map(state.playoffSeries.map((series) => [series.seriesId, series]));
      nextSeries = state.playoffSeries.map((series) => {
        const game = roundMatches.find(
          (match) => prepared.seriesByFixture[match.matchId]?.seriesId === series.seriesId,
        );
        return game ? recordPlayoffGame(series, game, league) : series;
      });

      nextSeries.forEach((series) => {
        const previous = previousSeries.get(series.seriesId);
        if (!series.completed || previous?.completed || !series.winnerTeamId) {
          return;
        }
        const dividend = getPlayoffDividend(series.round, economy);
        const winnerId = series.winnerTeamId;
        nextTeams = nextTeams.map((team) =>
          team.teamId === winnerId ? { ...team, budget: team.budget + dividend } : team,
        );
        nextFinances = {
          ...nextFinances,
          [winnerId]: applyPlayoffDividend(nextFinances[winnerId], series.round, economy),
        };
        nextSeasonStats = {
          ...nextSeasonStats,
          [winnerId]: {
            ...nextSeasonStats[winnerId],
            playoffDividend: nextSeasonStats[winnerId].playoffDividend + dividend,
          },
        };
        logWithMatches = [...logWithMatches, `${winnerId} 获得 ${series.roundName} 分红 ${dividend}`];
      });

      const currentRoundSeries = nextSeries.filter((series) => series.round === state.playoffRoundIndex);
      const roundComplete = currentRoundSeries.length > 0 && currentRoundSeries.every((series) => series.completed);
      if (roundComplete) {
        if (state.playoffRoundIndex >= league.playoffs.roundNames.length) {
          nextStage = 'finished';
          nextChampion = getPlayoffChampion(nextSeries);
          nextRegularComplete = true;
          nextFinalResult = buildFinalResult({
            seed: state.seed,
            teams: nextTeams,
            matches: [...state.matches, ...roundMatches],
            standings: updatedStandings,
            finances: nextFinances,
            seasonStats: nextSeasonStats,
            playoffSeries: nextSeries,
            timeline: buildSeasonTimeline({
              matches: [...state.matches, ...roundMatches],
              eventLog: logWithMatches,
              playoffSeries: nextSeries,
              regularSeasonRounds: league.regularSeason.rounds,
            }),
            salaryCap: state.effectiveSalaryCap,
            difficulty: state.difficulty,
            goalResults,
          });
          logWithMatches = [...logWithMatches, `赛季结算完成，冠军：${nextChampion ?? '无'}`];
        } else {
          const nextRoundSeries = createNextRoundSeries(currentRoundSeries, state.standings, league);
          nextSeries = [...nextSeries, ...nextRoundSeries];
          nextPlayoffRoundIndex += 1;
          logWithMatches = [...logWithMatches, `季后赛进入${league.playoffs.roundNames[nextPlayoffRoundIndex - 1]}`];
        }
      }
    }

    if (nextStage === 'finished') {
      Object.entries(goalResults).forEach(([teamId, results]) => {
        const reward = sumGoalRewards(results).budget;
        if (reward <= 0) {
          return;
        }
        nextFinances[teamId] = {
          ...nextFinances[teamId],
          budget: nextFinances[teamId].budget + reward,
        };
        nextTeams = nextTeams.map((team) =>
          team.teamId === teamId ? { ...team, budget: team.budget + reward } : team);
        logWithMatches = [...logWithMatches, `${teamId} 完成赛季目标，解锁额外预算 ${reward}`];
      });
      goalReplayEntries.push(...Object.entries(goalResults).flatMap(([teamId, results]) =>
        results.filter((result) => result.completed).map((result) => ({
          round: state.currentRound,
          label: '赛季目标完成',
          detail: `${teamId}：${result.label}（${result.actual} / ${result.target}）`,
          snapshot: `奖励预算 ${result.budgetReward} · 评级加成 ${result.gradeBonus}`,
          type: 'goalComplete' as const,
        }))));
    }

    let nextAchievements = state.achievements;
    let nextRecords = state.records;
    if (nextStage === 'finished') {
      const achievementTeam = nextTeams.find((team) => team.teamId === selectedTeamId) ?? nextTeams[0];
      const metrics = buildAchievementMetrics({
        config: achievementConfig,
        team: achievementTeam,
        seed: state.seed,
        standings: updatedStandings,
        matches: [...state.matches, ...roundMatches],
        seasonStats: nextSeasonStats,
        finalResult: nextFinalResult,
        goalResults: goalResults[selectedTeamId] ?? [],
        playoffReached: (updatedStandings.find((row) => row.teamId === selectedTeamId)?.rank
          ?? league.teamCount + 1) <= league.playoffs.qualifyingTeams,
        champion: nextChampion === selectedTeamId,
        teams: nextTeams,
      });
      nextAchievements = [
        ...state.achievements.filter((item) => item.teamId !== selectedTeamId),
        ...evaluateAchievements({
          config: achievementConfig,
          team: achievementTeam,
          seed: state.seed,
          standings: updatedStandings,
          matches: [...state.matches, ...roundMatches],
          seasonStats: nextSeasonStats,
          finalResult: nextFinalResult,
          goalResults: goalResults[selectedTeamId] ?? [],
          playoffReached: (updatedStandings.find((row) => row.teamId === selectedTeamId)?.rank
            ?? league.teamCount + 1) <= league.playoffs.qualifyingTeams,
          champion: nextChampion === selectedTeamId,
          teams: nextTeams,
        }),
      ];
      nextRecords = updateRecords(state.records, metrics, nextFinalResult, selectedTeamId);
      saveRecords(nextRecords);
    }

    set({
      teams: nextTeams,
      matches: [...state.matches, ...roundMatches],
      standings: updatedStandings,
      finances: nextFinances,
      seasonStats: nextSeasonStats,
      playoffSeries: nextSeries,
      playoffRoundIndex: nextPlayoffRoundIndex,
      playoffChampionId: nextChampion,
      regularSeasonComplete: nextRegularComplete,
      finalResult: nextFinalResult,
      stage: nextStage,
      isSeasonOver: nextStage === 'finished',
      devilCooldowns: nextDevilCooldowns,
      lastPlayedRound: nextLastPlayed,
      lastSettlement: { match: mainMatch, settlements, keyMoments, briefing },
      attributions,
      eventLog: logWithMatches,
      pendingEvent: chainPendingEvent ?? personalPendingEvent ?? (postEvent
        ? { event: postEvent, values: postValues, phase: 'post', fixture: mainFixture, environment: environments[mainFixture.matchId].home }
        : null),
      prepared: postEvent ? prepared : null,
      cooldowns: nextCooldowns,
      chainSchedules: nextChainSchedules,
      goalResults,
      achievements: nextAchievements,
      records: nextRecords,
      easterEggs: nextEasterEggs,
      rankingHistory: nextRankingHistory,
      financeHistory: nextFinanceHistory,
      foreignMarket: nextForeignMarket,
      replayLog: goalReplayEntries.length > 0
        ? [...state.replayLog, ...goalReplayEntries] : state.replayLog,
      aiState: {
        ...state.aiState,
        lastMarketRound: nextForeignMarket?.round ?? state.aiState.lastMarketRound,
      },
    });
    const savedAt = performAutoSave(get());
    if (savedAt) {
      set({ lastAutoSaveAt: savedAt });
    }
  },

  advanceRound: () => {
    const state = get();
    if (state.pendingEvent || state.stage !== 'regular') {
      return;
    }
    if (state.currentRound >= league.regularSeason.rounds) {
      set({
        regularSeasonComplete: true,
        stage: 'playoff',
        playoffSeries: createInitialPlayoffSeries(state.standings, league),
        playoffRoundIndex: 1,
        lastSettlement: null,
        prepared: null,
        isSeasonOver: false,
        eventLog: [...state.eventLog, `常规赛结束，${league.playoffs.qualifyingTeams} 支球队进入季后赛`],
      });
      const playoffSavedAt = performAutoSave(get());
      if (playoffSavedAt) {
        set({ lastAutoSaveAt: playoffSavedAt });
      }
      return;
    }
    set({
      currentRound: state.currentRound + 1,
      teams: state.teams.map((team) => decrementInjuries(team)),
      lastSettlement: null,
      prepared: null,
      cooldowns: decrementCooldowns(state.cooldowns),
      devilCooldowns: decrementCooldowns(state.devilCooldowns),
      isSeasonOver: false,
    });
    const savedAt = performAutoSave(get());
    if (savedAt) {
      set({ lastAutoSaveAt: savedAt });
    }
  },

  resetSeason: () => {
    const { seed, selectedTeamId, difficulty } = get();
    const rebuilt = createTeams(seed, difficulty);
    const selected = rebuilt.find((team) => team.teamId === selectedTeamId) ?? rebuilt[0];
    const cap = resolveSalarySoftCap(league, difficultyConfig, difficulty);
    set({
      phase: 'setup',
      stage: 'regular',
      teams: rebuilt,
      selectedTeamId: selected.teamId,
      tactics: { ...selected.tactics },
      schedule: [],
      currentRound: 1,
      matches: [],
      standings: buildStandings([], rebuilt.map((team) => team.teamId)),
      lastSettlement: null,
      pendingEvent: null,
      prepared: null,
      eventLog: [],
      cooldowns: {},
      devilCooldowns: {},
      lastPlayedRound: {},
      seasonStats: createInitialSeasonStats(rebuilt.map((team) => team.teamId)),
      playoffSeries: [],
      playoffRoundIndex: 0,
      playoffChampionId: null,
      regularSeasonComplete: false,
      finalResult: null,
      isSeasonOver: false,
      facilities: { training: 0, medical: 0, atmosphere: 0 },
      facilityCooldown: 0,
      fanCooldowns: {},
      fanUses: {},
      mediaChoice: null,
      chainSchedules: {},
      attributions: [],
      effectiveSalaryCap: cap,
      foreignMarket: null,
      aiState: createInitialAIState(),
      replayLog: [],
      goalResults: {},
      rankingHistory: {},
      financeHistory: {},
      tutorialActive: false,
      achievements: [],
      easterEggs: {},
      finances: createFinances(rebuilt, cap),
    });
  },

  openForeignMarket: () => {
    const state = get();
    if (state.phase !== 'season' || state.stage !== 'regular') {
      return;
    }
    const round = Math.max(state.currentRound, aiConfig.market.openRound);
    const market = createForeignMarket({
      seed: state.seed,
      round,
      teams: state.teams,
      standings: state.standings,
      salarySoftCap: state.effectiveSalaryCap,
      config: aiConfig,
      playerConfig: resolveDifficultyPlayerConfig(players, difficultyConfig, state.difficulty),
      playerTeamId: state.selectedTeamId,
      aiStrength: difficultyConfig.levels[state.difficulty].aiStrength,
    });
    set({
      foreignMarket: market,
      aiState: { ...state.aiState, lastMarketRound: round },
      eventLog: [...state.eventLog, `外援市场开放：${market.targets.length} 名外援目标，AI 报价 ${market.bids.length} 笔`],
    });
  },

  placeForeignBid: (targetId, amount) => {
    const state = get();
    if (!state.foreignMarket || state.foreignMarket.resolved || state.phase !== 'season') {
      return;
    }
    const team = state.teams.find((item) => item.teamId === state.selectedTeamId);
    if (!team) {
      return;
    }
    const market = placeBid({
      market: state.foreignMarket, team, targetId, amount,
      salarySoftCap: state.effectiveSalaryCap,
    });
    const target = market.targets.find((item) => item.targetId === targetId);
    set({
      foreignMarket: market,
      eventLog: [...state.eventLog, `${team.name} 对 ${target?.label ?? targetId} 报价 ${Math.round(amount)}`],
      replayLog: [...state.replayLog, {
        round: state.currentRound,
        label: '外援市场报价',
        detail: `${team.name} 对 ${target?.label ?? targetId} 报价 ${Math.round(amount)}`,
        snapshot: `薪资空间 ${Math.max(0, state.effectiveSalaryCap - team.salaryUsed)} · 状态 ${market.bids.find((bid) => bid.teamId === team.teamId && bid.targetId === targetId)?.affordable ? '有效' : '超出薪资空间'}`,
        type: 'marketBid',
      }],
    });
  },

  resolveForeignMarket: () => {
    const state = get();
    if (!state.foreignMarket || state.foreignMarket.resolved) {
      return;
    }
    const result = resolveMarket({
      market: state.foreignMarket,
      teams: state.teams,
      playerConfig: resolveDifficultyPlayerConfig(players, difficultyConfig, state.difficulty),
      config: aiConfig,
      seed: state.seed,
    });
    const updatedFinances = { ...state.finances };
    result.teams.forEach((team) => {
      const previous = state.teams.find((item) => item.teamId === team.teamId);
      if (previous && previous.salaryUsed !== team.salaryUsed) {
        updatedFinances[team.teamId] = {
          ...updatedFinances[team.teamId],
          salaryUsed: team.salaryUsed,
          budget: team.budget,
          luxuryTax: Math.max(0, team.salaryUsed - state.effectiveSalaryCap),
        };
      }
    });
    set({
      teams: result.teams,
      finances: updatedFinances,
      foreignMarket: result.market,
      eventLog: [...state.eventLog, ...result.notes],
      replayLog: [...state.replayLog, ...result.notes.map((note) => ({
        round: state.currentRound,
        label: '外援市场成交',
        detail: note,
        snapshot: `薪资软上限 ${state.effectiveSalaryCap}`,
        type: 'marketBid' as const,
      }))],
    });
  },

  exportSave: () => {
    const state = get();
    const save = createSaveFile({
      seed: state.seed, difficulty: state.difficulty, state: buildSaveSnapshot(state),
    });
    saveToLocalStorage(save);
    return JSON.stringify(save);
  },

  importSave: (json) => {
    const migration = parseSaveWithMigration(json);
    if (!migration.save) {
      throw new Error(migration.warnings.join('；') || '存档导入失败');
    }
    const save = migration.save;
    const snapshot = save.state;
    set({
      ...(snapshot as unknown as Partial<GameState>),
      seed: save.seed,
      difficulty: save.difficulty,
      effectiveSalaryCap: resolveSalarySoftCap(league, difficultyConfig, save.difficulty),
      rankingHistory: (snapshot.rankingHistory as GameState['rankingHistory']) ?? {},
      financeHistory: (snapshot.financeHistory as GameState['financeHistory']) ?? {},
      tutorialCompleted: snapshot.tutorialCompleted === true,
      tutorialActive: snapshot.tutorialActive === true,
      audioEnabled: snapshot.audioEnabled !== false,
      achievements: (snapshot.achievements as GameState['achievements']) ?? [],
      records: (snapshot.records as GameState['records']) ?? loadRecords(),
      easterEggs: (snapshot.easterEggs as GameState['easterEggs']) ?? {},
      activeSlot: (snapshot.activeSlot as number) ?? get().activeSlot,
      autoSaveEnabled: snapshot.autoSaveEnabled !== false,
      lastAutoSaveAt: (snapshot.lastAutoSaveAt as string | null) ?? null,
    });
  },

  setActiveSlot: (slot) => set({ activeSlot: Math.min(3, Math.max(1, Math.floor(slot))) }),
  toggleAutoSave: () => set((state) => ({ autoSaveEnabled: !state.autoSaveEnabled })),
  saveToCurrentSlot: () => {
    const state = get();
    const save = createSaveFile({
      seed: state.seed, difficulty: state.difficulty, state: buildSaveSnapshot(state),
    });
    const ok = saveToSlot(state.activeSlot, save);
    if (ok) {
      set({ lastAutoSaveAt: save.savedAt });
    }
    return ok;
  },
  loadFromCurrentSlot: () => {
    const result = loadFromSlot(get().activeSlot);
    if (result.save) {
      get().importSave(JSON.stringify(result.save));
    }
    return result.warnings;
  },

  startTutorial: () => set({
    tutorialActive: true,
    phase: 'setup',
    tutorialCompleted: get().tutorialCompleted,
  }),

  completeTutorial: () => set({
    tutorialCompleted: true,
    tutorialActive: false,
    phase: 'setup',
    eventLog: [`${tutorialConfig.title} 已完成`],
  }),

  exitTutorial: () => set({ tutorialActive: false, phase: 'setup' }),
  toggleAudio: () => set((state) => ({ audioEnabled: !state.audioEnabled })),
}));
