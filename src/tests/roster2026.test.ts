import { describe, expect, it } from 'vitest';
import {
  cities, league, players, roster2026, tactics, teams as teamConfigs, validateConfig,
} from '../config';
import { applyBodyMapping, bodyFatigueModifier, bodyInjuryModifier } from '../engine/bodyMapping';
import { computeTeamEfficiency, createMatchEnvironment, selectStarters } from '../engine/matchSimulator';
import { buildTeams, countForeignPlayers } from '../engine/playerGenerator';
import { checkStarterPositions } from '../engine/positionRules';
import { normalizeDisplayName, resolveDisplayName, validateRoster2026 } from '../engine/rosterData';
import type { Player, PlayerPosition } from '../engine/types';

const SEED = 'roster-2026-seed';
const teams = buildTeams({
  seed: SEED,
  league,
  teamConfigs,
  cities,
  playerConfig: players,
  rosterConfig: roster2026,
});
const report = validateRoster2026(roster2026, league, players.bodyMapping, players.rosterImport);
const allNames = roster2026.teams.flatMap((entry) => entry.players.map((player) => player.displayName));

describe('2026 名单数据层：导入校验、匿名化、位置与身体映射', () => {
  it('roster_2026.json 可加载且 16 队齐全', () => {
    expect(validateConfig()).toEqual([]);
    expect(roster2026.teams).toHaveLength(league.teamCount);
    expect(new Set(roster2026.teams.map((entry) => entry.teamId)).size).toBe(league.teamCount);
    expect(report.playerCount).toBeGreaterThanOrEqual(16 * players.rosterImport.min);
  });

  it('playerId 唯一且不含真实姓名', () => {
    const ids = teams.flatMap((team) => team.roster.map((player) => player.playerId));
    expect(new Set(ids).size).toBe(ids.length);
    ids.forEach((id) => {
      expect(allNames.some((name) => name.length > 0 && id.includes(name))).toBe(false);
    });
  });

  it('外援注册数不超过配额，且允许 0 外援与 1 外援球队', () => {
    const luan = teams.find((team) => team.teamId === 'luan')!;
    const chizhou = teams.find((team) => team.teamId === 'chizhou')!;
    expect(luan.foreignRegisteredCount).toBe(0);
    expect(chizhou.foreignRegisteredCount).toBe(1);
    expect(luan.roster.filter((player) => player.eligibility === 'foreign')).toHaveLength(0);
    teams.forEach((team) => {
      expect(countForeignPlayers(team.roster)).toBeLessThanOrEqual(team.foreignQuota);
      expect(report.foreignCounts[team.teamId]).toBeLessThanOrEqual(league.roster.foreignQuotaDefault);
    });
  });

  it('队内同号被标记 duplicateNumber 且不阻断构建', () => {
    const duplicates = report.issues.filter(
      (issue) => issue.type === 'duplicateNumber' && issue.teamId === 'anqing',
    );
    expect(duplicates.length).toBeGreaterThan(0);
    expect(() => buildTeams({
      seed: SEED, league, teamConfigs, cities, playerConfig: players, rosterConfig: roster2026,
    })).not.toThrow();
  });

  it('六安异常体重被标记且不进入疲劳与伤病公式', () => {
    const anomalies = report.issues.filter(
      (issue) => issue.type === 'weightAnomaly' && issue.teamId === 'luan',
    );
    const luanEntry = roster2026.teams.find((entry) => entry.teamId === 'luan')!;
    const expectedAnomalies = luanEntry.players.filter(
      (entry) => entry.weightKg < players.bodyMapping.anomalyWeightMin ||
        entry.weightKg > players.bodyMapping.anomalyWeightMax ||
        entry.weightAnomaly === true,
    ).length;
    expect(expectedAnomalies).toBeGreaterThan(0);
    expect(anomalies.length).toBe(expectedAnomalies);
    const luan = teams.find((team) => team.teamId === 'luan')!;
    const flagged = luan.roster.filter((player) => player.rosterInfo?.weightAnomaly);
    expect(flagged.length).toBeGreaterThan(0);
    flagged.forEach((player) => {
      expect(bodyFatigueModifier(player.rosterInfo, players)).toBe(1);
      expect(bodyInjuryModifier(player.rosterInfo, players)).toBe(1);
    });
  });

  it('断行姓名规范化正确，跨队同名不冲突', () => {
    expect(normalizeDisplayName(' 阿克力·\r\n阿布都热和曼 ')).toBe('阿克力·阿布都热和曼');
    expect(normalizeDisplayName('艾合买提· 阿力木')).toBe('艾合买提· 阿力木');
    const duplicatedNames = allNames.filter((name, index) => allNames.indexOf(name) !== index);
    expect(duplicatedNames.length).toBeGreaterThan(0);
    const ids = teams.flatMap((team) => team.roster.map((player) => player.playerId));
    expect(new Set(ids).size).toBe(ids.length);
  });

  it('首发位置不合法时给出警告并施加效率修正', () => {
    const template = teams[0].roster[0];
    const make = (position: PlayerPosition, height: number): Player => ({
      ...template,
      playerId: `probe-${position}-${height}`,
      rosterInfo: {
        ...template.rosterInfo!,
        position,
        heightCm: height,
        number: height % 100,
        anonymousName: `${position}#${height}`,
      },
    });
    const small = [
      make('guard', 180), make('guard', 185), make('guard', 190), make('guard', 195), make('guard', 200),
    ];
    const balanced = [
      make('guard', 180), make('guard', 185), make('forward', 195), make('forward', 200), make('center', 210),
    ];
    const bad = checkStarterPositions(small, players);
    const good = checkStarterPositions(balanced, players);
    expect(good.valid).toBe(true);
    expect(bad.valid).toBe(false);
    expect(bad.warning).toBe('小个阵容');
    expect(bad.efficiencyModifier).toBe(players.positionFit.smallLineupModifier);
    expect(bad.averageFit).toBeLessThan(good.averageFit);

    const offenseOf = (roster: Player[]) => computeTeamEfficiency({
      team: { ...teams[0], roster },
      opponent: teams[1],
      environment: createMatchEnvironment(teams[0], true),
      tacticsConfig: tactics,
      playerConfig: players,
      league,
    }).offense;
    expect(offenseOf(small)).toBeLessThan(offenseOf(balanced));
    expect(selectStarters(teams[0], players, league)).toHaveLength(league.roster.startersCount);
  });

  it('匿名化只影响展示层，真实姓名不进入 playerId', () => {
    const player = teams[0].roster[0];
    const info = player.rosterInfo!;
    const anonymous = resolveDisplayName(info, player.playerId, true);
    const real = resolveDisplayName(info, player.playerId, false);
    expect(anonymous).toBe(info.anonymousName);
    expect(real).toBe(info.displayName);
    expect(anonymous).not.toContain(info.displayName);
    expect(resolveDisplayName(undefined, player.playerId, true)).toBe(player.playerId);
  });

  it('调整记录中的 adjustedOut 不出现在可出场名单', () => {
    const anqing = roster2026.teams.find((entry) => entry.teamId === 'anqing')!;
    const outNames = anqing.changes
      .filter((change) => change.type === 'replace')
      .map((change) => normalizeDisplayName(change.outPlayerName ?? ''));
    anqing.players
      .filter((player) => player.rosterStatus === 'active')
      .forEach((player) => {
        expect(outNames).not.toContain(normalizeDisplayName(player.displayName));
      });
    expect(report.issues.some(
      (issue) => issue.teamId === 'anqing' && issue.type === 'inconsistentChange',
    )).toBe(false);
  });

  it('身高体重映射随配置变化且异常体重跳过', () => {
    const player = teams[0].roster[0];
    const info = player.rosterInfo!;
    const modified = {
      ...players,
      bodyMapping: {
        ...players.bodyMapping,
        heightReboundCoeff: players.bodyMapping.heightReboundCoeff + 0.1,
      },
    };
    const tallInfo = { ...info, heightCm: 210 };
    expect(applyBodyMapping(player.attributes, tallInfo, modified).reb)
      .toBeGreaterThan(applyBodyMapping(player.attributes, tallInfo, players).reb);
    const anomalyInfo = { ...info, weightAnomaly: true };
    expect(applyBodyMapping(player.attributes, anomalyInfo, modified).reb)
      .toBe(player.attributes.reb);
  });
});
