import { csvExport, league } from '../config';
import type { CsvExportConfig } from './types';

export interface CsvFile {
  key: string;
  fileName: string;
  content: string;
}

function escapeCell(value: unknown): string {
  if (value === null || value === undefined) {
    return '';
  }
  if (Array.isArray(value) || typeof value === 'object') {
    return JSON.stringify(value);
  }
  const text = String(value);
  return /[",\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

export function toCsv(datasetKey: string, rows: Array<Record<string, unknown>>, config: CsvExportConfig): string {
  const dataset = config.datasets[datasetKey];
  if (!dataset) {
    throw new Error(`未知 CSV 数据集：${datasetKey}`);
  }
  const lines = [dataset.columns.map((column) => column.label).join(',')];
  rows.forEach((row) => {
    lines.push(dataset.columns.map((column) => escapeCell(row[column.key])).join(','));
  });
  return lines.join('\n');
}

export function buildCsvBundle(state: {
  teams: Array<{ teamId: string; budget?: number; roster: Array<Record<string, unknown>> }>;
  matches: Array<Record<string, unknown>>;
  financeHistory: Record<string, Array<Record<string, unknown>>>;
  replayLog: Array<Record<string, unknown>>;
  standings: Array<Record<string, unknown>>;
  selectedTeamId: string;
  seed: string;
}, config: CsvExportConfig = csvExport): CsvFile[] {
  const players = state.teams.flatMap((team) =>
    team.roster.map((player) => ({
      ...player,
      teamId: team.teamId,
      ...(player.attributes as Record<string, unknown> ?? {}),
    })));
  const finance = (state.financeHistory[state.selectedTeamId] ?? []).map((point) => ({
    ...point, teamId: state.selectedTeamId,
    budget: state.teams.find((team) => team.teamId === state.selectedTeamId)?.budget ?? 0,
    netCashFlow: Number(point.gateRevenue ?? 0) + Number(point.sponsorIncome ?? 0)
      - Number(point.travelCost ?? 0) - Number(point.luxuryTax ?? 0),
  }));
  const events = state.replayLog.map((entry) => ({
    round: entry.round,
    eventId: entry.type ?? '',
    title: entry.label ?? '',
    optionId: '',
    summary: entry.detail ?? '',
  }));
  const stamp = `${league.seasonLabel}-${state.seed}`.replace(/[^\w\u4e00-\u9fa5-]+/g, '-');
  return Object.keys(config.datasets).map((key) => ({
    key,
    fileName: `${stamp}-${config.datasets[key].fileName}.csv`,
    content: toCsv(key, {
      players, matches: state.matches, finance, events, standings: state.standings,
    }[key] ?? [], config),
  }));
}

export function downloadCsv(file: CsvFile): void {
  if (typeof document === 'undefined') {
    return;
  }
  const blob = new Blob([`\uFEFF${file.content}`], { type: 'text/csv;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = file.fileName;
  link.click();
  URL.revokeObjectURL(url);
}
