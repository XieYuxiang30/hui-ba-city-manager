import { getSubAttribute } from './subAttributes';
import type { RNG } from './rng';
import type {
  ClutchEvent, GarbageTimeInfo, MatchEnvironment, MatchPaceConfig, Player,
  PlayerChangeRecord, QuarterPace, SubAttributeKey, Team,
} from './types';

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function average(values: number[]): number {
  return values.length === 0 ? 0 : values.reduce((sum, value) => sum + value, 0) / values.length;
}

export function getQuarterPace(config: MatchPaceConfig, quarterIndex: number): QuarterPace {
  return config.quarters[Math.min(quarterIndex, config.quarters.length - 1)];
}

export function computeComebackProbability(
  deficit: number,
  averageExp: number,
  averageClutch: number,
  config: MatchPaceConfig,
): number {
  const { comeback } = config;
  const experience = clamp(averageExp / 100, 0, 1);
  const clutch = clamp(averageClutch / 100, 0, 1);
  let probability = comeback.baseProbability +
    experience * comeback.expWeight +
    clutch * comeback.clutchWeight;
  if (deficit <= comeback.closeDeficitMax) {
    probability += comeback.closeBonus;
  } else if (deficit >= comeback.largeDeficitMin) {
    probability -= comeback.largePenalty;
  }
  return clamp(probability, 0, 1);
}

export function computeComebackScoreBonus(
  deficit: number,
  roster: Player[],
  config: MatchPaceConfig,
  rng: RNG,
): number {
  if (roster.length === 0) {
    return 0;
  }
  const clutchKey = config.clutch.clutchAttributeKey as SubAttributeKey;
  const averageExp = average(roster.map((player) => player.attributes.exp));
  const averageClutch = average(roster.map((player) => getSubAttribute(player, clutchKey)));
  const probability = computeComebackProbability(deficit, averageExp, averageClutch, config);
  return rng.next() < probability ? config.comeback.scoreBonus : 0;
}

export function isGarbageTime(
  scoreDiff: number,
  remainingSeconds: number,
  config: MatchPaceConfig,
): boolean {
  const { garbageTime } = config;
  return scoreDiff >= garbageTime.scoreDiffMin &&
    remainingSeconds <= garbageTime.remainingMinutesMax * 60;
}

export interface KeyPossessionInput {
  home: Team;
  away: Team;
  homeEnvironment: MatchEnvironment;
  awayEnvironment: MatchEnvironment;
  homeScore: number;
  awayScore: number;
  config: MatchPaceConfig;
  rng: RNG;
}

function pickTemplate(templates: string[], rng: RNG): string {
  return templates.length > 0 ? templates[rng.nextInt(0, templates.length - 1)] : '';
}

export function resolveKeyPossessions(input: KeyPossessionInput): {
  events: ClutchEvent[];
  modifiers: Record<string, number>;
} {
  const { home, away, homeEnvironment, awayEnvironment, homeScore, awayScore, config, rng } = input;
  const clutch = config.clutch;
  const scoreDiff = Math.abs(homeScore - awayScore);
  if (scoreDiff > clutch.scoreDiffMax) {
    return { events: [], modifiers: {} };
  }
  const count = rng.nextInt(clutch.minEvents, clutch.maxEvents);
  const candidates = [
    ...home.roster.map((player) => ({ player, teamId: home.teamId })),
    ...away.roster.map((player) => ({ player, teamId: away.teamId })),
  ];
  if (candidates.length === 0 || count <= 0) {
    return { events: [], modifiers: {} };
  }
  const clutchKey = clutch.clutchAttributeKey as SubAttributeKey;
  const events: ClutchEvent[] = [];
  const modifiers: Record<string, number> = {};

  for (let index = 0; index < count; index += 1) {
    const member = candidates.reduce((best, current) => {
      const bestScore = best.player.attributes.exp + getSubAttribute(best.player, clutchKey);
      const currentScore = current.player.attributes.exp + getSubAttribute(current.player, clutchKey);
      return currentScore > bestScore ? current : best;
    }, candidates[0]);
    const player = member.player;
    const isHome = member.teamId === home.teamId;
    const environment = isHome ? homeEnvironment : awayEnvironment;
    const crowdPressure = (environment.homeCrowdIntensity ?? 0) / 100 * clutch.crowdWeight;
    const devilPressure = environment.devilActive ? clutch.devilWeight : 0;
    const raw = player.attributes.exp / 100 * clutch.expWeight +
      getSubAttribute(player, clutchKey) / 100 * clutch.clutchWeight -
      player.fatigue / 100 * clutch.fatiguePenaltyWeight +
      crowdPressure + devilPressure +
      player.morale / 100 * clutch.moraleWeight;
    const single = clamp(raw * clutch.maxSingleModifier * 2 - clutch.maxSingleModifier,
      -clutch.maxSingleModifier, clutch.maxSingleModifier);
    const previous = modifiers[member.teamId] ?? 0;
    const capped = clamp(previous + single, -clutch.maxTotalModifier, clutch.maxTotalModifier);
    const seconds = Math.max(1, clutch.remainingSecondsMax -
      Math.floor((clutch.remainingSecondsMax / (count + 1)) * index));
    const templates = isHome ? clutch.narratives : clutch.awayNarratives;
    const crowd = environment.devilActive ? clutch.homeCrowdText : clutch.normalCrowdText;
    const narrative = pickTemplate(templates, rng)
      .replace('{seconds}', String(seconds))
      .replace('{player}', player.playerId)
      .replace('{team}', member.teamId)
      .replace('{crowd}', crowd);
    events.push({
      teamId: member.teamId,
      playerId: player.playerId,
      remainingSeconds: seconds,
      scoreDiff,
      modifier: Number((capped - previous).toFixed(4)),
      narrative,
    });
    modifiers[member.teamId] = Number(capped.toFixed(4));
  }
  return { events, modifiers };
}

export function applyGarbageTimeProgress(
  changes: PlayerChangeRecord[],
  garbage: GarbageTimeInfo | undefined,
): void {
  if (!garbage?.triggered) {
    return;
  }
  changes.forEach((change) => {
    if (garbage.affectedPlayerIds.includes(change.playerId)) {
      change.fatigueDelta = Math.max(-100, change.fatigueDelta - garbage.starterFatigueReduction);
    }
    if (garbage.youngPlayerIds.includes(change.playerId) && change.attributeDeltas.pot !== undefined) {
      change.attributeDeltas.pot = Number(
        (change.attributeDeltas.pot * garbage.youngGrowthFactor).toFixed(2),
      );
    }
  });
}

export function computePlayerFouls(roster: Player[], config: MatchPaceConfig, rng: RNG): Record<string, number> {
  const foulsConfig = config.fouls;
  const result: Record<string, number> = {};
  roster.forEach((player) => {
    const position = player.rosterInfo?.position ?? 'guard';
    const scale = position === 'center'
      ? foulsConfig.centerProbabilityScale
      : position === 'forward'
        ? foulsConfig.forwardProbabilityScale
        : foulsConfig.guardProbabilityScale;
    const probability = clamp(
      foulsConfig.innerBaseProbability * scale *
        (1 - player.attributes.def / 100 * foulsConfig.defReductionCoeff * 5),
      0.01,
      0.5,
    );
    let fouls = 0;
    for (let attempt = 0; attempt < foulsConfig.threshold; attempt += 1) {
      if (rng.next() < probability) {
        fouls += 1;
      }
    }
    result[player.playerId] = Math.min(fouls, foulsConfig.maxFouls);
  });
  return result;
}
