import { useEffect, useMemo, useState } from 'react';
import {
  accessibility, league, mediaRelations, playerAttributes, teams as teamConfigs, theme, tactics,
} from '../config';
import { applyTheme, attributeTone, cityAccent, themeCopy } from '../engine/theme';
import { getSubSummary } from '../engine/subAttributes';
import { selectStarters } from '../engine/matchSimulator';
import { checkStarterPositions } from '../engine/positionRules';
import { buildCounterHint } from '../engine/tutorial';
import { players } from '../config';
import { useGameStore } from '../store/gameStore';
import type { Match, Player, Team } from '../engine/types';

export function ThemeRoot() {
  const audioEnabled = useGameStore((state) => state.audioEnabled);
  useEffect(() => { applyTheme(theme, audioEnabled); }, [audioEnabled]);
  return null;
}

function trend(value: number, previous: number): string {
  if (value > previous) {
    return themeCopy('trendUp');
  }
  if (value < previous) {
    return themeCopy('trendDown');
  }
  return themeCopy('trendFlat');
}

export function TopStatusBar({ onNavigate }: { onNavigate: (view: string) => void }) {
  const {
    teams, selectedTeamId, standings, currentRound, stage, playoffRoundIndex,
    pendingEvent, facilityCooldown, autoSaveEnabled,
  } = useGameStore();
  const team = teams.find((item) => item.teamId === selectedTeamId) ?? teams[0];
  const config = teamConfigs.find((item) => item.teamId === selectedTeamId);
  const rank = standings.find((row) => row.teamId === selectedTeamId)?.rank ?? 0;
  const [todoOpen, setTodoOpen] = useState(false);
  const todoCount = useMemo(() => {
    const injured = team?.roster.filter((player) => player.injury > 0).length ?? 0;
    const facilityReady = currentRound >= (facilityCooldown ?? 0);
    return (pendingEvent ? 1 : 0) + (facilityReady ? 1 : 0) + (injured > 0 ? 1 : 0);
  }, [pendingEvent, facilityCooldown, currentRound, team]);
  const metrics = [
    { key: 'budget', label: theme.copy.budget, value: team?.budget ?? 0, max: league.salarySoftCap * 2, trend: trend(team?.budget ?? 0, config?.initialBudget ?? 0) },
    { key: 'salarySpace', label: theme.copy.salarySpace, value: (team ? league.salarySoftCap - team.salaryUsed : 0), max: league.salarySoftCap, trend: trend(league.salarySoftCap - (team?.salaryUsed ?? 0), league.salarySoftCap - (config?.initialSalaryUsed ?? 0)) },
    { key: 'fanMood', label: theme.copy.fanMood, value: team?.fanMood ?? 0, max: 100, trend: trend(team?.fanMood ?? 0, config?.initialFanMood ?? 0) },
    { key: 'cityBond', label: theme.copy.cityBond, value: team?.cityBond ?? 0, max: 100, trend: trend(team?.cityBond ?? 0, config?.initialCityBond ?? 0) },
  ];
  const roundText = stage === 'finished'
    ? theme.copy.topbarFinal
    : stage === 'playoff'
      ? themeCopy('topbarPlayoff', { round: playoffRoundIndex + 1 })
      : themeCopy('topbarRound', { round: currentRound, total: league.regularSeason.rounds });
  return (
    <header className="top-status-bar" aria-label={theme.copy.topbarTeam}>
      <div className="topbar-identity">
        <span className="topbar-city" style={{ color: cityAccent(team?.city) }}>{team?.city.name}</span>
        <strong>{themeCopy('topbarTeam', { team: team?.name ?? '', city: team?.city.region ?? '' })}</strong>
        <span className="mono">{roundText}</span>
        <span className="mono">#{rank || '—'}</span>
      </div>
      <div className="topbar-metrics">
        {metrics.filter((metric) => theme.statusBar.metrics.includes(metric.key)).map((metric) => (
          <div className="topbar-metric" key={metric.key}>
            <div className="topbar-metric-head">
              <span>{metric.label}</span>
              <b className="mono">{Math.round(metric.value)}</b>
              <small>{metric.trend}</small>
            </div>
            <div className="topbar-meter" role="meter" aria-valuenow={metric.value} aria-valuemax={metric.max} aria-label={metric.label}>
              <span style={{ width: `${Math.max(0, Math.min(100, (metric.value / metric.max) * 100))}%` }} />
            </div>
          </div>
        ))}
      </div>
      <div className="topbar-todo">
        <button
          type="button"
          aria-expanded={todoOpen}
          aria-label={themeCopy('topbarTodo', { count: todoCount })}
          onClick={() => setTodoOpen((open) => !open)}
        >
          {themeCopy('topbarTodo', { count: todoCount })}
          {todoCount > 0 && <i className="todo-dot" aria-hidden="true" />}
        </button>
        {todoOpen && (
          <div className="todo-popover">
            {pendingEvent && (
              <button type="button" onClick={() => { setTodoOpen(false); onNavigate('events'); }}>
                {themeCopy('topbarTodoEvent', { title: pendingEvent.event.title })}
              </button>
            )}
            {currentRound >= (facilityCooldown ?? 0) && (
              <button type="button" onClick={() => { setTodoOpen(false); onNavigate('facilities'); }}>
                {theme.copy.topbarTodoFacility}
              </button>
            )}
            {(team?.roster.filter((player) => player.injury > 0).length ?? 0) > 0 && (
              <button type="button" onClick={() => { setTodoOpen(false); onNavigate('roster'); }}>
                {themeCopy('topbarTodoInjury', { count: team!.roster.filter((player) => player.injury > 0).length })}
              </button>
            )}
            {todoCount === 0 && <p className="muted">{theme.copy.topbarTodoEmpty}</p>}
            <p className="muted mono">{theme.copy.autoSave}：{autoSaveEnabled ? theme.copy.onLabel : theme.copy.offLabel}</p>
          </div>
        )}
      </div>
    </header>
  );
}

