import type { RNG } from './rng';

export type Eligibility = 'local' | 'foreign';

export type PlayerPosition = 'guard' | 'forward' | 'center';
export type RosterStatus = 'active' | 'adjustedIn' | 'adjustedOut' | 'added' | 'pendingConfirm';

export interface PlayerRosterInfo {
  displayName: string;
  anonymousName: string;
  number: number;
  heightCm: number;
  weightKg: number;
  weightAnomaly?: boolean;
  duplicateNumber?: boolean;
  position: PlayerPosition;
  isRegisteredForeign: boolean;
  rosterStatus: RosterStatus;
  rosterVersion: string;
}

export interface TeamStaff {
  leader: string;
  headCoach: string;
  assistantCoaches: string[];
  staff: string[];
  doctor: string;
}

export interface RosterChangeLog {
  teamId: string;
  version: string;
  inheritedFrom: string | null;
  changes: Array<{
    type: 'replace' | 'add' | 'remove';
    outPlayerName?: string;
    inPlayerName?: string;
    effectiveRound?: number;
  }>;
}

export interface Roster2026PlayerInput {
  displayName: string;
  number: number;
  heightCm: number;
  weightKg: number;
  position: PlayerPosition;
  isRegisteredForeign: boolean;
  rosterStatus: RosterStatus;
  weightAnomaly?: boolean;
  duplicateNumber?: boolean;
}

export interface Roster2026TeamInput {
  teamId: string;
  teamName: string;
  rosterVersion: string;
  inheritedFrom: string | null;
  staff: TeamStaff;
  changes: RosterChangeLog['changes'];
  players: Roster2026PlayerInput[];
}

export interface Roster2026Config {
  teams: Roster2026TeamInput[];
  notes?: string;
}

export type AttributeKey = 'off' | 'def' | 'reb' | 'plm' | 'sta' | 'exp' | 'pot';

export type SubAttributeKey =
  | 'three' | 'mid' | 'finish' | 'ft' | 'drive' | 'offBall'
  | 'steal' | 'block' | 'switch' | 'rimProtect' | 'contest'
  | 'offReb' | 'defReb'
  | 'assist' | 'handle' | 'vision'
  | 'speed' | 'burst' | 'endurance'
  | 'clutch' | 'playoffExp' | 'leadership'
  | 'pressure' | 'stability' | 'desire';

export type SubParentKey = Exclude<AttributeKey, 'pot'> | 'mental';
export type SubAttributeMap = Partial<Record<SubAttributeKey, number>>;

export interface SubAttributeSchema {
  subOffsetMin: number;
  subOffsetMax: number;
  sub: Record<SubParentKey, SubAttributeKey[]>;
  subLabels: Record<SubAttributeKey, string>;
}

export type RoleType =
  | 'localCore'
  | 'localRotation'
  | 'foreignBig'
  | 'foreignGuard'
  | 'youngProspect'
  | 'veteran';

export type OffensiveTactic = '外援单点' | '本土发起' | '均衡分享';
export type DefensiveTactic = '收缩护框' | '换防施压' | '退守保篮板';

export interface Contract {
  annualSalary: number;
  years: number;
  buyoutCost: number;
}

export interface PlayerAttributes {
  off: number;
  def: number;
  reb: number;
  plm: number;
  sta: number;
  exp: number;
  pot: number;
  sub?: Record<string, number>;
}

export interface Player {
  playerId: string;
  roleType: RoleType;
  eligibility: Eligibility;
  age: number;
  attributes: PlayerAttributes;
  fatigue: number;
  injury: number;
  morale: number;
  injuredGamesRemaining: number;
  contract: Contract;
  usageWeight: number;
  chemistryBias: number;
  rosterInfo?: PlayerRosterInfo;
}

export interface Tactics {
  offense: OffensiveTactic;
  defense: DefensiveTactic;
}

export interface DevilTrigger {
  fanMoodMin: number;
  attendanceMin: number;
  condition: string;
}

export interface City {
  cityId: string;
  name: string;
  region: string;
  marketSize: number;
  fanPassion: number;
  homeCourtPower: number;
  awayPenalty: number;
  travelCostCoeff: number;
  climateFactor: number;
  homeCourtLevel: string;
  devilTrigger: DevilTrigger | null;
  cultureTags: string[];
  rivalryTags: string[];
  themeColor: string;
  cultureEasterEggs?: CultureEasterEgg[];
}

export interface CultureEasterEgg {
  condition: 'homeStreak' | 'devilActive' | 'rivalryWin' | 'goalComplete';
  text: string;
}

export type AIStrategy = 'aggressive' | 'steady' | 'local' | 'balanced';

export type SituationTag =
  | 'highExpectationHighBudget'
  | 'smallMarketHighPressure'
  | 'allLocalLowTolerance'
  | 'singleForeignTightBudget'
  | 'marketContender'
  | 'developmentMarket'
  | 'devilFortress'
  | 'communityRooted';

export type DifficultyId = 'easy' | 'normal' | 'hard';

export type RecommendationLevel = 'beginner' | 'advanced' | 'hardcore';

export interface TeamConfig {
  teamId: string;
  name: string;
  cityId: string;
  cityMarket: number;
  initialBudget: number;
  initialSalaryUsed: number;
  initialStrengthRange: [number, number];
  defaultTactics: Tactics;
  foreignQuota: number;
  initialFanMood: number;
  initialCityBond: number;
  aiStrategy?: AIStrategy;
  situationTag?: SituationTag;
  seasonGoals?: string[];
  recommendedFor?: RecommendationLevel;
  recommendationReason?: string;
}

export interface Team extends Omit<
  TeamConfig,
  'defaultTactics' | 'initialBudget' | 'initialSalaryUsed' | 'initialFanMood' | 'initialCityBond'
> {
  city: City;
  roster: Player[];
  tactics: Tactics;
  budget: number;
  salaryUsed: number;
  fanMood: number;
  cityBond: number;
  staff?: TeamStaff;
  rosterVersion?: string;
  foreignRegisteredCount?: number;
  foreignUsageRate?: number;
  facilities?: Record<FacilityType, number>;
  eventFlags?: Record<string, boolean>;
  roleCommitments?: RoleCommitment[];
  renewalOffers?: RenewalOffer[];
  relationships?: Record<string, RelationshipLink[]>;
}

