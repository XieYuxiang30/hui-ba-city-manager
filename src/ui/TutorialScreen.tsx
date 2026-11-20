import { useMemo, useState } from 'react';
import { matchPace, players, tactics } from '../config';
import {
  buildCounterHint, createTutorialSession, getTutorialStep, renderTutorialLabel,
} from '../engine/tutorial';
import { getSubSummary } from '../engine/subAttributes';
import { useGameStore } from '../store/gameStore';
import type { DefensiveTactic, OffensiveTactic } from '../engine/types';
import { Term } from './Glossary';
import { RadarChart } from './Charts';

function formatDelta(value: number): string {
  return `${value > 0 ? '+' : ''}${value.toFixed(2)}`;
}

export default function TutorialScreen() {
  const { tutorialActive, exitTutorial, completeTutorial } = useGameStore();
  const session = useMemo(() => createTutorialSession(), []);
  const [stepIndex, setStepIndex] = useState(0);
  const [quarterIndex, setQuarterIndex] = useState(0);
  const [offense, setOffense] = useState<OffensiveTactic>(session.config.homeTactics.offense);
  const [defense, setDefense] = useState<DefensiveTactic>(session.config.homeTactics.defense);
  const step = getTutorialStep(stepIndex);

  if (!tutorialActive || !step) {
    return null;
  }

  const at = (key: string, values: Record<string, string | number> = {}) =>
    renderTutorialLabel(session.config.labels[key] ?? key, values);
  const quarterScores = session.match.quarters;
  const currentQuarter = quarterScores[quarterIndex];
  const pace = matchPace.quarters[quarterIndex];
  const clutchEvents = (session.match.keyPossessions ?? []).filter((event) =>
    event.remainingSeconds <= (quarterIndex + 1) * 12 * 60 &&
    event.remainingSeconds > quarterIndex * 12 * 60);
  const opponentPlayers = [...session.away.roster]
    .sort((a, b) => b.usageWeight - a.usageWeight)
    .slice(0, 3);

  const next = () => {
    if (stepIndex >= session.config.steps.length - 1) {
      completeTutorial();
      return;
    }
    setStepIndex((index) => index + 1);
  };

  return (
    <div className="tutorial-screen">
      <header className="hero">
        <div>
          <span className="eyebrow">{session.config.title}</span>
          <h1>{session.config.labels[step.titleKey]}</h1>
          <p>{session.config.description}</p>
        </div>
        <button type="button" onClick={exitTutorial}>{session.config.exitLabel}</button>
      </header>

      <div className="tutorial-progress">
        {session.config.steps.map((item, index) => (
          <span key={item.stepId} className={index === stepIndex ? 'active' : index < stepIndex ? 'done' : ''}>
            {index + 1}
          </span>
        ))}
        <span className="muted">{at('stepCounter', { current: stepIndex + 1, total: session.config.steps.length })}</span>
      </div>

      <section className="panel tutorial-panel">
        <p>{step.body}</p>
        <ul className="tutorial-tips">
          {step.tips.map((tip) => <li key={tip}>{tip}</li>)}
        </ul>

        {step.stepId === 'lineup' && (
          <div className="two-col">
            <div>
              <h3>{at('startsTitle')}</h3>
              <div className="roster-card-list">
                {session.starters.home.map((player) => (
                  <article key={player.playerId} className="tutorial-player">
                    <strong>{player.playerId}</strong>
                    <span>{getSubSummary(player, players).headline}</span>
                    <RadarChart player={player} />
                  </article>
                ))}
              </div>
            </div>
            <div>
              <h3>{at('rotationTitle')}</h3>
              <p className="muted">
                {at('positionCheck', {
                  guard: session.positionCheck.counts.guard ?? 0,
                  forward: session.positionCheck.counts.forward ?? 0,
                  center: session.positionCheck.counts.center ?? 0,
                })}
              </p>
              <p className={session.positionCheck.valid ? 'success-text' : 'accent'}>
                {session.positionCheck.valid
                  ? at('positionValid', { modifier: formatDelta(session.positionCheck.efficiencyModifier) })
                  : at('positionInvalid', {
                    warning: session.positionCheck.warning ?? '',
                    modifier: formatDelta(session.positionCheck.efficiencyModifier),
                  })}
              </p>
              <p><Term term="外援注册名额" /> · {session.home.foreignRegisteredCount ?? 0}/{session.home.foreignQuota}</p>
            </div>
          </div>
        )}

        {step.stepId === 'tactics' && (
          <div className="two-col">
            <div>
              <label className="field">
                {at('offenseLabel')}
                <select value={offense} onChange={(event) => setOffense(event.target.value as OffensiveTactic)}>
                  {tactics.offenses.map((item) => <option key={item.id} value={item.id}>{item.label}</option>)}
                </select>
              </label>
              <label className="field">
                {at('defenseLabel')}
                <select value={defense} onChange={(event) => setDefense(event.target.value as DefensiveTactic)}>
                  {tactics.defenses.map((item) => <option key={item.id} value={item.id}>{item.label}</option>)}
                </select>
              </label>
            </div>
            <div>
              <p className="accent">
                {buildCounterHint(session.away.tactics.offense, defense, tactics, at('counterHint'))}
              </p>
              <p className="muted">
                {buildCounterHint(offense, session.away.tactics.defense, tactics, at('counterHint'))}
              </p>
              <table className="compact">
                <thead><tr><th>{at('offenseLabel')}</th>{tactics.defenses.map((item) => <th key={item.id}>{item.label}</th>)}</tr></thead>
                <tbody>
                  {tactics.offenses.map((item) => (
                    <tr key={item.id}>
                      <td>{item.label}</td>
                      {tactics.defenses.map((def) => (
                        <td key={def.id}>{tactics.offenseVsDefense[item.id][def.id]}</td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {step.stepId === 'scout' && (
          <div>
            <p><Term term="使用率" /> {at('scoutUsage')}</p>
            <p><Term term="位置适配" /> {at('scoutRole')}</p>
            <ul className="moment-list">
              {opponentPlayers.map((player) => (
                <li key={player.playerId}>
                  {getSubSummary(player, players).headline} · {at('usageRate')} {(player.usageWeight * 100).toFixed(1)}% ·
                  体力 {Math.round(player.fatigue)} / 士气 {Math.round(player.morale)}
                </li>
              ))}
            </ul>
          </div>
        )}

        {step.stepId === 'simulation' && (
          <div className="two-col">
            <div>
              <h3>{at('quarterTitle', { quarter: quarterIndex + 1 })}</h3>
              {currentQuarter && (
                <p className="accent">
                  {at('quarterScore', { home: currentQuarter.home, away: currentQuarter.away })}
                </p>
              )}
              <p className="muted">
                {at('paceHint', {
                  pace: pace.efficiencyWeight,
                  volatility: pace.volatilityScale,
                })}
              </p>
              <div className="button-row">
                {quarterScores.map((score, index) => (
                  <button
                    type="button"
                    key={score.quarter}
                    className={index === quarterIndex ? 'active' : ''}
                    onClick={() => setQuarterIndex(index)}
                  >
                    {at('quarterTitle', { quarter: score.quarter })}
                  </button>
                ))}
              </div>
            </div>
            <div>
              <p><Term term="关键回合" /> {at('clutchHint')}</p>
              <ul className="moment-list">
                {clutchEvents.map((event, index) => (
                  <li key={`${event.playerId}-${index}`}>{event.narrative}</li>
                ))}
                {clutchEvents.length === 0 && <li>{at('noData')}</li>}
              </ul>
              <p><Term term="垃圾时间" /></p>
            </div>
          </div>
        )}

        {step.stepId === 'review' && (
          <div className="two-col">
            <div>
              <h3>{at('briefingTitle')}</h3>
              <ul className="moment-list">
                {(session.match.briefing ?? []).map((line, index) => <li key={index}>{line}</li>)}
              </ul>
            </div>
            <div>
              <h3>{at('attributionTitle')}</h3>
              <ul className="moment-list">
                {session.attributions.map((item) => (
                  <li key={item.category}>
                    {at('attributionItem', { label: item.reason, delta: formatDelta(item.delta) })}
                  </li>
                ))}
              </ul>
              <p className="accent">{at('budgetDelta', { delta: formatDelta(session.economy.budget - session.home.budget) })}</p>
              <p><Term term="调节费" /></p>
            </div>
          </div>
        )}

        <div className="tutorial-nav">
          <button
            type="button"
            disabled={stepIndex === 0}
            onClick={() => setStepIndex((index) => Math.max(0, index - 1))}
          >
            {session.config.prevLabel}
          </button>
          <button type="button" className="primary" onClick={next}>
            {stepIndex === session.config.steps.length - 1 ? session.config.finishLabel : session.config.nextLabel}
          </button>
        </div>
      </section>

      {stepIndex === session.config.steps.length - 1 && (
        <section className="panel">
          <h2>{at('completedTitle')}</h2>
          <p>{at('completedText')}</p>
        </section>
      )}
    </div>
  );
}
