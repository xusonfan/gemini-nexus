// @vitest-environment jsdom

import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

function createElements() {
    const resultText = document.createElement('div');
    const askInput = document.createElement('textarea');
    const inputContainer = document.createElement('div');
    inputContainer.className = 'input-container';
    inputContainer.appendChild(askInput);
    return {
        askWindow: document.createElement('div'),
        askInput,
        inputContainer,
        contextPreview: document.createElement('div'),
        resultArea: document.createElement('div'),
        resultText,
        windowTitle: document.createElement('div'),
        windowStatus: document.createElement('span'),
        windowFooter: document.createElement('div'),
        footerStop: document.createElement('div'),
        footerActions: document.createElement('div'),
        translationTargets: document.createElement('div'),
        translationTargetTrigger: document.createElement('button'),
        translationTargetMenu: document.createElement('div'),
        translationTargetSummary: document.createElement('span'),
        translationTargetOptions: document.createElement('div'),
        buttons: {
            headerMinimize: document.createElement('button'),
            headerExpand: document.createElement('button'),
            copy: document.createElement('button'),
            replace: document.createElement('button'),
            insert: document.createElement('button'),
            retry: document.createElement('button'),
            continue: document.createElement('button'),
        },
    };
}

describe('WindowView', () => {
    beforeAll(async () => {
        window.GeminiViewLayout = {
            positionElement: vi.fn(),
        };
        window.GeminiToolbarIcons = {
            COPY: 'copy',
            CLOSE: '<svg viewBox="0 0 24 24"><path d="M18 6 6 18"></path><path d="m6 6 12 12"></path></svg>',
        };
        await import('./image_preview.js');
        await import('./translation_targets.js');
        await import('./error_card.js');
        await import('./window_state.js');
        await import('./window.js');
    });

    beforeEach(() => {
        vi.restoreAllMocks();
        delete globalThis.chrome;
        window.GeminiViewLayout.positionElement.mockClear();
    });

    it('shows the running extension version on errors even if the folder name differs', () => {
        const elements = createElements();
        const view = new window.GeminiViewWindow(elements);
        globalThis.chrome = { runtime: { getManifest: () => ({ version: '1.2.3' }) } };
        view.showError('Failure');
        expect(elements.resultText.querySelector('.gemini-error-version').textContent).toBe(
            'v1.2.3'
        );
        globalThis.chrome.runtime.getManifest = () => {
            throw new Error('Extension context invalidated');
        };
        view.showError('Refresh this page');
        expect(elements.resultText.textContent).toContain('Refresh this page');
    });

    it('renders arbitrary error HTML as text', () => {
        const elements = createElements();
        elements.askWindow.classList.add('visible');
        const view = new window.GeminiViewWindow(elements);

        view.showError('<img src=x onerror="alert(1)">Boom');

        expect(elements.resultText.querySelector('img')).toBeNull();
        expect(elements.resultText.textContent).toContain('<img src=x onerror="alert(1)">Boom');
    });

    it('renders the error shell with semantic classes instead of inline styles', () => {
        const elements = createElements();
        elements.askWindow.classList.add('visible');
        const view = new window.GeminiViewWindow(elements);

        view.showError('Boom');

        expect(elements.resultText.querySelector('.gemini-error-card')).not.toBeNull();
        expect(elements.resultText.querySelector('.gemini-error-title')).not.toBeNull();
        expect(elements.resultText.querySelector('.gemini-error-text')).not.toBeNull();
        expect(elements.resultText.querySelector('[style]')).toBeNull();
    });

    it('keeps the error title and Gemini link without a duplicate error prefix', () => {
        const elements = createElements();
        const view = new window.GeminiViewWindow(elements);
        view.showError(
            'Error: 已保留草稿。\n请打开 <a href="https://gemini.google.com/u/2/app">Gemini 新对话</a>。'
        );

        const body = elements.resultText.querySelector('.gemini-error-text');
        expect(elements.resultText.querySelector('.gemini-error-title').textContent).toBeTruthy();
        expect(body.textContent).toBe('已保留草稿。\n请打开 Gemini 新对话。');
        const link = body.querySelector('a');
        expect(link.href).toBe('https://gemini.google.com/u/2/app');
        expect(link.target).toBe('_blank');
        expect(link.rel).toBe('noopener noreferrer');

        view.showError('Network Error: offline');
        expect(elements.resultText.querySelector('.gemini-error-text').textContent).toBe(
            'Network Error: offline'
        );
    });

    it('blocks stale result actions after errors until a retry produces a result', () => {
        const elements = createElements();
        const view = new window.GeminiViewWindow(elements);
        const { copy, replace, insert, retry, continue: chat } = elements.buttons;
        const onResultAction = vi.fn();
        const actions = [copy, replace, insert];
        for (const button of actions) button.onclick = onResultAction;
        replace.classList.add('hidden');
        view.showResult('<p>Old reply</p>');
        view.showLoading('Translating');
        view.showError('Error: Draft restored');
        view.updateStreamingState(false);
        expect(elements.footerActions.classList.contains('hidden')).toBe(false);
        expect(retry.disabled).toBe(false);
        expect(chat.disabled).toBe(false);
        for (const button of actions) button.click();
        expect(onResultAction).not.toHaveBeenCalled();

        view.showLoading('Retrying');
        view.updateStreamingState(false);
        expect(actions.every((button) => button.disabled)).toBe(true);
        view.showLoading('Retrying');
        view.showResult('<p>New reply</p>');
        expect(actions.every((button) => !button.disabled)).toBe(true);
        expect(replace.classList.contains('hidden')).toBe(true);
        copy.click();
        expect(onResultAction).toHaveBeenCalledOnce();
    });

    it('renders loading messages as text', () => {
        const elements = createElements();
        elements.askWindow.classList.add('visible');
        const view = new window.GeminiViewWindow(elements);

        view.showLoading('<img src=x onerror="alert(1)">Loading');

        expect(elements.resultText.querySelector('img')).toBeNull();
        expect(elements.resultText.textContent).toContain('<img src=x onerror="alert(1)">Loading');
        expect(elements.resultText.querySelector('.gemini-loading-message')).not.toBeNull();
        expect(elements.resultText.querySelector('[style]')).toBeNull();
    });

    it('clears the loading message when stopped before the first token', () => {
        const elements = createElements();
        const view = new window.GeminiViewWindow(elements);
        view.showResult('<p>Old reply</p>');
        view.showLoading('正在翻译');
        view.updateStreamingState(false);

        expect(elements.resultText.childNodes).toHaveLength(0);
        expect(elements.footerStop.classList.contains('hidden')).toBe(true);
        expect(elements.footerActions.classList.contains('hidden')).toBe(false);
        expect(elements.buttons.copy.disabled).toBe(true);
    });

    it('keeps the partial response when stopped after streaming starts', () => {
        const elements = createElements();
        const view = new window.GeminiViewWindow(elements);
        view.showLoading('正在翻译');
        view.showResult('<p>Partial reply</p>', null, true);
        view.updateStreamingState(false);

        expect(elements.resultText.innerHTML).toBe('<p>Partial reply</p>');
        expect(elements.buttons.copy.disabled).toBe(false);
    });

    it('allows only Gemini login links in rich error text', () => {
        const elements = createElements();
        elements.askWindow.classList.add('visible');
        const view = new window.GeminiViewWindow(elements);

        view.showError(
            'Login at <a href="https://gemini.google.com/u/1/" onclick="alert(1)">Gemini</a> or <a href="https://evil.test/">evil</a>'
        );

        const links = [...elements.resultText.querySelectorAll('a')];
        expect(links).toHaveLength(1);
        expect(links[0].href).toBe('https://gemini.google.com/u/1/');
        expect(links[0].getAttribute('onclick')).toBeNull();
        expect(elements.resultText.textContent).toContain('evil');
    });

    it('does not reopen a closed window or clear a newer input after a delayed size read', async () => {
        const delayed = Promise.withResolvers();
        const get = vi.fn().mockReturnValueOnce(delayed.promise).mockResolvedValue({});
        globalThis.chrome = { storage: { local: { get } } };
        const elements = createElements();
        const view = new window.GeminiViewWindow(elements);
        const first = view.show({}, 'old', 'old title');
        view.hide();
        await view.show({}, 'current', 'current title');
        view.setInputValue('draft');
        delayed.resolve({});
        await first;
        expect(elements.askInput.value).toBe('draft');
        expect(elements.windowTitle.textContent).toBe('current title');
        const cancelled = view.show({}, 'hidden', 'hidden');
        view.hide();
        await cancelled;
        expect(view.isVisible()).toBe(false);
    });

    it('marks the opening interval until the latest show resolves or is dismissed', async () => {
        const delayed = Promise.withResolvers();
        globalThis.chrome = {
            storage: {
                local: { get: vi.fn().mockReturnValueOnce(delayed.promise).mockResolvedValue({}) },
            },
        };
        const view = new window.GeminiViewWindow(createElements());
        const first = view.show({}, 'old', 'Old');
        expect(view.isOpening).toBe(true);
        view.hide();
        expect(view.isOpening).toBe(false);
        await view.show({}, 'new', 'New');
        expect(view.isOpening).toBe(false);
        delayed.resolve({});
        expect(await first).toBe(false);
    });

    it('restores the previously saved ask window size when showing', async () => {
        globalThis.chrome = {
            storage: {
                local: {
                    get: vi.fn(async () => ({
                        gemini_nexus_window_size: { w: 640, h: 520 },
                    })),
                },
            },
        };
        Object.defineProperty(window, 'innerWidth', { value: 1200, configurable: true });
        Object.defineProperty(window, 'innerHeight', { value: 900, configurable: true });
        const elements = createElements();
        const view = new window.GeminiViewWindow(elements);

        await view.show({ right: 20, bottom: 20 }, 'context', 'Ask');

        expect(elements.askWindow.style.width).toBe('640px');
        expect(elements.askWindow.style.height).toBe('520px');
        expect(window.GeminiViewLayout.positionElement).toHaveBeenCalled();
        expect(elements.askWindow.classList.contains('visible')).toBe(true);
    });

    it('still shows the ask window when saved size storage is unavailable', async () => {
        const elements = createElements();
        const view = new window.GeminiViewWindow(elements);

        await expect(
            view.show({ right: 20, bottom: 20 }, 'context', 'Ask')
        ).resolves.toBeUndefined();

        expect(elements.askWindow.classList.contains('visible')).toBe(true);
    });

    it('hides the ask input and skips focus for result-only summarize windows', async () => {
        vi.useFakeTimers();
        const elements = createElements();
        const focusSpy = vi.spyOn(elements.askInput, 'focus');
        const view = new window.GeminiViewWindow(elements);

        await view.show({ right: 20, bottom: 20 }, null, 'Summarize Page', null, null, {
            hideInput: true,
            autoFocus: false,
        });
        vi.runAllTimers();

        expect(elements.askWindow.classList.contains('result-only')).toBe(true);
        expect(elements.inputContainer.classList.contains('hidden')).toBe(true);
        expect(elements.askInput.disabled).toBe(true);
        expect(focusSpy).not.toHaveBeenCalled();
        vi.useRealTimers();
    });

    it('keeps the footer visible for the follow-up input before any result arrives', async () => {
        const elements = createElements();
        const view = new window.GeminiViewWindow(elements);

        await view.show({ right: 20, bottom: 20 }, null, 'Ask');

        expect(elements.windowFooter.classList.contains('hidden')).toBe(false);
        expect(elements.footerActions.classList.contains('hidden')).toBe(true);
        expect(elements.footerStop.classList.contains('hidden')).toBe(true);
    });

    it('hides the footer in result-only mode until actions are available', async () => {
        const elements = createElements();
        const view = new window.GeminiViewWindow(elements);

        await view.show({ right: 20, bottom: 20 }, null, 'Summarize Page', null, null, {
            hideInput: true,
            autoFocus: false,
        });
        expect(elements.windowFooter.classList.contains('hidden')).toBe(true);

        view.showLoading('Loading');
        expect(elements.windowFooter.classList.contains('hidden')).toBe(false);
        expect(elements.footerStop.classList.contains('hidden')).toBe(false);

        view.showResult('<p>done</p>', null, false);
        expect(elements.footerStop.classList.contains('hidden')).toBe(true);
        expect(elements.footerActions.classList.contains('hidden')).toBe(false);
    });

    it('collapses while waiting for the first token and expands when content streams in', async () => {
        const elements = createElements();
        const view = new window.GeminiViewWindow(elements);

        await view.show({ right: 20, bottom: 20 }, 'selection', 'Explain');
        expect(view.isCollapsed()).toBe(false);

        view.showLoading('Explaining...');
        expect(view.isCollapsed()).toBe(true);
        expect(elements.askWindow.classList.contains('is-collapsed')).toBe(true);

        view.showResult('', null, true);
        expect(view.isCollapsed()).toBe(true);

        view.showResult('<p>first chunk</p>', null, true);
        expect(view.isCollapsed()).toBe(false);
        expect(elements.askWindow.classList.contains('is-collapsed')).toBe(false);
    });

    it('折叠和首次展开按实际尺寸靠近点击点，后续输出不再重新定位', async () => {
        const elements = createElements();
        const view = new window.GeminiViewWindow(elements);
        const point = { x: 950, y: 760 };
        const position = window.GeminiViewLayout.positionElement;
        await view.show({}, '选区', '翻译', () => {}, point);
        view.showLoading();
        expect(position).toHaveBeenCalledTimes(2);
        expect(position).toHaveBeenLastCalledWith(elements.askWindow, null, true, point);

        view.showResult('内容', null, true);
        expect(position).toHaveBeenCalledTimes(3);
        expect(position).toHaveBeenLastCalledWith(elements.askWindow, null, true, point);
        view.showResult('内容更新', null, true);
        view.showResult('内容更新完毕');
        expect(position).toHaveBeenCalledTimes(3);
    });

    it('等待时每帧跟随最新鼠标位置，首段输出后停住', async () => {
        const elements = createElements();
        const view = new window.GeminiViewWindow(elements);
        const position = window.GeminiViewLayout.positionElement;
        const frames = vi.spyOn(window, 'requestAnimationFrame').mockReturnValue(7);
        const move = (x, y) =>
            document.dispatchEvent(new MouseEvent('mousemove', { clientX: x, clientY: y }));
        await view.show({}, '选区', '翻译', null, { x: 420, y: 330 });
        view.showLoading();
        move(520, 440);
        move(630, 510);
        expect(frames).toHaveBeenCalledTimes(1);
        frames.mock.calls[0][0]();
        expect(position).toHaveBeenLastCalledWith(elements.askWindow, null, true, {
            x: 630,
            y: 510,
        });

        const cancel = vi.spyOn(window, 'cancelAnimationFrame');
        move(720, 560);
        view.showResult('首段', null, true);
        expect(cancel).toHaveBeenCalledWith(7);
        expect(position).toHaveBeenLastCalledWith(elements.askWindow, null, true, {
            x: 720,
            y: 560,
        });
        move(820, 620);
        expect(frames).toHaveBeenCalledTimes(2);
    });

    it.each(['展开', '关闭', '拖动', '固定'])('手动%s时停止等待跟随', async (action) => {
        const elements = createElements();
        elements.buttons.headerExpand = document.createElement('button');
        const view = new window.GeminiViewWindow(elements);
        await view.show({}, '选区', '翻译', null, { x: 420, y: 330 });
        view.showLoading();
        const frames = vi.spyOn(window, 'requestAnimationFrame').mockReturnValue(8);
        const cancel = vi.spyOn(window, 'cancelAnimationFrame');
        const move = () => document.dispatchEvent(new MouseEvent('mousemove', { clientX: 500 }));
        move();
        if (action === '展开') elements.buttons.headerExpand.click();
        if (action === '关闭') view.hide();
        if (action === '拖动') view.undockWindow();
        if (action === '固定') view.setPinned(true);
        expect(cancel).toHaveBeenCalledWith(8);
        move();
        expect(frames).toHaveBeenCalledTimes(1);
    });

    it('等待中手动最小化会停止跟随，首段和最终回答都不抢焦点或展开', async () => {
        const elements = createElements();
        const view = new window.GeminiViewWindow(elements);
        const focus = vi.spyOn(elements.askInput, 'focus');
        vi.useFakeTimers();
        try {
            await view.show({}, '选区', '翻译', null, { x: 420, y: 330 });
            view.showLoading();
            elements.buttons.headerMinimize.click();
            const frames = vi.spyOn(window, 'requestAnimationFrame');
            document.dispatchEvent(new MouseEvent('mousemove', { clientX: 500 }));
            expect(frames).not.toHaveBeenCalled();
            view.showResult('首段', null, true);
            expect(view.isCollapsed()).toBe(true);
            view.showResult('完整回答');
            vi.runAllTimers();
            expect(focus).not.toHaveBeenCalled();
            expect(view.isVisible()).toBe(true);
            expect(elements.askWindow.classList.contains('is-minimized')).toBe(true);
            elements.buttons.headerExpand.click();
            expect(view.isCollapsed()).toBe(false);
            expect(elements.resultText.textContent).toBe('完整回答');
        } finally {
            vi.useRealTimers();
        }
    });

    it('恢复时保留草稿、固定、贴边和阅读位置，关闭重开清除最小化状态', async () => {
        const elements = createElements();
        const view = new window.GeminiViewWindow(elements);
        await view.show({}, '选区', '翻译');
        view.showResult('第一段', null, true);
        view.setPinned(true);
        view.dockWindow('right', 160);
        view.setInputValue('追问草稿');
        elements.resultArea.scrollTop = 120;
        elements.buttons.headerMinimize.click();
        elements.resultArea.scrollTop = 0;
        view.showResult('完整回答');
        elements.buttons.headerExpand.click();
        expect(elements.resultArea.scrollTop).toBe(120);
        expect(elements.askInput.value).toBe('追问草稿');
        expect(view.isPinned()).toBe(true);
        expect(elements.askWindow.dataset.dock).toBe('right');
        elements.buttons.headerMinimize.click();
        view.hide();
        await view.show({}, null, '提问');
        expect(view.isCollapsed()).toBe(false);
        expect(elements.askWindow.dataset.status).toBe('');
        expect(elements.askInput.value).toBe('');
    });

    it('最小化拖至右下角后按展开尺寸限制位置', async () => {
        const elements = createElements();
        const view = new window.GeminiViewWindow(elements);
        await view.show({}, null, '提问');
        elements.buttons.headerMinimize.click();
        const { innerWidth, innerHeight } = window;
        elements.askWindow.getBoundingClientRect = () =>
            new DOMRect(innerWidth - 120, innerHeight - 40, 380, 360);
        elements.buttons.headerExpand.click();
        expect(elements.askWindow.style.left).toBe(`${innerWidth - 380}px`);
        expect(elements.askWindow.style.top).toBe(`${innerHeight - 360}px`);
    });

    it('拖动等待中的标题栏后，展开不跳回点击位置', async () => {
        const view = new window.GeminiViewWindow(createElements());
        await view.show({}, '选区', '翻译', null, { x: 950, y: 760 });
        view.showLoading();
        view.undockWindow();
        window.GeminiViewLayout.positionElement.mockClear();
        view.showResult('结果');
        expect(window.GeminiViewLayout.positionElement).not.toHaveBeenCalled();
    });

    it('keeps the window expanded for follow-up questions after a result is shown', async () => {
        const elements = createElements();
        const view = new window.GeminiViewWindow(elements);

        await view.show({ right: 20, bottom: 20 }, 'selection', 'Explain');
        view.showLoading('Explaining...');
        view.showResult('<p>answer</p>', null, false);

        view.showLoading();
        expect(view.isCollapsed()).toBe(false);
    });

    it('expands the collapsed window on error and via the expand button', async () => {
        const elements = createElements();
        elements.buttons.headerExpand = document.createElement('button');
        const view = new window.GeminiViewWindow(elements);

        await view.show({ right: 20, bottom: 20 }, 'selection', 'Explain');
        view.showLoading('Explaining...');
        elements.buttons.headerExpand.click();
        expect(view.isCollapsed()).toBe(false);

        await view.show({ right: 20, bottom: 20 }, 'selection', 'Explain');
        view.showLoading('Explaining...');
        view.showError('Boom');
        expect(view.isCollapsed()).toBe(false);

        await view.show({ right: 20, bottom: 20 }, 'selection', 'Explain');
        view.showLoading('Explaining...');
        view.hide();
        expect(view.isCollapsed()).toBe(false);
    });

    it('浮窗在流式更新和完成时保留阅读位置，追问时才回到顶部', async () => {
        const elements = createElements();
        Object.defineProperty(elements.resultArea, 'scrollHeight', {
            configurable: true,
            get: () => 800,
        });
        Object.defineProperty(elements.resultArea, 'clientHeight', {
            configurable: true,
            get: () => 200,
        });
        elements.resultArea.scrollTop = 0;
        const view = new window.GeminiViewWindow(elements);

        await view.show({ right: 20, bottom: 20 }, null, 'Ask');
        view.showResult('<p>chunk one</p>', null, true);
        expect(elements.resultArea.scrollTop).toBe(0);

        elements.resultArea.scrollTop = 120;
        view.showResult('<p>chunk one</p><p>chunk two</p>', null, true);
        expect(elements.resultArea.scrollTop).toBe(120);

        elements.resultArea.scrollTop = 240;
        view.showResult('<p>chunk one</p><p>chunk two</p><p>done</p>', null, false);
        expect(elements.resultArea.scrollTop).toBe(240);

        view.showLoading('追问中');
        expect(elements.resultArea.scrollTop).toBe(0);
    });

    it('toggles the pinned state for outside-click dismissal', async () => {
        const elements = createElements();
        elements.buttons.headerPin = document.createElement('button');
        const view = new window.GeminiViewWindow(elements);

        await view.show({ right: 20, bottom: 20 }, null, 'Ask');
        expect(view.isPinned()).toBe(false);

        view.togglePinned();
        expect(view.isPinned()).toBe(true);
        expect(elements.buttons.headerPin.classList.contains('is-pinned')).toBe(true);
        expect(elements.askWindow.classList.contains('is-pinned')).toBe(true);

        view.hide();
        expect(view.isPinned()).toBe(false);
        expect(elements.buttons.headerPin.classList.contains('is-pinned')).toBe(false);
    });

    it('summarizes selected translation targets in the dropdown trigger', () => {
        const elements = createElements();
        elements.translationTargetMenu.classList.add('hidden');
        elements.translationTargetOptions.innerHTML = `
            <label><input type="checkbox" name="translation-target" value="auto"><span>Auto</span></label>
            <label><input type="checkbox" name="translation-target" value="zh-Hans"><span>Chinese</span></label>
            <label><input type="checkbox" name="translation-target" value="ja"><span>Japanese</span></label>
        `;
        const view = new window.GeminiViewWindow(elements);

        view.setSelectedTranslationTargets(['zh-Hans', 'ja']);

        expect(elements.translationTargetSummary.textContent).toBe('Chinese, Japanese');

        view.toggleTranslationTargetDropdown();

        expect(elements.translationTargetMenu.classList.contains('hidden')).toBe(false);
        expect(elements.translationTargetTrigger.getAttribute('aria-expanded')).toBe('true');
    });

    it('collapses the translation target dropdown after a language is picked', () => {
        const elements = createElements();
        elements.translationTargetMenu.classList.add('hidden');
        elements.translationTargetOptions.innerHTML = `
            <label><input type="radio" name="translation-target" value="auto"><span>Auto</span></label>
            <label><input type="radio" name="translation-target" value="zh-Hans"><span>Chinese</span></label>
        `;
        const view = new window.GeminiViewWindow(elements);

        view.toggleTranslationTargetDropdown();
        expect(elements.translationTargetMenu.classList.contains('hidden')).toBe(false);

        view.closeTranslationTargetDropdown();

        expect(elements.translationTargetMenu.classList.contains('hidden')).toBe(true);
        expect(elements.translationTargetTrigger.getAttribute('aria-expanded')).toBe('false');
    });

    it('opens generated result images in a zoomable preview', () => {
        const elements = createElements();
        document.body.appendChild(elements.askWindow);
        const view = new window.GeminiViewWindow(elements);

        view.showResult(
            '<div class="generated-images-grid"><img class="generated-image" src="data:image/png;base64,AAAA" alt="Generated"></div>',
            null,
            false
        );

        elements.resultText.querySelector('.generated-image').click();

        const preview = document.body.querySelector('.gemini-image-preview');
        const previewImage = preview.querySelector('.gemini-image-preview-img');
        expect(preview.classList.contains('visible')).toBe(true);
        expect(previewImage.src).toBe('data:image/png;base64,AAAA');

        preview.dispatchEvent(new WheelEvent('wheel', { deltaY: -100, bubbles: true }));

        expect(previewImage.style.transform).toContain('scale(1.1)');

        preview.querySelector('.gemini-image-preview-close').click();

        expect(preview.classList.contains('visible')).toBe(false);
    });

    it('closes the zoom preview when the nested close icon is clicked', () => {
        const elements = createElements();
        document.body.appendChild(elements.askWindow);
        const view = new window.GeminiViewWindow(elements);

        view.showResult(
            '<div class="generated-images-grid"><img class="generated-image" src="data:image/png;base64,CCCC" alt="Generated"></div>',
            null,
            false
        );

        elements.resultText.querySelector('.generated-image').click();

        const preview = document.body.querySelector('.gemini-image-preview');
        const closeIconPath = preview.querySelector('.gemini-image-preview-close path');
        closeIconPath.dispatchEvent(
            new MouseEvent('mousedown', {
                button: 0,
                bubbles: true,
                cancelable: true,
            })
        );

        expect(preview.classList.contains('is-panning')).toBe(false);

        closeIconPath.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));

        expect(preview.classList.contains('visible')).toBe(false);
        expect(preview.hidden).toBe(true);
    });
});
