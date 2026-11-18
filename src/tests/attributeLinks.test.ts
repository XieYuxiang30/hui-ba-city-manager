import { describe, expect, it } from 'vitest';
import {
  cities, homeCourt, league, playerAttributes, players, playerProgress, teams as teamConfigs,
} from '../config';
import { calculateTeamChemistry } from '../engine/chemistry';
import {
  computeClimateRecoveryFactor, computeFatigueGain, computeInjuryRisk, computeSeasonGrowth,
} from '../engine/fatigueInjury';
import { computePlayerVolatility } from '../engine/homeCourt';
import { createMatchEnvironment } from '../engine/matchSimulator';
import { buildTeams } from '../engine/playerGenerator';
import { createRng } from '../engine/rng';
import { generateSubAttributes, getSubAttribute, getSubSummary } from '../engine/subAttributes';
import type { AttributeKey, Player, SubAttributeKey } from '../engine/types';

const teams = buildTeams({ seed: 'attribute-links', league, teamConfigs, cities, playerConfig: players });
const team = teams[0];
const player = team.roster[0];

function parentBase(parent: string, subject: Player = player): number {
  if (parent === 'mental') {
    return (subject.attributes.plm + subject.attributes.exp) / 2;
  }
  return subject.attributes[parent as AttributeKey];
}

function withAttribute(subject: Player, key: AttributeKey, value: number): Player {
  return { ...subject, attributes: { ...subject.attributes, [key]: value } };
}

describe('球员属性系统 2/3：子属性、状态联动与主客场联动', () => {
  it('子属性落在父属性 ±8 范围内并 clamp 到 0–100', () => {
    Object.entries(playerAttributes.attributeSchema.sub).forEach(([parent, keys]) => {
      const base = parentBase(parent);
      (keys as SubAttributeKey[]).forEach((key) => {
        const value = getSubAttribute(player, key);
        expect(value).toBeGreaterThanOrEqual(Math.max(0, Math.round(base - 8)));
        expect(value).toBeLessThanOrEqual(Math.min(100, Math.round(base + 8)));
        expect(Number.isInteger(value)).toBe(true);
      });
    });

    const extreme = generateSubAttributes(
      { ...player.attributes, off: 100, def: 100, reb: 100, plm: 100, sta: 100, exp: 100, pot: 100 },
      createRng('sub-extreme'),
      playerAttributes,
    );
    Object.values(extreme).forEach((value) => {
      expect(value).toBeGreaterThanOrEqual(0);
      expect(value).toBeLessThanOrEqual(100);
    });
  });

  it('子属性摘要可用于球探报告且不暴露全部数值', () => {
    const summary = getSubSummary(player, playerAttributes);
    expect(summary.headline.length).toBeGreaterThan(0);
    expect(summary.mentalNote.length).toBeGreaterThan(0);
    expect(summary.headline).not.toContain(',');
  });

  it('sta 越高的球员在相同出场时间下疲劳累积越慢', () => {
    const low = computeFatigueGain(withAttribute(player, 'sta', 30), 32, 16, playerProgress);
    const high = computeFatigueGain(withAttribute(player, 'sta', 95), 32, 16, playerProgress);
    expect(high).toBeLessThan(low);
  });

  it('exp 越高的球员在魔鬼主场波动概率越低', () => {
    const environment = {
      ...createMatchEnvironment(team, true),
      devilActive: true,
      homeCrowdIntensity: 100,
    };
    const low = computePlayerVolatility(withAttribute(player, 'exp', 20), environment, homeCourt);
    const high = computePlayerVolatility(withAttribute(player, 'exp', 95), environment, homeCourt);
    expect(high).toBeLessThan(low);
  });

  it('老将气候不适恢复速度低于年轻球员', () => {
    const veteran = { ...withAttribute(player, 'exp', 60), age: 34 };
    const young = { ...withAttribute(player, 'exp', 60), age: 22 };
    const climateFactor = 1.5;
    expect(computeClimateRecoveryFactor(veteran, climateFactor, homeCourt))
      .toBeLessThan(computeClimateRecoveryFactor(young, climateFactor, homeCourt));
  });

  it('化学反应随全队 plm 平均值单调上升', () => {
    const withPlm = (plm: number) => ({
      ...team,
      roster: team.roster.map((item) => withAttribute(item, 'plm', plm)),
    });
    const low = calculateTeamChemistry(withPlm(40), playerAttributes).rating;
    const high = calculateTeamChemistry(withPlm(90), playerAttributes).rating;
    expect(high).toBeGreaterThan(low);
  });

  it('外援使用率过高时化学反应下降，老将降低更衣室风险', () => {
    const normal = calculateTeamChemistry(team, playerAttributes);
    const overloaded = {
      ...team,
      roster: team.roster.map((item) => item.eligibility === 'foreign'
        ? { ...item, usageWeight: item.usageWeight * 20 }
        : item),
    };
    expect(calculateTeamChemistry(overloaded, playerAttributes).rating).toBeLessThan(normal.rating);

    const veteranHeavy = {
      ...team,
      roster: team.roster.map((item) => ({ ...withAttribute(item, 'exp', 90), age: 34 })),
    };
    expect(calculateTeamChemistry(veteranHeavy, playerAttributes).lockerRoomRisk)
      .toBeLessThan(normal.lockerRoomRisk);
  });

  it('伤病概率随疲劳上升且随 sta、exp 上升而下降', () => {
    const risk = (fatigue: number, subject: Player = player) =>
      computeInjuryRisk(subject, fatigue, playerProgress);
    expect(risk(85)).toBeGreaterThan(risk(30));
    expect(risk(50, withAttribute(player, 'sta', 95))).toBeLessThan(risk(50, withAttribute(player, 'sta', 30)));
    expect(risk(50, withAttribute(player, 'exp', 95))).toBeLessThan(risk(50, withAttribute(player, 'exp', 30)));
  });

  it('年轻潜力球员出场时间越高，赛季内成长幅度越大', () => {
    const young = team.roster.find((item) => item.roleType === 'youngProspect') ?? player;
    const bench = computeSeasonGrowth(young, 4, 2, playerProgress);
    const rotation = computeSeasonGrowth(young, 20, 10, playerProgress);
    const starter = computeSeasonGrowth(young, 34, 16, playerProgress);
    expect(rotation).toBeGreaterThan(bench);
    expect(starter).toBeGreaterThan(rotation);
  });
});
