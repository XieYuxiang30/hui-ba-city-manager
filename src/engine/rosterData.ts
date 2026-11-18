import type {
  LeagueConfig, PlayerPosition, PlayerRosterInfo, Roster2026Config,
  Roster2026TeamInput, RosterStatus, Team,
} from './types';

export interface RosterValidationIssue {
  teamId: string;
  type:
    | 'duplicateNumber'
    | 'weightAnomaly'
    | 'foreignQuota'
    | 'invalidPosition'
    | 'invalidStatus'
    | 'inconsistentChange'
    | 'rosterSize'
    | 'nameNormalized';
  message: string;
  playerName?: string;
}

export interface RosterValidationReport {
  teamCount: number;
  playerCount: number;
  issueCount: number;
  issues: RosterValidationIssue[];
  foreignCounts: Record<string, number>;
  anomalyCounts: Record<string, number>;
  duplicateCounts: Record<string, number>;
}

const POSITION_LABELS: Record<PlayerPosition, string> = {
  guard: '后卫',
  forward: '前锋',
  center: '中锋',
};

const VALID_POSITIONS: PlayerPosition[] = ['guard', 'forward', 'center'];
const VALID_STATUSES: RosterStatus[] = ['active', 'adjustedIn', 'adjustedOut', 'added', 'pendingConfirm'];

export function normalizeDisplayName(name: string): string {
  return name.replace(/[\r\n]+/g, '').replace(/\s+/g, ' ').trim();
}

export function getPositionLabel(position: PlayerPosition): string {
  return POSITION_LABELS[position];
}

export function resolveDisplayName(
  info: PlayerRosterInfo | undefined,
  playerId: string,
  anonymize: boolean,
): string {
  if (!info) {
    return playerId;
  }
  return anonymize ? info.anonymousName : info.displayName;
}

export function makeAnonymousName(teamName: string, position: PlayerPosition, number: number): string {
  const city = teamName.replace(/市代表队$/, '').replace(/代表队$/, '').replace(/市$/, '');
  return `${city}${POSITION_LABELS[position]}#${number}`;
}

export function buildRosterInfo(
  input: Roster2026TeamInput['players'][number],
  teamName: string,
  rosterVersion: string,
  weightAnomaly: boolean,
  duplicateNumber: boolean,
): PlayerRosterInfo {
  return {
    displayName: normalizeDisplayName(input.displayName),
    anonymousName: makeAnonymousName(teamName, input.position, input.number),
    number: input.number,
    heightCm: input.heightCm,
    weightKg: input.weightKg,
    weightAnomaly: input.weightAnomaly || weightAnomaly,
    duplicateNumber,
    position: input.position,
    isRegisteredForeign: input.isRegisteredForeign,
    rosterStatus: input.rosterStatus,
    rosterVersion,
  };
}

export function getTeamRosterEntry(config: Roster2026Config, teamId: string): Roster2026TeamInput | undefined {
  return config.teams.find((entry) => entry.teamId === teamId);
}

export function countRegisteredForeign(info: PlayerRosterInfo[]): number {
  return info.filter((item) => item.isRegisteredForeign).length;
}

export function isStatusEligible(status: RosterStatus | undefined): boolean {
  if (!status) {
    return true;
  }
  return status === 'active' || status === 'adjustedIn' || status === 'added';
}

export function isPlayerEligible(info: PlayerRosterInfo | undefined): boolean {
  return isStatusEligible(info?.rosterStatus);
}

