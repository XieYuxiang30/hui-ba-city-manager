import { generateMatchBriefing } from './briefing';
import { generateAudioCues, generateCommentary } from './commentary';
import { computeChemistryModifier } from './chemistry';
import {
  computeComebackScoreBonus, computePlayerFouls, getQuarterPace, isGarbageTime, resolveKeyPossessions,
} from './matchPace';
import { calculateForeignUsageImpact, allocatePlayerStats } from './playerStatsAllocator';
import { checkStarterPositions, hasCenterScarcity } from './positionRules';
import { getAvailablePlayers } from './roster';
import { computeYoungPlayerVolatility } from './homeCourt';
import type {
  ForeignUsageImpact,
  GarbageTimeInfo,
  HomeCourtConfig,
  MatchPaceConfig,
  PlayerProgressConfig,
  TemporaryModifiers,
  GameEventContext,
  Match,
  MatchEnvironment,
  Player,
  PlayerConfig,
  QuarterScore,
  SimulateMatchInput,
  TacticsConfig,
  Team,
  TeamEfficiency,
} from './types';

export interface EfficiencyContext {
  team: Team;
  opponent: Team;
  environment: MatchEnvironment;
  tacticsConfig: TacticsConfig;
  playerConfig: PlayerConfig;
  league: SimulateMatchInput['league'];
  impact?: ForeignUsageImpact;
  temporaryModifier?: TemporaryModifiers;
  playerProgress?: PlayerProgressConfig;
}

function average(values: number[]): number {
  if (values.length === 0) {
    return 0;
  }
  return values.reduce((sum, value) => sum + value, 0) / values.length;
}

export function selectStarters(
  team: Team,
  playerConfig: PlayerConfig,
  league: SimulateMatchInput['league'],
): Player[] {
  const selection = league.simulation.starterSelection;
  const weights = selection.attributeWeights;
  const divisor = league.simulation.efficiencyDivisor;
  const priority = playerConfig.starterRolePriority;

  return getAvailablePlayers(team)
    .map((player) => {
      const weightedAttributes = playerConfig.attributeKeys.reduce(
        (sum, key) => sum + player.attributes[key] * weights[key],
        0,
      );
      const priorityIndex = priority.indexOf(player.roleType);
      const priorityBonus = (priority.length - Math.max(0, priorityIndex)) * selection.rolePriorityBonus;
      return { player, score: weightedAttributes / divisor + priorityBonus };
    })
    .sort((a, b) => b.score - a.score || a.player.playerId.localeCompare(b.player.playerId))
    .slice(0, league.roster.startersCount)
    .map((entry) => entry.player);
}

export function createMatchEnvironment(
  team: Team,
  isHome: boolean,
  eventContext?: Partial<GameEventContext>,
): MatchEnvironment {
  const defaults: GameEventContext = {
    eventIds: [],
    isRivalry: false,
    isCriticalGame: false,
    homeWinStreak: 0,
    attendance: 0,
  };
  return {
    teamId: team.teamId,
    cityId: team.cityId,
    isHome,
    homeCourtPower: team.city.homeCourtPower,
    awayPenalty: team.city.awayPenalty,
    travelCostCoeff: team.city.travelCostCoeff,
    climateFactor: team.city.climateFactor,
    homeCourtLevel: team.city.homeCourtLevel,
    devilTriggerActive: false,
    homeCityId: team.cityId,
    awayCityId: team.cityId,
    travelDistance: 0,
    isBackToBack: false,
    homeCrowdIntensity: 0,
    devilActive: false,
    devilReason: '基础环境',
    devilCooldownRemaining: 0,
    climateMod: 0,
    rivalryMod: 0,
    homeModifier: 0,
    awayModifier: 0,
    attendance: eventContext?.attendance ?? 0,
    travelFatigue: 0,
    eventContext: { ...defaults, ...eventContext },
  };
}

