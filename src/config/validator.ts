import {
  aiConfig as defaultAI, balance as defaultBalance, cities as defaultCities,
  difficulty as defaultDifficulty, eventTemplates as defaultTemplates, events as defaultEvents,
  homeCourt as defaultHomeCourt, league as defaultLeague, seasonGoals as defaultGoals,
  situations as defaultSituations, teams as defaultTeams, validateConfig,
} from './index';
import type {
  AIConfig, City, DifficultyConfig, EventTemplatesConfig, GameEventDefinition,
  LeagueConfig, SeasonGoalConfig, SituationConfig, TemplatedEventDefinition, TeamConfig,
} from '../engine/types';

export interface ValidationIssue {
  file: string;
  field: string;
  message: string;
  expected: string;
}

export interface ValidatorInput {
  teams?: TeamConfig[];
  cities?: City[];
  events?: Array<GameEventDefinition | TemplatedEventDefinition>;
  eventTemplates?: EventTemplatesConfig;
  difficulty?: DifficultyConfig;
  aiConfig?: AIConfig;
  situations?: SituationConfig;
  seasonGoals?: SeasonGoalConfig;
  league?: LeagueConfig;
  balance?: { aiStrategyWinRateThreshold?: number };
}

const STRATEGIES = ['aggressive', 'steady', 'local', 'balanced'] as const;
const DIFFICULTIES = ['easy', 'normal', 'hard'] as const;

function isFiniteNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value);
}

function inRange(value: unknown, min: number, max: number): boolean {
  return isFiniteNumber(value) && value >= min && value <= max;
}

/**
 * 配置热校验：覆盖字段完整性、数值范围与跨文件引用一致性。
 * 不传入参数时校验当前加载的全部配置；传入克隆对象可校验编辑中的配置。
 */
