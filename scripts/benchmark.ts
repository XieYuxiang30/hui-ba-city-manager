import fs from 'node:fs';
import path from 'node:path';
import {
  briefingTemplates, cities, engineering, homeCourt, league, matchPace, players,
  roster2026, tactics as tacticsConfig, teams as teamConfigs,
} from '../src/config';
import { simulateBatchSeasons } from '../src/engine/batchSimulation';
import { buildMatchEnvironment } from '../src/engine/homeCourt';
import { createEfficiencyCache } from '../src/engine/matchCache';
import { simulateMatch } from '../src/engine/matchSimulator';
import { buildTeams } from '../src/engine/playerGenerator';
import { createRng } from '../src/engine/rng';
import { buildSeasonSchedule } from '../src/engine/season';

const teams = buildTeams({
  seed: 'benchmark-seed', league, teamConfigs, cities, playerConfig: players, rosterConfig: roster2026,
});
const schedule = buildSeasonSchedule('benchmark-seed', teams, 0.12);
const fixture = schedule[0][0];
const home = teams.find((team) => team.teamId === fixture.homeTeamId)!;
const away = teams.find((team) => team.teamId === fixture.awayTeamId)!;
const homeRecord = { wins: 0, losses: 0 };
const environments = buildMatchEnvironment({
  round: fixture.round, home, away, homeRecord,
  homeStreak: 0, isBackToBack: false, attendance: 0.7, fixture,
}, homeCourt);

function runSingle(useCache: boolean): number {
  const cache = useCache ? createEfficiencyCache() : undefined;
  const started = performance.now();
  simulateMatch({
    fixture, home, away,
    homeEnvironment: environments.home,
    awayEnvironment: environments.away,
    league, tacticsConfig, playerConfig: players,
    rng: createRng('benchmark-match'),
    matchPaceConfig: matchPace, briefingTemplatesConfig: briefingTemplates,
    efficiencyCache: cache,
  });
  return performance.now() - started;
}

const runs = engineering.benchmark.singleRuns;
const coldTimes = Array.from({ length: runs }, () => runSingle(false));
const sharedCache = createEfficiencyCache();
const warmTimes = Array.from({ length: runs }, () => {
  const started = performance.now();
  simulateMatch({
    fixture, home, away,
    homeEnvironment: environments.home,
    awayEnvironment: environments.away,
    league, tacticsConfig, playerConfig: players,
    rng: createRng('benchmark-match'),
    matchPaceConfig: matchPace, briefingTemplatesConfig: briefingTemplates,
    efficiencyCache: sharedCache,
  });
  return performance.now() - started;
});
const average = (values: number[]) => values.reduce((sum, value) => sum + value, 0) / values.length;
const memoryBefore = process.memoryUsage().heapUsed;
const batch = await simulateBatchSeasons({
  seasons: Math.min(engineering.batch.defaultSeasons, 20),
  seed: 'benchmark-batch',
  teamId: home.teamId,
});
const memoryDeltaMb = (process.memoryUsage().heapUsed - memoryBefore) / 1024 / 1024;
const coldAverage = average(coldTimes);
const warmAverage = average(warmTimes);
const report = [
  '# 性能基准报告',
  '',
  `- 单场模拟（无缓存）平均：${coldAverage.toFixed(3)} ms（${runs} 次）`,
  `- 单场模拟（共享缓存）平均：${warmAverage.toFixed(3)} ms，缓存条目 ${sharedCache.size}`,
  `- 基准阈值：${engineering.benchmark.maxSingleMs} ms`,
  `- 批量模拟：${batch.seasons} 赛季 / ${batch.elapsedMs} ms，平均 ${(batch.elapsedMs / batch.seasons).toFixed(1)} ms/赛季`,
  `- 批量阈值：${engineering.benchmark.maxBatchMsPerSeason} ms/赛季`,
  `- 批量期间堆内存变化：${memoryDeltaMb.toFixed(2)} MB`,
  `- 批次分级分布：${JSON.stringify(batch.gradeCounts)}`,
  `- 批次夺冠策略：${JSON.stringify(batch.strategyCounts)}`,
  '',
  warmAverage <= engineering.benchmark.maxSingleMs
    ? '结论：单场模拟满足缓存命中阈值。'
    : '结论：单场模拟未达阈值，建议减少解说生成或减少缓存键序列化开销。',
].join('\n');
fs.writeFileSync(path.resolve(process.cwd(), 'docs/benchmark-report.md'), `${report}\n`, 'utf8');
console.log(report);
