import { useMemo, useState } from 'react';
import {
  achievements as achievementConfig, audio as audioConfig, commentary as commentaryConfig,
  difficulty as difficultyConfig, league, relationshipsConfig, shareCard, teams as teamConfigs,
} from '../config';
import { filterAudioCues } from '../engine/commentary';
import { buildShareCardSvg } from '../engine/shareCard';
import { useGameStore } from '../store/gameStore';
import type { Match, Team } from '../engine/types';

export function CommentaryReplay({ match, teams }: { match: Match; teams: Team[] }) {
  const audioEnabled = useGameStore((state) => state.audioEnabled);
  const entries = match.commentary ?? [];
  const activeCueIds = new Set(filterAudioCues(match.audioCues ?? [], audioEnabled).map((cue) => cue.cueId));
  const [index, setIndex] = useState(0);
  const [quarterFilter, setQuarterFilter] = useState(0);
  const nameMap = useMemo(() => new Map(teams.map((team) => [team.teamId, team.name])), [teams]);
  const visible = quarterFilter === 0
    ? entries
    : entries.filter((entry) => entry.quarter === quarterFilter);
  const entry = visible[Math.min(index, Math.max(0, visible.length - 1))];
  const quarters = Array.from(new Set(entries.map((item) => item.quarter)));

  if (entries.length === 0) {
    return null;
  }
  return (
    <section className="panel commentary-panel">
      <div className="panel-heading">
        <h2>{commentaryConfig.ui.title}</h2>
        <span className="tag">{nameMap.get(match.homeTeamId)} {match.homeScore}:{match.awayScore} {nameMap.get(match.awayTeamId)}</span>
      </div>
      <div className="button-row">
        <button type="button" className={quarterFilter === 0 ? 'active' : ''} onClick={() => { setQuarterFilter(0); setIndex(0); }}>
          {commentaryConfig.ui.allLabel}
        </button>
        {quarters.map((quarter) => (
          <button
            type="button"
            key={quarter}
            className={quarterFilter === quarter ? 'active' : ''}
            onClick={() => { setQuarterFilter(quarter); setIndex(0); }}
          >
            {commentaryConfig.labels.quarter.replace('{quarter}', String(quarter))}
          </button>
        ))}
      </div>
      {entry && (
        <article className="commentary-current">
          <span className="tag">{commentaryConfig.labels.quarter.replace('{quarter}', String(entry.quarter))} · {entry.category}</span>
          <p>{entry.text}</p>
          {entry.audioCue && activeCueIds.has(entry.audioCue) && (
            <span className="muted">{audioConfig.ui.placeholder}：{entry.audioCue}</span>
          )}
        </article>
      )}
      <div className="button-row">
        <button type="button" disabled={index <= 0} onClick={() => setIndex((value) => Math.max(0, value - 1))}>{commentaryConfig.ui.prevLabel}</button>
        <button type="button" disabled={index >= visible.length - 1} onClick={() => setIndex((value) => value + 1)}>{commentaryConfig.ui.nextLabel}</button>
        <button type="button" onClick={() => setIndex(Math.max(0, visible.length - 1))}>{commentaryConfig.ui.skipLabel}</button>
        <span className="tag">{visible.length === 0 ? 0 : index + 1}/{visible.length}</span>
      </div>
      <ol className="commentary-list">
        {visible.map((item, itemIndex) => (
          <li key={`${item.quarter}-${itemIndex}`}>
            <button type="button" className={itemIndex === index ? 'active' : ''} onClick={() => setIndex(itemIndex)}>
              {item.text}
            </button>
          </li>
        ))}
      </ol>
    </section>
  );
}

