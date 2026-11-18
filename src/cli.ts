import { cities, homeCourt, league, playerProgress, players, tactics, teams as teamConfigs } from './config';
import { assertValidAllConfig } from './config/validator';

assertValidAllConfig();
import { createMatchEnvironment, simulateMatch } from './engine/matchSimulator';
import { buildTeams } from './engine/playerGenerator';
import { createRng, deriveSeed } from './engine/rng';
import { buildSeasonSchedule, findTeamFixtures, simulateRegularSeason } from './engine/season';
import type { Match, PlayerGameStats, Team } from './engine/types';

const args = process.argv.slice(2);

function getArg(flag: string): string | undefined {
  const index = args.indexOf(flag);
  return index >= 0 ? args[index + 1] : undefined;
}

const seed = getArg('--seed') ?? league.seasonLabel;
const wantedTeamId = getArg('--team') ?? teamConfigs[0].teamId;
const includeSeason = args.includes('--season');

const allTeams = buildTeams({ seed, league, teamConfigs, cities, playerConfig: players });
const teamMap = new Map(allTeams.map((team) => [team.teamId, team]));
const selectedTeam = teamMap.get(wantedTeamId);
if (!selectedTeam) {
  throw new Error(`找不到球队 ${wantedTeamId}，可选：${allTeams.map((team) => team.teamId).join(', ')}`);
}

const schedule = buildSeasonSchedule(seed, allTeams);
const fixture = findTeamFixtures(schedule, selectedTeam.teamId)[0];
const home = teamMap.get(fixture.homeTeamId) as Team;
const away = teamMap.get(fixture.awayTeamId) as Team;
const match = simulateMatch({
  fixture,
  home,
  away,
  homeEnvironment: createMatchEnvironment(home, true),
  awayEnvironment: createMatchEnvironment(away, false),
  league,
  tacticsConfig: tactics,
  playerConfig: players,
  rng: createRng(deriveSeed(seed, fixture.matchId)),
  homeCourtConfig: homeCourt,
  playerProgress,
});

function printStats(team: Team | undefined, stats: PlayerGameStats[]): void {
  console.log(`\n[${team?.name ?? fixture.homeTeamId}] 球员数据`);
  console.log('编号 | 角色 | 得分 | 篮板 | 助攻 | 使用率');
  stats.forEach((stat) => {
    console.log(
      `${stat.playerId} | ${stat.roleType} | ${stat.points} | ${stat.rebounds} | ${stat.assists} | ${(stat.usageShare * 100).toFixed(1)}%`,
    );
  });
}

function printMatch(result: Match): void {
  const homeTeam = teamMap.get(result.homeTeamId);
  const awayTeam = teamMap.get(result.awayTeamId);
  const winner = result.winnerTeamId ? teamMap.get(result.winnerTeamId)?.name : '平局';
  console.log(`\n=== 单场模拟（种子 ${seed}，第 ${result.round} 轮）===`);
  console.log(`${homeTeam?.name} ${result.homeScore} : ${result.awayScore} ${awayTeam?.name}`);
  console.log(`胜者：${winner}`);
  console.log(`四节比分：${result.quarters.map((q) => `${q.home}-${q.away}`).join(' / ')}`);
  printStats(homeTeam, result.playerStats[result.homeTeamId] ?? []);
  printStats(awayTeam, result.playerStats[result.awayTeamId] ?? []);
}

printMatch(match);

if (includeSeason) {
  const season = simulateRegularSeason({ seed, league, teams: allTeams, tacticsConfig: tactics, playerConfig: players });
  console.log(`\n=== 常规赛积分榜（共 ${season.matches.length} 场）===`);
  console.log('排名 | 球队 | 胜-负 | 得分 | 失分 | 净胜分');
  season.standings.forEach((row) => {
    console.log(
      `${row.rank} | ${teamMap.get(row.teamId)?.name ?? row.teamId} | ${row.wins}-${row.losses} | ${row.pointsFor} | ${row.pointsAgainst} | ${row.pointDiff > 0 ? `+${row.pointDiff}` : row.pointDiff}`,
    );
  });
}
