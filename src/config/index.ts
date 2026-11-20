import leagueJson from './league.json';
import citiesJson from './cities.json';
import teamsJson from './teams.json';
import playersJson from './players.json';
import playerAttributesJson from './playerAttributes.json';
import roster2026Json from './roster_2026.json';
import tacticsJson from './tactics.json';
import economyJson from './economy.json';
import evaluationJson from './evaluation.json';
import homeCourtJson from './homeCourt.json';
import playerProgressJson from './playerProgress.json';
import eventsJson from './events.json';
import balanceJson from './balance.json';
import matchPaceJson from './matchPace.json';
import briefingTemplatesJson from './briefingTemplates.json';
import evaluationCommentsJson from './evaluationComments.json';
import facilitiesJson from './facilities.json';
import fanOperationsJson from './fanOperations.json';
import mediaRelationsJson from './mediaRelations.json';
import contractsJson from './contracts.json';
import narrativeChainsJson from './narrativeChains.json';
import difficultyJson from './difficulty.json';
import aiJson from './ai.json';
import situationsJson from './situations.json';
import seasonGoalsJson from './seasonGoals.json';
import eventTemplatesJson from './eventTemplates.json';
import tutorialJson from './tutorial.json';
import glossaryJson from './glossary.json';
import visualizationJson from './visualization.json';
import recommendationJson from './recommendation.json';
import commentaryJson from './commentary.json';
import audioJson from './audio.json';
import relationshipsJson from './relationships.json';
import achievementsJson from './achievements.json';
import shareCardJson from './shareCard.json';
import engineeringJson from './engineering.json';
import accessibilityJson from './accessibility.json';
import csvExportJson from './csvExport.json';
import themeJson from './theme.json';
import type {
  AchievementConfig,
  AccessibilityConfig,
  AudioConfig,
  AIConfig,
  CsvExportConfig,
  EngineeringConfig,
  AttributeKey,
  CommentaryConfig,
  BalanceConfig,
  BriefingTemplatesConfig,
  City,
  ContractsConfig,
  DifficultyConfig,
  EventTemplatesConfig,
  FacilitiesConfig,
  FanOperationsConfig,
  MediaRelationsConfig,
  NarrativeConfig,
  EconomyConfig,
  EvaluationCommentsConfig,
  EvaluationConfig,
  EventConfig,
  GlossaryConfig,
  HomeCourtConfig,
  LeagueConfig,
  MatchPaceConfig,
  PlayerAttributesConfig,
  PlayerConfig,
  PlayerProgressConfig,
  RecommendationConfig,
  RelationshipConfig,
  Roster2026Config,
  SeasonGoalConfig,
  ShareCardConfig,
  TutorialConfig,
  VisualizationConfig,
  SituationConfig,
  TacticsConfig,
  TeamConfig,
  ThemeConfig,
} from '../engine/types';

export const league = leagueJson as unknown as LeagueConfig;
export const cities = citiesJson as unknown as City[];
export const teams = teamsJson as unknown as TeamConfig[];
export const playerAttributes = playerAttributesJson as unknown as PlayerAttributesConfig;
export const players = { ...playersJson, ...playerAttributesJson } as unknown as PlayerConfig;
export const roster2026 = roster2026Json as unknown as Roster2026Config;
export const tactics = tacticsJson as unknown as TacticsConfig;
export const economy = economyJson as unknown as EconomyConfig;
export const evaluation = evaluationJson as unknown as EvaluationConfig;
export const homeCourt = homeCourtJson as unknown as HomeCourtConfig;
export const playerProgress = playerProgressJson as unknown as PlayerProgressConfig;
export const events = eventsJson as unknown as EventConfig;
export const balance = balanceJson as unknown as BalanceConfig;
export const matchPace = matchPaceJson as unknown as MatchPaceConfig;
export const briefingTemplates = briefingTemplatesJson as unknown as BriefingTemplatesConfig;
export const evaluationComments = evaluationCommentsJson as unknown as EvaluationCommentsConfig;
export const facilities = facilitiesJson as unknown as FacilitiesConfig;
export const fanOperations = fanOperationsJson as unknown as FanOperationsConfig;
export const mediaRelations = mediaRelationsJson as unknown as MediaRelationsConfig;
export const contracts = contractsJson as unknown as ContractsConfig;
export const narrativeChains = narrativeChainsJson as unknown as NarrativeConfig;
export const difficulty = difficultyJson as unknown as DifficultyConfig;
export const aiConfig = aiJson as unknown as AIConfig;
export const situations = situationsJson as unknown as SituationConfig;
export const seasonGoals = seasonGoalsJson as unknown as SeasonGoalConfig;
export const eventTemplates = eventTemplatesJson as unknown as EventTemplatesConfig;
export const tutorial = tutorialJson as unknown as TutorialConfig;
export const glossary = glossaryJson as unknown as GlossaryConfig;
export const visualization = visualizationJson as unknown as VisualizationConfig;
export const recommendation = recommendationJson as unknown as RecommendationConfig;
export const commentary = commentaryJson as unknown as CommentaryConfig;
export const audio = audioJson as unknown as AudioConfig;
export const relationshipsConfig = relationshipsJson as unknown as RelationshipConfig;
export const achievements = achievementsJson as unknown as AchievementConfig;
export const shareCard = shareCardJson as unknown as ShareCardConfig;
export const engineering = engineeringJson as unknown as EngineeringConfig;
export const accessibility = accessibilityJson as unknown as AccessibilityConfig;
export const csvExport = csvExportJson as unknown as CsvExportConfig;
export const theme = themeJson as unknown as ThemeConfig;