export function SideNav({
  view, onNavigate, collapsed, onToggle,
}: {
  view: string;
  onNavigate: (view: string) => void;
  collapsed: boolean;
  onToggle: () => void;
}) {
  const pendingEvent = useGameStore((state) => state.pendingEvent);
  return (
    <nav className={`side-nav ${collapsed ? 'collapsed' : ''}`} aria-label={theme.copy.setupTitle}>
      <button type="button" className="nav-toggle" onClick={onToggle}>
        {collapsed ? theme.copy.navExpand : theme.copy.navCollapse}
      </button>
      {theme.navigation.map((item) => {
        const badge = item.id === 'events' && pendingEvent ? 1 : 0;
        return (
          <button
            type="button"
            key={item.id}
            className={`nav-item ${item.id === view ? 'active' : ''}`}
            aria-current={item.id === view ? 'page' : undefined}
            aria-label={item.label}
            title={item.label}
            onClick={() => onNavigate(item.id)}
          >
            <span className="nav-mark" aria-hidden="true" />
            {!collapsed && <span className="nav-label">{item.label}</span>}
            {badge > 0 && <span className="nav-badge" aria-label={themeCopy('topbarTodo', { count: badge })}>{badge}</span>}
          </button>
        );
      })}
      <p className="nav-mobile-notice">{theme.copy.mobileNotice}</p>
    </nav>
  );
}

export function AppFrame({
  view, onNavigate, children,
}: {
  view: string;
  onNavigate: (view: string) => void;
  children: React.ReactNode;
}) {
  const [collapsed, setCollapsed] = useState(false);
  const phase = useGameStore((state) => state.phase);
  return (
    <>
      <ThemeRoot />
      <TopStatusBar onNavigate={onNavigate} />
      <div className={`app-frame ${phase === 'season' ? '' : 'setup-frame'}`}>
        {phase === 'season' && (
          <SideNav view={view} onNavigate={onNavigate} collapsed={collapsed} onToggle={() => setCollapsed((value) => !value)} />
        )}
        <main className="app-main">{children}</main>
      </div>
    </>
  );
}

export function AttributeBar({ label, value }: { label: string; value: number }) {
  const tone = attributeTone(value);
  return (
    <div className="attr-item" title={`${label}: ${value}`}>
      <span className="attr-label">{label}</span>
      <span className="attr-value mono">{value}</span>
      <span className={`attr-track tone-${tone}`} role="meter" aria-label={label} aria-valuenow={value} aria-valuemin={0} aria-valuemax={100}>
        <span className="attr-fill" style={{ width: `${Math.max(0, Math.min(100, value))}%` }} />
      </span>
    </div>
  );
}

export function HalfCourt({ team, starters, anonymize }: { team: Team; starters: Player[]; anonymize: boolean }) {
  const check = checkStarterPositions(starters, playerAttributes);
  const slots = theme.copy.courtSlots.split('|');
  return (
    <section className="panel half-court-panel">
      <div className="panel-heading">
        <h2>{theme.copy.lineupTitle}</h2>
        <span className={`tag ${check.valid && check.counts.center > 0 ? '' : 'danger-text'}`}>
          {check.valid && check.counts.center > 0 ? `${starters.length}/5` : theme.copy.lineupEmpty}
        </span>
      </div>
      <div className="half-court" aria-label={theme.copy.lineupTitle}>
        {slots.map((slot, index) => {
          const player = starters[index];
          const invalid = index === slots.length - 1 && check.counts.center === 0;
          return (
            <div className={`court-spot ${invalid ? 'invalid' : ''}`} key={slot} style={{ color: cityAccent(team.city) }}>
              <span>{slot}</span>
              <strong className="mono">{player ? (anonymize ? player.playerId : getSubSummary(player, players).headline) : theme.copy.unknownLabel}</strong>
            </div>
          );
        })}
      </div>
    </section>
  );
}

