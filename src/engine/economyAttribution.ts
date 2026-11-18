import { computeEconomyFactors, type EconomyInput } from './economy';
import type { EconomyAttributionItem, EconomySnapshot } from './types';

function delta(current: number, previous: number | undefined): number {
  return Number((current - (previous ?? 0)).toFixed(2));
}

export function buildEconomyAttribution(
  input: EconomyInput,
  previous?: EconomySnapshot,
): EconomyAttributionItem[] {
  const factors = computeEconomyFactors(input);
  const record = input.record;
  return [
    {
      category: 'gateRevenue',
      delta: delta(factors.gateRevenue, previous?.gateRevenue),
      reason: factors.isHome ? '主场门票变化' : '客场无门票收入',
      factors: [
        { name: 'attendance', value: Number(factors.attendance.toFixed(3)) },
        { name: 'fanMood', value: input.team.fanMood },
        { name: 'homeWinStreak', value: record.wins },
        { name: 'devilActive', value: input.environment.devilActive ? 1 : 0 },
      ],
    },
    {
      category: 'sponsorIncome',
      delta: delta(factors.sponsorIncome, previous?.sponsorIncome),
      reason: '赞助收入随本土出场、战绩与球迷情绪变化',
      factors: [
        { name: 'localShare', value: Number(factors.adjustedLocalShare.toFixed(3)) },
        { name: 'winRate', value: record.wins + record.losses > 0
          ? Number((record.wins / (record.wins + record.losses)).toFixed(3)) : 0 },
        { name: 'fanMood', value: input.team.fanMood },
      ],
    },
    {
      category: 'travelCost',
      delta: delta(factors.travelCost, previous?.travelCost),
      reason: '差旅支出由 travelCostCoeff 与背靠背决定',
      factors: [
        { name: 'travelCostCoeff', value: input.environment.travelCostCoeff },
        { name: 'isBackToBack', value: input.environment.isBackToBack ? 1 : 0 },
        { name: 'travelDistance', value: input.environment.travelDistance ?? 0 },
      ],
    },
    {
      category: 'luxuryTax',
      delta: delta(factors.luxuryTax, previous?.luxuryTax),
      reason: '薪资超过软上限触发调节费',
      factors: [
        { name: 'salaryUsed', value: input.team.salaryUsed },
        { name: 'taxable', value: factors.luxuryTax > 0 ? 1 : 0 },
      ],
    },
    {
      category: 'netCashFlow',
      delta: delta(
        factors.gateRevenue + factors.sponsorIncome - factors.operatingCost + (input.eventBudgetDelta ?? 0),
        previous?.netCashFlow,
      ),
      reason: '门票 + 赞助 - 运营支出 + 事件现金',
      factors: [
        { name: 'gateRevenue', value: Number(factors.gateRevenue.toFixed(2)) },
        { name: 'sponsorIncome', value: Number(factors.sponsorIncome.toFixed(2)) },
        { name: 'operatingCost', value: Number(factors.operatingCost.toFixed(2)) },
      ],
    },
  ];
}