export interface SimulationConfig {
  quarters: number;
  efficiencyDivisor: number;
  offense: {
    base: number;
    starterAttackWeight: number;
  };
  defense: {
    base: number;
    starterDefenseWeight: number;
    reboundProtectionWeight: number;
    tacticCounterScale: number;
  };
  foreignHardSolve: {
    perForeignStarter: number;
    attributeWeight: number;
    highUsageThreshold: number;
    highUsagePenalty: number;
  };
  chemistry: {
    base: number;
    moraleWeight: number;
    cityBondWeight: number;
  };
  homeCourt: {
    baseBonus: number;
    homePowerWeight: number;
    awayPenaltyWeight: number;
  };
  fatigue: {
    offenseWeight: number;
    defenseWeight: number;
  };
  injury: {
    offenseWeight: number;
    defenseWeight: number;
  };
  scoring: {
    defenseBaseline: number;
    defenseSuppressionWeight: number;
    pace: number;
    quarterWeights: number[];
    noiseMin: number;
    noiseMax: number;
    minimumScore: number;
  };
  rebounding: {
    teamRebounds: number;
    teamAssists: number;
  };
  allocator: {
    staminaBase: number;
    staminaScale: number;
    moraleBase: number;
    moraleScale: number;
    reboundAttributeWeight: number;
    assistAttributeWeight: number;
    foreignShareThreshold: number;
    foreignOverusePenalty: number;
    localMultiplierFloor: number;
  };
  starterSelection: {
    attributeWeights: Record<AttributeKey, number>;
    rolePriorityBonus: number;
  };
}

export interface LeagueConfig {
  leagueId: string;
  name: string;
  seasonLabel: string;
  teamCount: number;
  regularSeason: {
    rounds: number;
    gamesPerTeam: number;
    playoffCutoff: number;
  };
  playoffs: {
    qualifyingTeams: number;
    seriesFormat: string;
    winsNeeded: number;
    homePattern: Array<'higher' | 'lower'>;
    roundNames: string[];
    pairings: Array<[number, number]>;
    tieBreak: 'higherSeed';
  };
  roster: {
    foreignQuotaDefault: number;
    startersCount: number;
    rosterSize: number;
  };
  salarySoftCap: number;
  seedSchedule?: { homeAwayFlipChance: number };
  simulation: SimulationConfig;
  notes?: string;
}

export interface Range {
  min: number;
  max: number;
}

export interface NumericRange extends Array<number> {
  0: number;
  1: number;
}

export interface RoleTemplate {
  label: string;
  count: number;
  age: NumericRange;
  eligibility: Eligibility;
  salaryCoeff: number;
  usageWeight: number;
  fatigue: NumericRange;
  injury: NumericRange;
  morale: NumericRange;
  attributes: Record<AttributeKey, NumericRange>;
}

export interface PlayerAttributesConfig {
  attributesMin: number;
  attributesMax: number;
  attributeKeys: AttributeKey[];
  attributeSchema: SubAttributeSchema;
  usage: {
    offWeight: number;
    plmWeight: number;
    divisor: number;
  };
  chemistry: {
    baseline: number;
    plmWeight: number;
    expWeight: number;
    min: number;
    max: number;
    teamPlmBaseline: number;
    teamPlmWeight: number;
    biasSumWeight: number;
    foreignIdeal: number;
    foreignPenalty: number;
    ratingMin: number;
    ratingMax: number;
    simulationWeight: number;
    veteranAgeMin: number;
    veteranExpThreshold: number;
    lockerRoomRiskBase: number;
    veteranRiskReduction: number;
  };
  salaryBase: number;
  salaryWeights: Record<AttributeKey, number>;
  foreignPremium: number;
  cityMarket: { baseline: number; min: number; max: number };
  contract: { yearsMin: number; yearsMax: number; buyoutCoeff: number };
  roleTemplates: Record<RoleType, RoleTemplate>;
  positionFit: {
    same: number;
    adjacent: number;
    mismatch: number;
    slotOrder: PlayerPosition[];
    smallLineupModifier: number;
    bigLineupModifier: number;
    smallLineupGuardCount: number;
    bigLineupCenterCount: number;
    centerScarcityThreshold: number;
    centerScarcityReboundPenalty: number;
    centerScarcityRimPenalty: number;
  };
  bodyMapping: {
    heightBaseline: number;
    weightBaseline: number;
    heightReboundCoeff: number;
    heightRimProtectCoeff: number;
    weightStrengthCoeff: number;
    weightFatiguePenaltyCoeff: number;
    weightInjuryRiskCoeff: number;
    anomalyWeightMin: number;
    anomalyWeightMax: number;
  };
  rosterImport: { min: number; max: number };
  notes?: string;
}

export interface PlayerConfig extends PlayerAttributesConfig {
  playerIdPrefix: string;
  rosterSize: number;
  startersCount: number;
  strengthBaseline: number;
  strengthInfluence: number;
  starterRolePriority: RoleType[];
}

export interface TacticsConfig {
  offenses: Array<{ id: OffensiveTactic; label: string }>;
  defenses: Array<{ id: DefensiveTactic; label: string }>;
  defaultOffense: OffensiveTactic;
  defaultDefense: DefensiveTactic;
  offenseVsDefense: Record<OffensiveTactic, Record<DefensiveTactic, number>>;
  roleOffenseWeight: Record<OffensiveTactic, Record<RoleType, number>>;
  roleDefenseWeight: Record<DefensiveTactic, Record<RoleType, number>>;
  usageTendency: Record<OffensiveTactic, Record<RoleType, number>>;
  notes?: string;
}

