import fs from 'node:fs';
import path from 'node:path';
import {
  balance, cities, homeCourt as homeCourtConfig, league, players,
  teams as teamConfigs,
} from '../src/config';
import homeCourtJson from '../src/config/homeCourt.json';
import balanceJson from '../src/config/balance.json';
import { computeAttributeSummaries } from '../src/engine/attributeEvaluation';
import {
  average as avg, buildAttributeBalanceReport, correlation as corr,
  type AttributeSeasonSample,
} from '../src/engine/balanceAttributes';
import {
  AI_STRATEGIES, buildImprovedBalanceReport, emptyStrategyRecords,
  renderImprovedBalanceMarkdown, type ImprovedBalanceSample, type ImprovedScoreSample,
} from '../src/engine/balanceImproved';
import { buildTeams } from '../src/engine/playerGenerator';
import { useGameStore } from '../src/store/gameStore';
import type { AttributeKey, EvaluationScore, RoleType } from '../src/engine/types';

const ROLES: RoleType[] = ['localCore', 'localRotation', 'foreignBig', 'foreignGuard', 'youngProspect', 'veteran'];
const ATTRIBUTES: AttributeKey[] = ['off', 'def', 'reb', 'plm', 'sta', 'exp', 'pot'];
const GROWTH_KEYS: AttributeKey[] = ['off', 'def', 'reb', 'plm'];

interface SeasonSample extends AttributeSeasonSample {
  championId: string | null;
  devilGames: number;
  devilHomeWins: number;
  averageLuxuryTax: number;
  localShares: Record<string, number>;
  scores: EvaluationScore[];
  improvedScores: ImprovedScoreSample[];
  championStrategy: ImprovedBalanceSample['championStrategy'];
  strategyRecords: ImprovedBalanceSample['strategyRecords'];
}

function resolvePendingEvents(): void {
  let guard = 0;
  while (useGameStore.getState().pendingEvent && guard < 30) {
    const pending = useGameStore.getState().pendingEvent;
    useGameStore.getState().resolveEvent(pending!.event.options[0].optionId);
    guard += 1;
  }
}

