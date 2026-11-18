import { correlation } from './balanceAttributes';
import type { AIStrategy, BalanceConfig } from './types';

export const AI_STRATEGIES: AIStrategy[] = ['aggressive', 'steady', 'local', 'balanced'];

export interface ImprovedScoreSample {
  teamId: string;
  grade: string;
  total: number;
  salaryOver: boolean;
  localShare: number;
}

export interface ImprovedBalanceSample {
  seed: string;
  scores: ImprovedScoreSample[];
  devilGames: number;
  devilHomeWins: number;
  championStrategy: AIStrategy | null;
  strategyRecords: Record<AIStrategy, { wins: number; games: number }>;
}

export interface ImprovedBalanceReport {
  seasons: number;
  gradeDistribution: Record<string, number>;
  salaryOverRatio: number;
  devilWinRate: number;
  localShareToGradeCorrelation: number;
  strategyWinRates: Record<AIStrategy, number>;
  championShares: Record<AIStrategy, number>;
  recommendations: string[];
}

function average(values: number[]): number {
  return values.length > 0 ? values.reduce((sum, value) => sum + value, 0) / values.length : 0;
}

export function emptyStrategyRecords(): Record<AIStrategy, { wins: number; games: number }> {
  return {
    aggressive: { wins: 0, games: 0 },
    steady: { wins: 0, games: 0 },
    local: { wins: 0, games: 0 },
    balanced: { wins: 0, games: 0 },
  };
}

export function buildImprovedBalanceReport(
  samples: ImprovedBalanceSample[],
  balance: BalanceConfig,
): ImprovedBalanceReport {
  const gradeDistribution: Record<string, number> = {};
  const localValues: number[] = [];
  const totalValues: number[] = [];
  let salaryOverCount = 0;
  let scoreCount = 0;
  let devilGames = 0;
  let devilHomeWins = 0;
  const strategyRecords = emptyStrategyRecords();
  const championCounts = emptyStrategyRecords();

  samples.forEach((sample) => {
    sample.scores.forEach((score) => {
      gradeDistribution[score.grade] = (gradeDistribution[score.grade] ?? 0) + 1;
      salaryOverCount += score.salaryOver ? 1 : 0;
      scoreCount += 1;
      localValues.push(score.localShare);
      totalValues.push(score.total);
    });
    devilGames += sample.devilGames;
    devilHomeWins += sample.devilHomeWins;
    AI_STRATEGIES.forEach((strategy) => {
      strategyRecords[strategy].wins += sample.strategyRecords[strategy]?.wins ?? 0;
      strategyRecords[strategy].games += sample.strategyRecords[strategy]?.games ?? 0;
    });
    if (sample.championStrategy) {
      championCounts[sample.championStrategy].wins += 1;
      championCounts[sample.championStrategy].games += 1;
    }
  });

  const strategyWinRates = Object.fromEntries(AI_STRATEGIES.map((strategy) => [
    strategy,
    strategyRecords[strategy].games > 0
      ? strategyRecords[strategy].wins / strategyRecords[strategy].games : 0,
  ])) as Record<AIStrategy, number>;
  const championShares = Object.fromEntries(AI_STRATEGIES.map((strategy) => [
    strategy,
    samples.length > 0 ? championCounts[strategy].wins / samples.length : 0,
  ])) as Record<AIStrategy, number>;

  const recommendations: string[] = [];
  AI_STRATEGIES.forEach((strategy) => {
    if (strategyWinRates[strategy] > balance.aiStrategyWinRateThreshold) {
      const key = `ai.strategies.${strategy}`;
      recommendations.push(
        `${strategy} 策略胜率 ${(strategyWinRates[strategy] * 100).toFixed(1)}% 超过阈值 ` +
        `${(balance.aiStrategyWinRateThreshold * 100).toFixed(0)}%，建议下调 ${key}.foreignPriority 或提高其 salarySpaceReserve。`,
      );
    }
  });
  if (salaryOverCount / Math.max(1, scoreCount) > 0.1) {
    recommendations.push('薪资超限比例偏高，建议收紧 difficulty 的 salarySoftCapMultiplier 或提高外援溢价。');
  }
  if (devilGames > 0 && devilHomeWins / devilGames > balance.devilWinRateThreshold) {
    recommendations.push('魔鬼主场主队胜率偏高，建议按 balance.json 的下调系数减小 devil.bonus。');
  }
  if (recommendations.length === 0) {
    recommendations.push('各策略胜率与关键指标均在阈值内，无需调参。');
  }

  return {
    seasons: samples.length,
    gradeDistribution: Object.fromEntries(Object.entries(gradeDistribution).sort((a, b) => a[0].localeCompare(b[0]))),
    salaryOverRatio: scoreCount > 0 ? salaryOverCount / scoreCount : 0,
    devilWinRate: devilGames > 0 ? devilHomeWins / devilGames : 0,
    localShareToGradeCorrelation: correlation(localValues, totalValues),
    strategyWinRates,
    championShares,
    recommendations,
  };
}

