import { describe, expect, it } from 'vitest';
import {
  achievements, audio as audioConfig, cities, commentary as commentaryConfig,
  league, players, relationshipsConfig, shareCard, teams as teamConfigs,
} from '../config';
import { validateAllConfig } from '../config/validator';
import { evaluateAchievements, updateRecords, defaultRecords } from '../engine/achievements';
import { filterAudioCues, generateAudioCues } from '../engine/commentary';
import { selectEasterEgg } from '../engine/easterEggs';
import { buildShareCardSvg } from '../engine/shareCard';
import {
  relationshipChemistryModifier, relationshipRiskAdjuster, selectLockerRoomEvent,
} from '../engine/relationships';
import { buildTeams } from '../engine/playerGenerator';
import type { RNG } from '../engine/rng';
import type { Team } from '../engine/types';
import { useGameStore } from '../store/gameStore';

function resolvePending(): void {
  let guard = 0;
  while (useGameStore.getState().pendingEvent && guard < 20) {
    const pending = useGameStore.getState().pendingEvent!;
    useGameStore.getState().resolveEvent(pending.event.options[0].optionId);
    guard += 1;
  }
}

function playRound(seed: string) {
  useGameStore.getState().setSeed(seed);
  useGameStore.getState().selectTeam('hefei');
  useGameStore.getState().startSeason();
  useGameStore.getState().prepareMatch();
  resolvePending();
  const match = useGameStore.getState().lastSettlement!.match;
  useGameStore.getState().advanceRound();
  return match;
}

function playSeason(seed: string) {
  useGameStore.getState().setSeed(seed);
  useGameStore.getState().selectTeam('hefei');
  useGameStore.getState().startSeason();
  let guard = 0;
  while (useGameStore.getState().stage !== 'finished' && guard < league.regularSeason.rounds + 20) {
    useGameStore.getState().prepareMatch();
    resolvePending();
    useGameStore.getState().advanceRound();
    guard += 1;
  }
}

const forcedRng = {
  next: () => 0,
  nextInt: (min: number) => min,
  nextRange: (min: number) => min,
  shuffle: <T,>(items: T[]) => items,
} as unknown as RNG;

