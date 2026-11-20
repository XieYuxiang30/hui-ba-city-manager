import { useEffect, useMemo, useState } from 'react';
import { accessibility, league, players, recommendation, visualization } from '../config';
import {
  applyAccessibility, defaultAccessibilityPrefs, loadAccessibilityPrefs,
  type AccessibilityPrefs,
} from '../engine/accessibility';
import { getSubSummary } from '../engine/subAttributes';
import { selectStarters } from '../engine/matchSimulator';
import {
  buildCalendarEntries, buildFinanceTrend, buildRankingTrend, getTravelTier, renderTemplate,
} from '../engine/visualization';
import { useGameStore } from '../store/gameStore';
import { HeatmapGrid, RadarChart, TrendChart } from './Charts';

const { labels, colors } = visualization;

export function CalendarPanel() {
  const { schedule, teams, selectedTeamId, currentRound } = useGameStore();
  const [selectedRound, setSelectedRound] = useState(currentRound);
  const entries = useMemo(() => buildCalendarEntries({
    schedule, teams, selectedTeamId,
  }), [schedule, teams, selectedTeamId]);
  const entry = entries.find((item) => item.round === selectedRound) ?? entries[0];
  const team = teams.find((item) => item.teamId === selectedTeamId);
  const opponent = teams.find((item) => item.teamId === entry?.opponentId);
  const opponentPlayers = opponent
    ? [...opponent.roster].sort((a, b) => b.usageWeight - a.usageWeight).slice(0, 3)
    : [];
  const travelTier = entry ? getTravelTier(entry.travelCostCoeff) : 'short';

  return (
    <section className="panel">
      <div className="panel-heading">
        <h2>{labels.calendarTitle}</h2>
        <span className="tag">{entries.length} / {league.regularSeason.rounds}</span>
      </div>
      <div className="calendar-grid">
        {entries.map((item) => (
          <button
            type="button"
            key={item.round}
            className={`calendar-cell ${item.round === selectedRound ? 'active' : ''}`}
            style={{ borderLeftColor: colors[`travel${travelTier === 'short' ? 'Short' : travelTier === 'medium' ? 'Medium' : 'Long'}`] }}
            onClick={() => setSelectedRound(item.round)}
          >
            <strong>{item.round}</strong>
            <span>{item.isHome ? labels.homeLabel : labels.awayLabel}</span>
            <small>{item.opponentName}</small>
            {item.isRivalry && <small className="marker">{labels.rivalryLabel}</small>}
            {item.isBackToBack && <small className="marker">{labels.backToBackLabel}</small>}
            {item.round < currentRound && <small className="muted">✓</small>}
          </button>
        ))}
      </div>
      {entry && opponent && (
        <div className="calendar-detail">
          <h3>{renderTemplate(labels.roundLabel, { round: entry.round })} · {entry.opponentName}</h3>
          <p className="muted">
            {entry.isHome ? labels.homeLabel : labels.awayLabel} · {labels.opponentLabel} {entry.opponentName} ·
            {labels.strengthLabel} {entry.opponentStrength}
          </p>
          <p className="muted">
            {labels.travelLabel} {entry.travelCostCoeff} · {labels.fatigueLabel} {entry.travelFatigue}
          </p>
          <ul className="moment-list">
            {opponentPlayers.map((player) => (
              <li key={player.playerId}>
                {getSubSummary(player, players).headline}
              </li>
            ))}
          </ul>
          <p className="muted">{team?.name}</p>
        </div>
      )}
    </section>
  );
}

export function AnalyticsPanel() {
  const {
    teams, selectedTeamId, rankingHistory, financeHistory, schedule, standings,
  } = useGameStore();
  const team = teams.find((item) => item.teamId === selectedTeamId) ?? teams[0];
  const starter = useMemo(() => selectStarters(team, players, league)[0], [team]);
  const ranking = buildRankingTrend(rankingHistory, selectedTeamId);
  const finance = buildFinanceTrend(financeHistory, selectedTeamId);
  const entries = useMemo(() => buildCalendarEntries({
    schedule, teams, selectedTeamId,
  }), [schedule, teams, selectedTeamId]);
  const series = [
    { key: 'gateRevenue', label: labels.gateRevenueLabel, color: colors.gateRevenue, values: finance.map((point) => point.gateRevenue) },
    { key: 'sponsorIncome', label: labels.sponsorIncomeLabel, color: colors.sponsorIncome, values: finance.map((point) => point.sponsorIncome) },
    { key: 'travelCost', label: labels.travelCostLabel, color: colors.travelCost, values: finance.map((point) => point.travelCost) },
    { key: 'luxuryTax', label: labels.luxuryTaxLabel, color: colors.luxuryTax, values: finance.map((point) => point.luxuryTax) },
  ];

  return (
    <section className="panel">
      <div className="panel-heading">
        <h2>{labels.analyticsTitle}</h2>
        <span className="tag">{team.name}</span>
      </div>
      <div className="analytics-grid">
        {starter && <RadarChart player={starter} />}
        <TrendChart
          title={labels.rankingTrendTitle}
          rounds={ranking.map((point) => point.round)}
          series={[{
            key: 'rank', label: labels.rankLabel, color: colors.ranking,
            values: ranking.map((point) => point.rank),
          }]}
          invert
          maxValue={teams.length}
        />
        <TrendChart
          title={labels.financeTrendTitle}
          rounds={finance.map((point) => point.round)}
          series={series}
        />
      </div>
      <HeatmapGrid entries={entries} />
      {ranking.length === 0 && <p className="muted">{labels.noData}</p>}
      {standings.length === 0 && <p className="muted">{labels.noData}</p>}
    </section>
  );
}

