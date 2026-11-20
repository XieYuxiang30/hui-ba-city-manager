// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import App from '../../src/ui/App';
import { achievements, league, tutorial } from '../../src/config';
import { useGameStore } from '../../src/store/gameStore';

(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let container: HTMLDivElement;
let root: Root;

function mount(): void {
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
  act(() => { root.render(<App />); });
}

function buttons(): HTMLButtonElement[] {
  return Array.from(container.querySelectorAll('button'));
}

function click(match: string | RegExp): HTMLButtonElement {
  const target = buttons().find((button) => {
    const text = button.textContent ?? '';
    return typeof match === 'string' ? text.includes(match) : match.test(text);
  });
  if (!target) {
    throw new Error(`未找到按钮：${String(match)}`);
  }
  act(() => { target.dispatchEvent(new MouseEvent('click', { bubbles: true })); });
  return target;
}

function resolvePending(): void {
  let guard = 0;
  while (useGameStore.getState().pendingEvent && guard < 30) {
    const pending = useGameStore.getState().pendingEvent!;
    useGameStore.getState().resolveEvent(pending.event.options[0].optionId);
    guard += 1;
  }
}

function finishSeason(): void {
  act(() => {
    let guard = 0;
    while (useGameStore.getState().stage !== 'finished' && guard < league.regularSeason.rounds + 20) {
      useGameStore.getState().prepareMatch();
      resolvePending();
      useGameStore.getState().advanceRound();
      guard += 1;
    }
  });
}

beforeEach(() => {
  localStorage.clear();
  useGameStore.getState().resetSeason();
});

afterEach(() => {
  act(() => { root.unmount(); });
  container.remove();
});

describe('E2E：完整用户流程', () => {
  it('1. 选队 → 常规赛 → 季后赛 → 结算 → 重新开始', () => {
    mount();
    click('合肥');
    click('进入常规赛');
    expect(useGameStore.getState().phase).toBe('season');
    finishSeason();
    expect(useGameStore.getState().stage).toBe('finished');
    expect(container.textContent).toContain('赛季目标完成情况');
    click('重开赛季');
    expect(useGameStore.getState().phase).toBe('setup');
  });

  it('2. 存档导出与导入通过 UI 完整往返', () => {
    mount();
    click('合肥');
    click('进入常规赛');
    click('存档复盘');
    click('导出存档');
    const textarea = container.querySelector('textarea.save-textarea') as HTMLTextAreaElement;
    const json = textarea.value;
    expect(json).toContain('hui-ba-save');
    const before = useGameStore.getState().currentRound;
    act(() => { useGameStore.setState({ seed: 'after-import' }); });
    act(() => {
      const setter = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')?.set;
      setter?.call(textarea, json);
      textarea.dispatchEvent(new Event('input', { bubbles: true }));
    });
    click('导入存档');
    expect(useGameStore.getState().seed).not.toBe('after-import');
    expect(useGameStore.getState().currentRound).toBe(before);
  });

  it('3. 教学关卡可从选队页进入并完成', () => {
    mount();
    click(tutorial.entryLabel);
    expect(useGameStore.getState().tutorialActive).toBe(true);
    for (let step = 0; step < tutorial.steps.length; step += 1) {
      click(step === tutorial.steps.length - 1 ? tutorial.finishLabel : tutorial.nextLabel);
    }
    expect(useGameStore.getState().tutorialCompleted).toBe(true);
    expect(useGameStore.getState().tutorialActive).toBe(false);
  });

  it('4. 结算页可生成分享卡片', () => {
    mount();
    click('合肥');
    click('进入常规赛');
    finishSeason();
    click(achievements.ui.shareButton);
    const image = container.querySelector('.share-card-preview img') as HTMLImageElement;
    expect(image).not.toBeNull();
    expect(image.getAttribute('src')).toContain('data:image/svg+xml');
  });
});
