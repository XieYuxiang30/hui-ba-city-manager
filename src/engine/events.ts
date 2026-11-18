import { createRng, deriveSeed, type RNG } from './rng';
import type {
  EventApplicationResult,
  EventConfig,
  EventContextValues,
  EventPhase,
  GameEventDefinition,
  PlayerProgressConfig,
  Team,
} from './types';

export interface EventContextInput {
  values: EventContextValues;
  phase: EventPhase;
  cooldowns: Record<string, number>;
  eventConfig: EventConfig;
  rng: RNG;
  orderSeed?: string | number;
  weightModifier?: (event: GameEventDefinition) => number;
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

export function evaluateCondition(values: EventContextValues, condition: { field: string; op: string; value: number | string | boolean }): boolean {
  const actual = (values as unknown as Record<string, unknown>)[condition.field];
  switch (condition.op) {
    case 'eq':
      return actual === condition.value;
    case 'ne':
      return actual !== condition.value;
    case 'gt':
      return Number(actual) > Number(condition.value);
    case 'gte':
      return Number(actual) >= Number(condition.value);
    case 'lt':
      return Number(actual) < Number(condition.value);
    case 'lte':
      return Number(actual) <= Number(condition.value);
    case 'has':
      return Array.isArray(actual) && actual.includes(String(condition.value));
    default:
      return false;
  }
}

export function selectEvent(input: EventContextInput): GameEventDefinition | null {
  const { values, phase, cooldowns, rng } = input;
  const eventConfig = input.orderSeed !== undefined
    ? createRng(deriveSeed(input.orderSeed, `event-order:${phase}`)).shuffle(input.eventConfig)
    : input.eventConfig;
  const phaseMatches = eventConfig.filter(
    (event) =>
      event.phase === phase &&
      (cooldowns[event.eventId] ?? 0) <= 0 &&
      !event.personalStory &&
      event.trigger.conditions.every((condition) => evaluateCondition(values, condition)),
  );
  const cityNarratives = phaseMatches.filter((event) =>
    event.cityNarrative && event.cityNarrative === values.cityId && values.isHome);
  const candidates = cityNarratives.length > 0 ? cityNarratives : phaseMatches;
  if (candidates.length === 0) {
    return null;
  }
  const lockerRoomRisk = clamp(values.lockerRoomRisk ?? 0, 0, 1);
  const negativeCategories = new Set(['舆论', '阵容', '伤病']);
  const adjustedWeight = (event: GameEventDefinition): number => {
    const weight = Math.max(0, event.trigger.weight);
    const adjusted = lockerRoomRisk > 0 && negativeCategories.has(event.category)
      ? weight * (1 - lockerRoomRisk)
      : weight;
    return Math.max(0, adjusted * (input.weightModifier?.(event) ?? 1));
  };
  const totalWeight = candidates.reduce((sum, event) => sum + adjustedWeight(event), 0);
  if (totalWeight <= 0) {
    return null;
  }
  let roll = rng.next() * totalWeight;
  for (const event of candidates) {
    roll -= adjustedWeight(event);
    if (roll <= 0) {
      return event;
    }
  }
  return candidates[candidates.length - 1];
}

export interface ApplyEventInput {
  event: GameEventDefinition;
  optionId: string;
  team: Team;
  values: EventContextValues;
  config: PlayerProgressConfig;
  rng: RNG;
}

export function applyEventOption(input: ApplyEventInput): EventApplicationResult {
  const { event, optionId, team, config, rng } = input;
  const option = event.options.find((item) => item.optionId === optionId);
  if (!option) {
    throw new Error(`事件 ${event.eventId} 不存在选项 ${optionId}`);
  }

  const effects: Record<string, number> = {};
  Object.entries(event.effects).forEach(([key, value]) => {
    effects[key] = (effects[key] ?? 0) + Number(value ?? 0);
  });
  Object.entries(option.effects).forEach(([key, value]) => {
    effects[key] = (effects[key] ?? 0) + Number(value ?? 0);
  });

  const notes: string[] = [];
  const injuryRisk = effects.injuryRisk ?? 0;
  const moraleDelta = (effects.morale ?? 0) * config.eventEffects.moralePerPoint;
  const fatigueDelta = (effects.fatigue ?? 0) * config.eventEffects.fatiguePerPoint;
  let extraInjuries = 0;

  const roster = team.roster.map((player) => {
    const risk = Math.max(0, injuryRisk) * config.eventEffects.injuryRiskFactor;
    let injuredGames = player.injuredGamesRemaining;
    if (risk > 0 && injuredGames <= 0 && rng.next() < risk) {
      injuredGames = rng.nextInt(config.injury.minGames, config.injury.maxGames);
      extraInjuries += 1;
    }
    return {
      ...player,
      fatigue: clamp(player.fatigue + fatigueDelta, 0, config.fatigue.max),
      morale: clamp(player.morale + moraleDelta, config.sentiment.min, config.sentiment.max),
      injury: player.injury + Math.min(0, injuryRisk),
      injuredGamesRemaining: injuredGames,
    };
  });

  const localShareEffect = effects.localShare ?? 0;
  const cityBondFromLocal = localShareEffect * config.eventEffects.localShareToBond * config.sentiment.max;
  const updatedTeam: Team = {
    ...team,
    roster,
    budget: team.budget + (effects.budget ?? 0) + (effects.travelCost ?? 0),
    fanMood: clamp(team.fanMood + (effects.fanMood ?? 0), config.sentiment.min, config.sentiment.max),
    cityBond: clamp(team.cityBond + (effects.cityBond ?? 0) + cityBondFromLocal, config.sentiment.min, config.sentiment.max),
  };

  notes.push(`${event.title}：${option.label}`);
  if (extraInjuries > 0) {
    notes.push(`事件导致 ${extraInjuries} 名球员进入伤病名单`);
  }
  if (effects.attendance) {
    effects.attendance = clamp(effects.attendance, -1, 1);
  }

  return {
    eventId: event.eventId,
    optionId,
    effects,
    team: updatedTeam,
    notes,
    cooldownRounds: event.cooldown,
  };
}

export function decrementCooldowns(cooldowns: Record<string, number>): Record<string, number> {
  return Object.fromEntries(
    Object.entries(cooldowns).map(([eventId, rounds]) => [eventId, Math.max(0, rounds - 1)]),
  );
}
