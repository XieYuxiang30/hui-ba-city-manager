import type { AttributeKey, Player, PlayerConfig } from './types';

export type SalaryConfig = Pick<
  PlayerConfig,
  'salaryBase' | 'salaryWeights' | 'foreignPremium' | 'cityMarket' | 'roleTemplates'
>;

export interface SalaryInput {
  attributes: Player['attributes'];
  roleType: Player['roleType'];
  eligibility: Player['eligibility'];
  marketSize: number;
  config: SalaryConfig;
}

export function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

export function computeCityMarketFactor(marketSize: number, config: SalaryConfig): number {
  const { baseline, min, max } = config.cityMarket;
  return clamp(marketSize / baseline, min, max);
}

export function calculatePlayerSalary(input: SalaryInput): number {
  const { attributes, roleType, eligibility, marketSize, config } = input;
  const template = config.roleTemplates[roleType];
  if (!template) {
    throw new Error(`未知角色类型 ${roleType}`);
  }
  const keys = Object.keys(config.salaryWeights) as AttributeKey[];
  const base = keys.reduce((sum, key) => sum + attributes[key] * config.salaryWeights[key], config.salaryBase);
  const premium = eligibility === 'foreign' ? config.foreignPremium : 1;
  const marketFactor = computeCityMarketFactor(marketSize, config);
  return Math.round(base * template.salaryCoeff * premium * marketFactor);
}