export interface EconomyConfig {
  currencyUnit: string;
  divisionBase: number;
  ticket: {
    basePrice: number;
    attendanceBaseline: number;
    attendanceMin: number;
    attendanceMax: number;
    revenuePerSpectator: number;
    priceCoeff: number;
    fanMoodBaseline: number;
    fanMoodWeight: number;
    homeWinWeight: number;
    bondAttendanceWeight: number;
    passionAttendanceWeight: number;
    devilRevenueWeight: number;
    devilAttendanceWeight: number;
    localBondRevenueWeight: number;
    fanPassionRevenueWeight: number;
  };
  sponsor: {
    baseIncomePerSeason: number;
    bondWeight: number;
    fanMoodWeight: number;
    marketWeight: number;
    winRateWeight: number;
    winRateBaseline: number;
    localShareBaseline: number;
    localShareWeight: number;
    fanMoodBaseline: number;
    fanMoodSensitivity: number;
  };
  cost: {
    staffBase: number;
    travelCostWeight: number;
    maintenancePerGame: number;
    travelBase: number;
    travelDistanceCost: number;
    neutralClimateFactor: number;
    climateEmergencyWeight: number;
    injuryEmergencyPerPlayer: number;
    taxRate: number;
    cultureTagDiscount: number;
  };
  transfer: {
    buyoutFeeWeight: number;
  };
  playoffDividend: {
    byRound: number[];
  };
  notes?: string;
}

export interface EvaluationConfig {
  weights: {
    record: number;
    operationHealth: number;
    cityBond: number;
  };
  recordMetrics: {
    rankWeight: number;
    winRateWeight: number;
    playoffResultWeight: number;
    playoffRoundScores: Record<string, number>;
  };
  operationMetrics: {
    budgetBalanceWeight: number;
    salaryEfficiencyWeight: number;
    luxuryTaxWeight: number;
    injuryManagementWeight: number;
    salaryIdealRate: number;
    salaryPenaltyPerExcess: number;
    budgetDeltaDivisor: number;
    luxuryTaxDivisor: number;
    injuryGamesPenalty: number;
  };
  cityMetrics: {
    fanSentimentWeight: number;
    localIdentityWeight: number;
    homeRevenueWeight: number;
    positiveEventWeight: number;
    homeCultureWeight: number;
    localShareTarget: number;
    localSharePenaltyPerDeficit: number;
    foreignShareTarget: number;
    foreignSharePenaltyPerExcess: number;
    revenueGrowthDivisor: number;
    positiveEventDivisor: number;
    cultureDivisor: number;
    cultureWeights: {
      devil: number;
      attendanceGrowth: number;
      positiveEvent: number;
    };
  };
  attributeMetrics: {
    foreignSalaryShareThreshold: number;
    foreignSalaryPenaltyPerExcess: number;
    localDepthMinShare: number;
    thinDepthPenaltyFactor: number;
    localMinutesTarget: number;
    localContributionBonusPerShare: number;
    localContributionMaxBonus: number;
    localCorePlmExpBaseline: number;
    localCoreBonusScale: number;
    localCoreMaxBonus: number;
    youngPotMinutesTarget: number;
    youngGrowthBonusScale: number;
    youngGrowthMaxBonus: number;
  };
  scoreDecimals: number;
  gradeThresholds: Array<{ min: number; grade: string }>;
  gradeComments: Record<string, string>;
  notes?: string;
}

export interface BalanceConfig {
  seasons: number;
  devilWinRateThreshold: number;
  devilAdjustmentFactor: number;
  devilMinimumBonus: number;
  devilMinimumExtraCap: number;
  scoreDecimals: number;
  foreignTitleThreshold: number;
  foreignDominantShare: number;
  growthEventThreshold: number;
  aiStrategyWinRateThreshold: number;
  adjustmentApplied?: boolean;
  notes?: string;
}

export interface HomeCourtConfig {
  crowd: {
    homeCourtPowerWeight: number;
    fanPassionWeight: number;
    attendanceWeight: number;
    homeRecordWeight: number;
    attendanceScale: number;
    homeRecordBaseline: number;
    homeRecordScale: number;
    cultureTagBonus: number;
  };
  rivalry: {
    modifier: number;
    cultureTagBonus: number;
    pressureWeight: number;
  };
  devil: {
    cooldownRounds: number;
    collapseWinRateMax: number;
    lowFanMood: number;
    bonus: number;
    maxExtra: number;
    streakPattern: string;
    fatigueCost: number;
    attendanceRevenueWeight: number;
  };
  travel: {
    distancePerCostCoeff: number;
    sameRegionDiscount: number;
    homeCostWeight: number;
    awayCostWeight: number;
    baseFatigue: number;
    distanceFatigueWeight: number;
    backToBackPenalty: number;
    climateFatigueWeight: number;
    adaptationWeight: number;
    awayPenaltyWeight: number;
    costPerDistance: number;
    climateEmergencyWeight: number;
    staAdaptationWeight: number;
    expAdaptationWeight: number;
    attributeDivisor: number;
  };
  climate: {
    modifierWeight: number;
    neutralFactor: number;
    veteranAgeMin: number;
    veteranRecoveryPenalty: number;
    expRecoveryOffset: number;
    recoveryFloor: number;
    recoveryCap: number;
  };
  pressure: {
    crowdWeight: number;
    devilBonus: number;
    rivalryWeight: number;
    homePressurePenalty: number;
  };
  away: {
    crowdWeight: number;
    travelWeight: number;
    climateWeight: number;
    rivalryWeight: number;
    adaptationWeight: number;
    experienceBaseline: number;
  };
  caps: {
    efficiencyDivisor: number;
    maxModifierRate: number;
    devilExtraCap: number;
  };
  volatility: {
    base: number;
    experienceThreshold: number;
    inexperienceWeight: number;
    devilMultiplier: number;
    max: number;
    experienceDivisor: number;
  };
  critical: {
    minRound: number;
  };
  notes?: string;
}

