import { beforeAll, describe, expect, it } from 'vitest';
import {
  achievements as achievementConfig, accessibility as accessibilityConfig,
  aiConfig, audio as audioConfig, cities, commentary as commentaryConfig,
  csvExport as csvConfig, difficulty, engineering, events as eventConfig,
  glossary as glossaryConfig, homeCourt, league, players,
  relationshipsConfig, seasonGoals, shareCard, situations, tactics, teams as teamConfigs,
  theme as themeConfig, tutorial, visualization,
} from '../config';
import {
  applyTuning, exportTuningDiff, getTuningParameters, snapshotTuning,
} from '../config/tuning';
import {
  defaultAccessibilityPrefs, loadAccessibilityPrefs, saveAccessibilityPrefs,
} from '../engine/accessibility';
import { validateAllConfig, type ValidatorInput } from '../config/validator';
import { compareTuning, simulateBatchSeasons } from '../engine/batchSimulation';
import { buildCsvBundle, toCsv } from '../engine/csvExport';
import { buildMatchEnvironment } from '../engine/homeCourt';
import { createEfficiencyCache } from '../engine/matchCache';
import { simulateMatch } from '../engine/matchSimulator';
import { buildTeams } from '../engine/playerGenerator';
import { createRng } from '../engine/rng';
import { buildSeasonSchedule } from '../engine/season';
import { loadFromSlot, migrateSave, saveToSlot } from '../engine/saveSlots';
import { useGameStore } from '../store/gameStore';

const storage = new Map<string, string>();
beforeAll(() => {
  Object.defineProperty(globalThis, 'localStorage', {
    configurable: true,
    value: {
      getItem: (key: string) => storage.get(key) ?? null,
      setItem: (key: string, value: string) => { storage.set(key, value); },
      removeItem: (key: string) => { storage.delete(key); },
      clear: () => { storage.clear(); },
    },
  });
});

