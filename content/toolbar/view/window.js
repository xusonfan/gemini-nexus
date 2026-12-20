(function () {
    const Layout = window.GeminiViewLayout;
    const ICONS = window.GeminiToolbarIcons;
    const WINDOW_SIZE_STORAGE_KEY = 'gemini_nexus_window_size';

    function getDefaultTitle() {
        return window.GeminiToolbarStrings?.ask || 'Ask Gemini';
    }

    async function getSavedWindowSize() {
        const storage = globalThis.chrome?.storage?.local;
        if (!storage || typeof storage.get !== 'function') return null;

        try {
            const stored = await storage.get(WINDOW_SIZE_STORAGE_KEY);
            return stored?.[WINDOW_SIZE_STORAGE_KEY] || null;
        } catch {
            return null;
        }
    }

    /**
     * Sub-controller for the Ask Window
     */
    class WindowView {
        constructor(elements) {
            this.elements = elements;
            this.hideInput = false;
            this.autoFocus = true;
            this.pinned = false;
            this.openSequence = 0;
            this.isOpening = false;
            this.imagePreview = new window.GeminiImagePreviewController({
                resultText: this.elements.resultText,
                askWindow: this.elements.askWindow,
            });
            this.translationTargets = new window.GeminiTranslationTargetView(this.elements);
            this.hasResult = false;
            this.mode = 'expanded';
            this.followFrame = null;
            this.handleMouseMove = this.handleMouseMove.bind(this);
            this.elements.buttons?.headerMinimize?.addEventListener('click', (event) => {
                event.preventDefault();
                event.stopPropagation();
                this.minimize();
            });
            this.elements.buttons?.headerExpand?.addEventListener('click', (event) => {
                event.preventDefault();
                event.stopPropagation();
                this.restore();
            });
        }

        isCollapsed() {
            return this.mode !== 'expanded';
        }

        handleMouseMove(event) {
            const { askWindow } = this.elements;
            // 鼠标进入标题栏时暂停跟随，避免展开和关闭按钮躲开鼠标。
            if (askWindow.matches(':hover')) return;
            this.openingPoint = { x: event.clientX, y: event.clientY };
            if (this.followFrame !== null) return;
            this.followFrame = window.requestAnimationFrame(() => {
                this.followFrame = null;
                if (!askWindow.matches(':hover')) {
                    Layout.positionElement(askWindow, null, true, this.openingPoint);
                }
            });
        }

        stopFollowingMouse() {
            document.removeEventListener('mousemove', this.handleMouseMove, true);
            if (this.followFrame !== null) window.cancelAnimationFrame(this.followFrame);
            this.followFrame = null;
            this.openingPoint = null;
        }

        setMode(mode) {
            if (this.mode === mode) return;
            this.mode = mode;
            const { askWindow } = this.elements;
            askWindow.classList.toggle('is-collapsed', this.isCollapsed());
            askWindow.classList.toggle('is-minimized', mode === 'minimized');

            // 只在自动等待期间跟随；手动最小化留在原地，不再追踪鼠标。
            if (mode === 'minimized') {
                this.stopFollowingMouse();
                return;
            }
            if (!this.openingPoint) return;
            Layout.positionElement(askWindow, null, true, this.openingPoint);
            if (mode === 'waiting' && !this.pinned) {
                document.addEventListener('mousemove', this.handleMouseMove, true);
            } else {
                this.stopFollowingMouse();
            }
        }

        minimize() {
            if (this.mode === 'minimized') return;
            this.translationTargets.closeDropdown();
            this.savedScrollTop = this.elements.resultArea?.scrollTop ?? 0;
            this.setMode('minimized');
        }

        restore() {
            const minimized = this.mode === 'minimized';
            this.setMode('expanded');
            if (!minimized) return;
            const { askWindow, resultArea } = this.elements;
            if (resultArea) resultArea.scrollTop = this.savedScrollTop;
            // 紧凑标题栏可能被拖到右下角，恢复时按完整尺寸限制位置。
            const { left, top, width, height } = askWindow.getBoundingClientRect();
            if (!askWindow.hasAttribute('data-dock')) {
                askWindow.style.left = `${Math.max(0, Math.min(left, window.innerWidth - width))}px`;
            }
            askWindow.style.top = `${Math.max(0, Math.min(top, window.innerHeight - height))}px`;
        }

        setStatus(status) {
            if (this.status === status) return;
            this.status = status;
            const { askWindow, windowStatus } = this.elements;
            askWindow.dataset.status = status;
            if (windowStatus) {
                windowStatus.textContent =
                    window.GeminiToolbarStrings?.windowStatus?.[status] || '';
            }
        }

        async show(rect, contextText, title, resetDrag = null, mousePoint = null, options = {}) {
            if (!this.elements.askWindow) return false;
            const sequence = ++this.openSequence;
            this.isOpening = true;
            this.imagePreview.close();
            const savedSize = await getSavedWindowSize();
            if (sequence !== this.openSequence) return false;
            this.isOpening = false;
            this.hideInput = options?.hideInput === true;
            this.autoFocus = options?.autoFocus !== false && !this.hideInput;
            this.stopFollowingMouse();
            this.setMode('expanded');
            this.setStatus('');
            if (savedSize) {
                let { w, h } = savedSize;
                const maxW = window.innerWidth * 0.95;
                const maxH = window.innerHeight * 0.95;
                if (w > maxW) w = maxW;
                if (h > maxH) h = maxH;
                this.elements.askWindow.style.width = `${w}px`;
                this.elements.askWindow.style.height = `${h}px`;
            }

            if (resetDrag) {
                resetDrag();
                this.undockWindow();
            }

            this.openingPoint = mousePoint;
            Layout.positionElement(this.elements.askWindow, rect, true, mousePoint);

            this.elements.windowTitle.textContent = title || getDefaultTitle();
            if (contextText) {
                this.elements.contextPreview.textContent = contextText;
                this.elements.contextPreview.classList.remove('hidden');
            } else {
                this.elements.contextPreview.classList.add('hidden');
            }

            if (this.elements.askInput) this.elements.askInput.value = '';
            this.elements.resultText.innerHTML = '';
            this.translationTargets.hide();
            this.setInputVisible(!this.hideInput);
            this.setFooterState({ stop: false, actions: false });
            this.hasResult = false;
            this.loadingMessage = null;

            this.elements.askWindow.classList.toggle('result-only', this.hideInput);
            this.elements.askWindow.classList.add('visible');
            this.setPinned(false);
            if (this.autoFocus && this.elements.askInput) {
                setTimeout(() => {
                    if (sequence === this.openSequence && !this.isCollapsed()) {
                        this.elements.askInput.focus();
                    }
                }, 50);
            }
        }

        setInputVisible(visible) {
            const inputContainer =
                this.elements.inputContainer ||
                this.elements.askInput?.closest?.('.input-container');
            if (inputContainer) {
                inputContainer.classList.toggle('hidden', !visible);
            }
            if (this.elements.askInput) {
                this.elements.askInput.disabled = !visible;
                this.elements.askInput.tabIndex = visible ? 0 : -1;
            }
            this.inputVisible = visible;
            this.syncFooterVisibility();
        }

        setFooterState({ stop, actions }) {
            if (this.elements.footerStop)
                this.elements.footerStop.classList.toggle('hidden', !stop);
            if (this.elements.footerActions) {
                this.elements.footerActions.classList.toggle('hidden', !actions);
            }
            this.syncFooterVisibility();
        }

        // 追问输入框和操作按钮共用底栏，任一可见时都要保留底栏。
        syncFooterVisibility() {
            const footer = this.elements.windowFooter;
            if (!footer) return;
            const isShown = (element) => !!element && !element.classList.contains('hidden');
            const visible =
                this.inputVisible !== false ||
                isShown(this.elements.footerStop) ||
                isShown(this.elements.footerActions);
            footer.classList.toggle('hidden', !visible);
        }

        hide() {
            this.stopFollowingMouse();
            this.openSequence++;
            this.isOpening = false;
            this.translationTargets.closeDropdown();
            this.imagePreview.close();
            if (this.elements.askWindow) {
                this.elements.askWindow.classList.remove('visible');
                this.elements.askWindow.classList.remove('result-only');
            }
            this.setMode('expanded');
            this.setStatus('');
            this.setInputVisible(true);
            this.hideInput = false;
            this.autoFocus = true;
            this.setPinned(false);
        }

        isPinned() {
            return this.pinned === true;
        }

        setPinned(pinned) {
            this.pinned = pinned === true;
            if (this.pinned) this.stopFollowingMouse();
            const pinButton = this.elements.buttons?.headerPin;
            const strings = window.GeminiToolbarStrings || {};
            if (pinButton) {
                pinButton.classList.toggle('is-pinned', this.pinned);
                pinButton.setAttribute('aria-pressed', this.pinned ? 'true' : 'false');
                const label = this.pinned
                    ? strings.unpinWindow || 'Unpin window'
                    : strings.pinWindow || 'Pin window';
                pinButton.title = label;
                pinButton.setAttribute('aria-label', label);
            }
            if (this.elements.askWindow) {
                this.elements.askWindow.classList.toggle('is-pinned', this.pinned);
            }
        }

        togglePinned() {
            this.setPinned(!this.pinned);
            return this.pinned;
        }

        setResultActionsEnabled(enabled) {
            // Grammar mode controls visibility independently of whether a reply exists.
            const { insert, replace, copy } = this.elements.buttons;
            for (const button of [insert, replace, copy]) {
                if (button) button.disabled = !enabled;
            }
        }

        showLoading(loadingMessage) {
            if (!this.elements.askWindow) return;

            this.setResultActionsEnabled(false);
            const loading = document.createElement('div');
            loading.className = 'gemini-loading-message';
            loading.setAttribute('role', 'status');
            loading.textContent = loadingMessage || '';
            this.elements.resultText.replaceChildren(loading);
            this.loadingMessage = loading;

            // 只在新请求开始时回到顶部，流式更新和完成时不打断阅读。
            if (this.elements.resultArea) this.elements.resultArea.scrollTop = 0;

            this.updateStreamingState(true);
            // 首次等待时只保留标题栏，追问时保留用户选择的窗口状态。
            if (!this.hasResult && !this.isCollapsed()) this.setMode('waiting');
        }

        showWebProgress(message) {
            // Only update our original placeholder, never a partially rendered answer.
            const loading = this.loadingMessage;
            if (
                loading?.parentNode === this.elements.resultText &&
                loading.textContent !== message
            ) {
                loading.textContent = message;
            }
        }

        showResult(htmlContent, title, isStreaming = false) {
            if (!this.elements.askWindow) return;

            if (title) this.elements.windowTitle.textContent = title;
            // 空的流式更新不应移除进度提示，也不应触发展开。
            if (isStreaming && !htmlContent) return;

            this.elements.resultText.innerHTML = htmlContent;
            this.setResultActionsEnabled(Boolean(htmlContent));

            this.hasResult = true;
            if (this.mode === 'waiting') this.restore();
            this.updateStreamingState(isStreaming);

            if (!isStreaming && !htmlContent) {
                this.setFooterState({ stop: false, actions: false });
            }
        }

        updateStreamingState(isStreaming, status) {
            if (!this.elements.askWindow) return;

            // 最终内容可能在结束通知之后才渲染，不能把已停止误报为已完成。
            if (isStreaming) this.setStatus('loading');
            else if (status) this.setStatus(status);
            else if (this.status !== 'cancelled') this.setStatus('success');
            this.setFooterState({ stop: isStreaming, actions: !isStreaming });
            if (!isStreaming) {
                if (this.mode === 'waiting') this.restore();
                this.loadingMessage?.remove();
                this.loadingMessage = null;
                this.toggleCopyIcon(false);
            }
        }

        showError(text) {
            if (!this.elements.askWindow) return;

            this.elements.resultText.replaceChildren(window.GeminiToolbarErrorCard(text));
            this.setResultActionsEnabled(false);

            this.hasResult = true;
            this.updateStreamingState(false, 'error');
        }

        toggleCopyIcon(success) {
            if (!this.elements.buttons.copy) return;
            this.elements.buttons.copy.innerHTML = success ? ICONS.CHECK : ICONS.COPY;
        }

        setInputValue(text) {
            if (this.elements.askInput) this.elements.askInput.value = text;
        }

        setTranslationTargetsVisible(visible) {
            if (visible) {
                this.translationTargets.show();
            } else {
                this.translationTargets.hide();
            }
        }

        toggleTranslationTargetDropdown() {
            this.translationTargets.toggleDropdown();
        }

        closeTranslationTargetDropdown() {
            this.translationTargets.closeDropdown();
        }

        getSelectedTranslationTargets() {
            return this.translationTargets.getSelected();
        }

        setSelectedTranslationTargets(targets) {
            this.translationTargets.setSelected(targets);
        }

        dockWindow(side, top) {
            this.stopFollowingMouse();
            const askWindow = this.elements.askWindow;
            if (!askWindow) return;
            askWindow.style.transform = '';
            askWindow.setAttribute('data-dock', side);
            askWindow.style.top = `${top}px`;
            if (side === 'left') {
                askWindow.style.left = '0';
                askWindow.style.right = 'auto';
            } else {
                askWindow.style.left = 'auto';
                askWindow.style.right = '0';
            }
        }

        undockWindow() {
            // 拖动开始后，以用户移动到的位置为准。
            this.stopFollowingMouse();
            const askWindow = this.elements.askWindow;
            if (askWindow) {
                askWindow.removeAttribute('data-dock');
                askWindow.style.transform = '';
            }
        }

        isVisible() {
            return this.elements.askWindow && this.elements.askWindow.classList.contains('visible');
        }

        isHost(target) {
            return this.elements.askWindow && this.elements.askWindow.contains(target);
        }
    }

    window.GeminiViewWindow = WindowView;
})();