export function validateAllConfig(input: ValidatorInput = {}): ValidationIssue[] {
  const issues: ValidationIssue[] = [];
  const teams = input.teams ?? defaultTeams;
  const cities = input.cities ?? defaultCities;
  const events = input.events ?? defaultEvents;
  const templates = input.eventTemplates ?? defaultTemplates;
  const difficulty = input.difficulty ?? defaultDifficulty;
  const ai = input.aiConfig ?? defaultAI;
  const situations = input.situations ?? defaultSituations;
  const goals = input.seasonGoals ?? defaultGoals;
  const league = input.league ?? defaultLeague;
  const balance = input.balance ?? defaultBalance;

  if (!(league.salarySoftCap > 0)) {
    issues.push({
      file: 'src/config/league.json', field: 'salarySoftCap',
      message: `薪资软上限 ${league.salarySoftCap} 无效`, expected: '正数',
    });
  }

  validateConfig().forEach((message) => {
    issues.push({ file: 'src/config/*.json', field: 'base', message, expected: '基础配置校验通过' });
  });

  const cityIds = new Set(cities.map((city) => city.cityId));
  const goalIds = new Set(Object.keys(goals.goals ?? {}));
  const templateById = new Map(templates.templates?.map((template) => [template.templateId, template]) ?? []);

  teams.forEach((team, index) => {
    const field = `teams[${index}](${team?.teamId ?? 'unknown'})`;
    if (!team.teamId || !team.name || !team.cityId) {
      issues.push({ file: 'src/config/teams.json', field, message: '缺少 teamId/name/cityId', expected: '三者均非空' });
    }
    if (!cityIds.has(team.cityId)) {
      issues.push({
        file: 'src/config/teams.json', field: `${field}.cityId`,
        message: `引用了不存在的城市 ${team.cityId}`, expected: '存在于 cities.json 的 cityId',
      });
    }
    if (!inRange(team.initialBudget, 1, Number.MAX_SAFE_INTEGER)) {
      issues.push({
        file: 'src/config/teams.json', field: `${field}.initialBudget`,
        message: `初始预算 ${team.initialBudget} 无效`, expected: '正数',
      });
    }
    if (!STRATEGIES.includes(team.aiStrategy as (typeof STRATEGIES)[number])) {
      issues.push({
        file: 'src/config/teams.json', field: `${field}.aiStrategy`,
        message: `未知 AI 策略 ${team.aiStrategy}`, expected: STRATEGIES.join('/'),
      });
    }
    if (!team.situationTag || !situations.profiles?.[team.situationTag]) {
      issues.push({
        file: 'src/config/teams.json', field: `${field}.situationTag`,
        message: `引用了不存在的处境 ${team.situationTag}`, expected: 'situations.json 中已定义的标签',
      });
    }
    if (!Array.isArray(team.seasonGoals) || team.seasonGoals.length < 2 || team.seasonGoals.length > 3) {
      issues.push({
        file: 'src/config/teams.json', field: `${field}.seasonGoals`,
        message: `赛季目标数量 ${team.seasonGoals?.length ?? 0} 无效`, expected: '2–3 个目标',
      });
    }
    (team.seasonGoals ?? []).forEach((goalId) => {
      if (!goalIds.has(goalId)) {
        issues.push({
          file: 'src/config/teams.json', field: `${field}.seasonGoals`,
          message: `引用了不存在的目标 ${goalId}`, expected: 'seasonGoals.json 中已定义的 goalId',
        });
      }
    });
  });

  DIFFICULTIES.forEach((level) => {
    const preset = difficulty.levels?.[level];
    const field = `difficulty.levels.${level}`;
    if (!preset) {
      issues.push({ file: 'src/config/difficulty.json', field, message: '缺少档位', expected: '完整档位定义' });
      return;
    }
    (['salarySoftCapMultiplier', 'foreignPremiumMultiplier', 'aiStrength',
      'negativeEventWeight', 'initialBudgetMultiplier'] as const).forEach((key) => {
      if (!inRange(preset[key], 0.1, 10)) {
        issues.push({
          file: 'src/config/difficulty.json', field: `${field}.${key}`,
          message: `数值 ${preset[key]} 越界`, expected: '0.1–10 之间的有限数值',
        });
      }
    });
  });
  if (!DIFFICULTIES.includes(difficulty.default)) {
    issues.push({
      file: 'src/config/difficulty.json', field: 'default',
      message: `未知默认难度 ${difficulty.default}`, expected: DIFFICULTIES.join('/'),
    });
  }
  if (!Array.isArray(difficulty.negativeCategories)) {
    issues.push({
      file: 'src/config/difficulty.json', field: 'negativeCategories',
      message: '负面事件分类缺失', expected: '字符串数组',
    });
  }

  (['aggressivePriorityThreshold', 'opportunisticPriorityThreshold', 'maxBidBaseFactor'] as const)
    .forEach((key) => {
      if (!inRange(ai.planning?.[key], 0, 1)) {
        issues.push({
          file: 'src/config/ai.json', field: `planning.${key}`,
          message: `数值 ${ai.planning?.[key]} 越界`, expected: '0–1',
        });
      }
    });
  STRATEGIES.forEach((strategy) => {
    const profile = ai.strategies?.[strategy];
    if (!profile) {
      issues.push({ file: 'src/config/ai.json', field: `strategies.${strategy}`, message: '缺少策略', expected: '完整策略定义' });
      return;
    }
    (['foreignPriority', 'salarySpaceReserve', 'maxBidOverBase', 'youngPreference',
      'localShareTarget', 'marketParticipation'] as const).forEach((key) => {
      if (!inRange(profile[key], 0, 1)) {
        issues.push({
          file: 'src/config/ai.json', field: `strategies.${strategy}.${key}`,
          message: `数值 ${profile[key]} 越界`, expected: '0–1',
        });
      }
    });
  });
  const homeCap = defaultHomeCourt.caps.efficiencyDivisor * defaultHomeCourt.caps.maxModifierRate;
  if (!inRange(ai.derby?.aiEfficiencyModifier, 0, homeCap)) {
    issues.push({
      file: 'src/config/ai.json', field: 'derby.aiEfficiencyModifier',
      message: `德比效率修正 ${ai.derby?.aiEfficiencyModifier} 超过主场修正上限`,
      expected: `0–${homeCap}`,
    });
  }
  if (!inRange(ai.targeting?.winStreakThreshold, 1, 20)) {
    issues.push({
      file: 'src/config/ai.json', field: 'targeting.winStreakThreshold',
      message: '连胜阈值无效', expected: '1–20 的整数',
    });
  }

  Object.entries(situations.profiles ?? {}).forEach(([tag, profile]) => {
    if (!profile || typeof profile.label !== 'string' || typeof profile.description !== 'string') {
      issues.push({ file: 'src/config/situations.json', field: `profiles.${tag}`, message: '缺少标签说明', expected: 'label 与 description' });
    }
    (profile?.goalIds ?? []).forEach((goalId) => {
      if (!goalIds.has(goalId)) {
        issues.push({
          file: 'src/config/situations.json', field: `profiles.${tag}.goalIds`,
          message: `引用了不存在的目标 ${goalId}`, expected: '已定义的 goalId',
        });
      }
    });
  });

  Object.values(goals.goals ?? {}).forEach((goal) => {
    if (!goal || !goal.goalId || !goal.label || !goal.metric || !goal.comparator) {
      issues.push({ file: 'src/config/seasonGoals.json', field: goal?.goalId ?? 'unknown', message: '目标字段不完整', expected: 'goalId/label/metric/comparator/target/reward' });
      return;
    }
    if (!inRange(goal.target, 0, Number.MAX_SAFE_INTEGER)) {
      issues.push({ file: 'src/config/seasonGoals.json', field: `${goal.goalId}.target`, message: '目标值无效', expected: '非负有限数值' });
    }
    if (!inRange(goal.reward?.budget, 0, Number.MAX_SAFE_INTEGER) || !inRange(goal.reward?.gradeBonus, 0, 100)) {
      issues.push({ file: 'src/config/seasonGoals.json', field: `${goal.goalId}.reward`, message: '奖励数值无效', expected: '非负预算与 0–100 评级加成' });
    }
  });

  events.forEach((rawEvent, index) => {
    const event = rawEvent as TemplatedEventDefinition;
    const field = `events[${index}](${event.eventId ?? 'unknown'})`;
    if (!event.eventId || !Array.isArray(event.options)) {
      issues.push({ file: 'src/config/events.json', field, message: '缺少 eventId 或 options', expected: '完整事件定义' });
    }
    if (event.cityNarrative && !cityIds.has(event.cityNarrative)) {
      issues.push({
        file: 'src/config/events.json', field: `${field}.cityNarrative`,
        message: `引用了不存在的城市 ${event.cityNarrative}`, expected: 'cities.json 中的 cityId',
      });
    }
    if (event.templateId) {
      const template = templateById.get(event.templateId);
      if (!template) {
        issues.push({
          file: 'src/config/events.json', field: `${field}.templateId`,
          message: `引用了不存在的模板 ${event.templateId}`, expected: 'eventTemplates.json 中的 templateId',
        });
        return;
      }
      template.options.forEach((option) => {
        const values = option.effects
          .map((dimension) => Number(event.params?.[`${option.effectPrefix}_${dimension}`]))
          .filter((value) => Number.isFinite(value) && value !== 0);
        if (values.length < 2) {
          issues.push({
            file: 'src/config/events.json', field: `${field}.params`,
            message: `模板选项 ${option.optionId} 缺少数值参数`, expected: '至少两个非零效果参数',
          });
        }
      });
    }
  });

  if (!inRange(balance.aiStrategyWinRateThreshold, 0, 1)) {
    issues.push({
      file: 'src/config/balance.json', field: 'aiStrategyWinRateThreshold',
      message: 'AI 策略胜率阈值无效', expected: '0–1',
    });
  }

  return issues;
}

export function formatValidationIssues(issues: ValidationIssue[]): string {
  if (issues.length === 0) {
    return '配置校验通过：全部 src/config/*.json 字段、数值范围与引用一致。';
  }
  return [
    `配置校验失败，共 ${issues.length} 项：`,
    ...issues.map((issue) => `- [${issue.file}] ${issue.field}：${issue.message}（期望：${issue.expected}）`),
  ].join('\n');
}

export function assertValidAllConfig(input: ValidatorInput = {}): void {
  const issues = validateAllConfig(input);
  if (issues.length > 0) {
    throw new Error(formatValidationIssues(issues));
  }
}
