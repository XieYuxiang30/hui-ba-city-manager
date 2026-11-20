import { useEffect, useMemo, useState } from 'react';
import {
  achievements as achievementConfig, accessibility as accessibilityConfig,
  aiConfig, audio as audioConfig, contracts, difficulty as difficultyConfig,
  economy, facilities as facilityConfig, fanOperations, homeCourt, league, mediaRelations,
  players, recommendation, roster2026, seasonGoals as goalConfig, situations,
  tactics as tacticConfig, theme as themeConfig, tutorial as tutorialConfig,
} from '../config';
import { calculateTeamChemistry } from '../engine/chemistry';
import { FACILITY_TYPES, getUpgradeCost } from '../engine/facilities';
import { computeAwayAdaptation } from '../engine/homeCourt';
import { checkStarterPositions } from '../engine/positionRules';
import { getPlayoffFixture } from '../engine/playoffs';
import { getPositionLabel, resolveDisplayName } from '../engine/rosterData';
import { getSubSummary } from '../engine/subAttributes';
import { cityAccent, themeCopy } from '../engine/theme';
import { selectStarters } from '../engine/matchSimulator';
import type {
  DefensiveTactic, EventDimension, Match, OffensiveTactic, Player, PlayerChangeRecord,
  RoleType, StandingRow, Team,
} from '../engine/types';
import { buildCsvBundle, downloadCsv } from '../engine/csvExport';
import { listSlots } from '../engine/saveSlots';
import { useGameStore } from '../store/gameStore';
import { GlossaryPanel, GlossaryProvider, Term } from './Glossary';
import { AnalyticsPanel, CalendarPanel, SettingsPanel } from './EnhancedPanels';
import { RadarChart } from './Charts';
import TutorialScreen from './TutorialScreen';
import { CommentaryReplay, RecordsPanel, RelationshipsPanel, ShareCardButton } from './Phase2Panels';
import TuningPanel from './TuningPanel';
import {
  AppFrame, AttributionList, AttributeBar, EventOverlay, FinalScoreCards,
  HalfCourt, QuarterBars, SetupDetail, TacticCards,
} from './Shell';

const effectLabels: Record<EventDimension, string> = {
  budget: '预算',
  fanMood: '球迷情绪',
  cityBond: '城市联结',
  morale: '士气',
  fatigue: '疲劳',
  injuryRisk: '伤病风险',
  offense: '进攻效率',
  defense: '防守效率',
  attendance: '上座率',
  localShare: '本土占比',
  rivalryMod: '德比强度',
  climateMod: '气候影响',
  pressure: '主场压力',
  salaryUsed: '薪资占用',
  travelCost: '差旅成本',
};

function formatEffects(effects: Partial<Record<EventDimension, number>>): string {
  return Object.entries(effects)
    .filter(([, value]) => typeof value === 'number' && value !== 0)
    .map(([key, value]) => `${effectLabels[key as EventDimension] ?? key} ${value! > 0 ? '+' : ''}${value}`)
    .join(' · ');
}

const roleLabels = Object.fromEntries(
  Object.entries(players.roleTemplates).map(([role, template]) => [role, template.label]),
) as Record<RoleType, string>;

function displayPlayerName(player: Player, anonymize: boolean): string {
  return resolveDisplayName(player.rosterInfo, player.playerId, anonymize);
}

const attributeBars = [
  { key: 'off', label: '进攻' }, { key: 'def', label: '防守' }, { key: 'reb', label: '篮板' },
  { key: 'plm', label: '组织' }, { key: 'sta', label: '体能' }, { key: 'exp', label: '经验' },
  { key: 'pot', label: '潜力' },
] as const;

const statusLabels: Record<string, string> = {
  active: '在册', adjustedIn: '调整入队', adjustedOut: '调整离队', added: '增补', pendingConfirm: '待确认',
};

const timelineLabels: Record<string, string> = {
  rosterChange: '名单调整', devilActivation: '魔鬼主场', injuryWave: '伤病潮',
  eventChoice: '事件选择', playoffGame: '季后赛', garbageTime: '垃圾时间',
};

function PlayerCard({ player, anonymize }: { player: Player; anonymize: boolean }) {
  const info = player.rosterInfo;
  const name = displayPlayerName(player, anonymize);
  return (
    <article className="player-card">
      <div className="player-card-head">
        <span className="jersey">{info ? `#${info.number}` : '—'}</span>
        <div className="player-name-wrap">
          <strong className="player-name" title={name}>{name}</strong>
          <span className="player-sub">
            {roleLabels[player.roleType]} · {info ? getPositionLabel(info.position) : '—'} · {info ? `${info.heightCm}cm/${info.weightKg}kg` : '—'}
          </span>
        </div>
        <span className={`chip ${player.eligibility === 'foreign' ? 'chip-foreign' : ''}`}>
          {player.eligibility === 'foreign' ? '外援' : '本土'}
        </span>
        <span className={`chip ${info && info.rosterStatus !== 'active' ? 'chip-adjusted' : ''}`}>
          {info ? statusLabels[info.rosterStatus] ?? info.rosterStatus : '—'}
        </span>
      </div>
      <div className="attr-bars">
        {attributeBars.map(({ key, label }) => (
          <AttributeBar key={key} label={label} value={player.attributes[key]} />
        ))}
      </div>
      <div className="player-meta">
        <span>年薪 <b>{player.contract.annualSalary}</b></span>
        <span>疲劳 <b>{Math.round(player.fatigue)}</b></span>
        <span className={player.injuredGamesRemaining > 0 ? 'danger-text' : ''}>
          {player.injuredGamesRemaining > 0 ? `缺阵 ${player.injuredGamesRemaining} 场` : '健康'}
        </span>
        <span className="player-id">{player.playerId}</span>
      </div>
      <p className="scout-line">{getSubSummary(player, players).headline}</p>
    </article>
  );
}

