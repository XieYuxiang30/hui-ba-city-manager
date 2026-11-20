import { createRng, deriveSeed } from './rng';
import { evaluateCondition } from './events';
import type {
  EventContextValues, GameEventDefinition, RelationshipConfig, RelationshipLink, Team,
} from './types';

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

export function generateRelationships(
  team: Team,
  config: RelationshipConfig,
  seed: string,
): Record<string, RelationshipLink[]> {
  const rng = createRng(deriveSeed(seed, `${team.teamId}:relationships`));
  const result: Record<string, RelationshipLink[]> = {};
  const playerIds = team.roster.map((player) => player.playerId);
  playerIds.forEach((fromPlayerId) => {
    const candidates = playerIds.filter((id) => id !== fromPlayerId);
    const count = Math.min(
      candidates.length,
      rng.nextInt(config.linksPerPlayerMin, config.linksPerPlayerMax),
    );
    const chosen: string[] = [];
    while (chosen.length < count && candidates.length > chosen.length) {
      const candidate = candidates[rng.nextInt(0, candidates.length - 1)];
      if (!chosen.includes(candidate)) {
        chosen.push(candidate);
      }
    }
    result[fromPlayerId] = chosen.map((toPlayerId) => {
      const roll = rng.next() * (
        config.types.friendly.weight + config.types.neutral.weight + config.types.tense.weight
      );
      const type = roll < config.types.friendly.weight ? 'friendly'
        : roll < config.types.friendly.weight + config.types.neutral.weight ? 'neutral' : 'tense';
      return {
        fromPlayerId,
        toPlayerId,
        type,
        label: config.types[type].label,
      };
    });
  });
  return result;
}

export function relationshipChemistryModifier(
  linksByPlayer: Record<string, RelationshipLink[]> | undefined,
  config: RelationshipConfig,
): number {
  if (!linksByPlayer) {
    return 0;
  }
  const total = Object.values(linksByPlayer).flat();
  const friendly = total.filter((link) => link.type === 'friendly').length;
  const tense = total.filter((link) => link.type === 'tense').length;
  const bonus = friendly * (config.types.friendly.chemistryBonus ?? 0);
  const penalty = tense * (config.types.tense.chemistryPenalty ?? 0);
  return clamp(bonus - penalty, -config.chemistryCap, config.chemistryCap);
}

export function relationshipRiskAdjuster(
  linksByPlayer: Record<string, RelationshipLink[]> | undefined,
  config: RelationshipConfig,
): number {
  if (!linksByPlayer) {
    return 0;
  }
  const total = Object.values(linksByPlayer).flat();
  const friendly = total.filter((link) => link.type === 'friendly').length;
  const tense = total.filter((link) => link.type === 'tense').length;
  return tense * (config.types.tense.riskIncrease ?? 0) -
    friendly * (config.types.friendly.riskReduction ?? 0);
}

export function relationshipFlags(
  linksByPlayer: Record<string, RelationshipLink[]> | undefined,
): { hasTenseRelationship: boolean; hasFriendlyRelationship: boolean; tenseCount: number; friendlyCount: number } {
  const total = Object.values(linksByPlayer ?? {}).flat();
  const tenseCount = total.filter((link) => link.type === 'tense').length;
  const friendlyCount = total.filter((link) => link.type === 'friendly').length;
  return {
    hasTenseRelationship: tenseCount > 0,
    hasFriendlyRelationship: friendlyCount > 0,
    tenseCount,
    friendlyCount,
  };
}

export function propagateMorale(
  team: Team,
  config: RelationshipConfig,
  seed: string,
): Team {
  if (!team.relationships) {
    return team;
  }
  const rng = createRng(deriveSeed(seed, `${team.teamId}:morale-propagation`));
  const byPlayer = new Map(team.roster.map((player) => [player.playerId, player]));
  return {
    ...team,
    roster: team.roster.map((player) => {
      const links = team.relationships?.[player.playerId] ?? [];
      if (links.length === 0) {
        return player;
      }
      const delta = links.reduce((sum, link) => {
        const target = byPlayer.get(link.toPlayerId);
        if (!target || rng.next() > 0.5) {
          return sum;
        }
        const share = link.type === 'friendly'
          ? config.moralePropagation.friendlyShare
          : link.type === 'tense' ? config.moralePropagation.tenseShare : 0;
        return sum + (target.morale - player.morale) * share / links.length;
      }, 0);
      return { ...player, morale: clamp(player.morale + delta, 0, 100) };
    }),
  };
}

export function selectLockerRoomEvent(input: {
  team: Team;
  values: EventContextValues;
  config: RelationshipConfig;
  rng: ReturnType<typeof createRng>;
}): GameEventDefinition | null {
  const flags = relationshipFlags(input.team.relationships);
  const chance = clamp(
    input.config.lockerRoomEventChanceBase +
      relationshipRiskAdjuster(input.team.relationships, input.config),
    0,
    1,
  );
  if (input.rng.next() >= chance) {
    return null;
  }
  const values = { ...input.values, ...flags } as EventContextValues;
  const candidates = input.config.events.filter((event) =>
    event.trigger.conditions.every((condition) => evaluateCondition(values, condition)));
  if (candidates.length === 0) {
    return null;
  }
  return candidates[input.rng.nextInt(0, candidates.length - 1)];
}