export interface PlayerProgressConfig {
  fatigue: {
    fatiguePerMinute: number;
    restRecoveryPerGame: number;
    restRecoveryBackToBack: number;
    threshold: number;
    excessEfficiencyPenalty: number;
    excessInjuryMultiplier: number;
    max: number;
    intensityBase: number;
    intensityScoreWeight: number;
    staScale: number;
    staBase: number;
    recoveryStaBase: number;
    recoveryStaWeight: number;
  };
  injury: {
    baseProbability: number;
    fatigueWeight: number;
    ageWeight: number;
    ageBaseline: number;
    physicalityWeight: number;
    devilMultiplier: number;
    minGames: number;
    maxGames: number;
    injuryAttributeDelta: number;
    emergencyRecoveryGames: number;
    staRiskWeight: number;
    expRiskWeight: number;
    riskFloor: number;
    fatigueRiskWeight: number;
  };
  development: {
    youngAgeMax: number;
    veteranAgeMin: number;
    growthKeys: AttributeKey[];
    declineKeys: AttributeKey[];
    minutesThreshold: number;
    growthPerMinute: number;
    performanceWeight: number;
    moraleWeight: number;
    maxGrowthPerGame: number;
    declinePerGame: number;
    declinePerAgeYear: number;
    attributeCap: number;
    attributeFloor: number;
    moraleWinDelta: number;
    moraleLossDelta: number;
    growthScale: number;
    benchGrowthFactor: number;
    moraleCoeffBase: number;
    moraleCoeffWeight: number;
    performanceCoeffBase: number;
    performanceCoeffWeight: number;
    declineStaWeight: number;
  };
  sentiment: {
    winDelta: number;
    lossDelta: number;
    homeWinBonus: number;
    homeLossPenalty: number;
    localShareBaseline: number;
    localShareWeight: number;
    cityBondWeight: number;
    fanMoodToBondWeight: number;
    min: number;
    max: number;
    playerMinutesWeight: number;
    playerChemistryWeight: number;
    playerPlmWeight: number;
    playerExpWeight: number;
    expStableWeight: number;
    expStableBaseline: number;
  };
  eventEffects: {
    injuryRiskFactor: number;
    localShareToBond: number;
    moralePerPoint: number;
    fatiguePerPoint: number;
    attendancePerPoint: number;
  };
  minutes: {
    teamMinutes: number;
    starterBonus: number;
    maxMinutes: number;
  };
  notes?: string;
}

export interface GameEventContext {
  eventIds: string[];
  isRivalry: boolean;
  isCriticalGame: boolean;
  homeWinStreak: number;
  attendance: number;
}

export interface MatchEnvironment {
  teamId: string;
  cityId: string;
  isHome: boolean;
  homeCourtPower: number;
  awayPenalty: number;
  travelCostCoeff: number;
  climateFactor: number;
  homeCourtLevel: string;
  devilTriggerActive: boolean;
  eventContext: GameEventContext;
  homeCityId?: string;
  awayCityId?: string;
  travelDistance?: number;
  isBackToBack?: boolean;
  homeCrowdIntensity?: number;
  devilActive?: boolean;
  devilReason?: string;
  devilCooldownRemaining?: number;
  climateMod?: number;
  rivalryMod?: number;
  homeModifier?: number;
  awayModifier?: number;
  attendance?: number;
  travelFatigue?: number;
}

export type EventCategory = '商业' | '阵容' | '赛程' | '舆论' | '伤病' | '主场' | '客场';
export type EventPhase = 'pre' | 'post';
export type EventDimension =
  | 'budget'
  | 'fanMood'
  | 'cityBond'
  | 'morale'
  | 'fatigue'
  | 'injuryRisk'
  | 'offense'
  | 'defense'
  | 'attendance'
  | 'localShare'
  | 'rivalryMod'
  | 'climateMod'
  | 'pressure'
  | 'salaryUsed'
  | 'travelCost';

export type EventConditionOperator = 'eq' | 'ne' | 'gt' | 'gte' | 'lt' | 'lte' | 'has';

export interface EventCondition {
  field: string;
  op: EventConditionOperator;
  value: number | string | boolean;
}

export interface EventOption {
  optionId: string;
  label: string;
  description: string;
  effects: Partial<Record<EventDimension, number>>;
}

export interface GameEventDefinition {
  eventId: string;
  title: string;
  category: EventCategory;
  phase: EventPhase;
  trigger: {
    conditions: EventCondition[];
    weight: number;
    priority?: number;
  };
  effects: Partial<Record<EventDimension, number>>;
  cooldown: number;
  options: EventOption[];
  chainId?: string;
  chainNext?: string;
  cityNarrative?: string;
  personalStory?: boolean;
}

export type EventConfig = GameEventDefinition[];

export interface EventContextValues {
  round: number;
  isHome: boolean;
  isAway: boolean;
  devilActive: boolean;
  isRivalry: boolean;
  isBackToBack: boolean;
  isCritical: boolean;
  travelDistance: number;
  climateFactor: number;
  winRate: number;
  streak: number;
  streakAbs: number;
  fanMood: number;
  cityBond: number;
  budget: number;
  injuredCount: number;
  foreignShare: number;
  localShare: number;
  hasCultureTag: string[];
  cityId?: string;
  region: string;
  opponentRegion: string;
  won: boolean;
  pointDiff: number;
  attendance: number;
  chemistry?: number;
  lockerRoomRisk?: number;
}

export interface EventApplicationResult {
  eventId: string;
  optionId: string;
  effects: Record<string, number>;
  team: Team;
  notes: string[];
  cooldownRounds: number;
}

export interface PendingEvent {
  event: GameEventDefinition;
  values: EventContextValues;
  phase: EventPhase;
  fixture: Fixture;
  environment: MatchEnvironment;
}

export interface GameEventEffect {
  eventId: string;
  targetTeamId: string;
  offenseDelta: number;
  defenseDelta: number;
  moraleDelta: number;
  fanMoodDelta: number;
  cityBondDelta: number;
  metadata?: Record<string, unknown>;
}

export interface EconomySnapshot {
  budget: number;
  salaryUsed: number;
  gateRevenue: number;
  sponsorIncome: number;
  operatingCost: number;
  netCashFlow: number;
  travelCost?: number;
  luxuryTax?: number;
  injuryEmergency?: number;
  attendance?: number;
  localShare?: number;
  playoffDividend?: number;
}

export interface EconomyUpdateResult {
  snapshot: EconomySnapshot;
  fanMoodDelta: number;
  cityBondDelta: number;
  notes: string[];
}