export function computeTeamEfficiency(context: EfficiencyContext): TeamEfficiency {
  const { team, opponent, environment, tacticsConfig, playerConfig, league } = context;
  const sim = league.simulation;
  const divisor = sim.efficiencyDivisor;
  const starters = selectStarters(team, playerConfig, league);
  const impact = context.impact ?? calculateForeignUsageImpact(team, team.tactics.offense, tacticsConfig, league);

  const offenseWeights = tacticsConfig.roleOffenseWeight[team.tactics.offense];
  const defenseWeights = tacticsConfig.roleDefenseWeight[team.tactics.defense];
  const offenseStarterContribution = starters.reduce(
    (sum, player) => sum + player.attributes.off * sim.offense.starterAttackWeight * offenseWeights[player.roleType],
    0,
  );
  const defenseStarterContribution = starters.reduce(
    (sum, player) => sum + player.attributes.def * sim.defense.starterDefenseWeight * defenseWeights[player.roleType],
    0,
  );

  const positionCheck = checkStarterPositions(starters, playerConfig);
  const fitOffense = offenseStarterContribution * positionCheck.averageFit;
  const fitDefense = defenseStarterContribution * positionCheck.averageFit;
  const centerScarcityPenalty = hasCenterScarcity(team, playerConfig)
    ? playerConfig.positionFit.centerScarcityReboundPenalty + playerConfig.positionFit.centerScarcityRimPenalty
    : 0;

  const foreignStarters = starters.filter((player) => player.eligibility === 'foreign');
  const foreignAttack = foreignStarters.reduce((sum, player) => sum + player.attributes.off, 0);
  const foreignHardSolve =
    foreignStarters.length * sim.foreignHardSolve.perForeignStarter +
    (foreignAttack / divisor) * sim.foreignHardSolve.attributeWeight;
  const foreignExcess = Math.max(0, impact.foreignShare - sim.foreignHardSolve.highUsageThreshold);
  const usagePenalty = foreignExcess * sim.foreignHardSolve.highUsagePenalty;

  const averageMorale = average(starters.map((player) => player.morale));
  const chemistry = sim.chemistry.base +
    (averageMorale - divisor / 2) * sim.chemistry.moraleWeight +
    (team.cityBond - divisor / 2) * sim.chemistry.cityBondWeight +
    computeChemistryModifier(team, playerConfig);

  const homeCourtModifier = environment.isHome
    ? (environment.homeModifier ?? sim.homeCourt.baseBonus + environment.homeCourtPower * sim.homeCourt.homePowerWeight)
    : (environment.awayModifier ?? -environment.awayPenalty * sim.homeCourt.awayPenaltyWeight);
  const temporaryOffense = context.temporaryModifier?.offense ?? 0;
  const temporaryDefense = context.temporaryModifier?.defense ?? 0;

  const fatigue = average(starters.map((player) => player.fatigue));
  const injury = average(starters.map((player) => player.injury));
  const excessFatigue = context.playerProgress
    ? average(starters.map((player) => Math.max(0, player.fatigue - context.playerProgress!.fatigue.threshold)))
    : 0;
  const reboundProtection = average(starters.map((player) => player.attributes.reb)) * sim.defense.reboundProtectionWeight;
  const tacticCounter = tacticsConfig.offenseVsDefense[opponent.tactics.offense][team.tactics.defense] * sim.defense.tacticCounterScale;

  const offense =
    sim.offense.base +
    fitOffense +
    positionCheck.efficiencyModifier +
    foreignHardSolve +
    chemistry +
    homeCourtModifier +
    temporaryOffense -
    fatigue * sim.fatigue.offenseWeight -
    excessFatigue * (context.playerProgress?.fatigue.excessEfficiencyPenalty ?? 0) -
    injury * sim.injury.offenseWeight -
    usagePenalty;
  const defense =
    sim.defense.base +
    fitDefense +
    positionCheck.efficiencyModifier +
    reboundProtection +
    tacticCounter +
    temporaryDefense -
    centerScarcityPenalty -
    fatigue * sim.fatigue.defenseWeight -
    excessFatigue * (context.playerProgress?.fatigue.excessEfficiencyPenalty ?? 0) -
    injury * sim.injury.defenseWeight;

  return { offense, defense, starters, foreignShare: impact.foreignShare };
}

