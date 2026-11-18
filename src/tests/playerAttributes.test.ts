import { describe, expect, it } from 'vitest';
import {
  cities, league, playerAttributes, players, tactics, teams as teamConfigs, validateConfig,
} from '../config';
import { createMatchEnvironment, selectStarters, simulateMatch } from '../engine/matchSimulator';
import { buildTeams, countForeignPlayers, generatePlayer } from '../engine/playerGenerator';
import { createRng } from '../engine/rng';
import { calculatePlayerSalary, computeCityMarketFactor } from '../engine/salary';

const SEED = 'attribute-system-seed';
const teams = buildTeams({ seed: SEED, league, teamConfigs, cities, playerConfig: players });
const team = teams[0];
const baseAttributes = { off: 70, def: 70, reb: 70, plm: 70, sta: 70, exp: 70, pot: 70 };

describe('球员属性系统：核心七维、角色模板、生成与薪资', () => {
  it('七维属性键与区间受配置约束', () => {
    expect(validateConfig()).toEqual([]);
    expect(playerAttributes.attributeKeys).toEqual(['off', 'def', 'reb', 'plm', 'sta', 'exp', 'pot']);
    teams.forEach((item) => item.roster.forEach((player) => {
      playerAttributes.attributeKeys.forEach((key) => {
        expect(player.attributes[key]).toBeGreaterThanOrEqual(playerAttributes.attributesMin);
        expect(player.attributes[key]).toBeLessThanOrEqual(playerAttributes.attributesMax);
        expect(Number.isInteger(player.attributes[key])).toBe(true);
      });
    }));
  });

  it('角色人数与外援配额严格匹配模板', () => {
    teams.forEach((item) => {
      expect(item.roster).toHaveLength(league.roster.rosterSize);
      expect(countForeignPlayers(item.roster)).toBe(league.roster.foreignQuotaDefault);
      Object.entries(playerAttributes.roleTemplates).forEach(([role, template]) => {
        expect(item.roster.filter((player) => player.roleType === role)).toHaveLength(template.count);
      });
    });
  });

  it('playerId 采用 p_{teamId}_{index} 且不重复', () => {
    teams.forEach((item) => {
      const ids = item.roster.map((player) => player.playerId);
      expect(new Set(ids).size).toBe(ids.length);
      ids.forEach((id, index) => expect(id).toBe(`p_${item.teamId}_${index + 1}`));
    });
  });

  it('球员资格与角色模板的 local/foreign 标记一致', () => {
    teams.forEach((item) => item.roster.forEach((player) => {
      expect(player.eligibility).toBe(playerAttributes.roleTemplates[player.roleType].eligibility);
    }));
  });

  it('薪资随属性、外援溢价与城市市场规模变化', () => {
    const local = calculatePlayerSalary({
      attributes: baseAttributes, roleType: 'localRotation', eligibility: 'local', marketSize: 60, config: players,
    });
    const stronger = calculatePlayerSalary({
      attributes: { ...baseAttributes, off: 95, pot: 95 }, roleType: 'localRotation', eligibility: 'local', marketSize: 60, config: players,
    });
    const foreign = calculatePlayerSalary({
      attributes: baseAttributes, roleType: 'localRotation', eligibility: 'foreign', marketSize: 60, config: players,
    });
    const smallMarket = calculatePlayerSalary({
      attributes: baseAttributes, roleType: 'localRotation', eligibility: 'local', marketSize: 42, config: players,
    });
    const bigMarket = calculatePlayerSalary({
      attributes: baseAttributes, roleType: 'localRotation', eligibility: 'local', marketSize: 98, config: players,
    });
    expect(stronger).toBeGreaterThan(local);
    expect(foreign).toBeGreaterThan(local);
    expect(bigMarket).toBeGreaterThan(smallMarket);
    expect(computeCityMarketFactor(42, players)).toBeCloseTo(playerAttributes.cityMarket.min, 6);
    expect(computeCityMarketFactor(98, players)).toBeCloseTo(playerAttributes.cityMarket.max, 6);
  });

  it('usageWeight 随进攻与组织属性提升', () => {
    const low = generatePlayer({
      team, index: 1, roleType: 'localRotation', config: players, marketSize: 60, seed: 'usage-low',
      overrides: { attributes: { off: 55, plm: 50 } },
    });
    const high = generatePlayer({
      team, index: 1, roleType: 'localRotation', config: players, marketSize: 60, seed: 'usage-high',
      overrides: { attributes: { off: 95, plm: 85 } },
    });
    expect(high.usageWeight).toBeGreaterThan(low.usageWeight);
    expect(low.usageWeight).toBeGreaterThan(0);
  });

  it('chemistryBias 落在配置区间且老将高于潜力新星', () => {
    const veteran = generatePlayer({
      team, index: 1, roleType: 'veteran', config: players, marketSize: 60, seed: 'chem-veteran',
    });
    const prospect = generatePlayer({
      team, index: 1, roleType: 'youngProspect', config: players, marketSize: 60, seed: 'chem-prospect',
    });
    expect(veteran.chemistryBias).toBeGreaterThan(prospect.chemistryBias);
    [veteran, prospect].forEach((player) => {
      expect(player.chemistryBias).toBeGreaterThanOrEqual(playerAttributes.chemistry.min);
      expect(player.chemistryBias).toBeLessThanOrEqual(playerAttributes.chemistry.max);
    });
  });

  it('指定年龄与覆盖值生效且同种子生成可复现', () => {
    const make = () => generatePlayer({
      team, index: 7, roleType: 'localCore', config: players, marketSize: 70, seed: 'generation-repro',
      age: 29, overrides: { attributes: { off: 88 }, morale: 90 },
    });
    const first = make();
    const second = make();
    expect(first).toEqual(second);
    expect(first.age).toBe(29);
    expect(first.attributes.off).toBe(88);
    expect(first.morale).toBe(90);
    expect(first.contract.annualSalary).toBeGreaterThan(0);
  });

  it('属性系统改造后比赛模拟与首发选择仍可复现', () => {
    const simulate = () => simulateMatch({
      fixture: { matchId: 'ATTR-R1', round: 1, homeTeamId: teams[0].teamId, awayTeamId: teams[1].teamId },
      home: teams[0],
      away: teams[1],
      homeEnvironment: createMatchEnvironment(teams[0], true),
      awayEnvironment: createMatchEnvironment(teams[1], false),
      league,
      tacticsConfig: tactics,
      playerConfig: players,
      rng: createRng(SEED),
    });
    expect(simulate()).toEqual(simulate());
    const starters = selectStarters(teams[0], players, league);
    expect(starters).toHaveLength(league.roster.startersCount);
    expect(starters.every((player) => player.chemistryBias >= playerAttributes.chemistry.min)).toBe(true);
  });
});
