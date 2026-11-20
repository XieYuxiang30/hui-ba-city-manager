import { engineering } from '../config';
import { applyTuning, snapshotTuning } from '../config/tuning';
import { useGameStore } from '../store/gameStore';

export interface BatchSeasonResult {
  index: number;
  seed: string;
  championTeamId: string | null;
  championStrategy: string | null;
  scores: Array<{ teamId: string; grade: string; total: number }>;
  completedRounds: number;
}

export interface BatchSummary {
  seasons: number;
  results: BatchSeasonResult[];
  averageTotal: number;
  gradeCounts: Record<string, number>;
  strategyCounts: Record<string, number>;
  elapsedMs: number;
}

function resolvePendingEvents(): void {
  let guard = 0;
  while (useGameStore.getState().pendingEvent && guard < 30) {
    const pending = useGameStore.getState().pendingEvent!;
    useGameStore.getState().resolveEvent(pending.event.options[0].optionId);
    guard += 1;
  }
}

export async function simulateBatchSeasons(input: {
  seasons?: number;
  seed: string;
  teamId?: string;
  chunkSize?: number;
  onProgress?: (done: number, total: number) => void;
}): Promise<BatchSummary> {
  const count = Math.min(
    Math.max(1, input.seasons ?? engineering.batch.defaultSeasons),
    engineering.batch.maxSeasons,
  );
  const chunkSize = Math.max(1, input.chunkSize ?? engineering.batch.chunkSize);
  const started = Date.now();
  const results: BatchSeasonResult[] = [];
  const gradeCounts: Record<string, number> = {};
  const strategyCounts: Record<string, number> = {};
  const store = useGameStore;
  for (let index = 0; index < count; index += 1) {
    const seed = `${input.seed}:batch:${index}`;
    store.getState().setSeed(seed);
    store.getState().selectTeam(input.teamId ?? store.getState().selectedTeamId);
    store.getState().startSeason();
    let guard = 0;
    while (store.getState().stage !== 'finished' && guard < 60) {
      store.getState().prepareMatch();
      resolvePendingEvents();
      store.getState().advanceRound();
      guard += 1;
    }
    const state = store.getState();
    const scores = (state.finalResult?.scores ?? []).map((score) => ({
      teamId: score.teamId, grade: score.grade, total: score.total,
    }));
    scores.forEach((score) => {
      gradeCounts[score.grade] = (gradeCounts[score.grade] ?? 0) + 1;
    });
    const champion = state.finalResult?.championTeamId ?? state.playoffChampionId ?? null;
    const strategy = state.teams.find((team) => team.teamId === champion)?.aiStrategy ?? null;
    if (strategy) {
      strategyCounts[strategy] = (strategyCounts[strategy] ?? 0) + 1;
    }
    results.push({
      index, seed, championTeamId: champion, championStrategy: strategy,
      scores, completedRounds: state.currentRound,
    });
    input.onProgress?.(index + 1, count);
    if ((index + 1) % chunkSize === 0) {
      await new Promise<void>((resolve) => setTimeout(resolve, 0));
    }
  }
  const allScores = results.flatMap((result) => result.scores.map((score) => score.total));

  return {
    seasons: count,
    results,
    averageTotal: allScores.length > 0
      ? allScores.reduce((sum, value) => sum + value, 0) / allScores.length
      : 0,
    gradeCounts,
    strategyCounts,
    elapsedMs: Date.now() - started,
  };
}

export async function compareTuning(input: {
  seed: string;
  seasons?: number;
  teamId?: string;
  baseline: Record<string, number>;
  candidate: Record<string, number>;
}): Promise<{ baseline: BatchSummary; candidate: BatchSummary; restored: boolean }> {
  const original = snapshotTuning();
  const seasons = input.seasons ?? engineering.tuning.abSeasons;
  let baseline: BatchSummary | undefined;
  let candidate: BatchSummary | undefined;
  try {
    applyTuning({ ...original, ...input.baseline });
    baseline = await simulateBatchSeasons({ ...input, seasons, seed: `${input.seed}:A` });
    applyTuning({ ...original, ...input.candidate });
    candidate = await simulateBatchSeasons({ ...input, seasons, seed: `${input.seed}:B` });
  } finally {
    applyTuning(original);
  }
  return {
    baseline: baseline!,
    candidate: candidate!,
    restored: JSON.stringify(snapshotTuning()) === JSON.stringify(original),
  };
}