function runSeason(index: number): SeasonSample {
  const store = useGameStore;
  const seed = `balance-${index}`;
  const teamId = teamConfigs[index % teamConfigs.length].teamId;
  store.getState().setSeed(seed);
  store.getState().selectTeam(teamId);
  store.getState().startSeason();

  for (let round = 0; round < league.regularSeason.rounds; round += 1) {
    store.getState().prepareMatch();
    resolvePendingEvents();
    store.getState().advanceRound();
  }

  let guard = 0;
  while (store.getState().stage !== 'finished' && guard < 30) {
    store.getState().prepareMatch();
    resolvePendingEvents();
    guard += 1;
  }

  const state = store.getState();
  const championId = state.playoffChampionId;
  const championShares = championId
    ? state.matches
      .map((match) => match.details[championId]?.foreignUsageImpact.foreignShare)
      .filter((value): value is number => typeof value === 'number')
    : [];
  const devilMatches = state.matches.filter((match) => match.environment.home.devilActive);
  const localShares = Object.fromEntries(state.teams.map((team) => {
    const stats = state.seasonStats[team.teamId];
    return [team.teamId, stats.trackedGames > 0 ? stats.localShareSum / stats.trackedGames : 0];
  }));
  const totalLuxuryTax = Object.values(state.seasonStats)
    .reduce((sum, stats) => sum + stats.totalLuxuryTax, 0);

  const summaries = computeAttributeSummaries(state.matches, state.teams);
  const initialTeams = buildTeams({ seed, league, teamConfigs, cities, playerConfig: players });
  const finalTeams = new Map(state.teams.map((team) => [team.teamId, team]));
  const roleAttributes = Object.fromEntries(ROLES.map((role) => {
    const members = initialTeams.flatMap((team) => team.roster.filter((player) => player.roleType === role));
    return [role, Object.fromEntries(ATTRIBUTES.map((attribute) => [
      attribute,
      members.length > 0
        ? members.reduce((sum, player) => sum + player.attributes[attribute], 0) / members.length
        : 0,
    ]))];
  }));

  const youngInitial = initialTeams.flatMap((team) => team.roster
    .filter((player) => player.roleType === 'youngProspect')
    .map((player) => ({ teamId: team.teamId, player })));
  const grownCount = youngInitial.filter(({ teamId, player }) => {
    const final = finalTeams.get(teamId)?.roster.find((item) => item.playerId === player.playerId);
    return !!final && GROWTH_KEYS.some(
      (key) => final.attributes[key] - player.attributes[key] >= balance.growthEventThreshold,
    );
  }).length;
  const summaryValues = Object.values(summaries);
  const scores = state.finalResult?.scores ?? [];
  const meanScore = (key: 'cityBond' | 'operationHealth') =>
    scores.length > 0 ? avg(scores.map((score) => score[key])) : 0;
  const strategyRecords = emptyStrategyRecords();
  const teamById = new Map(state.teams.map((team) => [team.teamId, team]));
  state.matches.forEach((match) => {
    [match.homeTeamId, match.awayTeamId].forEach((teamId) => {
      const team = teamById.get(teamId);
      const strategy = team?.aiStrategy ?? 'balanced';
      if (!AI_STRATEGIES.includes(strategy)) {
        return;
      }
      strategyRecords[strategy].games += 1;
      if (match.winnerTeamId === teamId) {
        strategyRecords[strategy].wins += 1;
      }
    });
  });
  const championStrategy = championId
    ? teamConfigs.find((team) => team.teamId === championId)?.aiStrategy ?? null
    : null;
  const improvedScores: ImprovedScoreSample[] = scores.map((score) => ({
    teamId: score.teamId,
    grade: score.grade,
    total: score.total,
    salaryOver: (teamById.get(score.teamId)?.salaryUsed ?? 0) > state.effectiveSalaryCap,
    localShare: localShares[score.teamId] ?? 0,
  }));

  return {
    seed,
    championId,
    championForeignShare: championShares.length > 0 ? avg(championShares) : null,
    salaryOverRatio: state.teams.filter((team) => team.salaryUsed > league.salarySoftCap).length / state.teams.length,
    devilGames: devilMatches.length,
    devilHomeWins: devilMatches.filter((match) => match.winnerTeamId === match.homeTeamId).length,
    averageLuxuryTax: totalLuxuryTax / state.teams.length,
    localShares,
    scores,
    improvedScores,
    championStrategy,
    strategyRecords,
    roleAttributes,
    foreignWinContribution: avg(summaryValues.map((summary) => summary.foreignOffRebImpact)),
    foreignSalaryShare: avg(summaryValues.map((summary) => summary.foreignSalaryShare)),
    youngPot: youngInitial.length > 0 ? avg(youngInitial.map(({ player }) => player.attributes.pot)) : 0,
    youngGrowthRate: youngInitial.length > 0 ? grownCount / youngInitial.length : 0,
    cityBond: meanScore('cityBond'),
    localShare: avg(summaryValues.map((summary) => summary.localMinutesShare)),
    operationHealth: meanScore('operationHealth'),
    summaries,
  };
}

function percentile(values: number[], fraction: number): number {
  if (values.length === 0) {
    return 0;
  }
  const sorted = [...values].sort((a, b) => a - b);
  const index = Math.min(sorted.length - 1, Math.max(0, Math.round((sorted.length - 1) * fraction)));
  return sorted[index];
}

function format(value: number, decimals = balance.scoreDecimals): string {
  return value.toFixed(decimals);
}

const samples = Array.from({ length: balance.seasons }, (_, index) => runSeason(index));
const championShares = samples
  .map((sample) => sample.championForeignShare)
  .filter((value): value is number => value !== null);
const devilGames = samples.reduce((sum, sample) => sum + sample.devilGames, 0);
const devilHomeWins = samples.reduce((sum, sample) => sum + sample.devilHomeWins, 0);
const devilWinRate = devilGames > 0 ? devilHomeWins / devilGames : 0;
const gradeCounts = new Map<string, number>();
const localValues: number[] = [];
const scoreValues: number[] = [];

