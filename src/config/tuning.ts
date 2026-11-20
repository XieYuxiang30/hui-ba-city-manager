import { difficulty, engineering, homeCourt, league, players } from './index';

type TuningParameter = EngineeringConfigParameter;
interface EngineeringConfigParameter {
  key: string; label: string; group: string; field: string;
  min: number; max: number; step: number;
}

const groups: Record<string, Record<string, unknown>> = {
  league: league as unknown as Record<string, unknown>,
  players: players as unknown as Record<string, unknown>,
  'homeCourt.devil': homeCourt.devil as unknown as Record<string, unknown>,
  'difficulty.levels.normal': difficulty.levels.normal as unknown as Record<string, unknown>,
};

export function getTuningParameters(): TuningParameter[] {
  return engineering.tuning.parameters;
}

function targetOf(parameter: TuningParameter): Record<string, unknown> {
  const target = groups[parameter.group];
  if (!target) {
    throw new Error(`未知调参分组：${parameter.group}`);
  }
  return target;
}

export function snapshotTuning(): Record<string, number> {
  return Object.fromEntries(getTuningParameters().map((parameter) => [
    parameter.key, Number(targetOf(parameter)[parameter.field]),
  ]));
}

export function applyTuning(values: Record<string, number>): Record<string, { from: number; to: number }> {
  const diff: Record<string, { from: number; to: number }> = {};
  getTuningParameters().forEach((parameter) => {
    const value = values[parameter.key];
    if (!Number.isFinite(value)) {
      return;
    }
    const clamped = Math.min(parameter.max, Math.max(parameter.min, value));
    const target = targetOf(parameter);
    const from = Number(target[parameter.field]);
    target[parameter.field] = clamped;
    diff[parameter.key] = { from, to: clamped };
  });
  return diff;
}

export function exportTuningDiff(baseline: Record<string, number>, current: Record<string, number>): string {
  const entries = Object.keys(current)
    .filter((key) => current[key] !== baseline[key])
    .map((key) => ({
      key,
      label: getTuningParameters().find((parameter) => parameter.key === key)?.label ?? key,
      from: baseline[key],
      to: current[key],
    }));
  return JSON.stringify({ generatedAt: new Date().toISOString(), changes: entries }, null, 2);
}