function isRange(value: unknown): value is [number, number] {
  return Array.isArray(value) && value.length === 2 && value.every((item) => typeof item === 'number');
}

export function validateConfig(): string[] {
  const errors: string[] = [];
  const cityIds = new Set(cities.map((city) => city.cityId));
  const teamIds = new Set(teams.map((team) => team.teamId));

  if (cities.length !== league.teamCount) {
    errors.push(`城市数量 ${cities.length} 与 league.teamCount ${league.teamCount} 不一致`);
  }
  if (teams.length !== league.teamCount) {
    errors.push(`球队数量 ${teams.length} 与 league.teamCount ${league.teamCount} 不一致`);
  }
  if (cityIds.size !== cities.length) {
    errors.push('存在重复的 cityId');
  }
  if (teamIds.size !== teams.length) {
    errors.push('存在重复的 teamId');
  }
  if (league.regularSeason.rounds !== league.teamCount - 1) {
    errors.push('单循环轮次应为球队数减一');
  }
  if (league.regularSeason.gamesPerTeam !== league.regularSeason.rounds) {
    errors.push('每队场数应与轮次数一致');
  }
  if (league.regularSeason.playoffCutoff !== league.playoffs.qualifyingTeams) {
    errors.push('季后赛名额与常规赛晋级线不一致');
  }

  teams.forEach((team) => {
    if (!cityIds.has(team.cityId)) {
      errors.push(`球队 ${team.teamId} 引用了不存在的城市 ${team.cityId}`);
    }
    if (team.foreignQuota !== league.roster.foreignQuotaDefault) {
      errors.push(`球队 ${team.teamId} 的外援名额与联赛默认值不一致`);
    }
    if (team.initialSalaryUsed > league.salarySoftCap) {
      errors.push(`球队 ${team.teamId} 初始薪资超过软上限`);
    }
    if (!isRange(team.initialStrengthRange) || team.initialStrengthRange[0] > team.initialStrengthRange[1]) {
      errors.push(`球队 ${team.teamId} 的初始强度区间无效`);
    }
  });

  if (!tactics.offenses.some((item) => item.id === tactics.defaultOffense)) {
    errors.push('默认进攻战术不在战术列表中');
  }
  if (!tactics.defenses.some((item) => item.id === tactics.defaultDefense)) {
    errors.push('默认防守战术不在战术列表中');
  }
  tactics.offenses.forEach((offense) => {
    tactics.defenses.forEach((defense) => {
      if (typeof tactics.offenseVsDefense[offense.id]?.[defense.id] !== 'number') {
        errors.push(`缺少战术克制系数 ${offense.id} vs ${defense.id}`);
      }
    });
  });

  const expectedAttributeKeys: AttributeKey[] = ['off', 'def', 'reb', 'plm', 'sta', 'exp', 'pot'];
  if (players.attributeKeys.length !== expectedAttributeKeys.length ||
      expectedAttributeKeys.some((key) => !players.attributeKeys.includes(key))) {
    errors.push('七维属性键必须恰好为 off/def/reb/plm/sta/exp/pot');
  }
  expectedAttributeKeys.forEach((key) => {
    const weight = players.salaryWeights[key];
    if (typeof weight !== 'number' || weight < 0) {
      errors.push(`薪资权重 ${key} 无效`);
    }
  });
  const schema = players.attributeSchema;
  const parentKeys = ['off', 'def', 'reb', 'plm', 'sta', 'exp', 'mental'] as const;
  if (!schema || !schema.sub || !schema.subLabels) {
    errors.push('缺少 attributeSchema 子属性定义');
  } else {
    parentKeys.forEach((parent) => {
      const keys = schema.sub[parent];
      if (!Array.isArray(keys) || keys.length === 0) {
        errors.push(`子属性父键 ${parent} 定义无效`);
        return;
      }
      keys.forEach((key) => {
        if (typeof schema.subLabels[key] !== 'string') {
          errors.push(`子属性 ${key} 缺少展示标签`);
        }
      });
    });
    if (schema.subOffsetMin > schema.subOffsetMax) {
      errors.push('子属性偏移区间无效');
    }
  }
  const chem = players.chemistry;
  if (chem.teamPlmWeight < 0 || chem.foreignPenalty < 0 || chem.ratingMin > chem.ratingMax ||
      chem.simulationWeight < 0 || chem.ratingMin >= chem.ratingMax) {
    errors.push('化学反应配置无效');
  }

  const salaryKeys: AttributeKey[] = ['off', 'def', 'reb', 'plm', 'exp', 'pot'];
  salaryKeys.forEach((key) => {
    if (!(players.salaryWeights[key] > 0)) {
      errors.push(`薪资主权重 ${key} 必须为正`);
    }
  });
  if (players.salaryBase < 0 || players.foreignPremium < 1) {
    errors.push('薪资基准或外援溢价系数无效');
  }
  if (players.cityMarket.min > players.cityMarket.max || players.cityMarket.baseline <= 0) {
    errors.push('城市市场规模修正区间无效');
  }
  if (players.contract.yearsMin > players.contract.yearsMax || players.contract.buyoutCoeff < 0) {
    errors.push('合同年限或买断系数无效');
  }

  const roleKeys = Object.keys(players.roleTemplates);
  const roleCount = roleKeys.reduce((sum, role) => sum + players.roleTemplates[role as keyof typeof players.roleTemplates].count, 0);
  if (roleCount !== players.rosterSize) {
    errors.push(`角色人数合计 ${roleCount} 与 rosterSize ${players.rosterSize} 不一致`);
  }
  const foreignCount = roleKeys
    .filter((role) => players.roleTemplates[role as keyof typeof players.roleTemplates].eligibility === 'foreign')
    .reduce((sum, role) => sum + players.roleTemplates[role as keyof typeof players.roleTemplates].count, 0);
  if (foreignCount > league.roster.foreignQuotaDefault) {
    errors.push(`角色模板外援人数 ${foreignCount} 超过外援上限`);
  }
  roleKeys.forEach((role) => {
    const template = players.roleTemplates[role as keyof typeof players.roleTemplates];
    players.attributeKeys.forEach((key) => {
      const range = template.attributes[key];
      if (!isRange(range) || range[0] < players.attributesMin || range[1] > players.attributesMax || range[0] > range[1]) {
        errors.push(`角色 ${role} 的属性 ${key} 区间无效`);
      }
    });
  });
  if (players.startersCount !== league.roster.startersCount) {
    errors.push('球员配置与联赛配置的首发人数不一致');
  }

  const sim = league.simulation;
  if (sim.scoring.quarterWeights.length !== sim.quarters) {
    errors.push('每节权重数量与节数不一致');
  }
  const weightSum = sim.scoring.quarterWeights.reduce((sum, weight) => sum + weight, 0);
  if (Math.abs(weightSum - 1) > 1e-6) {
    errors.push(`每节权重之和应为 1，当前为 ${weightSum}`);
  }
  if (matchPace.quarters.length !== sim.quarters ||
      matchPace.quarters.some((quarter) => quarter.efficiencyWeight <= 0 || quarter.volatilityScale <= 0)) {
    errors.push('比赛节奏配置的节数与效率/波动系数无效');
  }
  if (matchPace.clutch.maxSingleModifier > 0.03 || matchPace.clutch.maxTotalModifier > 0.05 ||
      matchPace.clutch.maxSingleModifier > matchPace.clutch.maxTotalModifier) {
    errors.push('关键回合修正上限应为单次 ≤3%、累计 ≤5%');
  }
  if (matchPace.fouls.threshold <= 0 || matchPace.fouls.freeThrowsPerFoul < 0) {
    errors.push('犯规配置无效');
  }
  const evaluationWeightSum = Object.values(evaluation.weights).reduce((sum, weight) => sum + weight, 0);
  if (Math.abs(evaluationWeightSum - 1) > 1e-6) {
    errors.push(`结算权重之和应为 1，当前为 ${evaluationWeightSum}`);
  }
  const recordWeightSum = evaluation.recordMetrics.rankWeight +
    evaluation.recordMetrics.winRateWeight + evaluation.recordMetrics.playoffResultWeight;
  if (Math.abs(recordWeightSum - 1) > 1e-6) {
    errors.push(`战绩分子项权重之和应为 1，当前为 ${recordWeightSum}`);
  }
  if (league.playoffs.pairings.length !== league.playoffs.qualifyingTeams / 2) {
    errors.push('季后赛首轮对阵数量与晋级名额不匹配');
  }
  if (economy.playoffDividend.byRound.length !== league.playoffs.roundNames.length) {
    errors.push('季后赛分红档位与轮次数量不一致');
  }
  if (balance.devilWinRateThreshold <= 0 || balance.devilWinRateThreshold > 1) {
    errors.push('魔鬼主场胜率阈值应在 0 到 1 之间');
  }

  Object.entries(players.roleTemplates).forEach(([role, template]) => {
    if (!isRange(template.age) || template.age[0] > template.age[1]) {
      errors.push(`角色 ${role} 的年龄区间无效`);
    }
    const expectForeign = role === 'foreignBig' || role === 'foreignGuard';
    if ((template.eligibility === 'foreign') !== expectForeign) {
      errors.push(`角色 ${role} 的资格标记与角色类型不一致`);
    }
    if (!isRange(template.fatigue) || !isRange(template.injury) || !isRange(template.morale)) {
      errors.push(`角色 ${role} 的状态区间无效`);
    }
    if (template.salaryCoeff <= 0) {
      errors.push(`角色 ${role} 的薪资系数无效`);
    }
  });

  const modifierRate = homeCourt.caps.maxModifierRate;
  if (modifierRate < 0.08 || modifierRate > 0.12) {
    errors.push(`主客场总修正上限应在 8%–12% 之间，当前为 ${modifierRate}`);
  }
  if (homeCourt.caps.devilExtraCap > homeCourt.devil.maxExtra) {
    errors.push('魔鬼主场额外修正上限超过配置值');
  }

  const eventIds = new Set(events.map((event) => event.eventId));
  if (eventIds.size !== events.length) {
    errors.push('存在重复的 eventId');
  }
  if (events.length < 20 || events.length > 60) {
    errors.push(`事件数量应在 20–60 之间，当前为 ${events.length}`);
  }
  events.forEach((event) => {
    if (event.options.length < 2) {
      errors.push(`事件 ${event.eventId} 至少需要两个选项`);
    }
    event.options.forEach((option) => {
      const dimensions = Object.values(option.effects).filter((value) => typeof value === 'number' && value !== 0);
      if (dimensions.length < 2) {
        errors.push(`事件 ${event.eventId} 的选项 ${option.optionId} 应至少影响两个维度`);
      }
    });
  });

  const difficultyLevels = ['easy', 'normal', 'hard'] as const;
  if (!difficultyLevels.includes(difficulty.default)) {
    errors.push(`difficulty.default 应为 easy/normal/hard，当前为 ${difficulty.default}`);
  }
  difficultyLevels.forEach((level) => {
    const preset = difficulty.levels[level];
    if (!preset) {
      errors.push(`difficulty.levels 缺少档位 ${level}`);
      return;
    }
    const multipliers: Array<keyof typeof preset> = [
      'salarySoftCapMultiplier', 'foreignPremiumMultiplier', 'aiStrength',
      'negativeEventWeight', 'initialBudgetMultiplier',
    ];
    multipliers.forEach((key) => {
      if (!(Number(preset[key]) > 0)) {
        errors.push(`difficulty.levels.${level}.${key} 必须为正数`);
      }
    });
  });

  const strategies = ['aggressive', 'steady', 'local', 'balanced'] as const;
  strategies.forEach((strategy) => {
    const profile = aiConfig.strategies[strategy];
    if (!profile) {
      errors.push(`ai.strategies 缺少策略 ${strategy}`);
      return;
    }
    ['foreignPriority', 'salarySpaceReserve', 'maxBidOverBase', 'youngPreference',
      'localShareTarget', 'marketParticipation', 'tacticCounterWeight'].forEach((key) => {
      const value = Number((profile as unknown as Record<string, number>)[key]);
      if (value < 0 || value > 1) {
        errors.push(`ai.strategies.${strategy}.${key} 应在 0–1 之间`);
      }
    });
  });
  const derbyCap = league.simulation.efficiencyDivisor * homeCourt.caps.maxModifierRate;
  if (aiConfig.derby.aiEfficiencyModifier > derbyCap) {
    errors.push(`ai.derby.aiEfficiencyModifier 不得超过主客场总修正上限 ${derbyCap}`);
  }
  if (aiConfig.targeting.winStreakThreshold < 1 || aiConfig.market.targetCount < 1) {
    errors.push('ai.targeting.winStreakThreshold 与 ai.market.targetCount 必须为正数');
  }

  teams.forEach((team) => {
    if (!team.aiStrategy || !strategies.includes(team.aiStrategy)) {
      errors.push(`球队 ${team.teamId} 的 aiStrategy 无效：${team.aiStrategy}`);
    }
    if (!team.situationTag || !situations.profiles[team.situationTag]) {
      errors.push(`球队 ${team.teamId} 的 situationTag 引用了不存在的处境 ${team.situationTag}`);
    }
    if (!Array.isArray(team.seasonGoals) || team.seasonGoals.length < 2 || team.seasonGoals.length > 3) {
      errors.push(`球队 ${team.teamId} 应有 2–3 个赛季目标`);
    }
    (team.seasonGoals ?? []).forEach((goalId) => {
      if (!seasonGoals.goals[goalId]) {
        errors.push(`球队 ${team.teamId} 引用了不存在的赛季目标 ${goalId}`);
      }
    });
  });
  Object.entries(situations.profiles).forEach(([tag, profile]) => {
    profile.goalIds.forEach((goalId) => {
      if (!seasonGoals.goals[goalId]) {
        errors.push(`处境 ${tag} 引用了不存在的赛季目标 ${goalId}`);
      }
    });
  });
  Object.values(seasonGoals.goals).forEach((goal) => {
    if (goal.reward.budget < 0 || goal.reward.gradeBonus < 0) {
      errors.push(`赛季目标 ${goal.goalId} 的奖励不能为负`);
    }
  });

  const templateIds = new Set(eventTemplates.templates.map((template) => template.templateId));
  if (templateIds.size !== eventTemplates.templates.length) {
    errors.push('eventTemplates 存在重复的 templateId');
  }
  eventTemplates.templates.forEach((template) => {
    if (template.options.length < 2) {
      errors.push(`事件模板 ${template.templateId} 至少需要两个选项`);
    }
  });
  events.forEach((rawEvent) => {
    const event = rawEvent as unknown as { templateId?: string; params?: Record<string, string | number> };
    if (!event.templateId) {
      return;
    }
    const template = eventTemplates.templates.find((item) => item.templateId === event.templateId);
    if (!template) {
      errors.push(`事件 ${rawEvent.eventId} 引用了不存在的模板 ${event.templateId}`);
      return;
    }
    const params = event.params ?? {};
    template.options.forEach((option) => {
      const dimensionValues = option.effects
        .map((dimension) => Number(params[`${option.effectPrefix}_${dimension}`]))
        .filter((value) => Number.isFinite(value) && value !== 0);
      if (dimensionValues.length < 2) {
        errors.push(`事件 ${rawEvent.eventId} 的模板选项 ${option.optionId} 至少需要两个有效参数`);
      }
    });
  });

  return errors;
}

export function assertValidConfig(): void {
  const errors = validateConfig();
  if (errors.length > 0) {
    throw new Error(`配置校验失败：\n- ${errors.join('\n- ')}`);
  }
}