samples.forEach((sample) => {
  sample.scores.forEach((score) => {
    gradeCounts.set(score.grade, (gradeCounts.get(score.grade) ?? 0) + 1);
    const localShare = sample.localShares[score.teamId] ?? 0;
    localValues.push(localShare);
    scoreValues.push(score.total);
  });
});

const summary = {
  seasons: samples.length,
  championForeignShare: {
    mean: avg(championShares),
    p25: percentile(championShares, 0.25),
    median: percentile(championShares, 0.5),
    p75: percentile(championShares, 0.75),
  },
  salaryOverRatio: avg(samples.map((sample) => sample.salaryOverRatio)),
  devilWinRate,
  devilGames,
  localToGradeCorrelation: corr(localValues, scoreValues),
  gradeDistribution: Object.fromEntries([...gradeCounts.entries()].sort((a, b) => a[0].localeCompare(b[0]))),
  averageLuxuryTax: avg(samples.map((sample) => sample.averageLuxuryTax)),
};

const attributeReport = buildAttributeBalanceReport(samples, balance, players);
const improvedInput: ImprovedBalanceSample[] = samples.map((sample) => ({
  seed: sample.seed,
  scores: sample.improvedScores,
  devilGames: sample.devilGames,
  devilHomeWins: sample.devilHomeWins,
  championStrategy: sample.championStrategy,
  strategyRecords: sample.strategyRecords,
}));
const improvedReport = buildImprovedBalanceReport(improvedInput, balance);
const scatterPoints = samples.flatMap((sample) => sample.improvedScores.map((score) => ({
  x: score.localShare,
  y: score.total,
})));
const improvedMarkdown = renderImprovedBalanceMarkdown(improvedReport, balance, scatterPoints);

const before = {
  devilBonus: homeCourtConfig.devil.bonus,
  devilExtraCap: homeCourtConfig.caps.devilExtraCap,
};
let adjusted = false;
let after = { ...before };

if (!balanceJson.adjustmentApplied && devilWinRate > balance.devilWinRateThreshold) {
  const nextBonus = Math.max(
    balance.devilMinimumBonus,
    Number((homeCourtJson.devil.bonus * balance.devilAdjustmentFactor).toFixed(balance.scoreDecimals)),
  );
  const nextExtraCap = Math.max(
    balance.devilMinimumExtraCap,
    Number((homeCourtJson.caps.devilExtraCap * balance.devilAdjustmentFactor).toFixed(balance.scoreDecimals)),
  );
  const updatedConfig = {
    ...homeCourtJson,
    devil: { ...homeCourtJson.devil, bonus: nextBonus },
    caps: { ...homeCourtJson.caps, devilExtraCap: nextExtraCap },
  };
  fs.writeFileSync(
    path.resolve(process.cwd(), 'src/config/homeCourt.json'),
    `${JSON.stringify(updatedConfig, null, 2)}\n`,
    'utf8',
  );
  fs.writeFileSync(
    path.resolve(process.cwd(), 'src/config/balance.json'),
    `${JSON.stringify({ ...balanceJson, adjustmentApplied: true }, null, 2)}\n`,
    'utf8',
  );
  after = { devilBonus: nextBonus, devilExtraCap: nextExtraCap };
  adjusted = true;
}

