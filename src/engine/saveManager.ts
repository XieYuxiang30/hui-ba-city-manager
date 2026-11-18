import type { DifficultyId, SaveFile } from './types';

export const SAVE_VERSION = 1;
export const SAVE_STORAGE_KEY = 'hui-ba-city-manager:save:v1';

const REQUIRED_STATE_KEYS = [
  'seed', 'currentRound', 'teams', 'finances', 'eventLog', 'standings', 'matches',
  'cooldowns', 'foreignMarket', 'replayLog', 'aiState',
] as const;

export interface CreateSaveInput {
  seed: string;
  difficulty: DifficultyId;
  state: Record<string, unknown>;
  savedAt?: string;
}

export function createSaveFile(input: CreateSaveInput): SaveFile {
  return {
    format: 'hui-ba-save',
    version: SAVE_VERSION,
    savedAt: input.savedAt ?? new Date().toISOString(),
    seed: input.seed,
    difficulty: input.difficulty,
    state: input.state,
  };
}

export function validateSaveObject(value: unknown): asserts value is SaveFile {
  if (!value || typeof value !== 'object') {
    throw new Error('存档格式无效：根节点不是对象');
  }
  const save = value as Partial<SaveFile>;
  if (save.format !== 'hui-ba-save') {
    throw new Error(`存档格式无效：format 应为 hui-ba-save，当前为 ${String(save.format)}`);
  }
  if (save.version !== SAVE_VERSION) {
    throw new Error(`存档版本不兼容：期望 ${SAVE_VERSION}，当前为 ${String(save.version)}`);
  }
  if (typeof save.seed !== 'string' || save.seed.length === 0) {
    throw new Error('存档缺少随机种子 seed');
  }
  if (!['easy', 'normal', 'hard'].includes(String(save.difficulty))) {
    throw new Error(`存档难度无效：${String(save.difficulty)}`);
  }
  if (!save.state || typeof save.state !== 'object') {
    throw new Error('存档缺少完整状态 state');
  }
  const missing = REQUIRED_STATE_KEYS.filter((key) => !(key in (save.state as Record<string, unknown>)));
  if (missing.length > 0) {
    throw new Error(`存档状态缺少字段：${missing.join(', ')}`);
  }
  if (!Array.isArray((save.state as Record<string, unknown>).teams)) {
    throw new Error('存档状态 teams 应为数组');
  }
}

export function serializeSave(save: SaveFile): string {
  validateSaveObject(save);
  return JSON.stringify(save);
}

export function parseSave(json: string): SaveFile {
  let parsed: unknown;
  try {
    parsed = JSON.parse(json);
  } catch {
    throw new Error('存档解析失败：不是合法 JSON');
  }
  validateSaveObject(parsed);
  return parsed;
}

export function saveToLocalStorage(save: SaveFile, key = SAVE_STORAGE_KEY): boolean {
  try {
    if (typeof localStorage === 'undefined') {
      return false;
    }
    localStorage.setItem(key, serializeSave(save));
    return true;
  } catch {
    return false;
  }
}

export function loadFromLocalStorage(key = SAVE_STORAGE_KEY): SaveFile | null {
  try {
    if (typeof localStorage === 'undefined') {
      return null;
    }
    const raw = localStorage.getItem(key);
    return raw ? parseSave(raw) : null;
  } catch {
    return null;
  }
}
