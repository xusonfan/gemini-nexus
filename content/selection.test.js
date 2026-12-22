// @vitest-environment jsdom

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

async function installSelectionObserver() {
    vi.resetModules();
    delete window.GeminiSelectionObserver;
    await import('./selection.js');
}

function selectNodeContents(node) {
    const range = document.createRange();
    range.selectNodeContents(node);
    const selection = window.getSelection();
    selection.removeAllRanges();
    selection.addRange(range);
}

describe('SelectionObserver', () => {
    beforeEach(async () => {
        document.body.innerHTML = '';
        vi.useFakeTimers();
        window.Range.prototype.getBoundingClientRect = vi.fn(() => ({
            left: 10,
            top: 20,
            right: 80,
            bottom: 40,
            width: 70,
            height: 20,
        }));
        await installSelectionObserver();
    });

    afterEach(() => {
        vi.useRealTimers();
    });

    it('captures selected page text even when the page stops mouseup propagation', () => {
        const paragraph = document.createElement('p');
        paragraph.textContent = 'blocked bubble selection';
        paragraph.addEventListener('mouseup', (event) => event.stopPropagation());
        document.body.appendChild(paragraph);

        const onSelection = vi.fn();
        const observer = new window.GeminiSelectionObserver({ onSelection });

        selectNodeContents(paragraph);
        paragraph.dispatchEvent(
            new MouseEvent('mouseup', { bubbles: true, clientX: 24, clientY: 36 })
        );
        vi.advanceTimersByTime(20);

        expect(onSelection).toHaveBeenCalledTimes(1);
        expect(onSelection.mock.calls[0][0]).toMatchObject({
            text: 'blocked bubble selection',
            mousePoint: { x: 24, y: 36 },
        });

        observer.disconnect();
    });

    it('正反向选择同一段文字时保留真实方向，兼容没有 direction 的浏览器', () => {
        const node = document.createTextNode('一段文字');
        document.body.appendChild(node);
        const selection = window.getSelection();
        const observer = new window.GeminiSelectionObserver({});
        try {
            selection.setBaseAndExtent(node, 0, node, 4);
            expect(observer.readSelection(null).backward).toBe(false);
            selection.setBaseAndExtent(node, 4, node, 0);
            expect(observer.readSelection(null)).toMatchObject({
                text: '一段文字',
                backward: true,
            });
            Object.defineProperty(selection, 'direction', { configurable: true, value: undefined });
            expect(observer.readSelection(null).backward).toBe(true);
        } finally {
            delete selection.direction;
            observer.disconnect();
        }
    });

    it('密码框选区不触发划词圆点', () => {
        const input = document.createElement('input');
        input.type = 'password';
        input.value = 'test';
        document.body.appendChild(input);
        input.focus();
        input.select();
        const observer = new window.GeminiSelectionObserver({});
        expect(observer.readSelection(null)).toBeNull();
        observer.disconnect();
    });

    it('captures selected text from active text inputs', () => {
        const input = document.createElement('input');
        input.value = 'input selection';
        document.body.appendChild(input);
        input.focus();
        input.selectionStart = 0;
        input.selectionEnd = 5;

        const onSelection = vi.fn();
        const onClear = vi.fn();
        const observer = new window.GeminiSelectionObserver({ onSelection, onClear });

        input.dispatchEvent(new MouseEvent('mouseup', { bubbles: true, clientX: 12, clientY: 16 }));
        vi.advanceTimersByTime(20);

        expect(onSelection).toHaveBeenCalledTimes(1);
        expect(onSelection.mock.calls[0][0]).toMatchObject({
            text: 'input',
            rect: {
                left: 0,
                top: 0,
                right: 0,
                bottom: 0,
                width: 0,
                height: 0,
            },
            mousePoint: { x: 12, y: 16 },
        });
        expect(onClear).not.toHaveBeenCalled();

        observer.disconnect();
    });

    it('marks isDrag as false when selection settles after a stationary click', () => {
        const paragraph = document.createElement('p');
        paragraph.textContent = 'stationary click';
        document.body.appendChild(paragraph);

        const onSelection = vi.fn();
        const observer = new window.GeminiSelectionObserver({ onSelection });

        selectNodeContents(paragraph);
        paragraph.dispatchEvent(
            new MouseEvent('mousedown', { bubbles: true, clientX: 20, clientY: 20 })
        );
        paragraph.dispatchEvent(
            new MouseEvent('mouseup', { bubbles: true, clientX: 20, clientY: 20 })
        );
        vi.advanceTimersByTime(20);

        expect(onSelection).toHaveBeenCalledTimes(1);
        expect(onSelection.mock.calls[0][0].isDrag).toBe(false);

        observer.disconnect();
    });

    it('marks isDrag as true when pointer moves more than 3px before pointerup', () => {
        const paragraph = document.createElement('p');
        paragraph.textContent = 'drag selection';
        document.body.appendChild(paragraph);

        const onSelection = vi.fn();
        const observer = new window.GeminiSelectionObserver({ onSelection });

        selectNodeContents(paragraph);
        paragraph.dispatchEvent(
            new MouseEvent('mousedown', { bubbles: true, clientX: 20, clientY: 20 })
        );
        paragraph.dispatchEvent(
            new MouseEvent('mouseup', { bubbles: true, clientX: 50, clientY: 20 })
        );
        vi.advanceTimersByTime(20);

        expect(onSelection).toHaveBeenCalledTimes(1);
        expect(onSelection.mock.calls[0][0].isDrag).toBe(true);

        observer.disconnect();
    });

    it('disconnects and suppresses callbacks when context is invalidated on mousedown', () => {
        const paragraph = document.createElement('p');
        paragraph.textContent = 'invalidated selection';
        document.body.appendChild(paragraph);

        const onClick = vi.fn();
        const observer = new window.GeminiSelectionObserver({ onClick });
        const disconnectSpy = vi.spyOn(observer, 'disconnect');

        globalThis.chrome = { runtime: { id: undefined } };
        try {
            paragraph.dispatchEvent(
                new MouseEvent('mousedown', { bubbles: true, clientX: 20, clientY: 20 })
            );

            expect(disconnectSpy).toHaveBeenCalled();
            expect(onClick).not.toHaveBeenCalled();
        } finally {
            delete globalThis.chrome;
        }
    });
});