function SetupScreen() {
  const {
    seed, teams, selectedTeamId, difficulty, effectiveSalaryCap, tutorialCompleted,
    setSeed, setDifficulty, selectTeam, startSeason, startTutorial,
  } = useGameStore();
  const [seedInput, setSeedInput] = useState(seed);
  const selected = teams.find((team) => team.teamId === selectedTeamId) ?? teams[0];
  const situation = selected.situationTag ? situations.profiles[selected.situationTag] : undefined;
  const aiProfile = aiConfig.strategies[selected.aiStrategy ?? 'balanced'];
  const goalLabels = (selected.seasonGoals ?? []).map((goalId) => goalConfig.goals[goalId]?.label ?? goalId);

  return (
    <div className="setup-screen">
      <header className="hero">
        <div>
          <span className="eyebrow">{league.name} · {league.seasonLabel} · 常规赛完整版</span>
          <h1>{themeConfig.copy.setupTitle}</h1>
          <p>{themeCopy('setupLead', { count: league.playoffs.qualifyingTeams })}</p>
        </div>
        <div className="seed-box">
          <label>随机种子<input value={seedInput} onChange={(event) => setSeedInput(event.target.value)} /></label>
          <div className="button-row">
            <button type="button" onClick={() => setSeed(seedInput)}>应用种子</button>
            <button type="button" onClick={() => {
              const next = Math.random().toString(36).slice(2, 10).toUpperCase();
              setSeedInput(next);
              setSeed(next);
            }}>随机开局</button>
          </div>
          <p className="muted">同一种子下球员属性、事件顺序与赛程分布可复现。</p>
          {!tutorialCompleted && (
            <button type="button" className="primary" onClick={startTutorial}>{tutorialConfig.entryLabel}</button>
          )}
        </div>
      </header>

      <section className="panel difficulty-panel">
        <div className="panel-heading">
          <h2>难度档位</h2>
          <span className="tag"><Term term="薪资软上限" /> {effectiveSalaryCap}</span>
        </div>
        <div className="button-row">
          {(Object.keys(difficultyConfig.levels) as Array<keyof typeof difficultyConfig.levels>).map((level) => (
            <button
              type="button"
              key={level}
              className={difficulty === level ? 'active' : ''}
              title={difficultyConfig.levels[level].description}
              onClick={() => setDifficulty(level)}
            >
              {difficultyConfig.levels[level].label}
            </button>
          ))}
        </div>
        <p className="muted">{difficultyConfig.levels[difficulty].description}</p>
      </section>

      <div className="setup-layout">
      <div className="team-grid">
        {teams.map((team) => {
          const profile = team.situationTag ? situations.profiles[team.situationTag] : undefined;
          const isDevil = team.city.homeCourtLevel.includes('魔鬼');
          return (
            <button
              type="button"
              key={team.teamId}
              className={`team-card ${team.teamId === selectedTeamId ? 'active' : ''} ${isDevil ? 'devil-team' : ''}`}
              style={{ borderLeftColor: cityAccent(team.city) }}
              aria-label={`${accessibilityConfig.ariaLabels.teamSelect}：${team.name}`}
              onClick={() => selectTeam(team.teamId)}
            >
              <span className="team-city">{team.city.name} · {team.city.region}</span>
              <strong>{team.name}</strong>
              <span className="tag">{profile?.label ?? team.city.homeCourtLevel}</span>
              <span className={`tag recommend-${team.recommendedFor ?? 'advanced'}`}>
                {recommendation.levels[team.recommendedFor ?? 'advanced'].label}
              </span>
              <div className="team-meta">
                <span>市场 {team.cityMarket}</span>
                <span>预算 {team.budget}</span>
                <span>薪资 {team.salaryUsed}/{effectiveSalaryCap}</span>
              </div>
              <p className="muted">{profile?.description ?? team.city.cultureTags.join(' / ')}</p>
              <p className="muted">{recommendation.reasonLabel}：{team.recommendationReason}</p>
            </button>
          );
        })}
      </div>

      <SetupDetail team={selected} goalLabels={goalLabels} />
      </div>
      <section className="panel setup-footer">
        <p className="muted">
          {situation?.label ?? '—'} · {aiProfile.label} ·
          {roleLabels.localCore} {selected.roster.filter((p) => p.roleType === 'localCore').length} ·
          外援 {selected.roster.filter((p) => p.eligibility === 'foreign').length}/{selected.foreignQuota}
        </p>
        <button type="button" className="primary large" aria-label={accessibilityConfig.ariaLabels.startSeason} onClick={startSeason}>进入常规赛</button>
      </section>
    </div>
  );
}

function RosterPanel({ team, anonymize }: { team: Team; anonymize: boolean }) {
  const effectiveSalaryCap = useGameStore((state) => state.effectiveSalaryCap);
  const starters = selectStarters(team, players, league);
  const starterIds = new Set(starters.map((player) => player.playerId));
  const rotation = [...team.roster]
    .filter((player) => !starterIds.has(player.playerId))
    .sort((a, b) => b.usageWeight - a.usageWeight)
    .slice(0, 5);
  const space = effectiveSalaryCap - team.salaryUsed;
  const positionCheck = checkStarterPositions(starters, players);
  const registered = team.foreignRegisteredCount ?? team.roster.filter((p) => p.eligibility === 'foreign').length;

  return (
    <section className="panel">
      <div className="panel-heading">
        <h2>阵容与薪资</h2>
        <span className="tag"><Term term="外援注册名额" /> {registered}/{team.foreignQuota} · 薪资空间 {space}</span>
      </div>
      {!positionCheck.valid && (
        <p className="accent"><Term term="位置适配" />警告：后卫 {positionCheck.counts.guard} / 前锋 {positionCheck.counts.forward} / 中锋 {positionCheck.counts.center}（{positionCheck.warning}），效率修正 {positionCheck.efficiencyModifier}，适配度 {positionCheck.averageFit.toFixed(2)}。</p>
      )}
      <p className="muted">球员姓名以大字显示在卡片顶部；七维属性用进度条与雷达图展示，开关仅影响展示层姓名。</p>
      <HalfCourt team={team} starters={starters} anonymize={anonymize} />
      <div className="foreign-slots" aria-label={themeConfig.copy.foreignSlots}>
        {Array.from({ length: team.foreignQuota }, (_, index) => (
          <span key={index} className={`foreign-slot ${index < registered ? 'filled' : ''}`}>
            {index < registered ? themeCopy('slotRegistered', { count: index + 1, total: team.foreignQuota }) : themeConfig.copy.slotEmpty}
          </span>
        ))}
      </div>
      {starters[0] && <RadarChart player={starters[0]} />}
      <RelationshipsPanel team={team} />
      <div className="two-col roster-groups">
        <div>
          <h3>首发 5 人</h3>
          <div className="roster-card-list">
            {starters.map((player) => <PlayerCard key={player.playerId} player={player} anonymize={anonymize} />)}
          </div>
        </div>
        <div>
          <h3>主要轮换</h3>
          <div className="roster-card-list">
            {rotation.map((player) => <PlayerCard key={player.playerId} player={player} anonymize={anonymize} />)}
          </div>
        </div>
      </div>
    </section>
  );
}