const report = [
  '# 100 赛季平衡报告',
  '',
  `- 模拟赛季数：${summary.seasons}`,
  `- 夺冠队外援使用率：均值 ${format(summary.championForeignShare.mean)}，P25 ${format(summary.championForeignShare.p25)}，中位数 ${format(summary.championForeignShare.median)}，P75 ${format(summary.championForeignShare.p75)}`,
  `- 薪资超限球队比例：${format(summary.salaryOverRatio * 100)}%`,
  `- 魔鬼主场样本：${summary.devilGames} 场，主队胜率 ${format(summary.devilWinRate * 100)}%`,
  `- 本土出场占比与综合评级相关性：${format(summary.localToGradeCorrelation)}`,
  `- 平均调节费（每队每赛季）：${format(summary.averageLuxuryTax)}`,
  `- 评级分布：${Object.entries(summary.gradeDistribution).map(([grade, count]) => `${grade} ${count}`).join(' / ')}`,
  '',
  '## 魔鬼主场调整',
  '',
  `- 阈值：${format(balance.devilWinRateThreshold * 100)}%`,
  `- 调整前：bonus=${before.devilBonus}，devilExtraCap=${before.devilExtraCap}`,
  `- 调整后：bonus=${after.devilBonus}，devilExtraCap=${after.devilExtraCap}`,
  adjusted
    ? '- 结果：超过阈值，已按比例下调并写回 `homeCourt.json`。'
    : balanceJson.adjustmentApplied
      ? '- 结果：历史平衡已执行过一次下调，本次未重复调整。'
      : '- 结果：未超过阈值，无需调整。',
  '',
  '属性维度统计见 `docs/balance-report-attributes.md`。',
  '',
].join('\n');

const attributeReportMarkdown = [
  '# 100 赛季属性平衡报告',
  '',
  `模拟赛季数：${samples.length}；外援主导判定阈值：${format(balance.foreignDominantShare * 100)}% 球权。`,
  '',
  '## 各角色平均七维属性',
  '',
  `| 角色 | ${ATTRIBUTES.join(' | ')} |`,
  `|${'---:|'.repeat(ATTRIBUTES.length + 1)}`,
  ...ROLES.map((role) => `| ${role} | ${ATTRIBUTES.map((attribute) =>
    format(attributeReport.roleAttributeAverages[role][attribute])).join(' | ')} |`),
  '',
  '## 外援硬解贡献与薪资占比',
  '',
  `- 外援场均得分+篮板：${format(attributeReport.foreignContribution.winImpact)}`,
  `- 外援薪资占比：${format(attributeReport.foreignContribution.salaryShare * 100)}%`,
  `- 单位薪资贡献：${format(attributeReport.foreignContribution.impactPerSalaryShare)}`,
  '',
  '## 成长事件',
  '',
  `- 本土年轻球员成长事件触发率均值：${format(avg(samples.map((sample) => sample.youngGrowthRate)) * 100)}%`,
  '',
  '## 属性相关性',
  '',
  `- 本土 pot 与赛季内成长事件触发率：${format(attributeReport.correlations.potToGrowth)}`,
  `- 城市联结分与本土出场占比：${format(attributeReport.correlations.localShareToCityBond)}`,
  `- 运营健康分与薪资超限比例：${format(attributeReport.correlations.salaryOverToOperationHealth)}`,
  '',
  '## 外援溢价判定',
  '',
  `- 外援主导球队夺冠率：${format(attributeReport.foreignTitleRate * 100)}%`,
  `- 失衡阈值：${format(balance.foreignTitleThreshold * 100)}%`,
  `- 判定：${attributeReport.foreignPremiumImbalance ? '属性溢价失衡' : '在合理范围'}`,
  '',
  '## 调参建议',
  '',
  ...attributeReport.recommendations.map((line) => `- ${line}`),
  '',
  '统计来自可注入种子的确定性模拟；事件选项默认取第一项。',
  '',
].join('\n');

fs.mkdirSync(path.resolve(process.cwd(), 'docs'), { recursive: true });
fs.writeFileSync(path.resolve(process.cwd(), 'docs/balance-report.md'), report, 'utf8');
fs.writeFileSync(path.resolve(process.cwd(), 'docs/balance-report-attributes.md'), attributeReportMarkdown, 'utf8');
fs.writeFileSync(path.resolve(process.cwd(), 'docs/balance-report-improved.md'), improvedMarkdown, 'utf8');
fs.writeFileSync(
  path.resolve(process.cwd(), 'docs/balance-report-attributes.json'),
  `${JSON.stringify({ summary, attributeReport, improvedReport }, null, 2)}\n`,
  'utf8',
);

console.log(report);
console.log(attributeReportMarkdown);
console.log(improvedMarkdown);
