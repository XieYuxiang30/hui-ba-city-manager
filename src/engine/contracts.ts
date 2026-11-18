import type { RNG } from './rng';
import type { ContractsConfig, Player, RoleCommitment, Team } from './types';

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

export function computeRenewalAsk(
  player: Player,
  averagePoints: number,
  cityBond: number,
  config: ContractsConfig,
): number {
  const ask = config.ask;
  const ratio = Math.min(ask.maxRatio, ask.baseRatio +
    player.attributes.pot * ask.potWeight +
    averagePoints * ask.performanceWeight +
    player.morale * ask.moraleWeight +
    cityBond * ask.cityBondWeight);
  return Math.round(player.contract.annualSalary * ratio);
}

export interface RenewalResult {
  player: Player;
  success: boolean;
  salary: number;
  message: string;
  failed: boolean;
}

export function negotiateRenewal(
  player: Player,
  askingSalary: number,
  choice: 'accept' | 'press' | 'defer',
  config: ContractsConfig,
  rng: RNG,
): RenewalResult {
  const negotiation = config.negotiation;
  const clampMorale = (value: number) => clamp(value, 0, 100);
  if (choice === 'accept') {
    return {
      player: {
        ...player,
        contract: { ...player.contract, annualSalary: askingSalary },
        morale: clampMorale(player.morale + negotiation.successMoraleDelta),
      },
      success: true,
      salary: askingSalary,
      message: `接受要价：薪资升至 ${askingSalary}，士气提升`,
      failed: false,
    };
  }
  if (choice === 'defer') {
    return {
      player: { ...player, morale: clampMorale(player.morale + negotiation.deferMoraleDelta) },
      success: false,
      salary: player.contract.annualSalary,
      message: '推迟到下赛季：薪资不变，士气小幅下降',
      failed: false,
    };
  }
  const failureProbability = Math.min(
    negotiation.pressFailureMax,
    negotiation.pressFailureBase + player.attributes.pot * negotiation.pressFailurePerPot,
  );
  if (rng.next() < failureProbability) {
    return {
      player: { ...player, morale: clampMorale(player.morale + negotiation.failMoraleDelta) },
      success: false,
      salary: player.contract.annualSalary,
      message: '压价谈崩：士气下降，赛季末流失风险上升',
      failed: true,
    };
  }
  const pressedSalary = Math.round(askingSalary * negotiation.pressDiscount);
  return {
    player: {
      ...player,
      contract: { ...player.contract, annualSalary: pressedSalary },
      morale: clampMorale(player.morale + negotiation.successMoraleDelta),
    },
    success: true,
    salary: pressedSalary,
    message: `压价成功：薪资 ${pressedSalary}`,
    failed: false,
  };
}

export interface CommitmentCheck {
  breached: boolean;
  moralePenalty: number;
  eventId: string;
}

export function checkRoleCommitment(
  player: Player,
  minutes: number,
  commitment: RoleCommitment | undefined,
  config: ContractsConfig,
): CommitmentCheck | null {
  if (!commitment || commitment.playerId !== player.playerId) {
    return null;
  }
  return {
    breached: minutes < commitment.minMinutes,
    moralePenalty: config.commitment.moralePenalty,
    eventId: config.commitment.lockerRoomEventId,
  };
}

export interface BuyoutResult {
  team: Team;
  success: boolean;
  releasedSalary: number;
  cost: number;
  message: string;
}

export function buyoutPlayer(team: Team, playerId: string, config: ContractsConfig): BuyoutResult {
  const player = team.roster.find((item) => item.playerId === playerId);
  if (!player) {
    return { team, success: false, releasedSalary: 0, cost: 0, message: '球员不在阵中' };
  }
  const cost = Math.round(player.contract.buyoutCost * config.buyout.budgetWeight);
  if (team.budget < cost) {
    return { team, success: false, releasedSalary: 0, cost, message: '预算不足以支付买断费' };
  }
  const releasedSalary = player.contract.annualSalary;
  return {
    team: {
      ...team,
      roster: team.roster.filter((item) => item.playerId !== playerId),
      salaryUsed: Math.max(0, team.salaryUsed - releasedSalary),
      budget: team.budget - cost,
      fanMood: clamp(team.fanMood + config.buyout.fanMoodDelta, 0, 100),
      cityBond: clamp(team.cityBond + config.buyout.cityBondDelta, 0, 100),
    },
    success: true,
    releasedSalary,
    cost,
    message: `买断完成：释放薪资 ${releasedSalary}，支付 ${cost}，球迷情绪小幅下降`,
  };
}
