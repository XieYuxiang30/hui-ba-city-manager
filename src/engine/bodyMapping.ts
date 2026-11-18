import type { PlayerAttributes, PlayerAttributesConfig, PlayerRosterInfo } from './types';

function isUsable(info: PlayerRosterInfo | undefined): info is PlayerRosterInfo {
  return !!info && info.weightAnomaly !== true;
}

export function applyBodyMapping(
  attributes: PlayerAttributes,
  info: PlayerRosterInfo | undefined,
  config: PlayerAttributesConfig,
): PlayerAttributes {
  if (!isUsable(info)) {
    return { ...attributes };
  }
  const body = config.bodyMapping;
  const heightDelta = info.heightCm - body.heightBaseline;
  const weightDelta = info.weightKg - body.weightBaseline;
  const reboundBonus = heightDelta * body.heightReboundCoeff + weightDelta * body.weightStrengthCoeff;
  const rimBonus = heightDelta * body.heightRimProtectCoeff;
  const sub = { ...(attributes.sub ?? {}) };
  if (typeof sub.rimProtect === 'number') {
    sub.rimProtect = Math.round(sub.rimProtect + rimBonus);
  }
  return {
    ...attributes,
    reb: Math.round(attributes.reb + reboundBonus),
    sub,
  };
}

export function bodyFatigueModifier(
  info: PlayerRosterInfo | undefined,
  config: PlayerAttributesConfig,
): number {
  if (!isUsable(info)) {
    return 1;
  }
  const excess = Math.max(0, info.weightKg - config.bodyMapping.weightBaseline);
  return 1 + excess * config.bodyMapping.weightFatiguePenaltyCoeff;
}

export function bodyInjuryModifier(
  info: PlayerRosterInfo | undefined,
  config: PlayerAttributesConfig,
): number {
  if (!isUsable(info)) {
    return 1;
  }
  const excess = Math.max(0, info.weightKg - config.bodyMapping.weightBaseline);
  return 1 + excess * config.bodyMapping.weightInjuryRiskCoeff;
}
