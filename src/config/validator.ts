import {
  achievements as defaultAchievements, accessibility as defaultAccessibility,
  aiConfig as defaultAI, audio as defaultAudio,
  balance as defaultBalance, cities as defaultCities, commentary as defaultCommentary,
  csvExport as defaultCsvExport, engineering as defaultEngineering,
  difficulty as defaultDifficulty, eventTemplates as defaultTemplates, events as defaultEvents,
  glossary as defaultGlossary, homeCourt as defaultHomeCourt, league as defaultLeague,
  recommendation as defaultRecommendation, relationshipsConfig as defaultRelationships,
  seasonGoals as defaultGoals, shareCard as defaultShareCard,
  situations as defaultSituations, teams as defaultTeams, theme as defaultTheme,
  tutorial as defaultTutorial, validateConfig, visualization as defaultVisualization,
} from './index';
import type {
  AchievementConfig, AccessibilityConfig, AIConfig, AudioConfig, City, CommentaryConfig,
  CsvExportConfig, DifficultyConfig, EngineeringConfig,
  EventTemplatesConfig, GameEventDefinition, GlossaryConfig, LeagueConfig,
  RecommendationConfig, RelationshipConfig, SeasonGoalConfig,   ShareCardConfig,
  SituationConfig, TemplatedEventDefinition, TeamConfig, ThemeConfig, TutorialConfig,
  VisualizationConfig,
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
  tutorial?: TutorialConfig;
  glossary?: GlossaryConfig;
  visualization?: VisualizationConfig;
  recommendation?: RecommendationConfig;
  commentary?: CommentaryConfig;
  audio?: AudioConfig;
  relationships?: RelationshipConfig;
  achievements?: AchievementConfig;
  shareCard?: ShareCardConfig;
  engineering?: EngineeringConfig;
  accessibility?: AccessibilityConfig;
  csvExport?: CsvExportConfig;
  theme?: ThemeConfig;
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
  const tutorial = input.tutorial ?? defaultTutorial;
  const glossary = input.glossary ?? defaultGlossary;
  const visualization = input.visualization ?? defaultVisualization;
  const recommendation = input.recommendation ?? defaultRecommendation;
  const commentary = input.commentary ?? defaultCommentary;
  const audio = input.audio ?? defaultAudio;
  const relationships = input.relationships ?? defaultRelationships;
  const achievements = input.achievements ?? defaultAchievements;
  const shareCard = input.shareCard ?? defaultShareCard;
  const engineering = input.engineering ?? defaultEngineering;
  const accessibility = input.accessibility ?? defaultAccessibility;
  const csvExport = input.csvExport ?? defaultCsvExport;
  const themeConfig = input.theme ?? defaultTheme;

  if (!(league.salarySoftCap > 0)) {
    issues.push({
      file: 'src/config/league.json', field: 'salarySoftCap',
      message: `薪资软上限 ${league.salarySoftCap} 无效`, expected: '正数',
    });
  }

  validateConfig().forEach((message) => {
    issues.push({ file: 'src/config/*.json', field: 'base', message, expected: '基础配置校验通过' });
  });

  cities.forEach((city) => {
    if (!/^#[0-9a-fA-F]{6}$/.test(city.themeColor ?? '')) {
      issues.push({
        file: 'src/config/cities.json', field: `${city.cityId}.themeColor`,
        message: `城市主色 ${city.themeColor} 无效`, expected: '#RRGGBB（设计推定）',
      });
    }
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

  const teamIds = new Set(teams.map((team) => team.teamId));
  const cityById = new Map(cities.map((city) => [city.cityId, city]));
  const eventIds = new Set(events.map((event) => event.eventId));
  const levels = Object.keys(recommendation.levels ?? {});
  teams.forEach((team, index) => {
    const field = `teams[${index}](${team?.teamId ?? 'unknown'})`;
    if (!levels.includes(team.recommendedFor ?? '')) {
      issues.push({
        file: 'src/config/teams.json', field: `${field}.recommendedFor`,
        message: `未知推荐标签 ${team.recommendedFor}`, expected: levels.join('/'),
      });
    }
    if (typeof team.recommendationReason !== 'string' || team.recommendationReason.length === 0) {
      issues.push({
        file: 'src/config/teams.json', field: `${field}.recommendationReason`,
        message: '缺少推荐理由', expected: '非空说明文字',
      });
    }
    if (team.recommendedFor === 'beginner') {
      const city = cityById.get(team.cityId);
      const criteria = recommendation.beginnerCriteria;
      if (team.initialBudget < criteria.minBudget) {
        issues.push({
          file: 'src/config/teams.json', field: `${field}.recommendedFor`,
          message: `新手推荐球队预算 ${team.initialBudget} 低于门槛 ${criteria.minBudget}`,
          expected: `≥ ${criteria.minBudget}`,
        });
      }
      const [low, high] = team.initialStrengthRange;
      if (low < criteria.minStrength || high > criteria.maxStrength) {
        issues.push({
          file: 'src/config/teams.json', field: `${field}.recommendedFor`,
          message: `新手推荐球队强度区间 ${low}–${high} 超出均衡区间`,
          expected: `${criteria.minStrength}–${criteria.maxStrength}`,
        });
      }
      if (city && criteria.forbiddenHomeCourtLevels.includes(city.homeCourtLevel)) {
        issues.push({
          file: 'src/config/teams.json', field: `${field}.recommendedFor`,
          message: `新手推荐球队主场 ${city.homeCourtLevel} 属于极端惩罚`,
          expected: '非极端主场类型',
        });
      }
    }
  });

  if (!tutorial.seed || !teamIds.has(tutorial.homeTeamId) || !teamIds.has(tutorial.awayTeamId)) {
    issues.push({
      file: 'src/config/tutorial.json', field: 'seed/homeTeamId/awayTeamId',
      message: '教学种子或双方球队无效', expected: '固定种子与已定义球队',
    });
  }
  if (!eventIds.has(tutorial.eventId)) {
    issues.push({
      file: 'src/config/tutorial.json', field: 'eventId',
      message: `教学引用了不存在的事件 ${tutorial.eventId}`, expected: 'events.json 中的 eventId',
    });
  }
  const stepIds = new Set<string>();
  (tutorial.steps ?? []).forEach((step, index) => {
    const field = `steps[${index}](${step?.stepId ?? 'unknown'})`;
    if (!step?.stepId || stepIds.has(step.stepId) || !step.titleKey || !step.actionLabel || !Array.isArray(step.tips)) {
      issues.push({
        file: 'src/config/tutorial.json', field,
        message: '教学步骤字段不完整或重复', expected: '唯一 stepId、titleKey、actionLabel、tips',
      });
    }
    stepIds.add(step.stepId);
    if (!tutorial.labels?.[step.titleKey]) {
      issues.push({
        file: 'src/config/tutorial.json', field: `${field}.titleKey`,
        message: `缺少步骤标题文案 ${step.titleKey}`, expected: 'labels 中已定义的键',
      });
    }
  });
  if (stepIds.size < 5) {
    issues.push({
      file: 'src/config/tutorial.json', field: 'steps',
      message: `教学步骤数量 ${stepIds.size} 不足`, expected: '至少 5 个步骤',
    });
  }

  const termIds = new Set<string>();
  const terms = new Set<string>();
  (glossary.terms ?? []).forEach((term, index) => {
    const field = `terms[${index}](${term?.termId ?? 'unknown'})`;
    if (!term?.termId || termIds.has(term.termId) || !term.term || terms.has(term.term)) {
      issues.push({
        file: 'src/config/glossary.json', field,
        message: '术语标识或名称缺失/重复', expected: '唯一 termId 与 term',
      });
    }
    termIds.add(term.termId);
    terms.add(term.term);
    if (!term.definition || !Array.isArray(term.systems) || !Array.isArray(term.configFields)) {
      issues.push({
        file: 'src/config/glossary.json', field,
        message: '术语解释字段不完整', expected: 'definition / systems / configFields',
      });
    }
  });
  if ((glossary.terms ?? []).length < 10) {
    issues.push({
      file: 'src/config/glossary.json', field: 'terms',
      message: '术语数量不足', expected: '至少 10 条',
    });
  }

  if (!inRange(visualization.chart?.width, 100, 2000) || !inRange(visualization.chart?.height, 100, 2000) ||
      !inRange(visualization.chart?.padding, 0, 200) || !inRange(visualization.chart?.attributeMax, 1, 1000)) {
    issues.push({
      file: 'src/config/visualization.json', field: 'chart',
      message: '图表尺寸参数无效', expected: '正数且在合理范围',
    });
  }
  (['off', 'def', 'reb', 'plm', 'sta', 'exp', 'pot'] as const).forEach((key) => {
    if (typeof visualization.attributeLabels?.[key] !== 'string' || !visualization.attributeLabels[key]) {
      issues.push({
        file: 'src/config/visualization.json', field: `attributeLabels.${key}`,
        message: '缺少属性名称', expected: '非空属性标签',
      });
    }
  });
  const requiredColors = [
    'radarFill', 'radarStroke', 'radarGrid', 'axisText', 'ranking', 'gateRevenue',
    'sponsorIncome', 'travelCost', 'luxuryTax', 'home', 'away', 'travelShort',
    'travelMedium', 'travelLong', 'rivalry', 'backToBack',
  ];
  requiredColors.forEach((key) => {
    if (typeof visualization.colors?.[key] !== 'string' || !visualization.colors[key]) {
      issues.push({
        file: 'src/config/visualization.json', field: `colors.${key}`,
        message: '缺少图表配色', expected: '非空颜色字符串',
      });
    }
  });
  const travel = visualization.thresholds?.travel;
  if (!inRange(travel?.shortMax, 1, 1000) || !inRange(travel?.mediumMax, 1, 1000) ||
      (travel?.shortMax ?? 0) >= (travel?.mediumMax ?? 0)) {
    issues.push({
      file: 'src/config/visualization.json', field: 'thresholds.travel',
      message: '远途客场分档阈值无效', expected: 'shortMax < mediumMax',
    });
  }
  if (!inRange(visualization.thresholds?.difficulty?.easyMax, 1, 100) ||
      !inRange(visualization.thresholds?.difficulty?.hardMin, 1, 100)) {
    issues.push({
      file: 'src/config/visualization.json', field: 'thresholds.difficulty',
      message: '对手强度分档阈值无效', expected: '1–100',
    });
  }

  const EASTER_EGG_CONDITIONS = ['homeStreak', 'devilActive', 'rivalryWin', 'goalComplete'];
  cities.forEach((city) => {
    (city.cultureEasterEggs ?? []).forEach((egg, index) => {
      if (!EASTER_EGG_CONDITIONS.includes(egg.condition) || !egg.text) {
        issues.push({
          file: 'src/config/cities.json', field: `${city.cityId}.cultureEasterEggs[${index}]`,
          message: `彩蛋条件或文案无效：${egg.condition}`, expected: `${EASTER_EGG_CONDITIONS.join('/')} 且文案非空`,
        });
      }
    });
  });

  if (!inRange(commentary.perQuarterMin, 1, 10) || !inRange(commentary.perQuarterMax, 1, 10) ||
      (commentary.perQuarterMin ?? 0) > (commentary.perQuarterMax ?? 0)) {
    issues.push({
      file: 'src/config/commentary.json', field: 'perQuarterMin/perQuarterMax',
      message: '每节解说条数范围无效', expected: '1–10 且 min ≤ max',
    });
  }
  const commentaryCategories = Object.keys(commentary.categories ?? {});
  if (commentaryCategories.length === 0 ||
      commentaryCategories.some((key) => !Array.isArray(commentary.categories[key]) || commentary.categories[key].length === 0)) {
    issues.push({
      file: 'src/config/commentary.json', field: 'categories',
      message: '解说词库分类为空', expected: '至少一个分类且每个分类含文案',
    });
  }
  const cueIds = new Set<string>();
  audio.events?.forEach((cue, index) => {
    if (!cue.cueId || cueIds.has(cue.cueId)) {
      issues.push({
        file: 'src/config/audio.json', field: `events[${index}].cueId`,
        message: `音效 cueId 缺失或重复：${cue.cueId}`, expected: '唯一非空标识',
      });
    }
    cueIds.add(cue.cueId);
    if (!inRange(cue.baseIntensity, 0, 1)) {
      issues.push({
        file: 'src/config/audio.json', field: `events[${index}].baseIntensity`,
        message: `音效强度 ${cue.baseIntensity} 越界`, expected: '0–1',
      });
    }
    if (!commentaryCategories.includes(cue.triggerCategory)) {
      issues.push({
        file: 'src/config/audio.json', field: `events[${index}].triggerCategory`,
        message: `未知解说分类 ${cue.triggerCategory}`, expected: 'commentary.json 中的分类',
      });
    }
  });

  if (!inRange(relationships.linksPerPlayerMin, 1, 10) ||
      !inRange(relationships.linksPerPlayerMax, 1, 10) ||
      (relationships.linksPerPlayerMin ?? 0) > (relationships.linksPerPlayerMax ?? 0)) {
    issues.push({
      file: 'src/config/relationships.json', field: 'linksPerPlayerMin/linksPerPlayerMax',
      message: '关系数量范围无效', expected: '1–10 且 min ≤ max',
    });
  }
  (['friendly', 'neutral', 'tense'] as const).forEach((type) => {
    if (!inRange(relationships.types?.[type]?.weight, 0, 100)) {
      issues.push({
        file: 'src/config/relationships.json', field: `types.${type}.weight`,
        message: `关系权重 ${relationships.types?.[type]?.weight} 越界`, expected: '0–100',
      });
    }
  });
  relationships.events?.forEach((event, index) => {
    if (!event.eventId || event.options.length === 0) {
      issues.push({
        file: 'src/config/relationships.json', field: `events[${index}]`,
        message: '更衣室事件缺少 eventId 或选项', expected: 'eventId 非空且至少一个选项',
      });
    }
  });

  const achievementIds = new Set<string>();
  achievements.definitions?.forEach((definition, index) => {
    if (!definition.id || achievementIds.has(definition.id) || definition.conditions.length === 0) {
      issues.push({
        file: 'src/config/achievements.json', field: `definitions[${index}]`,
        message: `成就定义无效：${definition.id}`, expected: '唯一 id 且至少一个条件',
      });
    }
    achievementIds.add(definition.id);
  });
  if (!Array.isArray(achievements.records) || achievements.records.length === 0) {
    issues.push({
      file: 'src/config/achievements.json', field: 'records',
      message: '纪录墙字段为空', expected: '至少一条纪录定义',
    });
  }
  if (!inRange(shareCard.width, 100, 5000) || !inRange(shareCard.height, 100, 5000) ||
      !Array.isArray(shareCard.lines) || shareCard.lines.length === 0) {
    issues.push({
      file: 'src/config/shareCard.json', field: 'width/height/lines',
      message: '分享卡片尺寸或文案无效', expected: '尺寸 100–5000 且至少一行文案',
    });
  }

  if (!inRange(engineering.batch.defaultSeasons, 1, engineering.batch.maxSeasons) ||
      !inRange(engineering.batch.chunkSize, 1, engineering.batch.maxSeasons) ||
      !Array.isArray(engineering.tuning.parameters) || engineering.tuning.parameters.length === 0) {
    issues.push({
      file: 'src/config/engineering.json', field: 'batch/tuning.parameters',
      message: '批量模拟或调参参数无效', expected: '默认赛季数≤上限且至少一项调参参数',
    });
  }
  engineering.tuning.parameters?.forEach((parameter, index) => {
    if (!inRange(parameter.min, 0, 1e6) || !inRange(parameter.max, parameter.min, 1e6) ||
        !inRange(parameter.step, 0, parameter.max - parameter.min)) {
      issues.push({
        file: 'src/config/engineering.json', field: `tuning.parameters[${index}]`,
        message: `参数 ${parameter.key} 范围无效`, expected: 'min ≤ max 且 step 在范围内',
      });
    }
  });
  if (!accessibility.fontSizes || !accessibility.palettes?.default ||
      !accessibility.palettes?.highContrast || !accessibility.ariaLabels) {
    issues.push({
      file: 'src/config/accessibility.json', field: 'fontSizes/palettes/ariaLabels',
      message: '无障碍配置缺失', expected: '字号、配色与 aria 标签完整',
    });
  }
  if (!csvExport.datasets || Object.keys(csvExport.datasets).length === 0) {
    issues.push({
      file: 'src/config/csvExport.json', field: 'datasets',
      message: 'CSV 数据集定义为空', expected: '至少一组列定义',
    });
  }
  Object.values(csvExport.datasets ?? {}).forEach((dataset) => {
    if (!Array.isArray(dataset.columns) || dataset.columns.length === 0) {
      issues.push({
        file: 'src/config/csvExport.json', field: `datasets.${dataset.fileName}`,
        message: 'CSV 数据集没有列定义', expected: '至少一列',
      });
    }
  });

  if (!themeConfig.presets?.[themeConfig.preset] ||
      !themeConfig.colors?.background || !themeConfig.colors?.text ||
      !themeConfig.fonts?.body || !themeConfig.fonts?.number ||
      !themeConfig.spacing?.md || !themeConfig.radius?.md ||
      !themeConfig.navigation?.length || !themeConfig.copy?.setupTitle ||
      typeof themeConfig.attributeThresholds?.low !== 'number' ||
      typeof themeConfig.attributeThresholds?.high !== 'number') {
    issues.push({
      file: 'src/config/theme.json', field: 'preset/colors/fonts/spacing/navigation/copy',
      message: '主题配置缺失', expected: '完整的设计 token 与文案',
    });
  }
  if (themeConfig.attributeThresholds &&
      themeConfig.attributeThresholds.low >= themeConfig.attributeThresholds.high) {
    issues.push({
      file: 'src/config/theme.json', field: 'attributeThresholds',
      message: '属性三色条阈值无效', expected: 'low < high',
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
