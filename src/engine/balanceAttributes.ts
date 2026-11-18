import type { AttributePerformanceSummary, BalanceConfig, PlayerAttributesConfig } from './types';

export interface AttributeSeasonSample {
  seed: string;
  championForeignShare: number | null;
  salaryOverRatio: number;
  roleAttributes: Record<string, Record<string, number>>;
  foreignWinContribution: number;
  foreignSalaryShare: number;
  youngPot: number;
  youngGrowthRate: number;
  cityBond: number;
  localShare: number;
  operationHealth: number;
  summaries: Record<string, AttributePerformanceSummary>;
}

export interface AttributeBalanceReport {
  roleAttributeAverages: Record<string, Record<string, number>>;
  foreignContribution: {
    winImpact: number;
    salaryShare: number;
    impactPerSalaryShare: number;
  };
  correlations: {
    potToGrowth: number;
    localShareToCityBond: number;
    salaryOverToOperationHealth: number;
  };
  foreignTitleRate: number;
  foreignPremiumImbalance: boolean;
  recommendations: string[];
}

export function average(values: number[]): number {
  return values.length > 0 ? values.reduce((sum, value) => sum + value, 0) / values.length : 0;
}

export function correlation(xs: number[], ys: number[]): number {
  if (xs.length === 0 || xs.length !== ys.length) {
    return 0;
  }
  const meanX = average(xs);
  const meanY = average(ys);
  const numerator = xs.reduce((sum, x, index) => sum + (x - meanX) * (ys[index] - meanY), 0);
  const denomX = Math.sqrt(xs.reduce((sum, x) => sum + (x - meanX) ** 2, 0));
  const denomY = Math.sqrt(ys.reduce((sum, y) => sum + (y - meanY) ** 2, 0));
  return denomX > 0 && denomY > 0 ? numerator / (denomX * denomY) : 0;
}

export function buildAttributeBalanceReport(
  samples: AttributeSeasonSample[],
  balance: BalanceConfig,
  playerConfig?: PlayerAttributesConfig,
): AttributeBalanceReport {
  const roles = ['localCore', 'localRotation', 'foreignBig', 'foreignGuard', 'youngProspect', 'veteran'];
  const attributes = ['off', 'def', 'reb', 'plm', 'sta', 'exp', 'pot'];
  const roleAttributeAverages = Object.fromEntries(roles.map((role) => [
    role,
    Object.fromEntries(attributes.map((attribute) => {
      const values = samples
        .map((sample) => sample.roleAttributes[role]?.[attribute])
        .filter((value): value is number => typeof value === 'number');
      return [attribute, average(values)];
    })),
  ]));

  const winImpact = average(samples.map((sample) => sample.foreignWinContribution));
  const salaryShare = average(samples.map((sample) => sample.foreignSalaryShare));
  const dominant = samples.filter(
    (sample) => sample.championForeignShare !== null &&
      sample.championForeignShare > balance.foreignDominantShare,
  );
  const foreignTitleRate = samples.length > 0 ? dominant.length / samples.length : 0;
  const foreignPremiumImbalance = foreignTitleRate > balance.foreignTitleThreshold;

  const recommendations: string[] = [];
  if (foreignPremiumImbalance) {
    recommendations.push(
      `外援主导球队夺冠率 ${(foreignTitleRate * 100).toFixed(2)}% 超过阈值 ${(balance.foreignTitleThreshold * 100).toFixed(2)}%，判定为属性溢价失衡。`,
    );
    recommendations.push(
      playerConfig
        ? `优先提高 playerAttributes.foreignPremium（当前 ${playerConfig.foreignPremium}），降低外援性价比。`
        : '优先提高 playerAttributes.foreignPremium，降低外援性价比。',
    );
    recommendations.push(
      playerConfig
        ? `降低 foreignBig / foreignGuard 的 off 上限（当前 ${playerConfig.roleTemplates.foreignBig.attributes.off[1]} / ${playerConfig.roleTemplates.foreignGuard.attributes.off[1]}），压缩外援硬解空间。`
        : '降低 foreignBig / foreignGuard 的 off 上限，压缩外援硬解空间。',
    );
    recommendations.push(
      '提高 youngProspect 的 pot 区间与 playerProgress.development.growthScale，增强本土成长。',
    );
  } else {
    recommendations.push(
      `外援主导球队夺冠率 ${(foreignTitleRate * 100).toFixed(2)}% 未超过阈值 ${(balance.foreignTitleThreshold * 100).toFixed(2)}%，暂不需要调整外援溢价。`,
    );
  }

  return {
    roleAttributeAverages,
    foreignContribution: {
      winImpact,
      salaryShare,
      impactPerSalaryShare: salaryShare > 0 ? winImpact / (salaryShare * 100) : 0,
    },
    correlations: {
      potToGrowth: correlation(
        samples.map((sample) => sample.youngPot),
        samples.map((sample) => sample.youngGrowthRate),
      ),
      localShareToCityBond: correlation(
        samples.map((sample) => sample.localShare),
        samples.map((sample) => sample.cityBond),
      ),
      salaryOverToOperationHealth: correlation(
        samples.map((sample) => sample.salaryOverRatio),
        samples.map((sample) => sample.operationHealth),
      ),
    },
    foreignTitleRate,
    foreignPremiumImbalance,
    recommendations,
  };
}