export interface AttributePerformanceSummary {
  teamId: string;
  localMinutesShare: number;
  localDepthMinutesShare: number;
  localCorePlmExp: number;
  localCorePoints: number;
  foreignSalaryShare: number;
  foreignOffRebImpact: number;
  foreignPoints: number;
  youngPotMinutes: number;
  youngMinutesShare: number;
  localCoreText: string;
  foreignHardSolveText: string;
  youngGrowthText: string;
}

export interface EvaluationInput {
  standings: StandingRow[];
  teamSnapshots: Record<string, EconomySnapshot>;
  teams: Team[];
  seasonStats: Record<string, TeamSeasonStats>;
  foreignShare: Record<string, number>;
  playoffRound: Record<string, number>;
  initialBudgets: Record<string, number>;
  economy: EconomyConfig;
  config: EvaluationConfig;
  league: LeagueConfig;
  attributeSummaries?: Record<string, AttributePerformanceSummary>;
  commentsConfig?: EvaluationCommentsConfig;
  goalContext?: GoalEvaluationContext;
}

export interface EvaluationBreakdown {
  rankScore: number;
  winRateScore: number;
  playoffScore: number;
  budgetScore: number;
  salaryScore: number;
  taxScore: number;
  injuryScore: number;
  fanScore: number;
  localScore: number;
  revenueScore: number;
  eventScore: number;
  cultureScore: number;
  cultureDetails: {
    devilActivations: number;
    attendanceGrowth: number;
    positiveEvents: number;
  };
  attributeSummary?: AttributePerformanceSummary;
  salaryStructurePenalty?: number;
  localContributionBonus?: number;
  cityGrowthBonus?: number;
  goalBonus?: number;
  goals?: GoalResult[];
}

export interface EvaluationScore {
  teamId: string;
  record: number;
  operationHealth: number;
  cityBond: number;
  total: number;
  grade: string;
  comment: string;
  breakdown: EvaluationBreakdown;
  comments?: { record: string; operationHealth: string; cityBond: string };
}

export interface PlayoffSeries {
  seriesId: string;
  round: number;
  roundName: string;
  higherSeedId: string;
  lowerSeedId: string;
  games: Match[];
  wins: Record<string, number>;
  completed: boolean;
  winnerTeamId: string | null;
}

export interface TeamSeasonStats {
  homeGames: number;
  homeWins: number;
  homeRevenue: number;
  homeAttendance: number;
  devilActivations: number;
  positiveEvents: number;
  injuredGames: number;
  totalLuxuryTax: number;
  playoffDividend: number;
  localShareSum: number;
  trackedGames: number;
}

export interface FinalResult {
  scores: EvaluationScore[];
  championTeamId: string | null;
  generatedAtSeed: string | number;
  timeline?: SeasonTimelineEntry[];
}

export interface Fixture {
  matchId: string;
  round: number;
  homeTeamId: string;
  awayTeamId: string;
}

export type Schedule = Fixture[][];

export interface QuarterScore {
  quarter: number;
  home: number;
  away: number;
}

export interface PlayerGameStats {
  playerId: string;
  roleType: RoleType;
  points: number;
  rebounds: number;
  assists: number;
  minutes: number;
  usageShare: number;
  fouls?: number;
  freeThrows?: number;
}

export interface ForeignUsageImpact {
  foreignShare: number;
  localMultiplier: number;
}

export interface TeamSimulationDetail {
  teamId: string;
  offenseEfficiency: number;
  defenseEfficiency: number;
  quarterScores: number[];
  starters: string[];
  foreignUsageImpact: ForeignUsageImpact;
  paceWeights?: number[];
  quarterVolatility?: number[];
  garbageTime?: GarbageTimeInfo;
  clutchEvents?: ClutchEvent[];
  clutchModifier?: number;
  mvpPlayerId?: string;
}

export interface Match {
  matchId: string;
  round: number;
  homeTeamId: string;
  awayTeamId: string;
  quarters: QuarterScore[];
  homeScore: number;
  awayScore: number;
  winnerTeamId: string | null;
  playerStats: Record<string, PlayerGameStats[]>;
  details: Record<string, TeamSimulationDetail>;
  environment: {
    home: MatchEnvironment;
    away: MatchEnvironment;
  };
  tactics: {
    home: Tactics;
    away: Tactics;
  };
  briefing?: string[];
  keyPossessions?: ClutchEvent[];
  garbageTime?: GarbageTimeInfo;
  commentary?: CommentaryEntry[];
  audioCues?: AudioCueEvent[];
  easterEgg?: string;
}

export interface CommentaryEntry {
  matchId: string;
  quarter: number;
  category: string;
  text: string;
  audioCue: string | null;
}

export interface AudioCueEvent {
  cueId: string;
  matchId: string;
  quarter: number;
  intensity: number;
}

export interface RelationshipLink {
  fromPlayerId: string;
  toPlayerId: string;
  type: 'friendly' | 'neutral' | 'tense';
  label: string;
}

export interface HeadToHeadRecord {
  wins: number;
  losses: number;
  pointDiff: number;
}

export interface StandingRow {
  rank: number;
  teamId: string;
  gamesPlayed: number;
  wins: number;
  losses: number;
  pointsFor: number;
  pointsAgainst: number;
  pointDiff: number;
  headToHead: Record<string, HeadToHeadRecord>;
}

export interface TeamEfficiency {
  offense: number;
  defense: number;
  starters: Player[];
  foreignShare: number;
}

export interface TemporaryModifiers {
  offense: number;
  defense: number;
}

export interface SimulateMatchInput {
  fixture: Fixture;
  home: Team;
  away: Team;
  homeEnvironment: MatchEnvironment;
  awayEnvironment: MatchEnvironment;
  league: LeagueConfig;
  tacticsConfig: TacticsConfig;
  playerConfig: PlayerConfig;
  rng: RNG;
  temporaryModifiers?: {
    home?: TemporaryModifiers;
    away?: TemporaryModifiers;
  };
  homeCourtConfig?: HomeCourtConfig;
  playerProgress?: PlayerProgressConfig;
  matchPaceConfig?: MatchPaceConfig;
  briefingTemplatesConfig?: BriefingTemplatesConfig;
  commentaryConfig?: CommentaryConfig;
  audioConfig?: AudioConfig;
  commentarySeed?: string;
  efficiencyCache?: import('./matchCache').EfficiencyCache;
}

