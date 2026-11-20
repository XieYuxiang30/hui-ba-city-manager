import { relationshipsConfig } from '../config';
import { relationshipChemistryModifier, relationshipRiskAdjuster } from './relationships';
import { getAvailablePlayers } from './roster';
import type { PlayerAttributesConfig, Team } from './types';

export interface TeamChemistry {
  rating: number;
  plmAverage: number;
  foreignUsageShare: number;
  biasSum: number;
  veteranStability: number;
  lockerRoomRisk: number;
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

export function calculateTeamChemistry(team: Team, config: PlayerAttributesConfig): TeamChemistry {
  const roster = getAvailablePlayers(team);
  const chem = config.chemistry;
  if (roster.length === 0) {
    return {
      rating: 0,
      plmAverage: 0,
      foreignUsageShare: 0,
      biasSum: 0,
      veteranStability: 0,
      lockerRoomRisk: chem.lockerRoomRiskBase,
    };
  }

  const plmAverage = roster.reduce((sum, player) => sum + player.attributes.plm, 0) / roster.length;
  const usageTotal = roster.reduce((sum, player) => sum + Math.max(0, player.usageWeight), 0);
  const foreignUsage = roster.reduce(
    (sum, player) => sum + (player.eligibility === 'foreign' ? Math.max(0, player.usageWeight) : 0),
    0,
  );
  const foreignUsageShare = usageTotal > 0 ? foreignUsage / usageTotal : 0;
  const biasSum = roster.reduce((sum, player) => sum + player.chemistryBias, 0);
  const veterans = roster.filter(
    (player) => player.age >= chem.veteranAgeMin && player.attributes.exp >= chem.veteranExpThreshold,
  ).length;
  const veteranStability = veterans / roster.length;

  const plmTerm = (plmAverage - chem.teamPlmBaseline) * chem.teamPlmWeight;
  const foreignGap = foreignUsageShare - chem.foreignIdeal;
  const foreignTerm = -chem.foreignPenalty * foreignGap * foreignGap;
  const relationBonus = relationshipChemistryModifier(team.relationships, relationshipsConfig);
  const rating = clamp(
    plmTerm + biasSum * chem.biasSumWeight + foreignTerm + relationBonus,
    chem.ratingMin,
    chem.ratingMax,
  );
  const lockerRoomRisk = clamp(
    chem.lockerRoomRiskBase * (1 - veteranStability * chem.veteranRiskReduction) +
      relationshipRiskAdjuster(team.relationships, relationshipsConfig),
    0,
    1,
  );

  return { rating, plmAverage, foreignUsageShare, biasSum, veteranStability, lockerRoomRisk };
}

export function computeChemistryModifier(team: Team, config: PlayerAttributesConfig): number {
  return calculateTeamChemistry(team, config).rating * config.chemistry.simulationWeight;
}

export function getLockerRoomRisk(team: Team, config: PlayerAttributesConfig): number {
  return calculateTeamChemistry(team, config).lockerRoomRisk;
}