describe('补充改进 2/3：氛围、叙事与重玩', () => {
  it('1. 文字直播每节 4–6 条基础解说，末节关键回合额外 1–2 条', () => {
    const match = playRound('commentary-seed');
    const entries = match.commentary ?? [];
    expect(entries.length).toBeGreaterThan(0);
    const baseCategories = new Set(['opening', 'scoringRun', 'turnover', 'foul']);
    match.quarters.forEach((quarter) => {
      const count = entries.filter((entry) =>
        entry.quarter === quarter.quarter && baseCategories.has(entry.category)).length;
      expect(count).toBeGreaterThanOrEqual(commentaryConfig.perQuarterMin);
      expect(count).toBeLessThanOrEqual(commentaryConfig.perQuarterMax);
    });
    const clutchCount = entries.filter((entry) =>
      entry.quarter === match.quarters.length && entry.category === 'clutch').length;
    expect(clutchCount).toBeGreaterThanOrEqual(commentaryConfig.clutchMin);
    expect(clutchCount).toBeLessThanOrEqual(commentaryConfig.clutchMax);
    expect(entries.some((entry) => entry.category === 'final')).toBe(true);
  });

  it('2. 解说变量占位全部替换，同种子下解说可复现', () => {
    const first = playRound('commentary-repeat');
    const second = playRound('commentary-repeat');
    const entries = first.commentary ?? [];
    expect(entries).toEqual(second.commentary ?? []);
    entries.forEach((entry) => {
      expect(entry.text).not.toContain('{');
      expect(entry.text.length).toBeGreaterThan(0);
    });
  });

  it('3. 音效触发点与解说事件流一致，开关关闭时不触发', () => {
    const match = playRound('audio-seed');
    const cues = match.audioCues ?? [];
    const cueIds = new Set(audioConfig.events.map((event) => event.cueId));
    expect(cues.length).toBeGreaterThan(0);
    expect(cues.every((cue) => cueIds.has(cue.cueId))).toBe(true);
    expect(cues.every((cue) => cue.intensity >= 0 && cue.intensity <= 1)).toBe(true);
    const ceremonial = generateAudioCues(match.commentary ?? [], audioConfig, 0.4, true);
    expect(ceremonial.some((cue) => cue.intensity > 0.8)).toBe(true);
    expect(filterAudioCues(cues, false)).toHaveLength(0);
    expect(filterAudioCues(cues, true)).toEqual(cues);
  });

  it('4. 关系网生成可复现，关系修正影响化学反应', () => {
    const first = buildTeams({
      seed: 'relation-seed', league, teamConfigs, cities, playerConfig: players,
    });
    const second = buildTeams({
      seed: 'relation-seed', league, teamConfigs, cities, playerConfig: players,
    });
    expect(first[0].relationships).toEqual(second[0].relationships);
    const allLinks = Object.values(first[0].relationships ?? {}).flat();
    expect(allLinks.length).toBeGreaterThan(0);
    expect(allLinks.every((link) => ['friendly', 'neutral', 'tense'].includes(link.type))).toBe(true);
    const friendlyLinks = [{
      fromPlayerId: 'a', toPlayerId: 'b', type: 'friendly' as const, label: '友好',
    }];
    const tenseLinks = [{
      fromPlayerId: 'a', toPlayerId: 'b', type: 'tense' as const, label: '紧张',
    }];
    expect(relationshipChemistryModifier({ a: friendlyLinks }, relationshipsConfig)).toBeGreaterThan(
      relationshipChemistryModifier({ a: tenseLinks }, relationshipsConfig),
    );
    const biased = { ...first[0], relationships: { [first[0].roster[0].playerId]: friendlyLinks } };
    expect(biased.relationships).toBeDefined();
  });

  it('5. 关系紧张时更衣室事件概率与候选事件发生偏移', () => {
    const tenseTeam: Team = {
      ...teamConfigs[0] as unknown as Team,
      relationships: { a: [{ fromPlayerId: 'a', toPlayerId: 'b', type: 'tense', label: '紧张' }] },
    };
    const friendlyTeam: Team = {
      ...tenseTeam,
      relationships: { a: [{ fromPlayerId: 'a', toPlayerId: 'b', type: 'friendly', label: '友好' }] },
    };
    expect(relationshipRiskAdjuster(tenseTeam.relationships, relationshipsConfig))
      .toBeGreaterThan(relationshipRiskAdjuster(friendlyTeam.relationships, relationshipsConfig));
    const values = {
      round: 3, isHome: true, isAway: false, devilActive: false, isRivalry: false,
      isBackToBack: false, isCritical: false, travelDistance: 10, climateFactor: 1,
      winRate: 0.5, streak: 0, streakAbs: 0, fanMood: 50, cityBond: 50, budget: 1000,
      injuredCount: 0, foreignShare: 0.3, localShare: 0.6, hasCultureTag: [],
      cityId: 'hefei', region: '皖中', opponentRegion: '皖南', won: true, pointDiff: 3,
      attendance: 0.7,
    };
    const tenseEvent = selectLockerRoomEvent({ team: tenseTeam, values, config: relationshipsConfig, rng: forcedRng });
    const friendlyEvent = selectLockerRoomEvent({ team: friendlyTeam, values, config: relationshipsConfig, rng: forcedRng });
    expect(tenseEvent).not.toBeNull();
    expect(friendlyEvent?.eventId).not.toBe(tenseEvent?.eventId);
    expect(relationshipsConfig.events.map((event) => event.eventId)).toContain(tenseEvent!.eventId);
  });

  it('6. 成就判定与纪录墙跨存档保留', () => {
    expect(validateAllConfig()).toHaveLength(0);
    playSeason('achievement-seed');
    const state = useGameStore.getState();
    expect(state.stage).toBe('finished');
    expect(state.achievements.length).toBeGreaterThan(0);
    expect(state.records.seasonsPlayed).toBeGreaterThanOrEqual(1);
    const json = state.exportSave();
    useGameStore.getState().resetSeason();
    useGameStore.getState().importSave(json);
    expect(useGameStore.getState().achievements).toEqual(state.achievements);
    expect(useGameStore.getState().records).toEqual(state.records);
    const manually = evaluateAchievements({
      config: achievements,
      team: state.teams[0],
      seed: 'manual',
      standings: state.standings,
      matches: state.matches,
      seasonStats: state.seasonStats,
      finalResult: state.finalResult,
      goalResults: [],
      playoffReached: true,
      champion: true,
      teams: state.teams,
    });
    expect(manually.map((item) => item.id)).toContain('first_playoffs');
    expect(manually.map((item) => item.id)).toContain('city_champion');
    const records = updateRecords(defaultRecords(), { wins: 12, maxScore: 101, maxWinStreak: 9, localShareFinal: 0.7 }, state.finalResult, state.teams[0].teamId);
    expect(records.bestWins).toBe(12);
    expect(records.highestSingleScore).toBe(101);
  });

  it('7. 分享卡片导出包含球队、评级与三项评分', () => {
    playSeason('share-seed');
    const state = useGameStore.getState();
    const score = state.finalResult!.scores[0];
    const svg = buildShareCardSvg({
      config: shareCard,
      team: state.teams[0],
      score,
      matches: state.matches,
      stats: state.seasonStats[state.teams[0].teamId],
      seed: state.seed,
      difficultyLabel: '普通',
      seasonLabel: league.seasonLabel,
    });
    expect(svg).toContain('<svg');
    expect(svg).toContain(state.teams[0].name);
    expect(svg).toContain(score.grade);
    expect(svg).toContain('战绩分');
    expect(svg).toContain('运营健康');
    expect(svg).toContain('城市联结');
  });

  it('8. 城市文化彩蛋按条件触发且不修改数值', () => {
    const withEggs = cities.filter((city) => (city.cultureEasterEggs ?? []).length > 0);
    expect(withEggs.length).toBeGreaterThanOrEqual(8);
    const city = cities.find((item) => item.cityId === 'hefei')!;
    expect(selectEasterEgg(city, {
      isHome: true, devilActive: false, rivalryWin: true, homeStreak: 0, goalComplete: false,
    })).toBe(city.cultureEasterEggs![0].text);
    expect(selectEasterEgg(city, {
      isHome: true, devilActive: false, rivalryWin: false, homeStreak: 2, goalComplete: false,
    })).toBeNull();
    const before = JSON.stringify(city);
    selectEasterEgg(city, {
      isHome: true, devilActive: true, rivalryWin: true, homeStreak: 3, goalComplete: true,
    });
    expect(JSON.stringify(city)).toBe(before);
  });
});
