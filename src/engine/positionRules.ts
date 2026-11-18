import type { Player, PlayerAttributesConfig, PlayerPosition, Team } from './types';

export interface PositionCheck {
  valid: boolean;
  counts: Record<PlayerPosition, number>;
  warning: string | null;
  efficiencyModifier: number;
  averageFit: number;
  centerScarcity: boolean;
}

const ADJACENT: Record<PlayerPosition, PlayerPosition[]> = {
  guard: ['forward'],
  forward: ['guard', 'center'],
  center: ['forward'],
};

function emptyCounts(): Record<PlayerPosition, number> {
  return { guard: 0, forward: 0, center: 0 };
}

export function positionFitFor(
  playerPosition: PlayerPosition,
  slotPosition: PlayerPosition,
  config: PlayerAttributesConfig,
): number {
  if (playerPosition === slotPosition) {
    return config.positionFit.same;
  }
  if (ADJACENT[playerPosition].includes(slotPosition)) {
    return config.positionFit.adjacent;
  }
  return config.positionFit.mismatch;
}

export function checkStarterPositions(
  starters: Player[],
  config: PlayerAttributesConfig,
): PositionCheck {
  const counts = emptyCounts();
  const withPosition = starters.filter((player) => player.rosterInfo?.position);
  if (withPosition.length === 0) {
    return {
      valid: true,
      counts,
      warning: null,
      efficiencyModifier: 0,
      averageFit: 1,
      centerScarcity: false,
    };
  }
  withPosition.forEach((player) => {
    counts[player.rosterInfo!.position] += 1;
  });

  const valid = counts.guard >= 1 && counts.forward >= 1 && counts.center >= 1;
  let warning: string | null = null;
  let efficiencyModifier = 0;
  if (!valid) {
    if (counts.guard >= config.positionFit.smallLineupGuardCount) {
      warning = '小个阵容';
      efficiencyModifier = config.positionFit.smallLineupModifier;
    } else if (counts.center >= config.positionFit.bigLineupCenterCount) {
      warning = '大个阵容';
      efficiencyModifier = config.positionFit.bigLineupModifier;
    } else {
      warning = '位置失衡';
    }
  }

  const byHeight = [...withPosition].sort(
    (a, b) => (a.rosterInfo?.heightCm ?? 0) - (b.rosterInfo?.heightCm ?? 0),
  );
  const slots = config.positionFit.slotOrder;
  const averageFit = byHeight.reduce((sum, player, index) => {
    const slot = slots[Math.min(index, slots.length - 1)] ?? 'forward';
    return sum + positionFitFor(player.rosterInfo!.position, slot as PlayerPosition, config);
  }, 0) / byHeight.length;

  return {
    valid,
    counts,
    warning,
    efficiencyModifier,
    averageFit,
    centerScarcity: counts.center < config.positionFit.centerScarcityThreshold,
  };
}

export function hasCenterScarcity(team: Team, config: PlayerAttributesConfig): boolean {
  const withPosition = team.roster.filter((player) => player.rosterInfo?.position);
  if (withPosition.length === 0) {
    return false;
  }
  const centers = withPosition.filter((player) => player.rosterInfo?.position === 'center').length;
  return centers < config.positionFit.centerScarcityThreshold;
}