export function validateRoster2026(
  config: Roster2026Config,
  league: LeagueConfig,
  bodyMapping: { anomalyWeightMin: number; anomalyWeightMax: number },
  rosterSize: { min: number; max: number },
): RosterValidationReport {
  const issues: RosterValidationIssue[] = [];
  const foreignCounts: Record<string, number> = {};
  const anomalyCounts: Record<string, number> = {};
  const duplicateCounts: Record<string, number> = {};
  const knownTeamIds = new Set(config.teams.map((entry) => entry.teamId));

  config.teams.forEach((entry) => {
    const numbers = new Map<number, number>();
    entry.players.forEach((player) => {
      numbers.set(player.number, (numbers.get(player.number) ?? 0) + 1);
    });
    numbers.forEach((count, number) => {
      if (count > 1) {
        duplicateCounts[entry.teamId] = (duplicateCounts[entry.teamId] ?? 0) + 1;
        issues.push({
          teamId: entry.teamId,
          type: 'duplicateNumber',
          message: `号码 #${number} 出现 ${count} 次，以赛前技术会议确认为准`,
        });
      }
    });

    let foreign = 0;
    let anomalies = 0;
    const normalizedNames = new Set<string>();
    entry.players.forEach((player) => {
      const normalized = normalizeDisplayName(player.displayName);
      if (normalized !== player.displayName) {
        issues.push({
          teamId: entry.teamId,
          type: 'nameNormalized',
          message: `姓名规范化：「${player.displayName}」→「${normalized}」`,
          playerName: normalized,
        });
      }
      normalizedNames.add(normalized);
      if (!VALID_POSITIONS.includes(player.position)) {
        issues.push({
          teamId: entry.teamId,
          type: 'invalidPosition',
          message: `球员 ${player.displayName} 的位置 ${player.position} 不在枚举内`,
          playerName: player.displayName,
        });
      }
      if (!VALID_STATUSES.includes(player.rosterStatus)) {
        issues.push({
          teamId: entry.teamId,
          type: 'invalidStatus',
          message: `球员 ${player.displayName} 的状态 ${player.rosterStatus} 不在枚举内`,
          playerName: player.displayName,
        });
      }
      if (player.isRegisteredForeign) {
        foreign += 1;
      }
      const anomalous = player.weightAnomaly ||
        player.weightKg < bodyMapping.anomalyWeightMin ||
        player.weightKg > bodyMapping.anomalyWeightMax;
      if (anomalous) {
        anomalies += 1;
        issues.push({
          teamId: entry.teamId,
          type: 'weightAnomaly',
          message: `球员 ${player.displayName} 体重 ${player.weightKg}kg 异常，仅展示不进入公式`,
          playerName: player.displayName,
        });
      }
    });

    foreignCounts[entry.teamId] = foreign;
    anomalyCounts[entry.teamId] = anomalies;
    if (foreign > league.roster.foreignQuotaDefault) {
      issues.push({
        teamId: entry.teamId,
        type: 'foreignQuota',
        message: `外援注册数 ${foreign} 超过上限 ${league.roster.foreignQuotaDefault}`,
      });
    }
    if (entry.players.length < rosterSize.min || entry.players.length > rosterSize.max) {
      issues.push({
        teamId: entry.teamId,
        type: 'rosterSize',
        message: `注册人数 ${entry.players.length} 不在建议区间 ${rosterSize.min}–${rosterSize.max}`,
      });
    }
    entry.changes.forEach((change) => {
      if (change.type === 'replace' && change.outPlayerName) {
        const stillActive = entry.players.some(
          (player) => normalizeDisplayName(player.displayName) === normalizeDisplayName(change.outPlayerName!) &&
            isPlayerEligible(buildRosterInfo(
              player,
              entry.teamName,
              entry.rosterVersion,
              false,
              false,
            )),
        );
        if (stillActive) {
          issues.push({
            teamId: entry.teamId,
            type: 'inconsistentChange',
            message: `调整记录中的 ${change.outPlayerName} 仍出现在可出场名单`,
            playerName: change.outPlayerName,
          });
        }
      }
      if (change.type === 'add' && change.inPlayerName &&
          !entry.players.some((player) => normalizeDisplayName(player.displayName) === normalizeDisplayName(change.inPlayerName!))) {
        issues.push({
          teamId: entry.teamId,
          type: 'inconsistentChange',
          message: `调整记录新增的 ${change.inPlayerName} 未在球员列表中`,
          playerName: change.inPlayerName,
        });
      }
    });
  });

  config.teams.forEach((entry) => {
    if (!knownTeamIds.has(entry.teamId)) {
      issues.push({ teamId: entry.teamId, type: 'rosterSize', message: '队伍编号无法识别' });
    }
  });

  return {
    teamCount: config.teams.length,
    playerCount: config.teams.reduce((sum, entry) => sum + entry.players.length, 0),
    issueCount: issues.length,
    issues,
    foreignCounts,
    anomalyCounts,
    duplicateCounts,
  };
}

export function getRosterVersion(team: Team | undefined): string {
  return team?.rosterVersion ?? 'abstract-v1';
}
