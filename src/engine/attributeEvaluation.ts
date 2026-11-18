import type { AttributePerformanceSummary, Match, Team } from './types';

export function computeAttributeSummaries(
  matches: Match[],
  teams: Team[],
): Record<string, AttributePerformanceSummary> {
  const round = (value: number) => Number(value.toFixed(2));

  return Object.fromEntries(teams.map((team): [string, AttributePerformanceSummary] => {
    const roster = new Map(team.roster.map((player) => [player.playerId, player]));
    let totalMinutes = 0;
    let localMinutes = 0;
    let localDepthMinutes = 0;
    let coreMinutes = 0;
    let corePlmSum = 0;
    let coreExpSum = 0;
    let corePoints = 0;
    let foreignPoints = 0;
    let foreignRebounds = 0;
    let youngMinutes = 0;
    let youngPotSum = 0;

    matches.forEach((match) => {
      (match.playerStats[team.teamId] ?? []).forEach((stat) => {
        const player = roster.get(stat.playerId);
        if (!player) {
          return;
        }
        const minutes = stat.minutes;
        totalMinutes += minutes;
        if (player.eligibility === 'local') {
          localMinutes += minutes;
          if (player.roleType !== 'localCore' && player.roleType !== 'youngProspect') {
            localDepthMinutes += minutes;
          }
        }
        if (player.roleType === 'localCore') {
          coreMinutes += minutes;
          corePlmSum += minutes * player.attributes.plm;
          coreExpSum += minutes * player.attributes.exp;
          corePoints += stat.points;
        }
        if (player.eligibility === 'foreign') {
          foreignPoints += stat.points;
          foreignRebounds += stat.rebounds;
        }
        if (player.roleType === 'youngProspect') {
          youngMinutes += minutes;
          youngPotSum += minutes * player.attributes.pot;
        }
      });
    });

    const games = Math.max(1, matches.length);
    const minuteDivisor = totalMinutes > 0 ? totalMinutes : 1;
    const salaryTotal = team.roster.reduce((sum, player) => sum + player.contract.annualSalary, 0);
    const foreignSalary = team.roster
      .filter((player) => player.eligibility === 'foreign')
      .reduce((sum, player) => sum + player.contract.annualSalary, 0);
    const corePlm = coreMinutes > 0 ? corePlmSum / coreMinutes : 0;
    const coreExp = coreMinutes > 0 ? coreExpSum / coreMinutes : 0;
    const youngPot = youngMinutes > 0 ? youngPotSum / youngMinutes : 0;

    const summary: AttributePerformanceSummary = {
      teamId: team.teamId,
      localMinutesShare: localMinutes / minuteDivisor,
      localDepthMinutesShare: localDepthMinutes / minuteDivisor,
      localCorePlmExp: (corePlm + coreExp) / 2,
      localCorePoints: corePoints / games,
      foreignSalaryShare: salaryTotal > 0 ? foreignSalary / salaryTotal : 0,
      foreignOffRebImpact: (foreignPoints + foreignRebounds) / games,
      foreignPoints: foreignPoints / games,
      youngPotMinutes: youngPotSum / minuteDivisor,
      youngMinutesShare: youngMinutes / minuteDivisor,
      localCoreText: `本土核心发挥：组织 ${round(corePlm)} / 经验 ${round(coreExp)}，场均 ${round(corePoints / games)} 分`,
      foreignHardSolveText: `外援硬解效率：场均 ${round(foreignPoints / games)} 分 ${round(foreignRebounds / games)} 板，薪资占比 ${round((salaryTotal > 0 ? foreignSalary / salaryTotal : 0) * 100)}%`,
      youngGrowthText: `年轻球员成长：潜力 ${round(youngPot)} × 出场占比 ${round((youngMinutes / minuteDivisor) * 100)}%`,
    };
    return [team.teamId, summary];
  }));
}
