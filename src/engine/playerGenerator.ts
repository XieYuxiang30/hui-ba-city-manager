import { relationshipsConfig } from '../config';
import { applyBodyMapping } from './bodyMapping';
import { generateRelationships } from './relationships';
import { createRng, deriveSeed, type RNG } from './rng';
import { buildRosterInfo, getTeamRosterEntry, isStatusEligible } from './rosterData';
import { calculatePlayerSalary } from './salary';
import { generateSubAttributes } from './subAttributes';
import type {
  AttributeKey,
  City,
  Contract,
  Eligibility,
  LeagueConfig,
  Player,
  PlayerAttributes,
  PlayerConfig,
  PlayerRosterInfo,
  RoleType,
  Roster2026Config,
  Roster2026PlayerInput,
  Roster2026TeamInput,
  Team,
  TeamConfig,
} from './types';

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function round(value: number, digits = 3): number {
  const factor = 10 ** digits;
  return Math.round(value * factor) / factor;
}

export interface PlayerOverrides {
  age?: number;
  attributes?: Partial<PlayerAttributes>;
  eligibility?: Eligibility;
  fatigue?: number;
  injury?: number;
  morale?: number;
  usageWeight?: number;
  chemistryBias?: number;
  annualSalary?: number;
}

export interface GeneratePlayerInput {
  team: Pick<TeamConfig, 'teamId' | 'initialStrengthRange'>;
  index: number;
  roleType: RoleType;
  config: PlayerConfig;
  marketSize: number;
  rng?: RNG;
  seed?: string | number;
  age?: number;
  overrides?: PlayerOverrides;
  rosterInfo?: PlayerRosterInfo;
}

export function generatePlayer(input: GeneratePlayerInput): Player {
  const { team, index, roleType, config, marketSize, overrides = {} } = input;
  const template = config.roleTemplates[roleType];
  if (!template) {
    throw new Error(`未知角色类型 ${roleType}`);
  }
  const rng = input.rng ?? createRng(input.seed ?? deriveSeed(`${team.teamId}:${roleType}`, index));

  const [strengthMin, strengthMax] = team.initialStrengthRange;
  const strengthMid = (strengthMin + strengthMax) / 2;
  const strengthDelta = (strengthMid - config.strengthBaseline) * config.strengthInfluence;

  const attributes = {} as PlayerAttributes;
  config.attributeKeys.forEach((key) => {
    const [min, max] = template.attributes[key];
    const rolled = rng.nextInt(min, max) + strengthDelta;
    attributes[key] = clamp(Math.round(rolled), config.attributesMin, config.attributesMax);
  });
  Object.entries(overrides.attributes ?? {}).forEach(([key, value]) => {
    if (typeof value === 'number' && config.attributeKeys.includes(key as AttributeKey)) {
      attributes[key as AttributeKey] = clamp(value, config.attributesMin, config.attributesMax);
    }
  });
  Object.assign(attributes, applyBodyMapping(attributes, input.rosterInfo, config));

  const age = overrides.age ?? input.age ?? rng.nextInt(template.age[0], template.age[1]);
  const eligibility: Eligibility = input.rosterInfo
    ? (input.rosterInfo.isRegisteredForeign ? 'foreign' : 'local')
    : (overrides.eligibility ?? template.eligibility);

  const usage = config.usage;
  const usageBase = (attributes.off * usage.offWeight + attributes.plm * usage.plmWeight) / usage.divisor;
  const usageWeight = round(overrides.usageWeight ?? template.usageWeight * (0.5 + usageBase));

  const chem = config.chemistry;
  const chemistryBias = round(clamp(
    overrides.chemistryBias ?? (
      chem.baseline +
      (attributes.plm - usage.divisor / 2) * chem.plmWeight +
      (attributes.exp - usage.divisor / 2) * chem.expWeight
    ),
    chem.min,
    chem.max,
  ));

  const annualSalary = overrides.annualSalary ?? calculatePlayerSalary({
    attributes,
    roleType,
    eligibility,
    marketSize,
    config,
  });
  const generatedSub = generateSubAttributes(attributes, rng, config);
  const years = rng.nextInt(config.contract.yearsMin, config.contract.yearsMax);
  const contract: Contract = {
    annualSalary,
    years,
    buyoutCost: Math.round(annualSalary * years * config.contract.buyoutCoeff),
  };

  return {
    playerId: `${config.playerIdPrefix}_${team.teamId}_${index}`,
    roleType,
    eligibility,
    age,
    attributes: { ...attributes, sub: { ...generatedSub, ...(overrides.attributes?.sub ?? {}) } },
    fatigue: overrides.fatigue ?? rng.nextInt(template.fatigue[0], template.fatigue[1]),
    injury: overrides.injury ?? rng.nextInt(template.injury[0], template.injury[1]),
    morale: overrides.morale ?? rng.nextInt(template.morale[0], template.morale[1]),
    injuredGamesRemaining: 0,
    contract,
    usageWeight,
    chemistryBias,
    ...(input.rosterInfo ? { rosterInfo: input.rosterInfo } : {}),
  };
}

