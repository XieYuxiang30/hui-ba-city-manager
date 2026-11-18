import fs from 'node:fs';
import path from 'node:path';
import { league, players, roster2026 } from '../src/config';
import { validateRoster2026 } from '../src/engine/rosterData';

const report = validateRoster2026(roster2026, league, players.bodyMapping, players.rosterImport);

const byType = new Map<string, typeof report.issues>();
report.issues.forEach((issue) => {
  const list = byType.get(issue.type) ?? [];
  list.push(issue);
  byType.set(issue.type, list);
});

const typeLabels: Record<string, string> = {
  duplicateNumber: '队内同号',
  weightAnomaly: '体重异常',
  foreignQuota: '外援注册超限',
  invalidPosition: '位置枚举非法',
  invalidStatus: '名单状态非法',
  inconsistentChange: '调整记录不一致',
  rosterSize: '名单人数警告',
  nameNormalized: '姓名规范化',
};

const lines: string[] = [
  '# 2026 徽BA 名单导入报告',
  '',
  `- 队伍数：${report.teamCount}`,
  `- 球员数：${report.playerCount}`,
  `- 异常/警告条目：${report.issueCount}`,
  '',
  '## 外援注册口径',
  '',
  ...Object.entries(report.foreignCounts).map(([teamId, count]) =>
    `- ${teamId}：注册外援 ${count} / 上限 ${league.roster.foreignQuotaDefault}`),
  '',
  '## 异常与警告',
  '',
];

if (report.issues.length === 0) {
  lines.push('- 无异常。');
} else {
  [...byType.entries()].forEach(([type, issues]) => {
    lines.push(`### ${typeLabels[type] ?? type}（${issues.length}）`, '');
    issues.forEach((issue) => {
      lines.push(`- ${issue.teamId}：${issue.message}`);
    });
    lines.push('');
  });
}

lines.push(
  '## 导入说明',
  '',
  '- 本报告不阻断导入；标记为 duplicateNumber / weightAnomaly / pendingConfirm 的条目仅用于展示或赛前技术会议确认。',
  '- 真实姓名只存在于 `src/config/roster_2026.json` 与展示层；引擎只使用 `playerId` 与抽象属性。',
  '- playerId 由 teamId + 序号生成，不含姓名；名单版本记录于 `rosterInfo.rosterVersion`。',
  '',
);

const content = lines.join('\n');
fs.mkdirSync(path.resolve(process.cwd(), 'docs'), { recursive: true });
fs.writeFileSync(path.resolve(process.cwd(), 'docs/roster-import-report.md'), content, 'utf8');
console.log(content);
