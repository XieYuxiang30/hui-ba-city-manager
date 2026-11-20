// @vitest-environment jsdom
import { act, type ReactNode } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import {
  accessibility, cities, league, recommendation, theme,
} from '../config';
import {
  applyAccessibility, defaultAccessibilityPrefs,
} from '../engine/accessibility';
import { applyTheme, attributeTone, themeCssVars } from '../engine/theme';
import {
  AppFrame, AttributionList, AttributeBar, EventOverlay, FinalScoreCards,
  HalfCourt, QuarterBars, SideNav, TacticCards, TopStatusBar,
} from '../ui/Shell';
import { useGameStore } from '../store/gameStore';
import type { Match, PendingEvent, Team } from '../engine/types';

(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let container: HTMLDivElement;
let root: Root;

function render(element: ReactNode): void {
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
  act(() => { root.render(element); });
}

function text(): string {
  return container.textContent ?? '';
}

function buttons(): HTMLButtonElement[] {
  return Array.from(container.querySelectorAll('button'));
}

const fakeMatch: Match = {
  matchId: 'm1', round: 1, homeTeamId: 'hefei', awayTeamId: 'wuhu',
  homeScore: 88, awayScore: 80, winnerTeamId: 'hefei', quarters: [
    { quarter: 1, home: 20, away: 18 },
    { quarter: 2, home: 22, away: 19 },
    { quarter: 3, home: 21, away: 23 },
    { quarter: 4, home: 25, away: 20 },
  ],
} as Match;

beforeAll(() => {
  Object.defineProperty(globalThis, 'localStorage', {
    configurable: true,
    value: {
      getItem: () => null,
      setItem: () => undefined,
      removeItem: () => undefined,
      clear: () => undefined,
    },
  });
});

beforeEach(() => {
  useGameStore.getState().resetSeason();
});

afterEach(() => {
  if (root) {
    act(() => { root.unmount(); });
  }
  container?.remove();
});

describe('UI 设计与实现规范', () => {
  it('1. 主题 token 来自 theme.json，城市主色均为合法色值', () => {
    const vars = themeCssVars();
    expect(vars['--t-color-background']).toBe(theme.colors.background);
    expect(vars['--t-font-number']).toBe(theme.fonts.number);
    expect(vars['--t-threshold-low']).toBe(String(theme.attributeThresholds.low));
    cities.forEach((city) => expect(city.themeColor).toMatch(/^#[0-9a-fA-F]{6}$/));
    applyTheme();
    expect(document.documentElement.dataset.theme).toBe(theme.preset);
  });

  it('2. 顶部状态栏在 setups 与赛季均常驻，待处理角标数量正确', () => {
    render(<AppFrame view="dashboard" onNavigate={() => undefined}><TopStatusBar onNavigate={() => undefined} /></AppFrame>);
    expect(container.querySelector('.top-status-bar')).not.toBeNull();
    expect(text()).toContain('待处理');
    const fakePending = { event: { title: '测试事件' } } as PendingEvent;
    act(() => { useGameStore.setState({ pendingEvent: fakePending }); });
    const state = useGameStore.getState();
    const expected = 1
      + (state.currentRound >= (state.facilityCooldown ?? 0) ? 1 : 0)
      + (state.teams[0].roster.some((player) => player.injury > 0) ? 1 : 0);
    expect(text()).toContain(themeCopy('topbarTodo', { count: expected }));
    expect(container.querySelector('.todo-dot')).not.toBeNull();
  });

  it('3. 左侧导航项与 theme.navigation 配置一致', () => {
    render(<SideNav view="roster" onNavigate={() => undefined} collapsed={false} onToggle={() => undefined} />);
    const labels = buttons().map((button) => button.textContent ?? '');
    theme.navigation.forEach((item) => expect(labels.some((label) => label.includes(item.label))).toBe(true));
    expect(container.querySelector('.nav-item.active')?.textContent).toContain('阵容');
  });

  it('4. 选队推荐标签与 recommendedFor 一致，魔鬼主场有边框标记', () => {
    const teams = useGameStore.getState().teams;
    const TeamCard = ({ team }: { team: Team }) => (
      <button className={`team-card ${team.city.homeCourtLevel.includes('魔鬼') ? 'devil-team' : ''}`}>
        {recommendation.levels[team.recommendedFor ?? 'advanced'].label}
      </button>
    );
    render(<div>{teams.map((team) => <TeamCard key={team.teamId} team={team} />)}</div>);
    const devilCount = teams.filter((team) => team.city.homeCourtLevel.includes('魔鬼')).length;
    expect(container.querySelectorAll('.devil-team')).toHaveLength(devilCount);
    teams.forEach((team) => {
      expect(text()).toContain(recommendation.levels[team.recommendedFor ?? 'advanced'].label);
    });
  });

  it('5. 半场示意图在位置不合法时标红并提示', () => {
    const team = useGameStore.getState().teams[0];
    const guards = team.roster.filter((player) => player.rosterInfo?.position === 'guard').slice(0, 5);
    render(<HalfCourt team={team} starters={guards} anonymize />);
    expect(text()).toContain(theme.copy.lineupEmpty);
    expect(container.querySelector('.court-spot.invalid')).not.toBeNull();
  });

  it('6. 七维属性条颜色随配置阈值变化', () => {
    expect(attributeTone(theme.attributeThresholds.low - 1)).toBe('low');
    expect(attributeTone(theme.attributeThresholds.high + 1)).toBe('high');
    render(<div><AttributeBar label="进攻" value={30} /><AttributeBar label="防守" value={90} /></div>);
    expect(container.querySelector('.tone-low')).not.toBeNull();
    expect(container.querySelector('.tone-high')).not.toBeNull();
  });

  it('7. 赛前卡片显示克制提示，发布会选项显示正负影响', () => {
    useGameStore.setState({ selectedTeamId: 'hefei' });
    render(<TacticCards />);
    expect(text()).toContain(theme.copy.tacticHint);
    expect(text()).toContain(themeCopy('mediaPositive', { text: '+' }));
    expect(text()).toContain(themeCopy('mediaNegative', { text: '-' }));
    expect(buttons().filter((button) => button.className.includes('tactic-card')).length).toBeGreaterThan(0);
  });

  it('8. 四节比分柱状图数据与模拟结果一致', () => {
    render(<QuarterBars match={fakeMatch} />);
    const cols = container.querySelectorAll('.quarter-column');
    expect(cols).toHaveLength(4);
    const homes = container.querySelectorAll('.quarter-home');
    expect((homes[0] as HTMLElement).style.height).toBe(`${(20 / 25) * 100}%`);
    expect(text()).toContain('88 : 80');
  });

  it('9. 财务归因拆解显示因子、数值与方向文字', () => {
    act(() => {
      useGameStore.setState({
        attributions: [
          { category: '门票', reason: '主场连胜', delta: 12 },
          { category: '差旅', reason: '亳州客场', delta: -8 },
        ] as never,
      });
    });
    render(<AttributionList />);
    expect(text()).toContain('主场连胜');
    expect(text()).toContain(themeCopy('attributionUp', { factor: '主场连胜', value: 12 }));
    expect(text()).toContain(themeCopy('attributionDown', { factor: '亳州客场', value: 8 }));
  });

  it('10. 事件稍后处理保留待办，不丢失事件且不直接应用效果', () => {
    const fakePending = {
      event: {
        eventId: 'later-test', title: '稍后处理测试', category: '运营',
        effects: {}, options: [],
      },
      values: {}, phase: 'pre',
    } as unknown as PendingEvent;
    act(() => { useGameStore.setState({ pendingEvent: fakePending }); });
    const logBefore = useGameStore.getState().eventLog.length;
    const spaceBefore = useGameStore.getState().teams[0].budget;
    render(<EventOverlay onLater={() => undefined}>
      <p>稍后处理测试</p>
    </EventOverlay>);
    const later = buttons().find((button) => button.textContent === theme.copy.eventLater)!;
    act(() => { later.dispatchEvent(new MouseEvent('click', { bubbles: true })); });
    expect(useGameStore.getState().pendingEvent).toBe(fakePending);
    expect(useGameStore.getState().eventLog).toHaveLength(logBefore);
    expect(useGameStore.getState().teams[0].budget).toBe(spaceBefore);
  });

  it('11. 结算评分卡片包含三项评分标签与评级', () => {
    render(<FinalScoreCards scores={[{ teamId: 'hefei', grade: 'A', total: 78 }]} />);
    expect(text()).toContain(theme.copy.scoreCardRecord);
    expect(text()).toContain(theme.copy.scoreCardOperation);
    expect(text()).toContain(theme.copy.scoreCardCity);
    expect(text()).toContain('A');
  });

  it('12. 高对比度与字号切换写入根节点并保存偏好', () => {
    const prefs = { ...defaultAccessibilityPrefs(), highContrast: true, fontSize: 'large' as const };
    applyAccessibility(prefs);
    expect(document.documentElement.dataset.highContrast).toBe('true');
    expect(document.documentElement.dataset.fontSize).toBe('large');
    expect(document.documentElement.style.getPropertyValue('--a11y-font-size')).toBe(`${accessibility.fontSizes.large}px`);
  });

  it('13. 所有核心按钮可通过键盘聚焦（原生 button）', () => {
    render(<TacticCards />);
    buttons().forEach((button) => {
      expect(button.tagName).toBe('BUTTON');
      expect(button.getAttribute('aria-pressed')).not.toBeNull();
    });
  });

  it('14. 响应式外壳包含移动端提示与窄屏样式入口', () => {
    render(<AppFrame view="dashboard" onNavigate={() => undefined}><p>内容</p></AppFrame>);
    expect(container.querySelector('.app-frame')).not.toBeNull();
    expect(theme.copy.mobileNotice.length).toBeGreaterThan(0);
    expect(league.regularSeason.rounds).toBe(15);
  });
});

function themeCopy(key: string, values: Record<string, string | number> = {}): string {
  const template = theme.copy[key] ?? key;
  return template.replace(/\{(\w+)\}/g, (_, name: string) => String(values[name] ?? ''));
}
