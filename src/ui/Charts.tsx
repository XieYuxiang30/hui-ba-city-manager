import { useMemo } from 'react';
import { visualization } from '../config';
import { buildRadarSeries, renderTemplate } from '../engine/visualization';
import type { CalendarEntry, Player } from '../engine/types';

export function RadarChart({ player }: { player: Player }) {
  const { chart, colors } = visualization;
  const points = useMemo(() => buildRadarSeries(player), [player]);
  const centerX = chart.width / 2;
  const centerY = chart.height / 2;
  const radius = Math.min(centerX, centerY) - chart.padding;
  const axes = points.map((point, index) => {
    const angle = (Math.PI * 2 * index) / points.length - Math.PI / 2;
    return { ...point, angle, x: centerX + Math.cos(angle) * radius, y: centerY + Math.sin(angle) * radius };
  });
  const polygon = axes.map((axis) => {
    const value = Math.max(0, Math.min(chart.attributeMax, axis.value)) / chart.attributeMax;
    return `${centerX + Math.cos(axis.angle) * radius * value},${centerY + Math.sin(axis.angle) * radius * value}`;
  }).join(' ');
  const gridPolygons = Array.from({ length: chart.gridLevels }, (_, index) => {
    const ratio = (index + 1) / chart.gridLevels;
    return axes.map((axis) =>
      `${centerX + Math.cos(axis.angle) * radius * ratio},${centerY + Math.sin(axis.angle) * radius * ratio}`).join(' ');
  });

  return (
    <figure className="chart-figure">
      <figcaption>{visualization.labels.radarTitle} · {player.playerId}</figcaption>
      <svg viewBox={`0 0 ${chart.width} ${chart.height}`} className="chart-svg" role="img">
        {gridPolygons.map((polygonPoints, index) => (
          <polygon key={index} points={polygonPoints} fill="none" stroke={colors.radarGrid} />
        ))}
        {axes.map((axis) => (
          <line key={axis.key} x1={centerX} y1={centerY} x2={axis.x} y2={axis.y} stroke={colors.radarGrid} />
        ))}
        <polygon points={polygon} fill={colors.radarFill} stroke={colors.radarStroke} strokeWidth={visualization.thresholds.chartLineWidth} />
        {axes.map((axis) => (
          <text key={`${axis.key}-label`} x={axis.x} y={axis.y} fill={colors.axisText} fontSize="11" textAnchor="middle">
            {axis.label} {axis.value}
          </text>
        ))}
      </svg>
    </figure>
  );
}

export interface TrendSeries {
  key: string;
  label: string;
  color: string;
  values: number[];
}

export function TrendChart({
  rounds,
  series,
  maxValue,
  invert = false,
  title,
}: {
  rounds: number[];
  series: TrendSeries[];
  maxValue?: number;
  invert?: boolean;
  title: string;
}) {
  const { chart, colors } = visualization;
  const width = chart.width;
  const height = chart.height;
  const left = chart.padding;
  const top = chart.padding;
  const plotWidth = width - chart.padding * 2;
  const plotHeight = height - chart.padding * 2;
  const allValues = series.flatMap((item) => item.values).filter((value) => Number.isFinite(value));
  const upper = maxValue ?? Math.max(1, ...allValues);
  const lower = Math.min(0, ...allValues);
  const toX = (index: number) => left + (rounds.length <= 1 ? 0 : (plotWidth * index) / (rounds.length - 1));
  const toY = (value: number) => {
    const ratio = (value - lower) / Math.max(1, upper - lower);
    return top + plotHeight * (invert ? ratio : 1 - ratio);
  };

  return (
    <figure className="chart-figure">
      <figcaption>{title}</figcaption>
      <svg viewBox={`0 0 ${width} ${height}`} className="chart-svg" role="img">
        {Array.from({ length: chart.gridLevels + 1 }, (_, index) => {
          const y = top + (plotHeight * index) / chart.gridLevels;
          return <line key={index} x1={left} x2={width - chart.padding} y1={y} y2={y} stroke={colors.radarGrid} />;
        })}
        {rounds.map((round, index) => (
          <text key={round} x={toX(index)} y={height - 8} fill={colors.axisText} fontSize="10" textAnchor="middle">
            {renderTemplate(visualization.labels.roundLabel, { round })}
          </text>
        ))}
        {series.map((item) => (
          <polyline
            key={item.key}
            points={item.values.map((value, index) => `${toX(index)},${toY(value)}`).join(' ')}
            fill="none"
            stroke={item.color}
            strokeWidth={visualization.thresholds.chartLineWidth}
          />
        ))}
        {series.map((item) => item.values.map((value, index) => (
          <circle key={`${item.key}-${index}`} cx={toX(index)} cy={toY(value)} r={chart.pointRadius} fill={item.color} />
        )))}
      </svg>
      <div className="chart-legend">
        {series.map((item) => (
          <span key={item.key} style={{ color: item.color }}>{item.label}</span>
        ))}
      </div>
    </figure>
  );
}

export function HeatmapGrid({ entries }: { entries: CalendarEntry[] }) {
  const { colors, labels } = visualization;
  const difficultyColor = (level: CalendarEntry['difficultyLevel']) =>
    level === 'easy' ? colors.travelShort : level === 'hard' ? colors.travelLong : colors.travelMedium;
  return (
    <figure className="chart-figure">
      <figcaption>{labels.heatmapTitle}</figcaption>
      <div className="heatmap-grid">
        {entries.map((entry) => (
          <div
            key={entry.round}
            className="heatmap-cell"
            style={{ backgroundColor: difficultyColor(entry.difficultyLevel) }}
            title={`${renderTemplate(labels.roundLabel, { round: entry.round })} · ${entry.opponentName}`}
          >
            <span>{entry.round}</span>
            <small>{entry.isHome ? labels.homeLabel : labels.awayLabel}</small>
            {entry.isRivalry && <small className="marker">{labels.rivalryLabel}</small>}
            {entry.isBackToBack && <small className="marker">{labels.backToBackLabel}</small>}
          </div>
        ))}
      </div>
      {entries.length === 0 && <p className="muted">{labels.noData}</p>}
      <p className="muted">
        {labels.strengthLabel} {visualization.thresholds.difficulty.easyMax} / {visualization.thresholds.difficulty.hardMin}
      </p>
    </figure>
  );
}
