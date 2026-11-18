import type { FanOperationsConfig, Team } from './types';

export interface FanOperationResult {
  team: Team;
  cooldowns: Record<string, number>;
  uses: Record<string, number>;
  success: boolean;
  effectScale: number;
  message: string;
}

export function runFanOperation(
  team: Team,
  operationId: string,
  config: FanOperationsConfig,
  cooldowns: Record<string, number>,
  uses: Record<string, number>,
): FanOperationResult {
  const operation = config.operations.find((item) => item.id === operationId);
  if (!operation) {
    return { team, cooldowns, uses, success: false, effectScale: 0, message: '未知球迷操作' };
  }
  if ((cooldowns[operationId] ?? 0) > 0) {
    return {
      team, cooldowns, uses, success: false, effectScale: 0,
      message: `${operation.label} 冷却中，还需 ${cooldowns[operationId]} 轮`,
    };
  }
  if (team.budget < operation.cost) {
    return { team, cooldowns, uses, success: false, effectScale: 0, message: '预算不足' };
  }
  const previousUses = uses[operationId] ?? 0;
  const effectScale = Math.pow(config.diminishFactor, previousUses);
  const max = 100;
  const updated: Team = {
    ...team,
    budget: team.budget - operation.cost,
    fanMood: Math.min(max, team.fanMood + (operation.effects.fanMood ?? 0) * effectScale),
    cityBond: Math.min(max, team.cityBond + (operation.effects.cityBond ?? 0) * effectScale),
  };
  return {
    team: updated,
    cooldowns: { ...cooldowns, [operationId]: config.cooldownRounds },
    uses: { ...uses, [operationId]: previousUses + 1 },
    success: true,
    effectScale,
    message: `${operation.label}：情绪 +${((operation.effects.fanMood ?? 0) * effectScale).toFixed(1)}，城市联结 +${((operation.effects.cityBond ?? 0) * effectScale).toFixed(1)}`,
  };
}
