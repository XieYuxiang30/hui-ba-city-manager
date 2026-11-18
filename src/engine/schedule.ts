import type { RNG } from './rng';
import type { Schedule } from './types';

export function generateSchedule(teamIds: string[], rng: RNG, homeAwayFlipChance = 0): Schedule {
  if (teamIds.length < 2) {
    throw new Error('赛程生成至少需要两支球队');
  }
  if (teamIds.length % 2 !== 0) {
    throw new Error('当前单循环赛程生成器仅支持偶数支球队');
  }

  const shuffled = rng.shuffle(teamIds);
  const fixed = shuffled[0];
  const rotating = shuffled.slice(1);
  const rounds: Schedule = [];
  const totalTeams = shuffled.length;

  for (let roundIndex = 0; roundIndex < totalTeams - 1; roundIndex += 1) {
    const arrangement = [fixed, ...rotating];
    const fixtures = [];

    for (let pairIndex = 0; pairIndex < totalTeams / 2; pairIndex += 1) {
      const first = arrangement[pairIndex];
      const second = arrangement[totalTeams - 1 - pairIndex];
      let swap = (roundIndex + pairIndex) % 2 === 1;
      if (homeAwayFlipChance > 0 && rng.next() < homeAwayFlipChance) {
        swap = !swap;
      }
      const homeTeamId = swap ? second : first;
      const awayTeamId = swap ? first : second;
      fixtures.push({
        matchId: `R${roundIndex + 1}-M${pairIndex + 1}`,
        round: roundIndex + 1,
        homeTeamId,
        awayTeamId,
      });
    }

    rounds.push(fixtures);
    rotating.unshift(rotating.pop() as string);
  }

  return rounds;
}