export function RelationshipsPanel({ team }: { team: Team }) {
  const links = team.relationships ?? {};
  const counts = Object.values(links).flat().reduce((acc, link) => {
    acc[link.type] = (acc[link.type] ?? 0) + 1;
    return acc;
  }, {} as Record<string, number>);
  return (
    <section className="panel">
      <div className="panel-heading">
        <h2>{relationshipsConfig.ui.title}</h2>
        <span className="tag">友好 {counts.friendly ?? 0} / 中立 {counts.neutral ?? 0} / 紧张 {counts.tense ?? 0}</span>
      </div>
      <div className="relationship-grid">
        {team.roster.map((player) => (
          <article key={player.playerId} className="relationship-card">
            <strong className="mono">{player.playerId}</strong>
            <ul className="moment-list">
              {(links[player.playerId] ?? []).map((link) => (
                <li key={`${link.toPlayerId}-${link.type}`} className={`relation-${link.type}`}>
                  {link.label} · <span className="mono">{link.toPlayerId}</span>
                </li>
              ))}
              {(links[player.playerId] ?? []).length === 0 && <li>{relationshipsConfig.ui.noneLabel}</li>}
            </ul>
          </article>
        ))}
      </div>
      <p className="muted">{relationshipsConfig.ui.note}</p>
    </section>
  );
}

export function RecordsPanel() {
  const { achievements, records, teams, selectedTeamId } = useGameStore();
  const team = teams.find((item) => item.teamId === selectedTeamId);
  const unlockedIds = new Set(achievements.filter((item) => item.teamId === selectedTeamId).map((item) => item.id));
  const recordLabels = new Map(achievementConfig.records.map((item) => [item.key, item]));
  return (
    <section className="panel">
      <div className="panel-heading">
        <h2>{achievementConfig.ui.title}</h2>
        <span className="tag">{team?.name ?? ''} · {unlockedIds.size}/{achievementConfig.definitions.length}</span>
      </div>
      <div className="achievement-grid">
        {achievementConfig.definitions.map((definition) => {
          const unlocked = unlockedIds.has(definition.id);
          return (
            <article key={definition.id} className={`achievement-card ${unlocked ? 'unlocked' : ''}`}>
              <strong>{unlocked ? achievementConfig.ui.unlockedLabel : achievementConfig.ui.lockedLabel} · {definition.label}</strong>
              <p>{definition.description}</p>
            </article>
          );
        })}
      </div>
      <h3 className="spaced">{achievementConfig.ui.recordsTitle}</h3>
      <table className="compact">
        <thead><tr><th>纪录</th><th>数值</th></tr></thead>
        <tbody>
          {achievementConfig.records.map((definition) => (
            <tr key={definition.key}>
              <td>{definition.label}</td>
              <td>{definition.key === 'bestLocalShare'
                ? `${(records.bestLocalShare * 100).toFixed(1)}${definition.unit}`
                : `${records[definition.key as keyof typeof records]}${definition.unit}`}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className="muted">{recordLabels.size} 项纪录保存在本地存档，跨赛季保留。</p>
    </section>
  );
}

export function ShareCardButton() {
  const { teams, selectedTeamId, finalResult, matches, seasonStats, seed, difficulty, playoffSeries } = useGameStore();
  const [svg, setSvg] = useState<string | null>(null);
  const team = teams.find((item) => item.teamId === selectedTeamId);
  const score = finalResult?.scores.find((item) => item.teamId === selectedTeamId);
  if (!team) {
    return null;
  }
  const playoffRoundLabel = playoffSeries.some((series) =>
    series.higherSeedId === selectedTeamId || series.lowerSeedId === selectedTeamId)
    ? '已参与' : shareCard.variables.playoffRound;
  const generate = () => {
    const markup = buildShareCardSvg({
      config: shareCard,
      team,
      score,
      matches,
      stats: seasonStats[selectedTeamId],
      seed,
      difficultyLabel: difficultyConfig.levels[difficulty].label,
      seasonLabel: league.seasonLabel,
      playoffRoundLabel,
    });
    setSvg(markup);
  };
  const dataUrl = svg ? `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}` : '';
  return (
    <section className="panel">
      <button type="button" className="primary" onClick={generate}>{achievementConfig.ui.shareButton}</button>
      {svg && (
        <div className="share-card-preview">
          <img src={dataUrl} alt={`${team.name} ${shareCard.ui.altLabel}`} />
          <a className="button-link" href={dataUrl} download={`${teamConfigs.find((item) => item.teamId === selectedTeamId)?.name ?? 'team'}-share.svg`}>
            {shareCard.ui.exportLabel}
          </a>
        </div>
      )}
    </section>
  );
}