export interface AllocationInput {
  team: Team;
  teamScore: number;
  offense: OffensiveTactic;
  tacticsConfig: TacticsConfig;
  league: LeagueConfig;
  impact?: ForeignUsageImpact;
  playerProgress?: PlayerProgressConfig;
  garbageTime?: GarbageTimeInfo;
  clutchModifiers?: Record<string, number>;
  matchPaceConfig?: MatchPaceConfig;
  fouls?: Record<string, number>;
}

export interface AllocationResult {
  stats: PlayerGameStats[];
  impact: ForeignUsageImpact;
}

export interface PlayerChangeRecord {
  playerId: string;
  fatigueDelta: number;
  moraleDelta: number;
  injured: boolean;
  injuredGames: number;
  attributeDeltas: Partial<PlayerAttributes>;
}

export interface MatchSettlement {
  teamId: string;
  fanMoodDelta: number;
  cityBondDelta: number;
  localShare: number;
  playerChanges: PlayerChangeRecord[];
  economy: EconomySnapshot;
  notes: string[];
}

export interface RoundSettlement {
  match: Match;
  settlements: Record<string, MatchSettlement>;
  keyMoments: string[];
  briefing?: string[];
}

export interface QuarterPace {
  efficiencyWeight: number;
  volatilityScale: number;
  comebackWeight: number;
}

export interface MatchPaceConfig {
  quarters: QuarterPace[];
  comeback: {
    baseProbability: number;
    expWeight: number;
    clutchWeight: number;
    closeDeficitMax: number;
    closeBonus: number;
    largeDeficitMin: number;
    largePenalty: number;
    scoreBonus: number;
  };
  garbageTime: {
    scoreDiffMin: number;
    remainingMinutesMax: number;
    starterMinutesReduction: number;
    benchMinutesBonus: number;
    starterFatigueReduction: number;
    youngGrowthFactor: number;
    youngPotThreshold: number;
    maxStartersAffected: number;
  };
  clutch: {
    remainingSecondsMax: number;
    scoreDiffMax: number;
    minEvents: number;
    maxEvents: number;
    expWeight: number;
    clutchWeight: number;
    fatiguePenaltyWeight: number;
    crowdWeight: number;
    devilWeight: number;
    moraleWeight: number;
    maxSingleModifier: number;
    maxTotalModifier: number;
    clutchAttributeKey: string;
    homeCrowdText: string;
    normalCrowdText: string;
    narratives: string[];
    awayNarratives: string[];
  };
  fouls: {
    threshold: number;
    defReductionCoeff: number;
    innerBaseProbability: number;
    guardProbabilityScale: number;
    forwardProbabilityScale: number;
    centerProbabilityScale: number;
    freeThrowsPerFoul: number;
    minutesPenaltyPerFoul: number;
    maxFouls: number;
  };
}

export interface ClutchEvent {
  teamId: string;
  playerId: string;
  remainingSeconds: number;
  scoreDiff: number;
  modifier: number;
  narrative: string;
}

export interface GarbageTimeInfo {
  triggered: boolean;
  scoreDiff: number;
  remainingSeconds: number;
  affectedPlayerIds: string[];
  benchPlayerIds: string[];
  youngPlayerIds: string[];
  starterFatigueReduction: number;
  youngGrowthFactor: number;
}

export interface BriefingTemplatesConfig {
  minSentences: number;
  maxSentences: number;
  quarterLine: string[];
  quarter: string[];
  devil: string[];
  clutch: string[];
  garbage: string[];
  fatigue: string[];
  injury: string[];
  mvp: string[];
  result: string[];
}

export interface EvaluationCommentsConfig {
  thresholds: { high: number; low: number };
  record: { high: string; mid: string; low: string };
  operationHealth: { high: string; mid: string; low: string };
  cityBond: { high: string; mid: string; low: string };
}

export type SeasonTimelineType =
  | 'rosterChange' | 'devilActivation' | 'injuryWave' | 'eventChoice' | 'playoffGame' | 'garbageTime'
  | 'aiTargeting' | 'marketBid' | 'goalComplete' | 'savePoint';

export interface SeasonTimelineEntry {
  round: number;
  type: SeasonTimelineType;
  description: string;
  impact: string;
}

export type FacilityType = 'training' | 'medical' | 'atmosphere';

export interface FacilityLevel {
  level: number;
  cost: number;
  fatigueMultiplier?: number;
  growthMultiplier?: number;
  injuryMultiplier?: number;
  recoveryMultiplier?: number;
  attendanceBonus?: number;
  devilThresholdReduction?: number;
}

export interface FacilitiesConfig {
  upgradeCooldownRounds: number;
  types: Record<FacilityType, {
    label: string;
    description: string;
    levels: FacilityLevel[];
  }>;
}

export interface FacilityEffects {
  fatigueMultiplier: number;
  growthMultiplier: number;
  injuryMultiplier: number;
  recoveryMultiplier: number;
  attendanceBonus: number;
  devilThresholdReduction: number;
}

export interface FanOperationConfig {
  id: string;
  label: string;
  description: string;
  cost: number;
  effects: Partial<Record<'fanMood' | 'cityBond' | 'attendance', number>>;
}

export interface FanOperationsConfig {
  cooldownRounds: number;
  diminishFactor: number;
  operations: FanOperationConfig[];
}

export interface MediaOptionConfig {
  id: string;
  label: string;
  description: string;
  effects: { ownMorale: number; opponentMorale: number; fanMood: number };
}

export interface MediaRelationsConfig {
  options: MediaOptionConfig[];
}

export interface ContractsConfig {
  renewalRound: number;
  corePotThreshold: number;
  ask: {
    baseRatio: number;
    potWeight: number;
    performanceWeight: number;
    moraleWeight: number;
    cityBondWeight: number;
    maxRatio: number;
  };
  negotiation: {
    pressDiscount: number;
    pressFailureBase: number;
    pressFailurePerPot: number;
    pressFailureMax: number;
    failMoraleDelta: number;
    deferMoraleDelta: number;
    successMoraleDelta: number;
  };
  commitment: {
    minutesThreshold: number;
    moralePenalty: number;
    lockerRoomEventId: string;
  };
  buyout: { fanMoodDelta: number; cityBondDelta: number; budgetWeight: number };
}

