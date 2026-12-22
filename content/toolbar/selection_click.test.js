// @vitest-environment jsdom

import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

describe('划词圆点单击动作', () => {
    let ui, trigger, onAction;
    const rect = new DOMRect(100, 100, 120, 20);

    beforeAll(async () => {
        await import('../../shared/config/constants_global.js');
        await import('../../shared/models/web_model_catalog.js');
        await import('./icons.js');
        await import('./i18n.js');
        await import('./model_options.js');
        await import('./templates.js');
        await import('./view/layout.js');
        await import('./view/widget.js');
        await import('./view/image_preview.js');
        await import('./view/translation_targets.js');
        await import('./view/window_state.js');
        await import('./view/window.js');
        await import('./view/dom.js');
        await import('./view/index.js');
        await import('./drag_controller.js');
        await import('./events.js');
        await import('./ui/grammar.js');
        await import('./ui/renderer.js');
        await import('./ui/actions_delegate.js');
        await import('./ui/custom_selection_tools.js');
        await import('./ui/translation_target_store.js');
        await import('./ui/code_copy.js');
        await import('./ui/toolbar_ui.js');
        await import('./dispatch.js');
        window.GeminiToolbarI18n.setLanguagePreference('zh');
    });

    beforeEach(() => {
        vi.useFakeTimers();
        vi.stubGlobal(
            'ResizeObserver',
            class {
                observe() {}
                disconnect() {}
            }
        );
        ui = new window.GeminiToolbarUI();
        ui.build();
        onAction = vi.fn();
        ui.setCallbacks({ onAction, onHide: vi.fn() });
        trigger = ui.view.elements.selectionTrigger;
        ui.show(rect);
    });

    afterEach(() => {
        ui.destroy();
        vi.useRealTimers();
        vi.unstubAllGlobals();
    });

    it('按下跨过悬停时间仍只在点击时执行一次，保留坐标与 Shift', () => {
        ui.setSelectionClickAction('explain');
        expect(trigger.getAttribute('aria-label')).toBe('解释');
        trigger.dispatchEvent(new Event('pointerenter'));
        vi.advanceTimersByTime(100);
        const down = new MouseEvent('mousedown', { cancelable: true });
        trigger.dispatchEvent(down);
        vi.advanceTimersByTime(200);
        expect(down.defaultPrevented).toBe(true);
        expect(trigger.getAttribute('aria-expanded')).toBe('false');
        expect(onAction).not.toHaveBeenCalled();
        trigger.dispatchEvent(
            new MouseEvent('click', { clientX: 30, clientY: 50, shiftKey: true })
        );
        expect(onAction).toHaveBeenCalledOnce();
        expect(onAction).toHaveBeenCalledWith(
            'explain',
            { modifiers: { shift: true } },
            { x: 30, y: 50 }
        );
    });

    it('悬停只展开，展开后仍可点击圆点或选择另一个工具', () => {
        ui.setSelectionClickAction('translate');
        trigger.dispatchEvent(new Event('pointerenter'));
        vi.advanceTimersByTime(180);
        expect(trigger.getAttribute('aria-expanded')).toBe('true');
        expect(onAction).not.toHaveBeenCalled();
        ui.view.elements.buttons.summarize.dispatchEvent(new MouseEvent('mousedown'));
        trigger.click();
        expect(onAction.mock.calls.map(([action]) => action)).toEqual(['summarize', 'translate']);
        expect(trigger.getAttribute('aria-expanded')).toBe('false');
        ui.hide();
        trigger.click();
        expect(onAction).toHaveBeenCalledTimes(2);
    });

    it('工具或配置不可用时仅展开，语法修正跟随选区可编辑性', () => {
        for (const value of [undefined, 'image_chat', 'custom:missing', 'grammar']) {
            ui.setSelectionClickAction(value);
            ui.show(rect);
            trigger.click();
            expect(trigger.getAttribute('aria-expanded')).toBe('true');
            expect(trigger.getAttribute('aria-label')).toBe('展开划词工具栏');
        }
        expect(onAction).not.toHaveBeenCalled();
        ui.showGrammarButton(true);
        ui.show(rect);
        trigger.click();
        expect(onAction.mock.lastCall[0]).toBe('grammar');
    });

    it('自定义动作按 ID 使用最新工具，停用后不再执行', () => {
        const tool = { id: 'formal', name: '润色', prompt: '改写 {text}' };
        const next = { ...tool, name: '精简', prompt: '精简 {text}' };
        ui.setSelectionClickAction('custom:formal');
        ui.setCustomSelectionTools([tool]);
        ui.setCustomSelectionTools([{ ...tool, id: 'other' }, next]);
        expect(trigger.title).toBe(next.name);
        trigger.click();
        expect(onAction).toHaveBeenCalledWith('custom_selection_tool', next, null);
        ui.setCustomSelectionTools([{ ...next, enabled: false }]);
        trigger.click();
        expect(onAction).toHaveBeenCalledOnce();
        expect(trigger.getAttribute('aria-expanded')).toBe('true');
    });

    it('直接复制选文并在圆点上短暂提示结果', async () => {
        const writeText = vi.fn().mockResolvedValue(undefined);
        vi.stubGlobal('navigator', { clipboard: { writeText } });
        const dispatcher = new window.GeminiToolbarDispatcher({ currentSelection: '原文', ui });
        ui.setCallbacks({ onAction: (...args) => dispatcher.dispatch(...args) });
        ui.setSelectionClickAction('copy_selection');
        trigger.click();
        await Promise.resolve();
        expect(writeText).toHaveBeenCalledWith('原文');
        expect(trigger.dataset.copy).toBe('success');
        expect(trigger.title).toBe('已复制');
        vi.advanceTimersByTime(2000);
        expect(trigger.dataset.copy).toBeUndefined();
        expect(trigger.title).toBe('复制');
        ui.showCopySelectionFeedback(false);
        expect(trigger.title).toBe('复制失败');
        ui.setSelectionClickAction('ask');
        expect(trigger.dataset.copy).toBeUndefined();
        expect(trigger.title).toBe('询问 AI');
    });
});
