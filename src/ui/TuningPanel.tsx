import { useState } from 'react';
import { difficulty, engineering, league } from '../config';
import {
  applyTuning, exportTuningDiff, getTuningParameters, snapshotTuning,
} from '../config/tuning';
import { compareTuning } from '../engine/batchSimulation';
import { resolveSalarySoftCap } from '../engine/difficulty';
import { useGameStore } from '../store/gameStore';

export default function TuningPanel() {
  const parameters = getTuningParameters();
  const [values, setValues] = useState<Record<string, number>>(() => snapshotTuning());
  const [baseline, setBaseline] = useState<Record<string, number>>(() => snapshotTuning());
  const [message, setMessage] = useState('');
  const [comparison, setComparison] = useState<Awaited<ReturnType<typeof compareTuning>> | null>(null);

  const apply = () => {
    const diff = applyTuning(values);
    const state = useGameStore.getState();
    useGameStore.setState({
      effectiveSalaryCap: resolveSalarySoftCap(league, difficulty, state.difficulty),
    });
    setMessage(`已应用 ${Object.keys(diff).length} 项参数`);
  };
  const reset = () => {
    applyTuning(baseline);
    setValues(baseline);
    setMessage('已恢复基线参数');
  };
  const exportDiff = () => {
    const blob = new Blob([exportTuningDiff(baseline, values)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = 'tuning-diff.json';
    link.click();
    URL.revokeObjectURL(url);
  };
  const runAb = async () => {
    setMessage(`A/B 对比运行中，每组 ${engineering.tuning.abSeasons} 赛季…`);
    const state = useGameStore.getState();
    const result = await compareTuning({
      seed: state.seed, teamId: state.selectedTeamId,
      baseline, candidate: values,
    });
    setComparison(result);
    setMessage(result.restored ? 'A/B 完成，参数已恢复' : 'A/B 完成，参数恢复异常');
  };

  return (
    <section className="panel tuning-panel">
      <div className="panel-heading">
        <h2>开发调参面板</h2>
        <span className="tag">仅开发环境可见</span>
      </div>
      <div className="tuning-grid">
        {parameters.map((parameter) => (
          <label key={parameter.key} className="field">
            {parameter.label}
            <input
              type="number"
              min={parameter.min}
              max={parameter.max}
              step={parameter.step}
              value={values[parameter.key] ?? parameter.min}
              onChange={(event) => setValues((current) => ({
                ...current, [parameter.key]: Number(event.target.value),
              }))}
            />
          </label>
        ))}
      </div>
      <div className="button-row">
        <button type="button" className="primary" onClick={apply}>立即生效</button>
        <button type="button" onClick={() => setBaseline(snapshotTuning())}>设为基线</button>
        <button type="button" onClick={reset}>恢复基线</button>
        <button type="button" onClick={exportDiff}>导出 diff</button>
        <button type="button" onClick={runAb}>A/B 对比（{engineering.tuning.abSeasons} 赛季/组）</button>
      </div>
      {message && <p className="muted">{message}</p>}
      {comparison && (
        <table className="compact">
          <thead><tr><th>指标</th><th>A 组</th><th>B 组</th></tr></thead>
          <tbody>
            <tr><td>平均综合分</td><td>{comparison.baseline.averageTotal.toFixed(2)}</td><td>{comparison.candidate.averageTotal.toFixed(2)}</td></tr>
            <tr><td>耗时</td><td>{comparison.baseline.elapsedMs} ms</td><td>{comparison.candidate.elapsedMs} ms</td></tr>
            <tr><td>评级分布</td><td>{JSON.stringify(comparison.baseline.gradeCounts)}</td><td>{JSON.stringify(comparison.candidate.gradeCounts)}</td></tr>
          </tbody>
        </table>
      )}
    </section>
  );
}