export function renderAsciiHistogram(
  values: Array<{ label: string; value: number }>,
  width = 40,
): string[] {
  const max = Math.max(1, ...values.map((item) => item.value));
  return values.map((item) => {
    const bars = Math.round((item.value / max) * width);
    return `${item.label.padEnd(12)}|${'#'.repeat(bars)} ${item.value}`;
  });
}

export function renderAsciiScatter(
  points: Array<{ x: number; y: number }>,
  width = 40,
  height = 12,
): string[] {
  const grid = Array.from({ length: height }, () => Array.from({ length: width }, () => ' '));
  if (points.length === 0) {
    return ['（无样本）'];
  }
  const xs = points.map((point) => point.x);
  const ys = points.map((point) => point.y);
  const minX = Math.min(...xs);
  const maxX = Math.max(...xs);
  const minY = Math.min(...ys);
  const maxY = Math.max(...ys);
  points.forEach((point) => {
    const col = maxX > minX ? Math.round(((point.x - minX) / (maxX - minX)) * (width - 1)) : Math.floor(width / 2);
    const row = maxY > minY
      ? height - 1 - Math.round(((point.y - minY) / (maxY - minY)) * (height - 1))
      : Math.floor(height / 2);
    grid[Math.min(height - 1, Math.max(0, row))][Math.min(width - 1, Math.max(0, col))] = '*';
  });
  return [
    `y 高 ${maxY.toFixed(1)}`,
    ...grid.map((row) => `|${row.join('')}|`),
    `y 低 ${minY.toFixed(1)}   x: ${minX.toFixed(2)} → ${maxX.toFixed(2)}`,
  ];
}

export function renderImprovedBalanceMarkdown(
  report: ImprovedBalanceReport,
  balance: BalanceConfig,
  scatterPoints: Array<{ x: number; y: number }>,
): string {
  const percent = (value: number) => `${(value * 100).toFixed(2)}%`;
  const gradeRows = Object.entries(report.gradeDistribution).map(([grade, count]) => ({ label: grade, value: count }));
  const strategyRows = AI_STRATEGIES.map((strategy) => ({
    label: strategy,
    value: Number((report.strategyWinRates[strategy] * 100).toFixed(2)),
  }));

  return [
    '# 改进版 100 赛季平衡报告',
    '',
    `- 模拟赛季数：${report.seasons}`,
    `- 数据来源：确定性种子模拟，事件选项默认取第一项；统计与图表均由 \`buildImprovedBalanceReport\` 生成，可复现。`,
    '',
    '## 评级分布',
    '',
    '```text',
    ...renderAsciiHistogram(gradeRows),
    '```',
    '',
    ...gradeRows.map((row) => `- ${row.label}：${row.value}`),
    '',
    '## 薪资超限与魔鬼主场',
    '',
    `- 薪资超限球队占比：${percent(report.salaryOverRatio)}`,
    `- 魔鬼主场主队胜率：${percent(report.devilWinRate)}（阈值 ${percent(balance.devilWinRateThreshold)}）`,
    '',
    '## 本土占比 × 综合评级相关性散点',
    '',
    `- Pearson 相关系数：${report.localShareToGradeCorrelation.toFixed(3)}`,
    '',
    '```text',
    ...renderAsciiScatter(scatterPoints),
    '```',
    '',
    '## AI 策略胜率对比',
    '',
    '```text',
    ...renderAsciiHistogram(strategyRows, 30),
    '```',
    '',
    `| 策略 | 常规赛胜率 | 夺冠占比 |`,
    `| --- | ---: | ---: |`,
    ...AI_STRATEGIES.map((strategy) =>
      `| ${strategy} | ${percent(report.strategyWinRates[strategy])} | ${percent(report.championShares[strategy])} |`),
    '',
    '## 调参建议',
    '',
    ...report.recommendations.map((line) => `- ${line}`),
    '',
    `失衡判定阈值：AI 策略胜率 ${percent(balance.aiStrategyWinRateThreshold)}。`,
    '',
  ].join('\n');
}

export function summarizeStrategyAverage(values: number[]): number {
  return average(values);
}