export function QuarterBars({ match }: { match: Match }) {
  const max = Math.max(1, ...match.quarters.flatMap((quarter) => [quarter.home, quarter.away]));
  return (
    <section className="panel quarter-panel">
      <div className="panel-heading">
        <h2>{theme.copy.quarterTitle}</h2>
        <span className="mono">{match.homeScore} : {match.awayScore}</span>
      </div>
      <div className="quarter-bars" role="img" aria-label={`${theme.copy.quarterTitle} ${match.homeScore}:${match.awayScore}`}>
        {match.quarters.map((quarter) => (
          <div className="quarter-column" key={quarter.quarter}>
            <div className="quarter-stack">
              <span className="quarter-home" style={{ height: `${(quarter.home / max) * 100}%` }} title={`${theme.copy.homeLabel} ${quarter.home}`} />
              <span className="quarter-away" style={{ height: `${(quarter.away / max) * 100}%` }} title={`${theme.copy.awayLabel} ${quarter.away}`} />
            </div>
            <span className="mono">{quarter.quarter === match.quarters.length ? theme.copy.quarterFinal : quarter.quarter}</span>
          </div>
        ))}
      </div>
    </section>
  );
}

export function TacticCards() {
  const { tactics: selected, setTactic, mediaChoice, setMediaChoice } = useGameStore();
  const opponent = useGameStore((state) => state.teams[0]);
  return (
    <div className="tactic-cards">
      <div className="panel-heading"><h3>{theme.copy.tacticHint}</h3></div>
      <div className="tactic-options">
        {tactics.offenses.map((option) => (
          <button
            type="button"
            key={option.id}
            className={`tactic-card ${selected.offense === option.id ? 'active' : ''}`}
            aria-pressed={selected.offense === option.id}
            onClick={() => setTactic({ offense: option.id })}
          >
            <strong>{option.label}</strong>
            <span>{theme.copy.tacticHint}：{buildCounterHint(option.id, selected.defense, tactics, '{hint}').replace('{hint}', '')}</span>
          </button>
        ))}
      </div>
      <div className="tactic-options">
        {tactics.defenses.map((option) => (
          <button
            type="button"
            key={option.id}
            className={`tactic-card ${selected.defense === option.id ? 'active' : ''}`}
            aria-pressed={selected.defense === option.id}
            onClick={() => setTactic({ defense: option.id })}
          >
            <strong>{option.label}</strong>
            <span>{theme.copy.tacticHint}：{buildCounterHint(opponent.tactics.offense, option.id, tactics, '{hint}').replace('{hint}', '')}</span>
          </button>
        ))}
      </div>
      <div className="media-options">
        {mediaRelations.options.map((option) => {
          const positive = Object.values(option.effects).find((value) => value > 0) ?? 0;
          const negative = Object.values(option.effects).find((value) => value < 0) ?? 0;
          return (
            <button
              type="button"
              key={option.id}
              className={mediaChoice === option.id ? 'active' : ''}
              aria-pressed={mediaChoice === option.id}
              onClick={() => setMediaChoice(option.id as never)}
            >
              {option.label}
              <small>{themeCopy('mediaPositive', { text: `+${positive}` })} / {themeCopy('mediaNegative', { text: String(negative) })}</small>
            </button>
          );
        })}
      </div>
    </div>
  );
}

export function AttributionList({ compact = false }: { compact?: boolean }) {
  const attributions = useGameStore((state) => state.attributions);
  return (
    <section className="panel attribution-panel">
      <div className="panel-heading"><h2>{theme.copy.attributionTitle}</h2></div>
      <ul className="attribution-list">
        {attributions.map((item, index) => (
          <li key={`${item.category}-${index}`}>
            <strong>{item.reason}</strong>
            <span className="mono">{item.delta > 0 ? '+' : ''}{item.delta}</span>
            <span>{item.delta >= 0
              ? themeCopy('attributionUp', { factor: item.reason, value: item.delta })
              : themeCopy('attributionDown', { factor: item.reason, value: Math.abs(item.delta) })}</span>
            {!compact && <small>{item.category}</small>}
          </li>
        ))}
      </ul>
    </section>
  );
}