function computeQuarterScores(
  home: TeamEfficiency,
  away: TeamEfficiency,
  league: SimulateMatchInput['league'],
  rng: SimulateMatchInput['rng'],
  homeEnvironment: MatchEnvironment,
  awayEnvironment: MatchEnvironment,
  homeTeam: Team,
  awayTeam: Team,
  homeCourtConfig?: HomeCourtConfig,
  matchPaceConfig?: MatchPaceConfig,
): { homeScores: number[]; awayScores: number[] } {
  const scoring = league.simulation.scoring;
  const divisor = league.simulation.efficiencyDivisor;
  const homeAdjusted = home.offense + (scoring.defenseBaseline - away.defense) * scoring.defenseSuppressionWeight;
  const awayAdjusted = away.offense + (scoring.defenseBaseline - home.defense) * scoring.defenseSuppressionWeight;
  const homeVolatility = homeCourtConfig
    ? computeYoungPlayerVolatility(homeTeam, homeEnvironment, homeCourtConfig)
    : 0;
  const awayVolatility = homeCourtConfig
    ? computeYoungPlayerVolatility(awayTeam, awayEnvironment, homeCourtConfig)
    : 0;

  const homeScores: number[] = [];
  const awayScores: number[] = [];
  for (let quarter = 0; quarter < league.simulation.quarters; quarter += 1) {
    const pace = matchPaceConfig ? getQuarterPace(matchPaceConfig, quarter) : undefined;
    const weight = scoring.quarterWeights[quarter] * (pace?.efficiencyWeight ?? 1);
    const volatilityScale = pace?.volatilityScale ?? 1;
    let homeRaw = scoring.pace * (homeAdjusted / divisor) * weight +
      rng.nextRange(scoring.noiseMin - homeVolatility * volatilityScale,
        scoring.noiseMax + homeVolatility * volatilityScale);
    let awayRaw = scoring.pace * (awayAdjusted / divisor) * weight +
      rng.nextRange(scoring.noiseMin - awayVolatility * volatilityScale,
        scoring.noiseMax + awayVolatility * volatilityScale);
    if (matchPaceConfig && pace && pace.comebackWeight > 0) {
      const cumulativeDiff = homeScores.reduce((sum, score) => sum + score, 0) -
        awayScores.reduce((sum, score) => sum + score, 0);
      if (cumulativeDiff < 0) {
        homeRaw *= 1 + computeComebackScoreBonus(
          Math.abs(cumulativeDiff), getAvailablePlayers(homeTeam), matchPaceConfig, rng) * pace.comebackWeight;
      } else if (cumulativeDiff > 0) {
        awayRaw *= 1 + computeComebackScoreBonus(
          Math.abs(cumulativeDiff), getAvailablePlayers(awayTeam), matchPaceConfig, rng) * pace.comebackWeight;
      }
    }
    homeScores.push(Math.max(scoring.minimumScore, Math.round(homeRaw)));
    awayScores.push(Math.max(scoring.minimumScore, Math.round(awayRaw)));
  }
  return { homeScores, awayScores };
}