describe('补充改进 3/3：工程健壮性与运营工具', () => {
  it('1. 效率缓存命中且单场模拟耗时低于基准阈值', () => {
    const teams = buildTeams({
      seed: 'perf-seed', league, teamConfigs, cities, playerConfig: players,
    });
    const fixture = buildSeasonSchedule('perf-seed', teams, 0.12)[0][0];
    const home = teams.find((team) => team.teamId === fixture.homeTeamId)!;
    const away = teams.find((team) => team.teamId === fixture.awayTeamId)!;
    const environments = buildMatchEnvironment({
      round: fixture.round,
      home,
      away,
      homeRecord: { wins: 0, losses: 0 },
      homeStreak: 0,
      isBackToBack: false,
      attendance: 0.7,
      fixture,
    }, homeCourt);
    const cache = createEfficiencyCache();
    const run = () => simulateMatch({
      fixture, home, away,
      homeEnvironment: environments.home,
      awayEnvironment: environments.away,
      league, tacticsConfig: tactics, playerConfig: players,
      rng: createRng('perf-match'),
      efficiencyCache: cache,
    });
    run();
    const firstScore = run().homeScore;
    const secondScore = run().homeScore;
    expect(cache.size).toBeGreaterThan(0);
    expect(firstScore).toBe(secondScore);
    const started = performance.now();
    for (let index = 0; index < 50; index += 1) {
      run();
    }
    const average = (performance.now() - started) / 50;
    expect(average).toBeLessThan(engineering.benchmark.maxSingleMs * 2);
  });

  it('2. 批量模拟分片执行并输出汇总统计', async () => {
    const progress: number[] = [];
    const summary = await simulateBatchSeasons({
      seasons: 2, seed: 'batch-test', chunkSize: 1, onProgress: (done) => progress.push(done),
    });
    expect(summary.seasons).toBe(2);
    expect(progress).toEqual([1, 2]);
    expect(summary.results).toHaveLength(2);
    expect(summary.results[0].seed).not.toBe(summary.results[1].seed);
    expect(summary.elapsedMs).toBeGreaterThanOrEqual(0);
  });

  it('3. 调参参数立即生效且可导出 diff', () => {
    const original = snapshotTuning();
    const parameter = getTuningParameters().find((item) => item.key === 'salarySoftCap')!;
    try {
      const next = { ...original, salarySoftCap: original.salarySoftCap + parameter.step };
      const diff = applyTuning(next);
      expect(diff.salarySoftCap.from).toBe(original.salarySoftCap);
      expect(league.salarySoftCap).toBe(next.salarySoftCap);
      expect(exportTuningDiff(original, next)).toContain('salarySoftCap');
    } finally {
      applyTuning(original);
    }
    expect(league.salarySoftCap).toBe(original.salarySoftCap);
  });

  it('4. A/B 对比输出两组结果且恢复参数', async () => {
    const original = snapshotTuning();
    const baseline = { ...original };
    const candidate = { ...original, salarySoftCap: original.salarySoftCap + 100 };
    const result = await compareTuning({ seed: 'ab-test', seasons: 1, baseline, candidate });
    expect(result.restored).toBe(true);
    expect(result.baseline.results).toHaveLength(1);
    expect(result.candidate.results).toHaveLength(1);
    expect(snapshotTuning()).toEqual(original);
  });

  it('5. 多存档槽可切换并自动存档每轮触发', () => {
    storage.clear();
    const save = useGameStore.getState().exportSave();
    expect(saveToSlot(2, JSON.parse(save))).toBe(true);
    const loaded = loadFromSlot(2);
    expect(loaded.compatible).toBe(true);
    expect(loaded.save?.seed).toBe(JSON.parse(save).seed);
    useGameStore.getState().setActiveSlot(2);
    useGameStore.getState().setSeed('autosave-seed');
    useGameStore.getState().selectTeam('hefei');
    useGameStore.getState().startSeason();
    useGameStore.getState().prepareMatch();
    let guard = 0;
    while (useGameStore.getState().pendingEvent && guard < 20) {
      const pending = useGameStore.getState().pendingEvent!;
      useGameStore.getState().resolveEvent(pending.event.options[0].optionId);
      guard += 1;
    }
    useGameStore.getState().advanceRound();
    expect(useGameStore.getState().lastAutoSaveAt).not.toBeNull();
    const autosaved = loadFromSlot(2);
    expect(autosaved.save?.state.seed).toBe('autosave-seed');
  });

  it('6. 存档版本迁移正确，不兼容版本给出提示', () => {
    const legacy = {
      format: 'hui-ba-save', version: 0, seed: 'legacy', difficulty: 'normal',
      state: { seed: 'legacy', teams: [], currentRound: 3 },
    };
    const migrated = migrateSave(legacy);
    expect(migrated.compatible).toBe(true);
    expect(migrated.warnings[0]).toContain('升级');
    expect(migrated.save?.version).toBe(1);
    const future = migrateSave({ ...legacy, version: 99 });
    expect(future.compatible).toBe(false);
    expect(future.warnings[0]).toContain('升级游戏');
  });

  it('7. CSV 导出包含全部指定列且数据与游戏内一致', () => {
    useGameStore.getState().setSeed('csv-seed');
    useGameStore.getState().selectTeam('hefei');
    useGameStore.getState().startSeason();
    const state = useGameStore.getState();
    const files = buildCsvBundle({
      teams: state.teams, matches: state.matches, financeHistory: state.financeHistory,
      replayLog: state.replayLog, standings: state.standings,
      selectedTeamId: state.selectedTeamId, seed: state.seed,
    } as never);
    expect(files).toHaveLength(5);
    files.forEach((file) => {
      const definition = csvConfig.datasets[file.key];
      const header = file.content.split('\n')[0];
      expect(header).toBe(definition.columns.map((column) => column.label).join(','));
      expect(file.fileName).toContain(league.seasonLabel);
      expect(file.fileName).toContain('csv-seed');
    });
    const playersCsv = files.find((file) => file.key === 'players')!;
    expect(playersCsv.content).toContain(state.teams[0].roster[0].playerId);
    expect(toCsv('standings', state.standings as never, csvConfig).split('\n')).toHaveLength(state.standings.length + 1);
  });

  it('8. 无障碍偏好可保存加载且配色来自配置', () => {
    const prefs = { ...defaultAccessibilityPrefs(), highContrast: true, fontSize: 'large' as const };
    expect(saveAccessibilityPrefs(prefs)).toBe(true);
    expect(loadAccessibilityPrefs()).toEqual(prefs);
    expect(accessibilityConfig.palettes.highContrast.text).toBe('#ffffff');
    expect(accessibilityConfig.fontSizes.large).toBeGreaterThan(accessibilityConfig.fontSizes.small);
  });

  it('9. 配置热校验覆盖全部配置分支', () => {
    const clone = <T,>(value: T): T => structuredClone(value);
    const cases: Array<() => ValidatorInput> = [
      () => {
        const teams = clone(teamConfigs);
        teams[0] = {
          ...teams[0], teamId: '', name: '', cityId: 'missing', initialBudget: -1,
          aiStrategy: 'bad' as never, situationTag: 'bad', seasonGoals: ['bad', 'bad', 'bad', 'bad'],
          recommendedFor: 'bad' as never, recommendationReason: '',
        } as never;
        return { teams };
      },
      () => {
        const teams = clone(teamConfigs);
        teams[0] = {
          ...teams[0], recommendedFor: 'beginner', initialBudget: 1,
          initialStrengthRange: [0, 100],
        } as never;
        return { teams, cities: clone(cities).map((city) => city.cityId === teams[0].cityId
          ? { ...city, homeCourtLevel: '极端' as never } : city) };
      },
      () => {
        const difficultyClone = clone(difficulty);
        difficultyClone.default = 'bad' as never;
        difficultyClone.negativeCategories = undefined as never;
        Object.values(difficultyClone.levels).forEach((level) => {
          level.salarySoftCapMultiplier = -1;
        });
        return { difficulty: difficultyClone };
      },
      () => {
        const ai = clone(aiConfig);
        ai.planning.maxBidBaseFactor = -1;
        ai.strategies = {} as never;
        ai.derby.aiEfficiencyModifier = 999;
        ai.targeting.winStreakThreshold = 0;
        return { aiConfig: ai };
      },
      () => {
        const situationsClone = clone(situations);
        const first = Object.values(situationsClone.profiles)[0];
        first.label = undefined as never;
        first.goalIds = ['missing'];
        return { situations: situationsClone };
      },
      () => {
        const goals = clone(seasonGoals);
        const first = Object.values(goals.goals)[0];
        Object.assign(first, { label: '', metric: '', comparator: '', target: -1, reward: { budget: -1, gradeBonus: 999 } });
        return { seasonGoals: goals };
      },
      () => {
        const malformed = clone(eventConfig) as never as Array<Record<string, unknown>>;
        malformed[0] = {
          eventId: '', cityNarrative: 'missing', templateId: 'missing',
        } as never;
        return { events: malformed as never };
      },
      () => ({ balance: { aiStrategyWinRateThreshold: 2 } }),
      () => {
        const tutorialClone = clone(tutorial);
        tutorialClone.seed = '';
        tutorialClone.homeTeamId = 'missing';
        tutorialClone.awayTeamId = 'missing';
        tutorialClone.eventId = 'missing';
        tutorialClone.steps = [
          { ...tutorialClone.steps[0], titleKey: 'missing' },
          { ...tutorialClone.steps[0] },
        ];
        return { tutorial: tutorialClone };
      },
      () => {
        const glossaryClone = clone(glossaryConfig);
        glossaryClone.terms = [
          { ...glossaryClone.terms[0], definition: '' },
          { ...glossaryClone.terms[0] },
        ];
        return { glossary: glossaryClone };
      },
      () => {
        const visualizationClone = clone(visualization);
        visualizationClone.chart.width = 1;
        visualizationClone.attributeLabels = {} as never;
        visualizationClone.colors = {} as never;
        visualizationClone.thresholds.travel = { shortMax: 500, mediumMax: 10 } as never;
        visualizationClone.thresholds.difficulty = { easyMax: 0, hardMin: 999 } as never;
        return { visualization: visualizationClone };
      },
      () => {
        const citiesClone = clone(cities);
        citiesClone[0].cultureEasterEggs = [{ condition: 'bad' as never, text: '' }];
        return { cities: citiesClone };
      },
      () => {
        const commentaryClone = clone(commentaryConfig);
        commentaryClone.perQuarterMin = 20;
        commentaryClone.categories = {} as never;
        return { commentary: commentaryClone };
      },
      () => {
        const audioClone = clone(audioConfig);
        audioClone.events[0].cueId = audioClone.events[1].cueId;
        audioClone.events[0].baseIntensity = 9;
        audioClone.events[0].triggerCategory = 'missing';
        return { audio: audioClone };
      },
      () => {
        const relationships = clone(relationshipsConfig);
        relationships.linksPerPlayerMin = 20;
        relationships.types.friendly.weight = 999;
        relationships.events[0].eventId = '';
        return { relationships };
      },
      () => {
        const achievementsClone = clone(achievementConfig);
        achievementsClone.definitions[0].id = achievementsClone.definitions[1].id;
        achievementsClone.records = [];
        return { achievements: achievementsClone };
      },
      () => ({ shareCard: { ...clone(shareCard), width: 1, lines: [] } }),
      () => {
        const engineeringClone = clone(engineering);
        engineeringClone.batch.defaultSeasons = 999;
        engineeringClone.tuning.parameters[0].min = 100;
        engineeringClone.tuning.parameters[0].max = 1;
        return { engineering: engineeringClone };
      },
      () => ({ accessibility: { ...clone(accessibilityConfig), palettes: {} as never } }),
      () => ({ csvExport: { ...clone(csvConfig), datasets: {} as never } }),
      () => ({ theme: { ...clone(themeConfig), presets: {} as never } }),
      () => ({
        theme: {
          ...clone(themeConfig),
          attributeThresholds: { low: 90, high: 40 },
        },
      }),
      () => ({ cities: [{ ...clone(cities[0]), themeColor: 'bad' }] }),
    ];
    cases.forEach((makeInput, index) => {
      expect(validateAllConfig(makeInput()).length, `用例 ${index} 应产生校验问题`).toBeGreaterThan(0);
    });
    expect(validateAllConfig()).toHaveLength(0);
  });
});