export function EventOverlay({ children, onLater }: { children: React.ReactNode; onLater: () => void }) {
  return (
    <div className="event-overlay" role="dialog" aria-modal="true">
      <div className="event-overlay-card">
        {children}
        <button type="button" onClick={onLater}>{theme.copy.eventLater}</button>
      </div>
    </div>
  );
}

export function MobileNotice() {
  return <p className="mobile-only-notice">{theme.copy.mobileNotice}</p>;
}

export function CityRadar({ team }: { team: Team }) {
  const axes = [
    { label: theme.copy.setupHomeProfile, value: team.city.marketSize },
    { label: theme.copy.fanMood, value: team.city.fanPassion },
    { label: theme.copy.derbyBanner, value: team.city.homeCourtPower },
    { label: theme.copy.salarySpace, value: 100 - team.city.awayPenalty },
  ];
  const points = axes.map((axis, index) => {
    const angle = (Math.PI * 2 * index) / axes.length - Math.PI / 2;
    return { ...axis, x: 70 + Math.cos(angle) * 50 * (axis.value / 100), y: 70 + Math.sin(angle) * 50 * (axis.value / 100) };
  });
  return (
    <svg className="city-radar" viewBox="0 0 140 140" role="img" aria-label={theme.copy.setupHomeProfile}>
      {points.map((point) => <line key={point.label} x1="70" y1="70" x2={point.x} y2={point.y} stroke="var(--t-color-grid)" />)}
      <polygon points={points.map((point) => `${point.x},${point.y}`).join(' ')} fill="var(--t-color-accent-soft)" stroke={cityAccent(team.city)} />
      {points.map((point) => <text key={`${point.label}-label`} x={point.x} y={point.y} fontSize="8" fill="var(--t-color-text-muted)">{point.label}</text>)}
    </svg>
  );
}

export function SetupDetail({ team, goalLabels }: { team: Team; goalLabels: string[] }) {
  const starterAverage = useMemo(() => {
    const starters = selectStarters(team, players, league);
    if (starters.length === 0) {
      return 0;
    }
    return Math.round(starters.reduce((sum, player) => sum + Object.values(player.attributes).reduce((a, b) => a + b, 0) / 7, 0) / starters.length);
  }, [team]);
  return (
    <section className="panel setup-detail">
      <div className="panel-heading">
        <h2>{team.name}</h2>
        <span className="tag" style={{ borderColor: cityAccent(team.city), color: cityAccent(team.city) }}>{team.city.homeCourtLevel}</span>
      </div>
      <div className="setup-detail-grid">
        <CityRadar team={team} />
        <ul className="setup-facts">
          <li>{theme.copy.setupStrength}<b className="mono">{starterAverage}</b></li>
          <li>{theme.copy.setupBudget}<b className="mono">{team.budget}</b></li>
          <li>{theme.copy.salarySpace}<b className="mono">{league.salarySoftCap - team.salaryUsed}</b></li>
        </ul>
      </div>
      <h3>{theme.copy.setupGoals}</h3>
      <ul className="goal-list">{goalLabels.map((label) => <li key={label}>{label}</li>)}</ul>
      <p className="muted">{theme.copy.setupReason}：{team.recommendationReason}</p>
    </section>
  );
}

export function FinalScoreCards({ scores }: { scores: Array<{ teamId: string; grade: string; total: number }> }) {
  return (
    <div className="final-score-cards">
      {[
        { key: 'record', label: theme.copy.scoreCardRecord },
        { key: 'operation', label: theme.copy.scoreCardOperation },
        { key: 'city', label: theme.copy.scoreCardCity },
      ].map((item) => (
        <article className="final-score-card" key={item.key}>
          <span>{item.label}</span>
          <strong className="mono">{scores.length ? scores[0].grade : '—'}</strong>
          <small className="mono">{scores.length ? scores[0].total.toFixed(1) : '—'}</small>
        </article>
      ))}
    </div>
  );
}

export function SettingsExtras() {
  const { audioEnabled, toggleAudio } = useGameStore();
  return (
    <div className="settings-extras">
      <label className="field">
        {accessibility.ui.fontSize}
        <select aria-label={accessibility.ui.fontSize} defaultValue="medium">
          {Object.keys(accessibility.fontSizes).map((size) => <option key={size} value={size}>{size}</option>)}
        </select>
      </label>
      <button type="button" aria-pressed={audioEnabled} onClick={toggleAudio}>
        {audioEnabled ? theme.copy.animationOff : theme.copy.animationOff}
      </button>
    </div>
  );
}
