// @vitest-environment jsdom

import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

describe('划词圆点', () => {
    let trigger, toolbar, view;
    const rect = new DOMRect(100, 100, 120, 20);

    beforeAll(async () => {
        await import('./layout.js');
        await import('./widget.js');
    });

    beforeEach(() => {
        vi.useFakeTimers();
        trigger = document.createElement('button');
        toolbar = document.createElement('div');
        view = new window.GeminiViewWidget({ selectionTrigger: trigger, toolbar });
        view.showToolbar(rect);
    });

    afterEach(() => {
        view.hideToolbar();
        vi.useRealTimers();
    });

    it('快速掠过不展开，停留展开，移入菜单不会中途收回', () => {
        expect(view.isToolbarVisible()).toBe(true);
        expect(trigger.hidden).toBe(false);
        expect(toolbar.hasAttribute('inert')).toBe(true);
        trigger.dispatchEvent(new Event('pointerenter'));
        vi.advanceTimersByTime(100);
        trigger.dispatchEvent(new Event('pointerleave'));
        vi.advanceTimersByTime(300);
        expect(toolbar.classList.contains('visible')).toBe(false);

        trigger.dispatchEvent(new Event('pointerenter'));
        vi.advanceTimersByTime(180);
        expect(toolbar.classList.contains('visible')).toBe(true);
        expect(toolbar.hasAttribute('inert')).toBe(false);
        trigger.dispatchEvent(new Event('pointerleave'));
        vi.advanceTimersByTime(200);
        toolbar.dispatchEvent(new Event('pointerenter'));
        vi.advanceTimersByTime(300);
        expect(trigger.getAttribute('aria-expanded')).toBe('true');
        toolbar.dispatchEvent(new Event('pointerleave'));
        vi.advanceTimersByTime(300);
        expect(trigger.getAttribute('aria-expanded')).toBe('false');
        expect(view.isToolbarVisible()).toBe(true);
    });

    it('按下不抢焦点，点击立即展开并保持，换选区时恢复圆点', () => {
        const down = new MouseEvent('mousedown', { cancelable: true });
        trigger.dispatchEvent(down);
        expect(down.defaultPrevented).toBe(true);
        trigger.click();
        expect(toolbar.classList.contains('visible')).toBe(true);
        trigger.dispatchEvent(new Event('pointerleave'));
        vi.advanceTimersByTime(500);
        expect(toolbar.classList.contains('visible')).toBe(true);
        view.showToolbar(new DOMRect(200, 200, 50, 20));
        expect(toolbar.classList.contains('visible')).toBe(false);
    });

    it('完全隐藏后取消待执行的展开', () => {
        trigger.dispatchEvent(new Event('pointerenter'));
        view.hideToolbar();
        vi.advanceTimersByTime(300);
        expect(trigger.hidden).toBe(true);
        expect(view.isToolbarVisible()).toBe(false);
        expect(toolbar.classList.contains('visible')).toBe(false);
    });
});