export function SettingsPanel() {
  const {
    tutorialCompleted, startTutorial, autoSaveEnabled, toggleAutoSave,
    exportSave, importSave,
  } = useGameStore();
  const [prefs, setPrefs] = useState<AccessibilityPrefs>(() => loadAccessibilityPrefs());
  const [saveText, setSaveText] = useState('');
  const [saveMessage, setSaveMessage] = useState('');
  useEffect(() => { applyAccessibility(prefs); }, [prefs]);
  const update = (patch: Partial<AccessibilityPrefs>) => setPrefs((current) => ({ ...current, ...patch }));
  return (
    <section className="panel">
      <div className="panel-heading">
        <h2>{labels.settingsTitle}</h2>
        <span className="tag">
          {tutorialCompleted ? labels.tutorialStatusDone : labels.tutorialStatusTodo}
        </span>
      </div>
      <p className="muted">{recommendation.levels.beginner.description}</p>
      <button type="button" className="primary" onClick={startTutorial}>
        {labels.tutorialReplay}
      </button>
      <h3 className="spaced">{accessibility.ui.sectionTitle}</h3>
      <div className="button-row">
        <button
          type="button"
          aria-pressed={prefs.highContrast}
          className={prefs.highContrast ? 'active' : ''}
          onClick={() => update({ highContrast: !prefs.highContrast })}
        >
          {accessibility.ui.highContrast}：{prefs.highContrast ? accessibility.ui.on : accessibility.ui.off}
        </button>
        <button
          type="button"
          aria-pressed={prefs.colorBlind}
          className={prefs.colorBlind ? 'active' : ''}
          onClick={() => update({ colorBlind: !prefs.colorBlind })}
        >
          {accessibility.ui.colorBlind}：{prefs.colorBlind ? accessibility.ui.on : accessibility.ui.off}
        </button>
        <label className="field">
          {accessibility.ui.fontSize}
          <select
            value={prefs.fontSize}
            onChange={(event) => update({ fontSize: event.target.value as AccessibilityPrefs['fontSize'] })}
          >
            {Object.keys(accessibility.fontSizes).map((size) => (
              <option key={size} value={size}>{size}</option>
            ))}
          </select>
        </label>
        <button type="button" onClick={() => setPrefs(defaultAccessibilityPrefs())}>{accessibility.ui.restoreDefault}</button>
      </div>
      <h3 className="spaced">{accessibility.ui.autoSave}</h3>
      <button type="button" aria-pressed={autoSaveEnabled} onClick={toggleAutoSave}>
        {accessibility.ui.autoSave}：{autoSaveEnabled ? accessibility.ui.on : accessibility.ui.off}
      </button>
      <h3 className="spaced">存档分享</h3>
      <p className="muted">导出后复制文本发给朋友；朋友粘贴到下方并导入即可继续同一进度。存档只保存在浏览器 localStorage，不上传任何数据。</p>
      <div className="button-row">
        <button
          type="button"
          aria-label={accessibility.ariaLabels.saveExport}
          onClick={() => {
            setSaveText(exportSave());
            setSaveMessage('已导出存档并写入 localStorage');
          }}
        >
          {accessibility.ariaLabels.saveExport}
        </button>
        <button
          type="button"
          aria-label={accessibility.ariaLabels.saveImport}
          onClick={() => {
            try {
              importSave(saveText);
              setSaveMessage('存档导入成功');
            } catch (error) {
              setSaveMessage(error instanceof Error ? error.message : '导入失败');
            }
          }}
        >
          {accessibility.ariaLabels.saveImport}
        </button>
      </div>
      <textarea
        className="save-textarea"
        value={saveText}
        placeholder="在此粘贴存档 JSON"
        onChange={(event) => setSaveText(event.target.value)}
      />
      {saveMessage && <p className="muted" role="status">{saveMessage}</p>}
      <p className="muted">{accessibility.ui.keyboardHint}</p>
    </section>
  );
}
