import type {
  FacilitiesConfig, FacilityEffects, FacilityType, Team,
} from './types';

export const FACILITY_TYPES: FacilityType[] = ['training', 'medical', 'atmosphere'];

export function normalizeFacilities(levels: Team['facilities']): Record<FacilityType, number> {
  return {
    training: levels?.training ?? 0,
    medical: levels?.medical ?? 0,
    atmosphere: levels?.atmosphere ?? 0,
  };
}

export function getFacilityEffects(
  levels: Team['facilities'],
  config: FacilitiesConfig,
): FacilityEffects {
  const normalized = normalizeFacilities(levels);
  const effects: FacilityEffects = {
    fatigueMultiplier: 1, growthMultiplier: 1, injuryMultiplier: 1,
    recoveryMultiplier: 1, attendanceBonus: 0, devilThresholdReduction: 0,
  };
  FACILITY_TYPES.forEach((type) => {
    const level = config.types[type].levels.find((item) => item.level === normalized[type]) ??
      config.types[type].levels[0];
    effects.fatigueMultiplier *= level.fatigueMultiplier ?? 1;
    effects.growthMultiplier *= level.growthMultiplier ?? 1;
    effects.injuryMultiplier *= level.injuryMultiplier ?? 1;
    effects.recoveryMultiplier *= level.recoveryMultiplier ?? 1;
    effects.attendanceBonus += level.attendanceBonus ?? 0;
    effects.devilThresholdReduction += level.devilThresholdReduction ?? 0;
  });
  return effects;
}

export function getUpgradeCost(
  levels: Team['facilities'],
  type: FacilityType,
  config: FacilitiesConfig,
): number | null {
  const current = normalizeFacilities(levels)[type];
  const next = config.types[type].levels.find((item) => item.level === current + 1);
  return next ? next.cost : null;
}

export interface FacilityUpgradeResult {
  team: Team;
  cooldown: number;
  success: boolean;
  message: string;
}

export function upgradeFacility(
  team: Team,
  type: FacilityType,
  config: FacilitiesConfig,
  cooldown: number,
): FacilityUpgradeResult {
  if (cooldown > 0) {
    return { team, cooldown, success: false, message: `升级冷却中，还需 ${cooldown} 轮` };
  }
  const cost = getUpgradeCost(team.facilities, type, config);
  if (cost === null) {
    return { team, cooldown, success: false, message: '该设施已达最高等级' };
  }
  if (team.budget < cost) {
    return { team, cooldown, success: false, message: '预算不足' };
  }
  const levels = normalizeFacilities(team.facilities);
  levels[type] += 1;
  return {
    team: { ...team, budget: team.budget - cost, facilities: levels },
    cooldown: config.upgradeCooldownRounds,
    success: true,
    message: `${config.types[type].label} 升级至 ${levels[type]} 级，花费 ${cost}`,
  };
}
