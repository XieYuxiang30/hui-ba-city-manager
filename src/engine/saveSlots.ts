import {
  SAVE_VERSION, createSaveFile, serializeSave, validateSaveObject,
} from './saveManager';
import type { DifficultyId, SaveFile } from './types';

export const SAVE_SLOT_COUNT = 3;
export const SAVE_SLOT_PREFIX = 'hui-ba-city-manager:slot:';

export interface MigrationResult {
  save: SaveFile | null;
  warnings: string[];
  compatible: boolean;
}

export function slotKey(slot: number): string {
  const index = Math.min(SAVE_SLOT_COUNT, Math.max(1, Math.floor(slot)));
  return `${SAVE_SLOT_PREFIX}${index}`;
}

export function migrateSave(raw: unknown): MigrationResult {
  const warnings: string[] = [];
  if (!raw || typeof raw !== 'object') {
    return { save: null, warnings: ['存档内容不是对象'], compatible: false };
  }
  const save = raw as Partial<SaveFile>;
  if (save.format !== 'hui-ba-save') {
    return { save: null, warnings: ['存档格式不是 hui-ba-save'], compatible: false };
  }
  const version = Number(save.version);
  if (version > SAVE_VERSION) {
    return {
      save: null,
      warnings: [`存档版本 ${version} 高于当前支持的 ${SAVE_VERSION}，请升级游戏`],
      compatible: false,
    };
  }
  if (version === SAVE_VERSION) {
    try {
      validateSaveObject(raw);
      return { save: raw as SaveFile, warnings, compatible: true };
    } catch (error) {
      return { save: null, warnings: [error instanceof Error ? error.message : '存档校验失败'], compatible: false };
    }
  }
  const state = (save.state ?? {}) as Record<string, unknown>;
  if (!state.seed || !Array.isArray(state.teams)) {
    return { save: null, warnings: ['旧版存档缺少 seed 或 teams，无法升级'], compatible: false };
  }
  warnings.push(`存档已从版本 ${save.version ?? '未标注'} 升级到 ${SAVE_VERSION}`);
  return {
    save: createSaveFile({
      seed: String(state.seed),
      difficulty: (save.difficulty ?? 'normal') as DifficultyId,
      state: {
        currentRound: 1, matches: [], standings: [], finances: {}, eventLog: [],
        cooldowns: {}, foreignMarket: null, replayLog: [], aiState: {},
        tutorialCompleted: false, achievements: [], records: {}, easterEggs: {},
        ...state,
      },
    }),
    warnings,
    compatible: true,
  };
}

export function parseSaveWithMigration(json: string): MigrationResult {
  try {
    return migrateSave(JSON.parse(json));
  } catch {
    return { save: null, warnings: ['存档不是合法 JSON'], compatible: false };
  }
}

export function saveToSlot(slot: number, save: SaveFile): boolean {
  try {
    if (typeof localStorage === 'undefined') {
      return false;
    }
    localStorage.setItem(slotKey(slot), serializeSave(save));
    return true;
  } catch {
    return false;
  }
}

export function loadFromSlot(slot: number): MigrationResult {
  try {
    if (typeof localStorage === 'undefined') {
      return { save: null, warnings: ['当前环境不支持本地存储'], compatible: false };
    }
    const raw = localStorage.getItem(slotKey(slot));
    if (!raw) {
      return { save: null, warnings: ['存档槽为空'], compatible: true };
    }
    return parseSaveWithMigration(raw);
  } catch {
    return { save: null, warnings: ['读取存档槽失败'], compatible: false };
  }
}

export function listSlots(): Array<{ slot: number; save: SaveFile | null; warnings: string[] }> {
  return Array.from({ length: SAVE_SLOT_COUNT }, (_, index) => {
    const slot = index + 1;
    const result = loadFromSlot(slot);
    return { slot, save: result.save, warnings: result.warnings };
  });
}