export function simulateMatch(input: SimulateMatchInput): Match {
  const {
    fixture, home, away, homeEnvironment, awayEnvironment, league, tacticsConfig, playerConfig, rng,
    temporaryModifiers, homeCourtConfig, playerProgress, matchPaceConfig, briefingTemplatesConfig,
    commentaryConfig, audioConfig, commentarySeed, efficiencyCache,
  } = input;

  const homeImpact = calculateForeignUsageImpact({ roster: getAvailablePlayers(home) }, home.tactics.offense, tacticsConfig, league);
  const awayImpact = calculateForeignUsageImpact({ roster: getAvailablePlayers(away) }, away.tactics.offense, tacticsConfig, league);

  const resolveEfficiency = (context: EfficiencyContext): TeamEfficiency => {
    const cached = efficiencyCache?.get(context);
    if (cached) {
      return cached;
    }
    const computed = computeTeamEfficiency(context);
    efficiencyCache?.set(context, computed);
    return computed;
  };
  const homeEfficiency = resolveEfficiency({
    team: home,
    opponent: away,
    environment: homeEnvironment,
    tacticsConfig,
    playerConfig,
    league,
    impact: homeImpact,
    temporaryModifier: temporaryModifiers?.home,
    playerProgress,
  });
  const awayEfficiency = resolveEfficiency({
    team: away,
    opponent: home,
    environment: awayEnvironment,
    tacticsConfig,
    playerConfig,
    league,
    impact: awayImpact,
    temporaryModifier: temporaryModifiers?.away,
    playerProgress,
  });

  const { homeScores, awayScores } = computeQuarterScores(
    homeEfficiency,
    awayEfficiency,
    league,
    rng,
    homeEnvironment,
    awayEnvironment,
    home,
    away,
    homeCourtConfig,
    matchPaceConfig,
  );
  const quarters: QuarterScore[] = homeScores.map((score, index) => ({
    quarter: index + 1,
    home: score,
    away: awayScores[index],
  }));
  const homeScore = homeScores.reduce((sum, score) => sum + score, 0);
  const awayScore = awayScores.reduce((sum, score) => sum + score, 0);
  const finalDiff = Math.abs(homeScore - awayScore);

  let garbageTime: GarbageTimeInfo | undefined;
  if (matchPaceConfig && isGarbageTime(
    finalDiff, matchPaceConfig.garbageTime.remainingMinutesMax * 60, matchPaceConfig,
  )) {
    const allPlayers = [...getAvailablePlayers(home), ...getAvailablePlayers(away)];
    const affectedPlayerIds = [...homeEfficiency.starters, ...awayEfficiency.starters]
      .slice(0, matchPaceConfig.garbageTime.maxStartersAffected * 2)
      .map((player) => player.playerId);
    const benchPlayerIds = allPlayers
      .filter((player) => !affectedPlayerIds.includes(player.playerId))
      .slice(0, 5)
      .map((player) => player.playerId);
    const youngPlayerIds = allPlayers
      .filter((player) => player.attributes.pot >= matchPaceConfig!.garbageTime.youngPotThreshold)
      .slice(0, 4)
      .map((player) => player.playerId);
    garbageTime = {
      triggered: true,
      scoreDiff: finalDiff,
      remainingSeconds: matchPaceConfig.garbageTime.remainingMinutesMax * 60,
      affectedPlayerIds,
      benchPlayerIds,
      youngPlayerIds,
      starterFatigueReduction: matchPaceConfig.garbageTime.starterFatigueReduction,
      youngGrowthFactor: matchPaceConfig.garbageTime.youngGrowthFactor,
    };
  }

  const clutchResult = !garbageTime?.triggered && matchPaceConfig
    ? resolveKeyPossessions({
      home, away, homeEnvironment, awayEnvironment, homeScore, awayScore, config: matchPaceConfig, rng,
    })
    : { events: [], modifiers: {} };
  const keyPossessions = clutchResult.events;
  const clutchModifiers = {
    ...Object.fromEntries(getAvailablePlayers(home).map((player) =>
      [player.playerId, clutchResult.modifiers[home.teamId] ?? 0])),
    ...Object.fromEntries(getAvailablePlayers(away).map((player) =>
      [player.playerId, clutchResult.modifiers[away.teamId] ?? 0])),
  };

  const homeFouls = matchPaceConfig ? computePlayerFouls(getAvailablePlayers(home), matchPaceConfig, rng) : {};
  const awayFouls = matchPaceConfig ? computePlayerFouls(getAvailablePlayers(away), matchPaceConfig, rng) : {};

  const homeAllocation = allocatePlayerStats({
    team: home,
    teamScore: homeScore,
    offense: home.tactics.offense,
    tacticsConfig,
    league,
    impact: homeImpact,
    playerProgress,
    garbageTime,
    clutchModifiers,
    matchPaceConfig,
    fouls: homeFouls,
  });
  const awayAllocation = allocatePlayerStats({
    team: away,
    teamScore: awayScore,
    offense: away.tactics.offense,
    tacticsConfig,
    league,
    impact: awayImpact,
    playerProgress,
    garbageTime,
    clutchModifiers,
    matchPaceConfig,
    fouls: awayFouls,
  });

  const mvpOf = (stats: typeof homeAllocation.stats): string | undefined =>
    [...stats].sort((a, b) =>
      (b.points + b.rebounds + b.assists) - (a.points + a.rebounds + a.assists))[0]?.playerId;
  const paceWeights = matchPaceConfig?.quarters.map((quarter) => quarter.efficiencyWeight);
  const quarterVolatility = matchPaceConfig?.quarters.map((quarter) => quarter.volatilityScale);

  const match: Match = {
    matchId: fixture.matchId,
    round: fixture.round,
    homeTeamId: home.teamId,
    awayTeamId: away.teamId,
    quarters,
    homeScore,
    awayScore,
    winnerTeamId: homeScore === awayScore ? null : homeScore > awayScore ? home.teamId : away.teamId,
    playerStats: {
      [home.teamId]: homeAllocation.stats,
      [away.teamId]: awayAllocation.stats,
    },
    details: {
      [home.teamId]: {
        teamId: home.teamId,
        offenseEfficiency: homeEfficiency.offense,
        defenseEfficiency: homeEfficiency.defense,
        quarterScores: homeScores,
        starters: homeEfficiency.starters.map((player) => player.playerId),
        foreignUsageImpact: homeImpact,
        paceWeights,
        quarterVolatility,
        garbageTime,
        clutchEvents: keyPossessions.filter((event) => event.teamId === home.teamId),
        clutchModifier: clutchModifiers[home.teamId],
        mvpPlayerId: mvpOf(homeAllocation.stats),
      },
      [away.teamId]: {
        teamId: away.teamId,
        offenseEfficiency: awayEfficiency.offense,
        defenseEfficiency: awayEfficiency.defense,
        quarterScores: awayScores,
        starters: awayEfficiency.starters.map((player) => player.playerId),
        foreignUsageImpact: awayImpact,
        paceWeights,
        quarterVolatility,
        garbageTime,
        clutchEvents: keyPossessions.filter((event) => event.teamId === away.teamId),
        clutchModifier: clutchModifiers[away.teamId],
        mvpPlayerId: mvpOf(awayAllocation.stats),
      },
    },
    environment: { home: homeEnvironment, away: awayEnvironment },
    tactics: { home: { ...home.tactics }, away: { ...away.tactics } },
    keyPossessions,
    garbageTime,
  };
  if (briefingTemplatesConfig) {
    match.briefing = generateMatchBriefing(match, [home, away], briefingTemplatesConfig);
  }
  if (commentaryConfig && audioConfig) {
    match.commentary = generateCommentary({
      match,
      home,
      away,
      config: commentaryConfig,
      audio: audioConfig,
      seed: commentarySeed ?? fixture.matchId,
      homeCrowdIntensity: homeEnvironment.homeCrowdIntensity,
      devilActive: homeEnvironment.devilActive,
    });
    match.audioCues = generateAudioCues(
      match.commentary,
      audioConfig,
      homeEnvironment.homeCrowdIntensity,
      homeEnvironment.devilActive,
    );
  }
  return match;
}
