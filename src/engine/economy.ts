import type {
  EconomyConfig,
  EconomySnapshot,
  EconomyUpdateResult,
  LeagueConfig,
  Match,
  MatchEnvironment,
  Team,
} from './types';

export interface EconomyInput {
  team: Team;
  match: Match;
  environment: MatchEnvironment;
  economy: EconomyConfig;
  league: LeagueConfig;
  localShare: number;
  record: { wins: number; losses: number };
  injuredCount: number;
  attendance?: number;
  eventBudgetDelta?: number;
  eventLocalShareDelta?: number;
  facilityAttendanceBonus?: number;
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

export function calculateAttendance(
  team: Team,
  economy: EconomyConfig,
  record: { wins: number; losses: number },
  environment: MatchEnvironment,
  override?: number,
  facilityBonus = 0,
): number {
  if (override !== undefined) {
    return clamp(override + facilityBonus, economy.ticket.attendanceMin, economy.ticket.attendanceMax);
  }
  const played = record.wins + record.losses;
  const winRate = played > 0 ? record.wins / played : economy.sponsor.winRateBaseline;
  const base = economy.divisionBase;
  const raw = economy.ticket.attendanceBaseline +
    (winRate - economy.sponsor.winRateBaseline) * economy.ticket.homeWinWeight +
    (team.cityBond / base - economy.sponsor.winRateBaseline) * economy.ticket.bondAttendanceWeight +
    (team.city.fanPassion / base - economy.sponsor.winRateBaseline) * economy.ticket.passionAttendanceWeight +
    (environment.devilActive ? economy.ticket.devilAttendanceWeight : 0) + facilityBonus;
  return clamp(raw, economy.ticket.attendanceMin, economy.ticket.attendanceMax);
}

export interface EconomyFactors {
  attendance: number;
  adjustedLocalShare: number;
  isHome: boolean;
  fanMoodFactor: number;
  recordFactor: number;
  localFactor: number;
  sponsorFanFactor: number;
  gateRevenue: number;
  sponsorIncome: number;
  salaryPerGame: number;
  travelCost: number;
  luxuryTax: number;
  injuryEmergency: number;
  operatingCost: number;
}

export function computeEconomyFactors(input: EconomyInput): EconomyFactors {
  const { team, economy, league, environment, localShare, record, injuredCount } = input;
  const rounds = league.regularSeason.rounds;
  const adjustedLocalShare = clamp(localShare + (input.eventLocalShareDelta ?? 0), 0, 1);
  const attendance = calculateAttendance(
    team, economy, record, environment, input.attendance, input.facilityAttendanceBonus ?? 0,
  );
  const isHome = environment.isHome;

  const fanMoodFactor = 1 + (team.fanMood - economy.ticket.fanMoodBaseline) * economy.ticket.fanMoodWeight;
  const baseGate = team.city.marketSize * economy.ticket.priceCoeff * attendance * Math.max(0, fanMoodFactor);
  const homeRevenueFactor = 1 +
    (team.city.fanPassion / economy.divisionBase) * economy.ticket.fanPassionRevenueWeight +
    (environment.devilActive ? economy.ticket.devilRevenueWeight : 0) +
    (team.cityBond / economy.divisionBase) * economy.ticket.localBondRevenueWeight;
  const gateRevenue = isHome ? baseGate * homeRevenueFactor : 0;

  const played = record.wins + record.losses;
  const winRate = played > 0 ? record.wins / played : economy.sponsor.winRateBaseline;
  const recordFactor = 1 + (winRate - economy.sponsor.winRateBaseline) * economy.sponsor.winRateWeight;
  const localFactor = 1 +
    (adjustedLocalShare - economy.sponsor.localShareBaseline) * economy.sponsor.localShareWeight;
  const sponsorFanFactor = 1 +
    (team.fanMood - economy.sponsor.fanMoodBaseline) * economy.sponsor.fanMoodSensitivity;
  const sponsorIncome =
    (team.city.marketSize * economy.sponsor.marketWeight * recordFactor * localFactor * Math.max(0, sponsorFanFactor) +
      economy.sponsor.baseIncomePerSeason) / rounds;

  const salaryPerGame = team.salaryUsed / rounds;
  const travelDistance = environment.travelDistance ?? 0;
  const tagDiscount = team.city.cultureTags.length > 0 ? economy.cost.cultureTagDiscount : 1;
  const travelCost = isHome
    ? 0
    : (economy.cost.travelBase + travelDistance * economy.cost.travelDistanceCost +
        (environment.climateFactor - economy.cost.neutralClimateFactor) * environment.travelCostCoeff * economy.cost.climateEmergencyWeight) *
      economy.cost.travelCostWeight * tagDiscount;
  const luxuryTax = Math.max(0, team.salaryUsed - league.salarySoftCap) * economy.cost.taxRate / rounds;
  const injuryEmergency = injuredCount * economy.cost.injuryEmergencyPerPlayer;
  const operatingCost = salaryPerGame + economy.cost.staffBase / rounds + economy.cost.maintenancePerGame +
    travelCost + luxuryTax + injuryEmergency;

  return {
    attendance, adjustedLocalShare, isHome, fanMoodFactor, recordFactor, localFactor,
    sponsorFanFactor, gateRevenue, sponsorIncome, salaryPerGame, travelCost, luxuryTax,
    injuryEmergency, operatingCost,
  };
}

export function settleTeamEconomy(input: EconomyInput): EconomyUpdateResult {
  const { team, environment } = input;
  const factors = computeEconomyFactors(input);
  const netCashFlow = factors.gateRevenue + factors.sponsorIncome - factors.operatingCost + (input.eventBudgetDelta ?? 0);
  const snapshot: EconomySnapshot = {
    budget: team.budget + netCashFlow,
    salaryUsed: team.salaryUsed,
    gateRevenue: factors.gateRevenue,
    sponsorIncome: factors.sponsorIncome,
    operatingCost: factors.operatingCost,
    netCashFlow,
    travelCost: factors.travelCost,
    luxuryTax: factors.luxuryTax,
    injuryEmergency: factors.injuryEmergency,
    attendance: factors.attendance,
    localShare: factors.adjustedLocalShare,
  };

  return {
    snapshot,
    fanMoodDelta: 0,
    cityBondDelta: 0,
    notes: [
      `${environment.isHome ? '主场' : '客场'}门票收入 ${factors.gateRevenue.toFixed(0)}，赞助收入 ${factors.sponsorIncome.toFixed(0)}`,
      `薪资 ${factors.salaryPerGame.toFixed(0)}、差旅 ${factors.travelCost.toFixed(0)}、调节费 ${factors.luxuryTax.toFixed(0)}`,
    ],
  };
}

export function getPlayoffDividend(round: number, economy: EconomyConfig): number {
  return economy.playoffDividend.byRound[round - 1] ?? 0;
}

export function applyPlayoffDividend(
  snapshot: EconomySnapshot,
  round: number,
  economy: EconomyConfig,
): EconomySnapshot {
  const dividend = getPlayoffDividend(round, economy);
  return {
    ...snapshot,
    budget: snapshot.budget + dividend,
    netCashFlow: snapshot.netCashFlow + dividend,
    playoffDividend: (snapshot.playoffDividend ?? 0) + dividend,
  };
}

export function createEmptyEconomySnapshot(team: Team, league: LeagueConfig): EconomySnapshot {
  return {
    budget: team.budget,
    salaryUsed: team.salaryUsed,
    gateRevenue: 0,
    sponsorIncome: 0,
    operatingCost: team.salaryUsed / league.regularSeason.rounds,
    netCashFlow: 0,
    travelCost: 0,
    luxuryTax: Math.max(0, team.salaryUsed - league.salarySoftCap),
    injuryEmergency: 0,
    attendance: 0,
    localShare: 0,
    playoffDividend: 0,
  };
}
