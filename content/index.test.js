// @vitest-environment jsdom

import { beforeEach, describe, expect, it, vi } from 'vitest';

async function installContentIndex(storageResult, options = {}) {
    vi.resetModules();
    window.history.replaceState(null, '', '/docs/page');
    const postMessageSpy = vi.spyOn(window, 'postMessage').mockImplementation(() => {});

    let storageChanged;
    const controller = {
        setSelectionEnabled: vi.fn(),
        setImageToolsEnabled: vi.fn(),
        setGeneratedImageWatermarkRemovalEnabled: vi.fn(),
        setCustomSelectionTools: vi.fn(),
        setSelectionClickAction: vi.fn(),
    };
    const router = { init: vi.fn() };
    const shortcuts = { setController: vi.fn() };

    window.GeminiNexusPageGuard = { isDisabled: false };
    window.GeminiMessageRouter = router;
    window.GeminiShortcuts = shortcuts;
    window.GeminiNexusOverlay = vi.fn();
    window.GeminiToolbarController = vi.fn(() => controller);

    globalThis.chrome = {
        runtime: {
            id: 'test-extension-id',
            lastError: null,
            getURL: vi.fn((path) => `chrome-extension://test-extension-id/${path}`),
        },
        storage: {
            local: {
                get: vi.fn((keys, callback) => {
                    if (options.storageReadError) {
                        chrome.runtime.lastError = { message: options.storageReadError };
                    }
                    callback(storageResult);
                    chrome.runtime.lastError = null;
                }),
            },
            onChanged: {
                addListener: vi.fn((listener) => {
                    storageChanged = listener;
                }),
            },
        },
    };

    await import('./selection_blacklist.js');
    await import('./settings_sync.js');
    await import('./index.js');

    return { controller, storageChanged, postMessageSpy };
}