export function generateRoster(
  team: TeamConfig,
  playerConfig: PlayerConfig,
  rng: RNG,
  marketSize = 60,
  rosterEntries: Roster2026PlayerInput[] = [],
  teamName = team.name,
  rosterVersion = 'abstract-v1',
): Player[] {
  const roster: Player[] = [];
  const eligible = rosterEntries.filter((entry) => isStatusEligible(entry.rosterStatus));
  const foreignEntries = eligible.filter((entry) => entry.isRegisteredForeign);
  const localEntries = eligible.filter((entry) => !entry.isRegisteredForeign);
  let foreignIndex = 0;
  let localIndex = 0;

  playerConfig.starterRolePriority.forEach((roleType) => {
    const template = playerConfig.roleTemplates[roleType];
    for (let index = 0; index < template.count; index += 1) {
      const wantsForeign = template.eligibility === 'foreign';
      const pool = wantsForeign ? foreignEntries : localEntries;
      const useIndex = wantsForeign ? foreignIndex++ : localIndex++;
      const entry = pool[useIndex % Math.max(1, pool.length)] ??
        eligible[roster.length % Math.max(1, eligible.length)];
      const info = entry
        ? buildRosterInfo(
          entry,
          teamName,
          rosterVersion,
          entry.weightKg < playerConfig.bodyMapping.anomalyWeightMin ||
            entry.weightKg > playerConfig.bodyMapping.anomalyWeightMax,
          false,
        )
        : undefined;
      roster.push(generatePlayer({
        team,
        index: roster.length + 1,
        roleType,
        config: playerConfig,
        marketSize,
        rng,
        rosterInfo: info,
      }));
    }
  });
  return roster;
}

export function countForeignPlayers(roster: Player[]): number {
  return roster.filter((player) => player.eligibility === 'foreign').length;
}

export function assertForeignQuota(team: Team | TeamConfig & { roster: Player[] }, league: LeagueConfig): void {
  const quota = 'foreignQuota' in team ? team.foreignQuota : league.roster.foreignQuotaDefault;
  const foreignCount = countForeignPlayers(team.roster);
  if (foreignCount > quota) {
    throw new Error(`球队 ${team.teamId} 外援人数 ${foreignCount} 超过报名上限 ${quota}`);
  }
}

export interface BuildTeamsInput {
  seed: string | number;
  league: LeagueConfig;
  teamConfigs: TeamConfig[];
  cities: City[];
  playerConfig: PlayerConfig;
  rosterConfig?: Roster2026Config;
}

export function buildTeams({
  seed, league, teamConfigs, cities, playerConfig, rosterConfig,
}: BuildTeamsInput): Team[] {
  const cityMap = new Map(cities.map((city) => [city.cityId, city]));

  return teamConfigs.map((config) => {
    const city = cityMap.get(config.cityId);
    if (!city) {
      throw new Error(`球队 ${config.teamId} 找不到城市 ${config.cityId}`);
    }
    const rosterEntry: Roster2026TeamInput | undefined = rosterConfig
      ? getTeamRosterEntry(rosterConfig, config.teamId)
      : undefined;
    const eligibleEntries = rosterEntry?.players.filter((entry) => isStatusEligible(entry.rosterStatus)) ?? [];
    const rng = createRng(deriveSeed(seed, config.teamId));
    const roster = generateRoster(
      config,
      playerConfig,
      rng,
      city.marketSize,
      eligibleEntries,
      rosterEntry?.teamName ?? config.name,
      rosterEntry?.rosterVersion ?? 'abstract-v1',
    );
    const foreignRegisteredCount = rosterEntry
      ? rosterEntry.players.filter((entry) => entry.isRegisteredForeign).length
      : countForeignPlayers(roster);
    const team: Team = {
      teamId: config.teamId,
      name: config.name,
      cityId: config.cityId,
      city,
      cityMarket: config.cityMarket,
      roster,
      tactics: { ...config.defaultTactics },
      foreignQuota: config.foreignQuota,
      budget: config.initialBudget,
      salaryUsed: config.initialSalaryUsed,
      fanMood: config.initialFanMood,
      cityBond: config.initialCityBond,
      initialStrengthRange: config.initialStrengthRange,
      ...(config.aiStrategy ? { aiStrategy: config.aiStrategy } : {}),
      ...(config.situationTag ? { situationTag: config.situationTag } : {}),
      ...(config.seasonGoals ? { seasonGoals: [...config.seasonGoals] } : {}),
      ...(rosterEntry ? {
        staff: rosterEntry.staff,
        rosterVersion: rosterEntry.rosterVersion,
        foreignRegisteredCount,
        foreignUsageRate: config.foreignQuota > 0 ? foreignRegisteredCount / config.foreignQuota : 0,
      } : {}),
    };
    team.relationships = generateRelationships(team, relationshipsConfig, String(seed));
    assertForeignQuota(team, league);
    return team;
  });
}
