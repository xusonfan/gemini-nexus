(function () {
    if (window.GeminiNexusPageGuard?.isDisabled) return;

    function isExtensionContextValid() {
        try {
            return Boolean(chrome.runtime?.id);
        } catch {
            return false;
        }
    }

    if (!isExtensionContextValid()) return;

    const shortcuts = window.GeminiShortcuts;
    const router = window.GeminiMessageRouter;
    const Overlay = window.GeminiNexusOverlay;
    const Controller = window.GeminiToolbarController;
    const Bubble = window.GeminiFloatingBubble;
    const settingsSync = window.GeminiContentSettingsSync;

    function removeStalePageHosts() {
        document
            .querySelectorAll(
                '#gemini-nexus-toolbar-host[data-gemini-nexus-ui="toolbar"], .gemini-bubble-host'
            )
            .forEach((node) => node.remove());
    }

    function ensureFloatingBubble(toolbar) {
        const bubble = window.GeminiNexusFloatingBubbleInstance;
        if (bubble) {
            if (bubble.host && !bubble.host.isConnected) document.body.append(bubble.host);
            return;
        }
        if (!Bubble) return;
        const floatingBubble = new Bubble(toolbar);
        floatingBubble.init();
        window.GeminiNexusFloatingBubbleInstance = floatingBubble;
    }

    function clearReadyState() {
        try {
            window.GeminiNexusToolbarControllerInstance?.destroy?.();
        } catch {
            // 旧实例可能已因扩展重载失效，忽略销毁错误
        }
        try {
            window.GeminiNexusFloatingBubbleInstance?.destroy?.();
        } catch {
            // 同上
        }
        window.GeminiNexusToolbarControllerInstance = null;
        window.GeminiNexusSelectionOverlayInstance = null;
        window.GeminiNexusFloatingBubbleInstance = null;
        window.GeminiContentSettingsSyncInitialized = false;
        window.GeminiNexusContentReady = false;
    }

    function canReuseReadyInstance() {
        const toolbar = window.GeminiNexusToolbarControllerInstance;
        if (!toolbar) return false;
        if (!toolbar.ui?.host && !document.getElementById('gemini-nexus-toolbar-host'))
            return false;
        try {
            // 扩展重载后，旧实例的运行时可能已失效。
            chrome.runtime.getURL('');
            return true;
        } catch {
            return false;
        }
    }

    if (window.GeminiNexusContentReady === true && !canReuseReadyInstance()) {
        clearReadyState();
    }

    if (window.GeminiNexusContentReady === true) {
        const floatingToolbar = window.GeminiNexusToolbarControllerInstance;
        let selectionOverlay = window.GeminiNexusSelectionOverlayInstance;
        // Some pages replace the document contents while preserving the content script.
        const host = floatingToolbar?.ui?.host;
        if (host && !host.isConnected) document.documentElement.append(host);

        if (!selectionOverlay && Overlay) {
            selectionOverlay = new Overlay();
            window.GeminiNexusSelectionOverlayInstance = selectionOverlay;
        }

        if (router && floatingToolbar && selectionOverlay && router.isInitialized !== true) {
            router.init(floatingToolbar, selectionOverlay);
        }

        shortcuts?.setController?.(floatingToolbar);
        settingsSync?.init?.(floatingToolbar);

        ensureFloatingBubble(floatingToolbar);
        return;
    }

    removeStalePageHosts();

    const selectionOverlay = new Overlay();
    const floatingToolbar = new Controller();
    window.GeminiNexusSelectionOverlayInstance = selectionOverlay;
    window.GeminiNexusToolbarControllerInstance = floatingToolbar;

    router.init(floatingToolbar, selectionOverlay);

    shortcuts?.setController?.(floatingToolbar);

    settingsSync?.init?.(floatingToolbar);

    ensureFloatingBubble(floatingToolbar);

    window.GeminiNexusContentReady = true;
})();