function StaffPanel({ team }: { team: Team }) {
  const entry = roster2026.teams.find((item) => item.teamId === team.teamId);
  const changes = entry?.changes ?? [];
  return (
    <section className="panel">
      <div className="panel-heading">
        <h2>球队信息与名单版本</h2>
        <span className="tag">{team.rosterVersion ?? 'abstract-v1'}</span>
      </div>
      <p className="muted">领队：{team.staff?.leader ?? '—'} · 主教练：{team.staff?.headCoach ?? '—'} · 队医：{team.staff?.doctor ?? '—'}</p>
      <p className="muted">助理教练：{team.staff?.assistantCoaches.join('、') || '—'} · 工作人员：{team.staff?.staff.join('、') || '—'}</p>
      <p className="muted">名单来源：{entry?.inheritedFrom ?? '2026 调整名单'} · 调整记录 {changes.length} 条</p>
      {changes.length > 0 && (
        <ul className="moment-list">
          {changes.map((change, index) => (
            <li key={`${change.type}-${index}`}>
              {change.type === 'replace'
                ? `${change.outPlayerName} → ${change.inPlayerName}`
                : change.type === 'add'
                  ? `新增 ${change.inPlayerName}`
                  : `离队 ${change.outPlayerName}`}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

function PreMatchPanel({ anonymize }: { anonymize: boolean }) {
  const {
    teams, selectedTeamId, schedule, currentRound, tactics, setTactic, prepareMatch,
    stage, playoffSeries, playoffRoundIndex, matches, mediaChoice, setMediaChoice, aiState,
  } = useGameStore();
  const playoffFixture = stage === 'playoff'
    ? playoffSeries
      .filter((series) => series.round === playoffRoundIndex && !series.completed)
      .map((series) => getPlayoffFixture(series, league))
      .find((item) => item.homeTeamId === selectedTeamId || item.awayTeamId === selectedTeamId)
    : undefined;
  const fixture = stage === 'playoff'
    ? playoffFixture
    : schedule[currentRound - 1]?.find(
      (item) => item.homeTeamId === selectedTeamId || item.awayTeamId === selectedTeamId,
    );
  const team = teams.find((item) => item.teamId === selectedTeamId);
  const opponent = teams.find((item) => item.teamId === (fixture?.homeTeamId === selectedTeamId ? fixture?.awayTeamId : fixture?.homeTeamId));
  if (!fixture || !team || !opponent) {
    return <section className="panel empty">当前轮次没有可安排的比赛。</section>;
  }
  const isHome = fixture.homeTeamId === selectedTeamId;
  const weakness = Object.entries(tacticConfig.roleDefenseWeight[opponent.tactics.defense])
    .sort((a, b) => a[1] - b[1])[0][0];
  const suggestion = Object.entries(tacticConfig.offenseVsDefense[opponent.tactics.offense])
    .sort((a, b) => b[1] - a[1])[0][0] as DefensiveTactic;
  const chemistry = calculateTeamChemistry(team, players);
  const adaptation = computeAwayAdaptation(team, homeCourt);
  const scoutNotes = [...opponent.roster]
    .sort((a, b) => b.usageWeight - a.usageWeight)
    .slice(0, 2)
    .map((player) => {
      const summary = getSubSummary(player, players);
      const info = player.rosterInfo;
      const profile = info
        ? `${getPositionLabel(info.position)} · ${info.heightCm}cm/${info.weightKg}kg · ${info.isRegisteredForeign ? '注册外援' : '本土注册'}`
        : '抽象阵容';
      return {
        id: player.playerId,
        text: `${displayPlayerName(player, anonymize)}：${profile}；${summary.headline} · ${summary.mentalNote}` +
          `；体力 ${Math.round(player.fatigue)} / 士气 ${Math.round(player.morale)} / ` +
          `${player.injuredGamesRemaining > 0 ? `缺阵 ${player.injuredGamesRemaining} 场` : '健康'}`,
      };
    });
  const opponentMatches = matches
    .filter((match) => match.homeTeamId === opponent.teamId || match.awayTeamId === opponent.teamId)
    .slice(-3)
    .reverse();
  const trendText = opponentMatches.length === 0
    ? '暂无已完成比赛'
    : opponentMatches.map((match) => {
      const isHome = match.homeTeamId === opponent.teamId;
      const diff = isHome ? match.homeScore - match.awayScore : match.awayScore - match.homeScore;
      return `${match.winnerTeamId === opponent.teamId ? '胜' : '负'} ${diff >= 0 ? '+' : ''}${diff}`;
    }).join('、');
  const splitText = (isHome: boolean): string => {
    const list = matches.filter((match) =>
      (isHome ? match.homeTeamId : match.awayTeamId) === opponent.teamId);
    if (list.length === 0) {
      return '暂无样本';
    }
    const wins = list.filter((match) => match.winnerTeamId === opponent.teamId).length;
    const diff = list.reduce((sum, match) => sum +
      (isHome ? match.homeScore - match.awayScore : match.awayScore - match.homeScore), 0);
    return `${wins}胜${list.length - wins}负 · 场均净胜 ${(diff / list.length).toFixed(1)}`;
  };

  return (
    <section className="panel">
      <div className="panel-heading">
        <div>
          <span className="tag">
            {stage === 'playoff' ? `${league.playoffs.roundNames[playoffRoundIndex - 1]} · ` : `第 ${currentRound} 轮 · `}
            {isHome ? '主场' : '客场'}
          </span>
          <h2>{team.name} vs {opponent.name}</h2>
          <p className="muted">对手策略：{aiConfig.strategies[opponent.aiStrategy ?? 'balanced'].label} · {aiConfig.strategies[opponent.aiStrategy ?? 'balanced'].description}</p>
          {aiState.targeting.active && (
            <div className="targeting-banner">
              <strong>针对性调整</strong>
              <span>{aiState.targeting.marker}</span>
              {aiState.targeting.notes.map((note, index) => <p key={index}>{note}</p>)}
            </div>
          )}
          {aiState.derbyNotes.map((note, index) => <p className="accent" key={index}>{note}</p>)}
        </div>
        <button type="button" className="primary" aria-label={accessibilityConfig.ariaLabels.prepareMatch} onClick={prepareMatch}>赛前准备并开赛</button>
      </div>
      <div className="two-col">
        <div>
          <h3>赛前决策</h3>
          <TacticCards />
          <label className="field">
            进攻重心
            <select value={tactics.offense} onChange={(event) => setTactic({ offense: event.target.value as OffensiveTactic })}>
              {tacticConfig.offenses.map((item) => <option key={item.id} value={item.id}>{item.label}</option>)}
            </select>
          </label>
          <label className="field">
            防守策略
            <select value={tactics.defense} onChange={(event) => setTactic({ defense: event.target.value as DefensiveTactic })}>
              {tacticConfig.defenses.map((item) => <option key={item.id} value={item.id}>{item.label}</option>)}
            </select>
          </label>
          <div className="media-choice">
            <h4>赛前发布会</h4>
            <div className="button-row">
              {mediaRelations.options.map((option) => (
                <button type="button" key={option.id}
                  className={mediaChoice === option.id ? 'active' : ''}
                  title={option.description}
                  onClick={() => setMediaChoice(option.id)}>
                  {option.label}
                </button>
              ))}
            </div>
            <p className="muted">通过士气与球迷情绪间接影响比赛，不直接修改效率。</p>
          </div>
          <p className="muted"><Term term="化学反应" />：{chemistry.rating.toFixed(2)}（{chemistry.rating >= 0 ? '良好' : '需磨合'}）</p>
          <p className="muted"><Term term="差旅疲劳" />：{adaptation.toFixed(2)}（{adaptation >= 0 ? '适应良好' : '需警惕'}{isHome ? ' · 本场主场' : ''}）</p>
          <p className="muted">名单确认：注册外援 {team.foreignRegisteredCount ?? 0}/{team.foreignQuota} · 待确认 {team.roster.filter((player) => player.rosterInfo?.rosterStatus === 'pendingConfirm').length} 人不可出场</p>
        </div>
        <div className="scout">
          <h3>对手球探报告</h3>
          <div className="scout-section">
            <h4>战术画像</h4>
            <p>进攻重心：{opponent.tactics.offense} · 防守策略：{opponent.tactics.defense}（薄弱点：{weakness}）</p>
          </div>
          <div className="scout-section">
            <h4>最近 3 场趋势</h4>
            <p>{trendText}</p>
          </div>
          <div className="scout-section">
            <h4>关键球员状态</h4>
            <ul className="moment-list">
              {scoutNotes.map((note) => <li key={note.id}>{note.text}</li>)}
            </ul>
            <p>疲劳均值：{Math.round(opponent.roster.reduce((sum, p) => sum + p.fatigue, 0) / opponent.roster.length)} · 伤病缺阵：{opponent.roster.filter((p) => p.injuredGamesRemaining > 0).length} 人</p>
          </div>
          <div className="scout-section">
            <h4>主客场表现</h4>
            <p>主场：{splitText(true)}</p>
            <p>客场：{splitText(false)}</p>
          </div>
          <p className="accent">建议防守：{suggestion}</p>
        </div>
      </div>
    </section>
  );
}

function EventCard() {
  const { pendingEvent, resolveEvent } = useGameStore();
  const [snoozed, setSnoozed] = useState(false);
  if (!pendingEvent || snoozed) {
    return null;
  }
  return (
    <EventOverlay onLater={() => setSnoozed(true)}>
      <section className="panel event-card">
        <span className="tag">{pendingEvent.event.category} · {pendingEvent.phase === 'pre' ? '赛前' : '赛后'}事件</span>
        <h2>{pendingEvent.event.title}</h2>
        <p className="muted">基础效果：{formatEffects(pendingEvent.event.effects) || '无'}</p>
        <div className="option-grid">
          {pendingEvent.event.options.map((option) => (
            <button
              type="button"
              key={option.optionId}
              className="option"
              aria-label={`${accessibilityConfig.ariaLabels.eventChoice}：${option.label}`}
              onClick={() => resolveEvent(option.optionId)}
            >
              <strong>{option.label}</strong>
              <p>{option.description}</p>
              <span className="effect">{formatEffects(option.effects)}</span>
            </button>
          ))}
        </div>
      </section>
    </EventOverlay>
  );
}

function StatsTable({ team, stats }: { team: Team | undefined; stats: Match['playerStats'][string] }) {
  return (
    <div>
      <h3>{team?.name} 球员数据</h3>
      <table className="compact">
        <thead><tr><th>编号</th><th>得分</th><th>篮板</th><th>助攻</th><th>分钟</th><th><Term term="使用率" /></th></tr></thead>
        <tbody>
          {stats.map((stat) => (
            <tr key={stat.playerId}>
              <td className="mono">{stat.playerId}</td>
              <td>{stat.points}</td>
              <td>{stat.rebounds}</td>
              <td>{stat.assists}</td>
              <td>{stat.minutes}</td>
              <td>{(stat.usageShare * 100).toFixed(1)}%</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function ResultPanel() {
  const {
    teams, selectedTeamId, lastSettlement, advanceRound, currentRound, stage, prepareMatch, easterEggs,
  } = useGameStore();
  if (!lastSettlement) {
    return <section className="panel empty">尚无比赛结果。完成赛前准备后查看战报。</section>;
  }
  const { match, keyMoments, settlements } = lastSettlement;
  const nameMap = new Map(teams.map((team) => [team.teamId, team.name]));
  const selectedSettlement = settlements[selectedTeamId];
  const changes = new Map<string, PlayerChangeRecord>(selectedSettlement?.playerChanges.map((item) => [item.playerId, item]) ?? []);
  const findPlayerName = (playerId: string): string => {
    for (const team of teams) {
      const player = team.roster.find((item) => item.playerId === playerId);
      if (player) {
        return displayPlayerName(player, true);
      }
    }
    return playerId;
  };

  return (
    <section className="panel">
      <div className="panel-heading">
        <div>
          <span className="tag">第 {match.round} 轮战报</span>
          <h2>{nameMap.get(match.homeTeamId)} {match.homeScore} : {match.awayScore} {nameMap.get(match.awayTeamId)}</h2>
        </div>
        <button
          type="button"
          className="primary"
          onClick={stage === 'regular' ? advanceRound : prepareMatch}
          disabled={stage === 'finished'}
        >
          {stage === 'regular'
            ? (currentRound >= league.regularSeason.rounds ? '进入季后赛' : '进入下一轮')
            : '继续季后赛'}
        </button>
      </div>
      {lastSettlement.briefing && lastSettlement.briefing.length > 0 && (
        <div className="briefing">
          <h3>赛后简报</h3>
          <ol className="moment-list">
            {lastSettlement.briefing.map((line, index) => <li key={`${index}-${line}`}>{line}</li>)}
          </ol>
        </div>
      )}
      {match.garbageTime?.triggered && (
        <p className="accent">
          <Term term="垃圾时间" />：分差 {match.garbageTime.scoreDiff} 分、剩余 {Math.round(match.garbageTime.remainingSeconds / 60)} 分钟，
          {match.garbageTime.affectedPlayerIds.length} 名主力提前休息，
          {match.garbageTime.benchPlayerIds.map((id) => findPlayerName(id)).join('、')} 获得锻炼。
        </p>
      )}
      <div className="two-col">
        <div>
          <h3>四节比分与节奏</h3>
          <QuarterBars match={match} />
          <table className="compact">
            <thead><tr><th>节次</th><th>主队</th><th>客队</th><th>节奏</th><th>波动</th></tr></thead>
            <tbody>
              {match.quarters.map((quarter) => (
                <tr key={quarter.quarter}>
                  <td>第 {quarter.quarter} 节</td><td>{quarter.home}</td><td>{quarter.away}</td>
                  <td>{(match.details[match.homeTeamId]?.paceWeights?.[quarter.quarter - 1] ?? 1).toFixed(2)}</td>
                  <td>{(match.details[match.homeTeamId]?.quarterVolatility?.[quarter.quarter - 1] ?? 1).toFixed(2)}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <h3 className="spaced"><Term term="关键回合" /></h3>
          {match.keyPossessions && match.keyPossessions.length > 0 && (
            <ul className="moment-list clutch-list">
              {match.keyPossessions.map((event, index) => (
                <li key={`clutch-${index}`}>
                  {event.narrative}（效率修正 {(event.modifier * 100).toFixed(1)}%）
                </li>
              ))}
            </ul>
          )}
          <ul className="moment-list">{keyMoments.map((moment) => <li key={moment}>{moment}</li>)}</ul>
        </div>
        <div>
          <h3>疲劳与伤病变化</h3>
          <table className="compact">
            <thead><tr><th>球员</th><th>疲劳</th><th>士气</th><th>伤病</th></tr></thead>
            <tbody>
              {[...changes.entries()].map(([id, change]) => (
                <tr key={id}>
                  <td className="mono">{id}</td>
                  <td>{change.fatigueDelta > 0 ? '+' : ''}{change.fatigueDelta.toFixed(1)}</td>
                  <td>{change.moraleDelta > 0 ? '+' : ''}{change.moraleDelta.toFixed(1)}</td>
                  <td>{change.injured ? `缺阵 ${change.injuredGames} 场` : '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
      <div className="stats-grid">
        <StatsTable team={teams.find((team) => team.teamId === match.homeTeamId)} stats={match.playerStats[match.homeTeamId] ?? []} />
        <StatsTable team={teams.find((team) => team.teamId === match.awayTeamId)} stats={match.playerStats[match.awayTeamId] ?? []} />
      </div>
      {easterEggs[match.matchId] && (
        <p className="easter-egg">{easterEggs[match.matchId]}</p>
      )}
      <CommentaryReplay match={match} teams={teams} />
    </section>
  );
}

function StandingsPanel({ standings, compact = false }: { standings: StandingRow[]; compact?: boolean }) {
  const { teams } = useGameStore();
  const nameMap = new Map(teams.map((team) => [team.teamId, team.name]));
  return (
    <section className="panel">
      <div className="panel-heading">
        <h2>{compact ? '最终积分榜' : '积分榜'}</h2>
        <span className="tag">前 {league.playoffs.qualifyingTeams} 名晋级</span>
      </div>
      <table className="compact">
        <thead><tr><th>排名</th><th>球队</th><th>场次</th><th>胜</th><th>负</th><th>得分</th><th>失分</th><th>净胜分</th></tr></thead>
        <tbody>
          {standings.map((row) => (
            <tr key={row.teamId} className={row.rank <= league.playoffs.qualifyingTeams ? 'playoff-row' : ''}>
              <td>{row.rank}</td>
              <td>{nameMap.get(row.teamId) ?? row.teamId}</td>
              <td>{row.gamesPlayed}</td>
              <td>{row.wins}</td>
              <td>{row.losses}</td>
              <td>{row.pointsFor}</td>
              <td>{row.pointsAgainst}</td>
              <td>{row.pointDiff > 0 ? `+${row.pointDiff}` : row.pointDiff}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  );
}

function PlayoffPanel() {
  const { playoffSeries, playoffRoundIndex, teams, selectedTeamId, prepareMatch, pendingEvent } = useGameStore();
  const nameMap = new Map(teams.map((team) => [team.teamId, team.name]));
  const active = playoffSeries.filter((series) => series.round === playoffRoundIndex);
  const playerAlive = active.some((series) =>
    !series.completed &&
    (series.higherSeedId === selectedTeamId || series.lowerSeedId === selectedTeamId),
  );

  return (
    <section className="panel">
      <div className="panel-heading">
        <div>
          <span className="tag">三局两胜</span>
          <h2>季后赛对阵 · {league.playoffs.roundNames[playoffRoundIndex - 1]}</h2>
        </div>
        <button type="button" className="primary" onClick={prepareMatch} disabled={Boolean(pendingEvent)}>
          {playerAlive ? '推进我的系列赛' : '继续模拟季后赛'}
        </button>
      </div>
      {!playerAlive && <p className="muted">你的球队已结束本赛季，仍可继续推进剩余系列赛查看最终排名。</p>}
      <div className="bracket-grid">
        {playoffSeries.map((series) => (
          <div className={`bracket-card ${series.round === playoffRoundIndex ? 'active' : ''}`} key={series.seriesId}>
            <span className="tag">{series.roundName}</span>
            <p className={series.winnerTeamId === series.higherSeedId ? 'winner' : ''}>
              {nameMap.get(series.higherSeedId)} · {series.wins[series.higherSeedId]} 胜
            </p>
            <p className={series.winnerTeamId === series.lowerSeedId ? 'winner' : ''}>
              {nameMap.get(series.lowerSeedId)} · {series.wins[series.lowerSeedId]} 胜
            </p>
            <small>{series.completed ? `晋级：${nameMap.get(series.winnerTeamId ?? '') ?? '待定'}` : `${series.games.length + 1} / ${league.playoffs.homePattern.length} 场`}</small>
          </div>
        ))}
      </div>
    </section>
  );
}

function FinalPanel() {
  const { finalResult, teams, resetSeason, playoffChampionId, selectedTeamId, goalResults } = useGameStore();
  if (!finalResult) {
    return null;
  }
  const nameMap = new Map(teams.map((team) => [team.teamId, team.name]));
  const score = finalResult.scores.find((item) => item.teamId === selectedTeamId) ?? finalResult.scores[0];

  return (
    <section className="panel final-panel">
      <div className="panel-heading">
        <div>
          <span className="tag">赛季结算</span>
          <h2>{nameMap.get(playoffChampionId ?? '') ?? '未知'} 夺得总冠军</h2>
        </div>
        <button type="button" className="primary" onClick={resetSeason}>重新开始新赛季</button>
      </div>
      <FinalScoreCards scores={score ? finalResult!.scores : []} />
      <div className="final-score-grid">
        <div className="final-grade">
          <span>综合评级</span>
          <strong>{score.grade}</strong>
          <p>{score.comment}</p>
        </div>
        <div>
          <h3>三项评分 · {nameMap.get(score.teamId)}</h3>
          <table className="compact">
            <thead><tr><th>维度</th><th>得分</th></tr></thead>
            <tbody>
              <tr><td>战绩分</td><td>{score.record}</td></tr>
              <tr><td>运营健康</td><td>{score.operationHealth}</td></tr>
              <tr><td>城市联结</td><td>{score.cityBond}</td></tr>
              <tr><td>综合分</td><td>{score.total}</td></tr>
            </tbody>
          </table>
        </div>
        <div>
          <h3>关键数据</h3>
          <p className="muted">排名分 {score.breakdown.rankScore} · 季后赛分 {score.breakdown.playoffScore}</p>
          <p className="muted">薪资效率 {score.breakdown.salaryScore} · <Term term="调节费" />扣分后 {score.breakdown.taxScore}</p>
          <p className="muted">本土认同 {score.breakdown.localScore} · 主场文化 {score.breakdown.cultureScore}</p>
          <p className="muted">魔鬼激活 {score.breakdown.cultureDetails.devilActivations} 次 · 正向事件 {score.breakdown.cultureDetails.positiveEvents} 次</p>
          <p className="muted">薪资结构扣分 {score.breakdown.salaryStructurePenalty ?? 0} · 本土贡献加分 {score.breakdown.localContributionBonus ?? 0} · 成长加分 {score.breakdown.cityGrowthBonus ?? 0}</p>
        </div>
      </div>
      <div className="panel-block">
        <h3 className="spaced">赛季目标完成情况 · {nameMap.get(selectedTeamId)}</h3>
        <table className="compact">
          <thead><tr><th>目标</th><th>实际</th><th>要求</th><th>状态</th><th>奖励</th></tr></thead>
          <tbody>
            {(goalResults[selectedTeamId] ?? []).map((result) => (
              <tr key={result.goalId}>
                <td>{result.label}</td>
                <td>{result.actual}</td>
                <td>{result.comparator === 'gte' ? '≥' : '≤'} {result.target}</td>
                <td className={result.completed ? 'success-text' : 'danger-text'}>{result.completed ? '完成' : '未完成'}</td>
                <td>{result.completed ? `预算 +${result.budgetReward} / 评级 +${result.gradeBonus}` : '—'}</td>
              </tr>
            ))}
            {(goalResults[selectedTeamId] ?? []).length === 0 && (
              <tr><td colSpan={5}>暂无目标数据</td></tr>
            )}
          </tbody>
        </table>
        {score.breakdown.goalBonus ? (
          <p className="accent">目标评级加成：+{score.breakdown.goalBonus}（已计入综合分）</p>
        ) : null}
      </div>
      <div className="panel-block">
        <h3 className="spaced">{achievementConfig.ui.title}</h3>
        <RecordsPanel />
        <ShareCardButton />
      </div>
      {score.comments && (
        <div className="comment-grid">
          <div className="comment-card"><h4>战绩评语</h4><p>{score.comments.record}</p></div>
          <div className="comment-card"><h4>运营评语</h4><p>{score.comments.operationHealth}</p></div>
          <div className="comment-card"><h4>城市评语</h4><p>{score.comments.cityBond}</p></div>
        </div>
      )}
      <div className="panel-block">
        <h3 className="spaced">属性联动摘要</h3>
        <ul className="moment-list">
          <li>{score.breakdown.attributeSummary?.localCoreText ?? '本土核心发挥：数据不足'}</li>
          <li>{score.breakdown.attributeSummary?.foreignHardSolveText ?? '外援硬解效率：数据不足'}</li>
          <li>{score.breakdown.attributeSummary?.youngGrowthText ?? '年轻球员成长：数据不足'}</li>
        </ul>
      </div>
      {finalResult.timeline && finalResult.timeline.length > 0 && (
        <div className="season-timeline">
          <h3 className="spaced">赛季回顾时间线</h3>
          <ul>
            {finalResult.timeline.map((entry, index) => (
              <li key={`${entry.round}-${entry.type}-${index}`}>
                <span className="timeline-round">第 {entry.round} 轮</span>
                <strong>{timelineLabels[entry.type] ?? entry.type}</strong>
                <span>{entry.description}</span>
                <em>{entry.impact}</em>
              </li>
            ))}
          </ul>
        </div>
      )}
      <h3 className="spaced">全联盟评级</h3>
      <table className="compact">
        <thead><tr><th>球队</th><th>战绩</th><th>运营</th><th>城市</th><th>综合</th><th>评级</th></tr></thead>
        <tbody>
          {finalResult.scores.map((item) => (
            <tr key={item.teamId}>
              <td>{nameMap.get(item.teamId)}</td>
              <td>{item.record}</td>
              <td>{item.operationHealth}</td>
              <td>{item.cityBond}</td>
              <td>{item.total}</td>
              <td>{item.grade}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  );
}

function FinancePanel() {
  const { selectedTeamId, teams, finances, attributions, effectiveSalaryCap } = useGameStore();
  const selected = teams.find((team) => team.teamId === selectedTeamId);
  const snapshot = finances[selectedTeamId];
  if (!selected || !snapshot) {
    return null;
  }
  const items = [
    ['预算余额', snapshot.budget],
    ['球员工资（年度）', snapshot.salaryUsed],
    ['薪资空间', effectiveSalaryCap - snapshot.salaryUsed],
    ['调节费（本轮）', snapshot.luxuryTax ?? 0],
    ['门票收入（本轮）', snapshot.gateRevenue],
    ['赞助收入（本轮）', snapshot.sponsorIncome],
    ['客场差旅（本轮）', snapshot.travelCost ?? 0],
    ['净现金流（本轮）', snapshot.netCashFlow],
    ['季后赛分红', snapshot.playoffDividend ?? 0],
    ['上座率', ((snapshot.attendance ?? 0) * 100).toFixed(1) + '%'],
    ['本土出场占比', ((snapshot.localShare ?? 0) * 100).toFixed(1) + '%'],
  ];
  return (
    <section className="panel">
      <div className="panel-heading">
        <h2>财务面板 · {selected.name}</h2>
        <span className="tag">单位：{economy.currencyUnit}</span>
      </div>
      <div className="finance-grid">
        {items.map(([label, value]) => (
          <div className="finance-item" key={label}>
            <span>{label}</span>
            <strong>{value}</strong>
          </div>
        ))}
      </div>
      <AttributionList />
      {attributions.length > 0 && (
        <div className="panel-block">
          <h3 className="spaced">本轮变化归因</h3>
          <ul className="attribution-list">
            {attributions.map((item) => (
              <li key={item.category} title={item.factors.map((factor) => `${factor.name}: ${factor.value}`).join('\n')}>
                <strong>{item.category}</strong>
                <span>{item.delta >= 0 ? '+' : ''}{item.delta}</span>
                <em>{item.reason}</em>
                <small>{item.factors.map((factor) => `${factor.name}=${factor.value}`).join(' · ')}</small>
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}

function FacilitiesPanel() {
  const {
    teams, selectedTeamId, upgradeFacility, facilityCooldown,
  } = useGameStore();
  const team = teams.find((item) => item.teamId === selectedTeamId);
  if (!team) {
    return null;
  }
  return (
    <section className="panel">
      <div className="panel-heading">
        <h2>球场设施</h2>
        <span className="tag">预算 {Math.round(team.budget)} · 升级冷却 {facilityCooldown} 轮</span>
      </div>
      <div className="comment-grid">
        {FACILITY_TYPES.map((type) => {
          const definition = facilityConfig.types[type];
          const level = team.facilities?.[type] ?? 0;
          const cost = getUpgradeCost(team.facilities, type, facilityConfig);
          return (
            <div className="comment-card" key={type}>
              <h4>{definition.label} · Lv.{level}</h4>
              <p>{definition.description}</p>
              <p>下一级成本：{cost ?? '已满级'}</p>
              <button type="button" onClick={() => upgradeFacility(type)}
                disabled={facilityCooldown > 0 || cost === null || team.budget < (cost ?? 0)}>
                升级
              </button>
            </div>
          );
        })}
      </div>
    </section>
  );
}

function FanOperationsPanel() {
  const {
    teams, selectedTeamId, runFanOperation, fanCooldowns, fanUses,
  } = useGameStore();
  const team = teams.find((item) => item.teamId === selectedTeamId);
  if (!team) {
    return null;
  }
  return (
    <section className="panel">
      <div className="panel-heading">
        <h2>球迷运营</h2>
        <span className="tag">球迷情绪 {Math.round(team.fanMood)} · 城市联结 {Math.round(team.cityBond)}</span>
      </div>
      <div className="comment-grid">
        {fanOperations.operations.map((operation) => (
          <div className="comment-card" key={operation.id}>
            <h4>{operation.label} · 冷却 {fanCooldowns[operation.id] ?? 0} 轮</h4>
            <p>{operation.description}</p>
            <p>成本 {operation.cost} · 已使用 {fanUses[operation.id] ?? 0} 次（效果递减）</p>
            <button type="button" onClick={() => runFanOperation(operation.id)}
              disabled={(fanCooldowns[operation.id] ?? 0) > 0 || team.budget < operation.cost}>
              执行
            </button>
          </div>
        ))}
      </div>
    </section>
  );
}

function ContractsPanel() {
  const {
    teams, selectedTeamId, negotiateRenewal, buyoutPlayer,
  } = useGameStore();
  const team = teams.find((item) => item.teamId === selectedTeamId);
  if (!team) {
    return null;
  }
  const offers = team.renewalOffers ?? [];
  return (
    <section className="panel">
      <div className="panel-heading">
        <h2>续约与合同</h2>
        <span className="tag">核心窗口：第 {contracts.renewalRound} 轮后</span>
      </div>
      {offers.length === 0 && <p className="muted">尚未开启续约窗口。</p>}
      {offers.map((offer) => {
        const player = team.roster.find((item) => item.playerId === offer.playerId);
        if (!player) {
          return null;
        }
        return (
          <div className="comment-card spaced" key={offer.playerId}>
            <h4>{offer.playerId} · 要价 {offer.askingSalary} · {offer.status}</h4>
            <p>当前薪资 {player.contract.annualSalary} · 潜力 {player.attributes.pot} · 士气 {Math.round(player.morale)}</p>
            {offer.status === 'pending' && (
              <div className="button-row">
                <button type="button" onClick={() => negotiateRenewal(offer.playerId, 'accept')}>接受要价</button>
                <button type="button" onClick={() => negotiateRenewal(offer.playerId, 'press')}>压价</button>
                <button type="button" onClick={() => negotiateRenewal(offer.playerId, 'defer')}>推迟</button>
              </div>
            )}
          </div>
        );
      })}
      <h3 className="spaced">外援买断</h3>
      {team.roster.filter((player) => player.eligibility === 'foreign').map((player) => (
        <div className="comment-card spaced" key={player.playerId}>
          <h4>{player.playerId} · 买断成本 {player.contract.buyoutCost}</h4>
          <p>释放薪资 {player.contract.annualSalary}，球迷情绪小幅下降</p>
          <button type="button" onClick={() => buyoutPlayer(player.playerId)}>买断</button>
        </div>
      ))}
    </section>
  );
}

function GoalsPanel() {
  const { goalResults, selectedTeamId, teams } = useGameStore();
  const results = goalResults[selectedTeamId] ?? [];
  const goals = teams.find((team) => team.teamId === selectedTeamId)?.seasonGoals ?? [];
  return (
    <section className="panel">
      <div className="panel-heading">
        <h2>赛季目标</h2>
        <span className="tag">{results.filter((result) => result.completed).length}/{goals.length} 完成</span>
      </div>
      <ul className="goal-list">
        {results.map((result) => (
          <li key={result.goalId} className={result.completed ? 'success-text' : ''}>
            <strong>{result.label}</strong> · 当前 {result.actual} / 目标 {result.comparator === 'gte' ? '≥' : '≤'} {result.target}
            {result.completed ? ' · 已达标' : ' · 进行中'}
          </li>
        ))}
        {results.length === 0 && <li className="muted">赛季开始后显示目标进度。</li>}
      </ul>
    </section>
  );
}

function MarketPanel() {
  const {
    foreignMarket, teams, selectedTeamId, effectiveSalaryCap, currentRound,
    openForeignMarket, placeForeignBid, resolveForeignMarket,
  } = useGameStore();
  const [amounts, setAmounts] = useState<Record<string, string>>({});
  const team = teams.find((item) => item.teamId === selectedTeamId);
  if (!foreignMarket) {
    return (
      <section className="panel">
        <div className="panel-heading">
          <h2>外援市场</h2>
          <span className="tag">中期窗口 · 第 {aiConfig.market.openRound} 轮开启</span>
        </div>
        <p className="muted">多支 AI 球队会竞逐同一名外援，<Term term="外援溢价" />与薪资空间共同约束报价。</p>
        <button type="button" className="primary" onClick={openForeignMarket}>开启外援市场</button>
      </section>
    );
  }
  const nameMap = new Map(teams.map((item) => [item.teamId, item.name]));
  const space = Math.max(0, effectiveSalaryCap - (team?.salaryUsed ?? 0));
  return (
    <section className="panel">
      <div className="panel-heading">
        <h2>外援市场 · 第 {foreignMarket.round} 轮</h2>
        <span className="tag">你的薪资空间 {space}{foreignMarket.resolved ? ' · 已结算' : ''}</span>
      </div>
      <div className="market-grid">
        {foreignMarket.targets.map((target) => {
          const bids = foreignMarket.bids
            .filter((bid) => bid.targetId === target.targetId)
            .sort((a, b) => b.amount - a.amount);
          const result = foreignMarket.results.find((item) => item.targetId === target.targetId);
          return (
            <article className="market-card" key={target.targetId}>
              <h3>{target.label}</h3>
              <p className="muted">{roleLabels[target.roleType]} · 底价 {target.basePrice} · 期望年薪 {target.requestedSalary}</p>
              <p className="muted">七维摘要：进攻 {target.attributes.off} / 防守 {target.attributes.def} / 篮板 {target.attributes.reb}</p>
              <ul className="moment-list">
                {bids.map((bid, index) => (
                  <li key={`${bid.teamId}-${index}`}>
                    {nameMap.get(bid.teamId) ?? bid.teamId} 出价 {bid.amount}
                    {bid.affordable ? '' : '（超出薪资空间，无效）'}
                    {bid.teamId === selectedTeamId ? ' · 你的报价' : ''}
                  </li>
                ))}
                {bids.length === 0 && <li>尚无报价</li>}
              </ul>
              {result && <p className="accent">{result.note || '本轮未成交'}</p>}
              {!foreignMarket.resolved && currentRound >= foreignMarket.round && (
                <div className="button-row">
                  <input
                    type="number"
                    min={0}
                    value={amounts[target.targetId] ?? String(target.basePrice)}
                    onChange={(event) => setAmounts((previous) => ({
                      ...previous, [target.targetId]: event.target.value,
                    }))}
                  />
                  <button type="button" onClick={() => placeForeignBid(
                    target.targetId, Number(amounts[target.targetId] ?? target.basePrice),
                  )}>报价</button>
                </div>
              )}
            </article>
          );
        })}
      </div>
      {!foreignMarket.resolved && (
        <div className="button-row">
          <button type="button" className="primary" onClick={resolveForeignMarket}>结算外援市场</button>
        </div>
      )}
    </section>
  );
}

function SavePanel() {
  const {
    exportSave, importSave, replayLog, seed, difficulty,
    activeSlot, setActiveSlot, saveToCurrentSlot, loadFromCurrentSlot,
    autoSaveEnabled, toggleAutoSave, lastAutoSaveAt,
    teams, matches, financeHistory, standings, selectedTeamId,
  } = useGameStore();
  const [saveText, setSaveText] = useState('');
  const [message, setMessage] = useState('');
  const [replayIndex, setReplayIndex] = useState(0);
  const [slots, setSlots] = useState(() => listSlots());
  const entry = replayLog[Math.min(replayIndex, Math.max(0, replayLog.length - 1))];
  const refreshSlots = () => setSlots(listSlots());
  const exportCsv = () => {
    const files = buildCsvBundle({
      teams, matches, financeHistory, replayLog, standings, selectedTeamId, seed,
    } as never);
    files.forEach(downloadCsv);
    setMessage(`已导出 ${files.length} 个 CSV 文件`);
  };

  return (
    <section className="panel">
      <div className="panel-heading">
        <h2>存档与复盘</h2>
        <span className="tag">种子 {seed} · 难度 {difficultyConfig.levels[difficulty].label}</span>
      </div>
      <div className="two-col">
        <div>
          <h3>存档导出 / 导入</h3>
          <p className="muted">存档包含完整阵容、财务、事件链 flag、AI 状态与随机种子；导出同时写入 localStorage。</p>
          <div className="button-row">
            <button type="button" onClick={() => {
              setSaveText(exportSave());
              setMessage('已导出存档并写入本地存储');
            }}>导出存档</button>
            <button type="button" onClick={() => {
              try {
                importSave(saveText);
                setMessage('存档导入成功，可继续模拟');
              } catch (error) {
                setMessage(error instanceof Error ? error.message : '导入失败');
              }
            }}>导入存档</button>
          </div>
          <textarea
            className="save-textarea"
            value={saveText}
            placeholder="在此粘贴存档 JSON"
            onChange={(event) => setSaveText(event.target.value)}
          />
          <h3 className="spaced">存档槽</h3>
          <div className="button-row">
            {slots.map((item) => (
              <button
                type="button"
                key={item.slot}
                className={item.slot === activeSlot ? 'active' : ''}
                aria-pressed={item.slot === activeSlot}
                onClick={() => setActiveSlot(item.slot)}
              >
                槽 {item.slot}{item.save ? ` · 第 ${item.save.state.currentRound ?? 0} 轮` : ' · 空'}
              </button>
            ))}
          </div>
          <div className="button-row">
            <button type="button" onClick={() => {
              const ok = saveToCurrentSlot();
              refreshSlots();
              setMessage(ok ? '已另存到当前槽' : '存档失败');
            }}>另存当前槽</button>
            <button type="button" onClick={() => {
              const warnings = loadFromCurrentSlot();
              refreshSlots();
              setMessage(warnings.length > 0 ? warnings.join('；') : '已读取当前槽');
            }}>读取当前槽</button>
            <button type="button" aria-pressed={autoSaveEnabled} onClick={toggleAutoSave}>
              自动存档：{autoSaveEnabled ? '开' : '关'}
            </button>
          </div>
          <p className="muted">最近自动存档：{lastAutoSaveAt ?? '尚未触发'}</p>
          <h3 className="spaced">数据导出</h3>
          <button type="button" onClick={exportCsv}>导出 CSV（球员/比赛/财务/事件/积分榜）</button>
          {message && <p className="muted">{message}</p>}
        </div>
        <div>
          <h3>关键决策复盘</h3>
          <div className="button-row">
            <button type="button" disabled={replayLog.length === 0 || replayIndex <= 0}
              onClick={() => setReplayIndex((index) => Math.max(0, index - 1))}>上一步</button>
            <span className="tag">{replayLog.length === 0 ? 0 : replayIndex + 1}/{replayLog.length}</span>
            <button type="button" disabled={replayLog.length === 0 || replayIndex >= replayLog.length - 1}
              onClick={() => setReplayIndex((index) => Math.min(replayLog.length - 1, index + 1))}>下一步</button>
          </div>
          {entry ? (
            <article className="replay-card">
              <span className="tag">第 {entry.round} 轮 · {entry.type}</span>
              <h4>{entry.label}</h4>
              <p>{entry.detail}</p>
              <p className="muted">{entry.snapshot}</p>
            </article>
          ) : <p className="muted">暂无复盘节点。</p>}
          <ol className="replay-list">
            {replayLog.slice(-8).map((item, index) => (
              <li key={`${item.round}-${item.type}-${index}`}>
                <button type="button" onClick={() => setReplayIndex(Math.max(0, replayLog.length - 8 + index))}>
                  第 {item.round} 轮 · {item.label}
                </button>
              </li>
            ))}
          </ol>
        </div>
      </div>
    </section>
  );
}

function SeasonScreen({ view }: { view: string }) {
  const {
    seed, teams, selectedTeamId, currentRound, standings, lastSettlement,
    pendingEvent, eventLog, resetSeason, stage, playoffRoundIndex,
    regularSeasonComplete, audioEnabled, toggleAudio,
  } = useGameStore();
  const [anonymize, setAnonymize] = useState(true);
  const selected = teams.find((team) => team.teamId === selectedTeamId) ?? teams[0];
  const record = standings.find((row) => row.teamId === selectedTeamId);
  const played = useMemo(() => lastSettlement?.match.round ?? currentRound - 1, [lastSettlement, currentRound]);

  return (
    <div>
      <header className="season-header">
        <div>
          <span className="eyebrow">{league.name} · 种子 {seed}</span>
          <h1>
            {selected.name} · {stage === 'regular'
              ? `第 ${currentRound}/${league.regularSeason.rounds} 轮`
              : stage === 'playoff'
                ? `季后赛 ${league.playoffs.roundNames[playoffRoundIndex - 1]}`
                : '赛季结算'}
          </h1>
          <p><Term term="魔鬼主场" /> · {selected.city.homeCourtLevel} · 球迷情绪 {Math.round(selected.fanMood)} · <Term term="本土联结" /> {Math.round(selected.cityBond)} · 战绩 {record?.wins ?? 0}-{record?.losses ?? 0}</p>
        </div>
        <div className="season-actions">
          <button
            type="button"
            title={audioConfig.ui.placeholder}
            onClick={toggleAudio}
          >
            {audioConfig.ui.toggleLabel}：{audioEnabled ? audioConfig.ui.onLabel : audioConfig.ui.offLabel}
          </button>
          <button type="button" onClick={() => setAnonymize((value) => !value)}>{anonymize ? '匿名展示中' : '真实姓名展示中'}</button>
          <button type="button" onClick={resetSeason}>重开赛季</button>
        </div>
      </header>

      {regularSeasonComplete && stage !== 'finished' && (
        <section className="panel season-end">
          <h2>常规赛结束 · 季后赛开始</h2>
          <p>15 轮已全部完成，前 {league.playoffs.qualifyingTeams} 名进入三局两胜季后赛。</p>
        </section>
      )}

      {view === 'dashboard' && (
        <>
          {!pendingEvent && stage === 'regular' && <PreMatchPanel anonymize={anonymize} />}
          {!pendingEvent && stage === 'playoff' && (
            <>
              <PlayoffPanel />
              <PreMatchPanel anonymize={anonymize} />
            </>
          )}
          <GoalsPanel />
          <EventCard />
          <ResultPanel />
          <MarketPanel />
          {stage === 'finished' && <FinalPanel />}
          {played > 0 && (
            <section className="panel log-panel">
              <h3>事件与赛程日志</h3>
              <ul>{eventLog.slice(-8).reverse().map((entry, index) => <li key={`${entry}-${index}`}>{entry}</li>)}</ul>
            </section>
          )}
        </>
      )}
      {view === 'roster' && (
        <>
          <StaffPanel team={selected} />
          <RosterPanel team={selected} anonymize={anonymize} />
        </>
      )}
      {view === 'standings' && <StandingsPanel standings={standings} compact={stage === 'finished'} />}
      {view === 'finance' && <FinancePanel />}
      {view === 'facilities' && <FacilitiesPanel />}
      {view === 'fan' && <FanOperationsPanel />}
      {view === 'contracts' && <ContractsPanel />}
      {view === 'market' && <MarketPanel />}
      {view === 'save' && <SavePanel />}
      {view === 'calendar' && <CalendarPanel />}
      {view === 'analytics' && <AnalyticsPanel />}
      {view === 'glossary' && <GlossaryPanel />}
      {view === 'settings' && <SettingsPanel />}
      {view === 'records' && <RecordsPanel />}
      {import.meta.env.DEV && <TuningPanel />}
    </div>
  );
}

export default function App() {
  const { phase, tutorialActive } = useGameStore();
  const [view, setView] = useState('dashboard');
  const [ready, setReady] = useState(false);

  useEffect(() => {
    const timer = window.setTimeout(() => setReady(true), 120);
    return () => window.clearTimeout(timer);
  }, []);

  return (
    <>
      {!ready && (
        <div className="boot-screen" role="status" aria-live="polite">
          <div className="boot-spinner" aria-hidden="true" />
          <strong>徽BA：城市经理</strong>
          <span className="muted">正在载入球队与赛程…</span>
        </div>
      )}
      <GlossaryProvider>
        <AppFrame view={view} onNavigate={setView}>
          {tutorialActive
            ? <TutorialScreen />
            : phase === 'setup' ? <SetupScreen /> : <SeasonScreen view={view} />}
        </AppFrame>
      </GlossaryProvider>
    </>
  );
}
