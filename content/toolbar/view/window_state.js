(function () {
    const Layout = window.GeminiViewLayout;

    // 只管理浮窗的显示模式、位置与标题栏状态，不重建会话或回答。
    class WindowState {
        constructor(elements) {
            this.elements = elements;
            this.pinned = false;
            this.mode = 'expanded';
            this.followFrame = null;
            this.handleMouseMove = this.handleMouseMove.bind(this);
        }

        reset(mousePoint = null) {
            this.stopFollowingMouse();
            this.setMode('expanded');
            this.setStatus('');
            this.setPinned(false);
            this.openingPoint = mousePoint;
        }

        waitForFirstResult() {
            if (!this.isCollapsed()) this.setMode('waiting');
        }

        expandIfWaiting() {
            if (this.mode === 'waiting') this.restore();
        }

        updateStatus(isStreaming, status) {
            // 最终内容可能在结束通知之后才渲染，不能把已停止误报为已完成。
            if (isStreaming) this.setStatus('loading');
            else if (status) this.setStatus(status);
            else if (this.status !== 'cancelled') this.setStatus('success');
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
    }

    window.GeminiWindowState = WindowState;
})();
