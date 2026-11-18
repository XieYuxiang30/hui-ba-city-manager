import { isPlayerEligible } from './rosterData';
import type { Player, Team } from './types';

export function getAvailablePlayers(team: Team): Player[] {
  const available = team.roster.filter(
    (player) => player.injuredGamesRemaining <= 0 && isPlayerEligible(player.rosterInfo),
  );
  return available.length > 0 ? available : team.roster;
}

export function countInjuredPlayers(team: Team): number {
  return team.roster.filter((player) => player.injuredGamesRemaining > 0).length;
}

export function decrementInjuries(team: Team): Team {
  return {
    ...team,
    roster: team.roster.map((player) => ({
      ...player,
      injuredGamesRemaining: Math.max(0, player.injuredGamesRemaining - 1),
    })),
  };
}