export interface NarrativeChainConfig {
  chainId: string;
  nextEventId: string;
  delayRounds: number;
  flag: string;
  description: string;
}

export interface CityNarrativeConfig {
  cityId: string;
  label: string;
  eventIds: string[];
}

export interface PersonalStoryConfig {
  eventId: string;
  title: string;
  minRound: number;
  minMinutes: number;
  moraleRange: [number, number];
  weight: number;
  options: Array<{
    optionId: string;
    label: string;
    effects: Partial<Record<'playerMorale' | 'teamMorale' | 'budget' | 'fatigue' | 'injuredGames' | 'fanMood', number>>;
  }>;
}

export interface NarrativeConfig {
  chains: NarrativeChainConfig[];
  cityNarratives: CityNarrativeConfig[];
  personalStories: PersonalStoryConfig[];
}

export interface EconomyAttributionFactor {
  name: string;
  value: number;
}

export interface EconomyAttributionItem {
  category: 'gateRevenue' | 'sponsorIncome' | 'travelCost' | 'luxuryTax' | 'netCashFlow';
  delta: number;
  reason: string;
  factors: EconomyAttributionFactor[];
}

export interface RoleCommitment {
  playerId: string;
  minMinutes: number;
  promisedRound: number;
}

export interface RenewalOffer {
  playerId: string;
  askingSalary: number;
  round: number;
  status: 'pending' | 'accepted' | 'pressed' | 'deferred' | 'failed';
}

export interface DifficultyLevel {
  label: string;
  description: string;
  salarySoftCapMultiplier: number;
  foreignPremiumMultiplier: number;
  aiStrength: number;
  negativeEventWeight: number;
  initialBudgetMultiplier: number;
}

export interface DifficultyConfig {
  default: DifficultyId;
  negativeCategories: string[];
  levels: Record<DifficultyId, DifficultyLevel>;
  notes?: string;
}

export interface AIStrategyProfile {
  label: string;
  description: string;
  foreignPriority: number;
  salarySpaceReserve: number;
  maxBidOverBase: number;
  acceptLuxuryTax: boolean;
  youngPreference: number;
  localShareTarget: number;
  marketParticipation: number;
  tacticCounterWeight: number;
  moraleBonus: number;
}

export interface AIConfig {
  planning: {
    aggressivePriorityThreshold: number;
    opportunisticPriorityThreshold: number;
    maxBidBaseFactor: number;
  };
  strategies: Record<AIStrategy, AIStrategyProfile>;
  derby: {
    aiMoraleBonus: number;
    aiPhysicalityBonus: number;
    aiEfficiencyModifier: number;
    homeModifierReserve: number;
  };
  targeting: {
    winStreakThreshold: number;
    counterOffenseModifier: number;
    counterDefenseModifier: number;
    foreignInjuryPhysicalityBonus: number;
    foreignInjuryChance: number;
    commonTacticLookback: number;
  };
  market: {
    openRound: number;
    targetCount: number;
    bidIncrement: number;
    basePriceRange: [number, number];
    marketFeeRate: number;
    playerBidMaxRatio: number;
    maxTargetsPerTeam: number;
    attributeJitter: number;
    targetRoles: RoleType[];
  };
  notes?: string;
}

export interface SituationProfile {
  label: string;
  description: string;
  fanMoodDelta: number;
  cityBondDelta: number;
  negativeEventWeight: number;
  positiveEventWeight: number;
  goalIds: string[];
}

export interface SituationConfig {
  profiles: Record<SituationTag, SituationProfile>;
  notes?: string;
}

export interface SeasonGoal {
  goalId: string;
  label: string;
  description: string;
  metric: 'finalRank' | 'localShare' | 'luxuryTax' | 'devilActivations' | 'wins' | 'fanMood';
  comparator: 'gte' | 'lte';
  target: number;
  reward: { budget: number; gradeBonus: number };
}

export interface SeasonGoalConfig {
  goals: Record<string, SeasonGoal>;
  notes?: string;
}

export interface EventTemplateOption {
  optionId: string;
  label: string;
  description: string;
  effectPrefix: string;
  effects: EventDimension[];
}

export interface EventTemplate {
  templateId: string;
  title: string;
  options: EventTemplateOption[];
}

export interface EventTemplatesConfig {
  templates: EventTemplate[];
  notes?: string;
}

export interface TemplatedEventDefinition extends GameEventDefinition {
  templateId?: string;
  params?: Record<string, string | number>;
}

export interface ForeignMarketTarget {
  targetId: string;
  label: string;
  roleType: RoleType;
  eligibility: 'foreign';
  attributes: PlayerAttributes;
  basePrice: number;
  requestedSalary: number;
}

export interface ForeignBid {
  teamId: string;
  targetId: string;
  amount: number;
  affordable: boolean;
  strategy: AIStrategy;
}

export interface ForeignMarket {
  round: number;
  targets: ForeignMarketTarget[];
  bids: ForeignBid[];
  resolved: boolean;
  results: Array<{ targetId: string; winnerTeamId: string | null; amount: number; note: string }>;
}

export interface GoalResult {
  goalId: string;
  label: string;
  description: string;
  completed: boolean;
  actual: number;
  target: number;
  comparator: 'gte' | 'lte';
  budgetReward: number;
  gradeBonus: number;
}

export interface GoalEvaluationContext {
  resultsByTeam: Record<string, GoalResult[]>;
}

export interface SaveFile {
  format: 'hui-ba-save';
  version: number;
  savedAt: string;
  seed: string;
  difficulty: DifficultyId;
  state: Record<string, unknown>;
}

export interface ReplayEntry {
  round: number;
  label: string;
  detail: string;
  snapshot: string;
  type: SeasonTimelineType;
}

export interface TutorialStepConfig {
  stepId: string;
  titleKey: string;
  body: string;
  tips: string[];
  actionLabel: string;
}