describe('content index text selection blacklist', () => {
    beforeEach(() => {
        document.body.replaceChildren();
        delete window.GeminiSelectionBlacklist;
        delete window.GeminiContentSettingsSync;
        delete window.GeminiContentSettingsSyncInitialized;
        delete window.GeminiNexusContentReady;
        delete window.GeminiNexusToolbarControllerInstance;
        delete window.GeminiNexusSelectionOverlayInstance;
        delete window.GeminiNexusFloatingBubbleInstance;
        delete window.GeminiFloatingBubble;
    });

    it('disables selection toolbar on blacklisted current pages', async () => {
        const { controller } = await installContentIndex({
            geminiTextSelectionEnabled: true,
            geminiTextSelectionBlacklist: 'localhost/docs',
        });

        expect(controller.setSelectionEnabled).toHaveBeenCalledWith(false);
    });

    it('recomputes selection toolbar availability when blacklist changes', async () => {
        const { controller, storageChanged } = await installContentIndex({
            geminiTextSelectionEnabled: true,
            geminiTextSelectionBlacklist: '',
        });

        controller.setSelectionEnabled.mockClear();
        storageChanged(
            {
                geminiTextSelectionBlacklist: { newValue: 'localhost/docs' },
            },
            'local'
        );

        expect(controller.setSelectionEnabled).toHaveBeenCalledWith(false);
    });

    it('marks the page as initialized so startup injection can avoid duplicates', async () => {
        const { controller } = await installContentIndex({
            geminiTextSelectionEnabled: true,
            geminiTextSelectionBlacklist: '',
        });

        expect(window.GeminiNexusContentReady).toBe(true);
        expect(controller.setSelectionEnabled).toHaveBeenCalledWith(true);
    });

    it('clears only stale Nexus toolbar hosts when starting a new controller', async () => {
        document.body.innerHTML = `
            <div id="gemini-nexus-toolbar-host"></div>
            <div class="gemini-bubble-host"></div>
            <div id="other" data-gemini-nexus-ui="toolbar"></div>
            <div id="gemini-nexus-toolbar-host" data-gemini-nexus-ui="toolbar"></div>
            <div id="gemini-nexus-toolbar-host" data-gemini-nexus-ui="toolbar"></div>
        `;
        const [pageElement, , otherToolbar] = document.body.children;

        await installContentIndex({ geminiTextSelectionEnabled: true });

        expect([...document.body.children]).toEqual([pageElement, otherToolbar]);
    });

    it('rebinds shortcut events and message routing when content scripts are reinjected', async () => {
        vi.resetModules();
        const liveHost = document.createElement('div');
        liveHost.id = 'gemini-nexus-toolbar-host';
        liveHost.dataset.geminiNexusUi = 'toolbar';
        document.body.append(liveHost);
        const controller = {};
        const selectionOverlay = {};
        const shortcuts = { setController: vi.fn() };
        const router = { init: vi.fn() };

        window.GeminiNexusPageGuard = { isDisabled: false };
        window.GeminiNexusContentReady = true;
        window.GeminiNexusToolbarControllerInstance = controller;
        window.GeminiNexusSelectionOverlayInstance = selectionOverlay;
        window.GeminiShortcuts = shortcuts;
        window.GeminiMessageRouter = router;
        window.GeminiToolbarController = vi.fn();
        globalThis.chrome = {
            runtime: {
                id: 'test-extension-id',
                getURL: vi.fn((path) => `chrome-extension://test/${path}`),
            },
        };

        await import('./index.js');

        expect(shortcuts.setController).toHaveBeenCalledWith(controller);
        expect(window.GeminiToolbarController).not.toHaveBeenCalled();
        expect(liveHost.isConnected).toBe(true);
        expect(router.init).toHaveBeenCalledWith(controller, selectionOverlay);
    });

    it('rebuilds when a ready page still has an invalidated extension context', async () => {
        vi.resetModules();
        const oldController = { destroy: vi.fn() };
        const newController = {
            setSelectionEnabled: vi.fn(),
            setImageToolsEnabled: vi.fn(),
            setGeneratedImageWatermarkRemovalEnabled: vi.fn(),
            setCustomSelectionTools: vi.fn(),
        };
        const selectionOverlay = {};
        const shortcuts = { setController: vi.fn() };
        const router = { init: vi.fn() };
        document.body.innerHTML = '<div id="gemini-nexus-toolbar-host"></div>';

        window.GeminiNexusPageGuard = { isDisabled: false };
        window.GeminiNexusContentReady = true;
        window.GeminiNexusToolbarControllerInstance = oldController;
        window.GeminiNexusSelectionOverlayInstance = selectionOverlay;
        window.GeminiShortcuts = shortcuts;
        window.GeminiMessageRouter = router;
        window.GeminiNexusOverlay = vi.fn(() => selectionOverlay);
        window.GeminiToolbarController = vi.fn(() => newController);
        window.GeminiContentSettingsSync = { init: vi.fn() };
        globalThis.chrome = {
            runtime: {
                id: 'test-extension-id',
                getURL: vi.fn(() => {
                    throw new Error('Extension context invalidated.');
                }),
            },
            storage: {
                local: { get: vi.fn((keys, callback) => callback({})) },
                onChanged: { addListener: vi.fn() },
            },
        };

        await import('./index.js');

        expect(oldController.destroy).toHaveBeenCalled();
        expect(window.GeminiToolbarController).toHaveBeenCalled();
        expect(window.GeminiNexusContentReady).toBe(true);
        expect(shortcuts.setController).toHaveBeenCalledWith(newController);
    });

    it('reattaches the detached toolbar host without duplicating the controller or listeners', async () => {
        const { controller } = await installContentIndex({});
        const host = document.createElement('div');
        host.id = 'gemini-nexus-toolbar-host';
        controller.ui = { host };
        const bubbleHost = document.createElement('div');
        window.GeminiNexusFloatingBubbleInstance = { host: bubbleHost };
        window.GeminiMessageRouter.isInitialized = true;
        vi.resetModules();
        await import('./index.js');
        expect(host.isConnected).toBe(true);
        expect(bubbleHost.isConnected).toBe(true);
        expect(chrome.storage.onChanged.addListener).toHaveBeenCalledOnce();
        host.remove();
        expect(window.GeminiToolbarController).toHaveBeenCalledOnce();
        expect(window.GeminiMessageRouter.init).toHaveBeenCalledOnce();
    });

    it('creates a fresh selection overlay when reinjecting over an older ready page', async () => {
        vi.resetModules();
        const controller = {};
        const overlay = {};
        const shortcuts = { setController: vi.fn() };
        const router = { init: vi.fn() };
        document.body.innerHTML = '<div id="gemini-nexus-toolbar-host"></div>';

        window.GeminiNexusPageGuard = { isDisabled: false };
        window.GeminiNexusContentReady = true;
        window.GeminiNexusToolbarControllerInstance = controller;
        window.GeminiShortcuts = shortcuts;
        window.GeminiMessageRouter = router;
        window.GeminiNexusOverlay = vi.fn(() => overlay);
        window.GeminiToolbarController = vi.fn();
        globalThis.chrome = {
            runtime: {
                id: 'test-extension-id',
                getURL: vi.fn((path) => `chrome-extension://test/${path}`),
            },
        };

        await import('./index.js');

        expect(window.GeminiNexusOverlay).toHaveBeenCalledWith();
        expect(window.GeminiNexusSelectionOverlayInstance).toBe(overlay);
        expect(router.init).toHaveBeenCalledWith(controller, overlay);
    });

    it('初次读取划词圆点动作，只响应本地更新和删除', async () => {
        const { controller, storageChanged } = await installContentIndex({
            geminiSelectionClickAction: 'translate',
        });
        expect(chrome.storage.local.get.mock.calls[0][0]).toContain('geminiSelectionClickAction');
        expect(controller.setSelectionClickAction).toHaveBeenCalledWith('translate');
        const change = { geminiSelectionClickAction: { newValue: 'custom:formal' } };
        storageChanged(change, 'sync');
        expect(controller.setSelectionClickAction).toHaveBeenCalledOnce();
        storageChanged(change, 'local');
        expect(controller.setSelectionClickAction).toHaveBeenLastCalledWith('custom:formal');
        storageChanged({ geminiSelectionClickAction: { oldValue: 'custom:formal' } }, 'local');
        expect(controller.setSelectionClickAction).toHaveBeenLastCalledWith(undefined);
    });

    it('loads and hot-updates custom selection tools', async () => {
        const tools = [{ id: 'formal', name: 'Formal', prompt: 'Rewrite: {text}' }];
        const { controller, storageChanged } = await installContentIndex({
            geminiTextSelectionEnabled: true,
            geminiTextSelectionBlacklist: '',
            geminiCustomSelectionTools: tools,
        });

        expect(controller.setCustomSelectionTools).toHaveBeenCalledWith(tools);

        const nextTools = [{ id: 'explain', name: 'Explain code', prompt: 'Explain:\n{text}' }];
        storageChanged(
            {
                geminiCustomSelectionTools: { newValue: nextTools },
            },
            'local'
        );

        expect(controller.setCustomSelectionTools).toHaveBeenLastCalledWith(nextTools);
    });

    it('loads and hot-updates generated image watermark cleanup', async () => {
        const { controller, postMessageSpy, storageChanged } = await installContentIndex({
            geminiTextSelectionEnabled: true,
            geminiTextSelectionBlacklist: '',
            geminiGeneratedImageWatermarkRemovalEnabled: false,
        });

        expect(controller.setGeneratedImageWatermarkRemovalEnabled).toHaveBeenCalledWith(false);
        expect(postMessageSpy).not.toHaveBeenCalledWith(
            expect.objectContaining({
                type: 'GEMINI_NEXUS_WATERMARK_REMOVAL_ENABLED',
            }),
            '*'
        );

        storageChanged(
            {
                geminiGeneratedImageWatermarkRemovalEnabled: { newValue: true },
            },
            'local'
        );

        expect(controller.setGeneratedImageWatermarkRemovalEnabled).toHaveBeenLastCalledWith(true);
        expect(postMessageSpy).not.toHaveBeenCalledWith(
            expect.objectContaining({
                type: 'GEMINI_NEXUS_WATERMARK_REMOVAL_ENABLED',
            }),
            '*'
        );
    });

    it('keeps current toolbar state when the initial settings read fails', async () => {
        const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});

        try {
            const { controller } = await installContentIndex(
                {
                    geminiTextSelectionEnabled: false,
                    geminiTextSelectionBlacklist: '',
                    geminiCustomSelectionTools: [{ id: 'formal' }],
                    geminiImageToolsEnabled: false,
                },
                { storageReadError: 'Storage unavailable' }
            );

            expect(controller.setSelectionEnabled).not.toHaveBeenCalled();
            expect(controller.setImageToolsEnabled).not.toHaveBeenCalled();
            expect(controller.setGeneratedImageWatermarkRemovalEnabled).not.toHaveBeenCalled();
            expect(controller.setCustomSelectionTools).not.toHaveBeenCalled();
            expect(warnSpy).toHaveBeenCalledWith(
                'Failed to load content toolbar settings:',
                'Storage unavailable'
            );
        } finally {
            warnSpy.mockRestore();
        }
    });
});
