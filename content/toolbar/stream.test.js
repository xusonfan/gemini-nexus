// @vitest-environment jsdom
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

describe('Web quick-ask progress and recovery', () => {
    let ui, actions, handle, elements;
    beforeAll(async () => {
        window.GeminiToolbarIcons = { COPY: 'Copy' };
        window.GeminiToolbarDOM = class {};
        await import('../../shared/utils/id_global.js');
        await import('./i18n.js');
        await import('./view/image_preview.js');
        await import('./view/translation_targets.js');
        await import('./view/widget.js');
        await import('./view/error_card.js');
        await import('./view/window_state.js');
        await import('./view/window.js');
        await import('./view/index.js');
        await import('./ui/translation_target_store.js');
        await import('./ui/toolbar_ui.js');
        await import('./actions.js');
        await import('./stream.js');
    });

    beforeEach(() => {
        vi.stubGlobal('chrome', { runtime: { sendMessage: vi.fn() } });
        window.GeminiToolbarI18n.setLanguagePreference('zh');
        const shadow = document.createElement('div').attachShadow({ mode: 'open' });
        shadow.innerHTML = `<div class="visible" id="ask-window">
            <div id="result-text"></div><button id="btn-retry"></button>
            <button id="btn-header-minimize"></button><button id="btn-header-expand"></button>
            <span id="window-status"></span>
            <div id="footer-stop"></div><div id="footer-actions"></div>
        </div>`;
        ui = new window.GeminiToolbarUI();
        ui.view = new window.GeminiToolbarView(shadow);
        elements = ui.view.elements;
        actions = new window.GeminiToolbarActions(ui);
        actions.lastRequest = { action: 'QUICK_ASK', provider: 'web', text: 'translate' };
        actions.lastTranslationRequest = { type: 'text', selection: 'example' };
        ui.setCallbacks({ onTranslationTargetsChange: () => actions.handleRetry() });
        elements.buttons.retry.onclick = () => actions.handleRetry();
        const receive = new window.GeminiStreamHandler(ui).handleStreamMessage;
        handle = (message) => receive({ source: 'toolbar', requestId: 'active', ...message });
    });

    afterEach(() => vi.unstubAllGlobals());

    function progress(stage, source = 'toolbar') {
        handle({ action: 'GEMINI_WEB_PROGRESS', source, stage });
    }

    it.each([
        ['success', '已完成'],
        ['cancelled', '已停止'],
        ['error', '生成失败'],
    ])('最小化后收到 %s 不自动展开，保留最终状态', (status, label) => {
        ui.activeRequestId = 'active';
        ui.showLoading();
        elements.buttons.headerMinimize.click();
        expect(elements.windowStatus.textContent).toBe('生成中');
        expect(ui.activeRequestId).toBe('active');
        handle({ action: 'GEMINI_STREAM_DONE', result: { status, text: '回复' } });
        // 模拟最终渲染晚于结束通知。
        if (status !== 'error') ui.view.showResult('回复', null, false);
        expect(elements.windowStatus.textContent).toBe(label);
        expect(ui.isWindowCollapsed()).toBe(true);
        expect(ui.activeRequestId).toBeNull();
        elements.buttons.headerExpand.click();
        expect(ui.isWindowCollapsed()).toBe(false);
        expect(elements.resultText.textContent).toContain('回复');
    });

    it('keeps repeated Enter from replacing a request and routes stop to its own ID', () => {
        actions.handleSubmitAsk('First', null);
        actions.handleSubmitAsk('First', null);
        expect(chrome.runtime.sendMessage).toHaveBeenCalledOnce();
        const [{ source, requestId }] = chrome.runtime.sendMessage.mock.calls[0];
        expect(source).toBe('toolbar');
        expect(requestId).toBeTruthy();
        actions.handleCancel();
        expect(chrome.runtime.sendMessage).toHaveBeenLastCalledWith({
            action: 'CANCEL_QUICK_ASK',
            requestId,
        });
        ui.stopLoading();
        actions.handleRetry();
        expect(chrome.runtime.sendMessage.mock.lastCall[0].requestId).not.toBe(requestId);
    });

    it('ignores delayed progress, replies and runtime errors after stop and resubmit', async () => {
        const deferred = Promise.withResolvers();
        chrome.runtime.sendMessage.mockReturnValueOnce(deferred.promise);
        const onSessionId = vi.fn();
        const receive = new window.GeminiStreamHandler(ui, { onSessionId }).handleStreamMessage;
        const show = vi.spyOn(ui, 'showResult');
        actions.handleSubmitAsk('First', null);
        const old = chrome.runtime.sendMessage.mock.lastCall[0];
        actions.handleCancel();
        ui.stopLoading();
        actions.handleSubmitAsk('Second', null);
        const current = chrome.runtime.sendMessage.mock.lastCall[0];
        const done = {
            action: 'GEMINI_STREAM_DONE',
            result: { status: 'success', text: 'fresh' },
            sessionId: 'current',
        };
        receive({ ...old, action: 'GEMINI_WEB_PROGRESS', stage: 'sending' });
        receive({ ...old, action: 'GEMINI_STREAM_UPDATE', text: 'late' });
        receive({
            ...old,
            ...done,
            sessionId: 'stale',
            result: { status: 'error', text: 'old', webSent: true },
        });
        receive({ ...done, source: 'toolbar' });
        receive({ ...done, requestId: current.requestId });
        deferred.resolve({ status: 'error', error: 'old failure' });
        await deferred.promise;
        expect(show).not.toHaveBeenCalled();
        expect(onSessionId).not.toHaveBeenCalled();
        expect(elements.buttons.retry.disabled).toBe(false);
        expect(elements.resultText.querySelector('[role="status"]').textContent).toBe('');
        receive({ ...current, ...done });
        receive({ ...current, ...done });
        expect(onSessionId).toHaveBeenCalledExactlyOnceWith('current');
        expect(show).toHaveBeenCalledExactlyOnceWith('fresh', null, false, undefined);
    });

    it.each(['zh', 'en'])('updates a single accessible loading message in %s', (language) => {
        window.GeminiToolbarI18n.setLanguagePreference(language);
        ui.activeRequestId = 'active';
        ui.showLoading();
        const status = elements.resultText.querySelector('[role="status"]');
        const labels = new Set();
        for (const stage of [
            'loading',
            'preparing',
            'sending',
            'generating',
            'reading',
            'recovering',
        ]) {
            progress(stage);
            expect(elements.resultText.firstChild).toBe(status);
            const text = status.firstChild;
            progress(stage);
            expect(status.firstChild).toBe(text);
            labels.add(status.textContent);
        }
        expect(labels.size).toBe(6);
        expect(status.textContent).toContain(
            language === 'zh' ? '不会重复发送' : 'won’t be sent again'
        );
    });

    it('ignores hidden, unrelated, unknown and late progress', () => {
        ui.activeRequestId = 'active';
        ui.showLoading('Translating');
        progress('unknown');
        progress('generating', 'youtube-summary');
        handle({ action: 'GEMINI_WEB_PROGRESS', source: undefined, stage: 'loading' });
        elements.askWindow.classList.remove('visible');
        progress('preparing');
        expect(elements.resultText.textContent).toBe('Translating');
        elements.askWindow.classList.add('visible');
        ui.stopLoading();
        progress('generating');
        expect(elements.resultText.textContent).toBe('');

        ui.activeRequestId = 'active';
        ui.showLoading('Translating');
        ui.view.showResult('<p>Partial</p>', null, true);
        progress('recovering');
        expect(elements.resultText.innerHTML).toBe('<p>Partial</p>');
    });

    it('preserves the conversation link and blocks every retry path after a sent error', () => {
        ui.activeRequestId = 'active';
        ui.showLoading('Translating');
        const url = 'https://gemini.google.com/u/2/app/abcd';
        handle({
            action: 'GEMINI_STREAM_DONE',
            source: 'toolbar',
            result: { status: 'error', webSent: true, text: `<a href="${url}">查看官网</a>` },
        });
        progress('recovering');
        expect(elements.buttons.retry.disabled).toBe(true);
        elements.buttons.retry.click();
        ui.handleTranslationTargetsChange(['ja']);
        actions.handleRetry();
        expect(chrome.runtime.sendMessage).not.toHaveBeenCalled();
        expect(elements.resultText.querySelector('a').href).toBe(url);

        actions.handleSubmitAsk('New question', null, null, 'hydrogen');
        expect(chrome.runtime.sendMessage).toHaveBeenCalledExactlyOnceWith(
            expect.objectContaining({ text: 'New question' })
        );
        expect(elements.buttons.retry.disabled).toBe(false);
    });

    it('keeps translation target changes from resending a Web prompt during recovery', () => {
        ui.activeRequestId = 'active';
        ui.showLoading('Translating');
        progress('recovering');
        ui.handleTranslationTargetsChange(['ja']);
        actions.handleRetry();
        expect(chrome.runtime.sendMessage).not.toHaveBeenCalled();
        handle({ action: 'GEMINI_STREAM_DONE', result: { status: 'success', text: 'Done' } });
        ui.handleTranslationTargetsChange(['fr']);
        expect(chrome.runtime.sendMessage).toHaveBeenCalledOnce();
    });

    it('allows retrying a failure before send by changing the translation target', () => {
        ui.activeRequestId = 'active';
        ui.showLoading('Translating');
        handle({ action: 'GEMINI_STREAM_DONE', result: { status: 'error', text: 'Not ready' } });
        ui.handleTranslationTargetsChange(['ja']);
        expect(chrome.runtime.sendMessage).toHaveBeenCalledOnce();
    });
});