export interface TutorialConfig {
  seed: string;
  title: string;
  description: string;
  entryLabel: string;
  replayLabel: string;
  exitLabel: string;
  nextLabel: string;
  prevLabel: string;
  finishLabel: string;
  completeFlag: string;
  homeTeamId: string;
  awayTeamId: string;
  homeTactics: Tactics;
  awayTactics: Tactics;
  eventId: string;
  attendance: number;
  localShare: number;
  labels: Record<string, string>;
  steps: TutorialStepConfig[];
}

export interface GlossaryTerm {
  termId: string;
  term: string;
  aliases: string[];
  definition: string;
  systems: string[];
  configFields: string[];
}

export interface GlossaryConfig {
  ui: Record<string, string>;
  terms: GlossaryTerm[];
}

export interface RecommendationConfig {
  levels: Record<RecommendationLevel, { label: string; description: string }>;
  beginnerCriteria: {
    minBudget: number;
    minStrength: number;
    maxStrength: number;
    forbiddenHomeCourtLevels: string[];
  };
  reasonLabel: string;
  labelKey: string;
}

export interface VisualizationConfig {
  chart: {
    width: number;
    height: number;
    padding: number;
    gridLevels: number;
    attributeMax: number;
    pointRadius: number;
  };
  colors: Record<string, string>;
  thresholds: {
    travel: { shortMax: number; mediumMax: number };
    difficulty: { easyMax: number; hardMin: number };
    chartLineWidth: number;
  };
  attributeLabels: Record<string, string>;
  labels: Record<string, string>;
}

export interface RankingTrendPoint {
  round: number;
  rank: number;
}

export interface FinanceTrendPoint {
  round: number;
  gateRevenue: number;
  sponsorIncome: number;
  travelCost: number;
  luxuryTax: number;
}

export interface CalendarEntry {
  round: number;
  matchId: string;
  homeTeamId: string;
  awayTeamId: string;
  isHome: boolean;
  opponentId: string;
  opponentName: string;
  opponentStrength: number;
  isRivalry: boolean;
  isBackToBack: boolean;
  travelCostCoeff: number;
  travelFatigue: number;
  difficultyScore: number;
  difficultyLevel: 'easy' | 'normal' | 'hard';
}

export interface CommentaryConfig {
  perQuarterMin: number;
  perQuarterMax: number;
  clutchMin: number;
  clutchMax: number;
  labels: Record<string, string>;
  ui: Record<string, string>;
  categories: Record<string, string[]>;
}

export interface AudioCueDefinition {
  cueId: string;
  label: string;
  triggerCategory: string;
  baseIntensity: number;
}

export interface AudioConfig {
  enabledByDefault: boolean;
  crowdWeight: number;
  devilBonus: number;
  events: AudioCueDefinition[];
  ui: Record<string, string>;
}

export interface RelationshipTypeConfig {
  label: string;
  weight: number;
  chemistryBonus?: number;
  chemistryPenalty?: number;
  riskReduction?: number;
  riskIncrease?: number;
}

export interface RelationshipConfig {
  linksPerPlayerMin: number;
  linksPerPlayerMax: number;
  types: Record<'friendly' | 'neutral' | 'tense', RelationshipTypeConfig>;
  chemistryCap: number;
  lockerRoomEventChanceBase: number;
  moralePropagation: { friendlyShare: number; tenseShare: number };
  ui: Record<string, string>;
  events: GameEventDefinition[];
}

export interface AchievementCondition {
  metric: string;
  op: 'gte' | 'lte' | 'eq';
  value: number;
}

export interface AchievementDefinition {
  id: string;
  label: string;
  description: string;
  conditions: AchievementCondition[];
}

export interface AchievementConfig {
  version: number;
  definitions: AchievementDefinition[];
  records: Array<{ key: string; label: string; unit: string }>;
  ui: Record<string, string>;
}

export interface UnlockedAchievement {
  id: string;
  teamId: string;
  seasonSeed: string;
  unlockedAt: string;
}

export interface SeasonRecords {
  bestWins: number;
  bestGrade: string;
  highestSingleScore: number;
  longestWinStreak: number;
  bestLocalShare: number;
  seasonsPlayed: number;
}

export interface EngineeringConfig {
  batch: { defaultSeasons: number; maxSeasons: number; chunkSize: number; yieldEveryChunks: number };
  benchmark: { singleRuns: number; maxSingleMs: number; maxBatchMsPerSeason: number };
  coverage: { engineLines: number; validatorLines: number; evaluationLines: number };
  tuning: {
    abSeasons: number;
    parameters: Array<{
      key: string; label: string; group: string; field: string;
      min: number; max: number; step: number;
    }>;
  };
}

export interface ThemeConfig {
  preset: string;
  presets: Record<string, { name: string; background: string; surface: string; accent: string }>;
  colors: Record<string, string>;
  fonts: Record<string, string>;
  spacing: Record<string, string>;
  radius: Record<string, string>;
  shadows: Record<string, string>;
  layout: Record<string, string>;
  breakpoints: Record<string, string>;
  motion: Record<string, string | boolean>;
  texture: { opacity: number; pattern: string; edgeGlow: boolean };
  attributeThresholds: { low: number; high: number };
  statusBar: { metrics: string[]; trendWindow: number; badgeRed: boolean };
  navigation: Array<{ id: string; label: string }>;
  copy: Record<string, string>;
}

export interface AccessibilityConfig {
  defaults: { highContrast: boolean; fontSize: 'small' | 'medium' | 'large' };
  fontSizes: Record<string, number>;
  breakpoints: { compactMax: number; wideMin: number };
  palettes: Record<string, Record<string, string>>;
  ariaLabels: Record<string, string>;
  ui: Record<string, string>;
}

export interface CsvColumn { key: string; label: string }
export interface CsvExportConfig {
  encoding: string;
  timestampFormat: string;
  datasets: Record<string, { fileName: string; columns: CsvColumn[] }>;
}

export interface ShareCardConfig {
  width: number;
  height: number;
  padding: number;
  palette: Record<string, string>;
  title: string;
  lines: string[];
  footer: string;
  variables: Record<string, string>;
  ui: Record<string, string>;
}
