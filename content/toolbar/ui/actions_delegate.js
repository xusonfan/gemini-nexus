(function () {
    function consumeEvent(event) {
        event.preventDefault();
        event.stopPropagation();
    }

    class ToolbarUIActions {
        constructor(uiManager) {
            this.manager = uiManager;
        }

        get view() {
            return this.manager.view;
        }
        get renderer() {
            return this.manager.renderer;
        }

        triggerAction(event, action, payload) {
            consumeEvent(event);
            // 浮窗使用视口坐标；键盘触发的点击通常没有位置，保留原来的定位方式。
            const { clientX: x, clientY: y } = event;
            const mousePoint = x || y ? { x, y } : null;
            this.manager.fireCallback(
                'onAction',
                action,
                payload ?? { modifiers: { shift: event.shiftKey === true } },
                mousePoint
            );
        }

        // Separate names because events.js dispatches by method name; the body is
        // always the same consume-and-fire-onAction pair.
        cancelAsk(event) {
            this.triggerAction(event, 'cancel_ask');
        }

        togglePin(event) {
            consumeEvent(event);
            this.manager.fireCallback('onAction', 'toggle_pin');
        }

        stopAsk(event) {
            this.triggerAction(event, 'stop_ask');
        }

        retryAsk(event) {
            this.triggerAction(event, 'retry_ask');
        }

        continueChat(event) {
            this.triggerAction(event, 'continue_chat');
        }

        submitAsk() {
            const text = this.view.elements.askInput.value.trim();
            if (text) this.manager.fireCallback('onAction', 'submit_ask', text);
        }

        async copyResult(event) {
            consumeEvent(event);
            const renderer = this.renderer;
            const text = renderer?.currentText;
            if (!text) return;

            const attempt = (this.copyAttempt || 0) + 1;
            this.copyAttempt = attempt;
            const current = () =>
                this.copyAttempt === attempt &&
                renderer === this.renderer &&
                text === renderer.currentText;
            try {
                await navigator.clipboard.writeText(text);
                if (!current()) return;
                this.view.toggleCopyIcon(true);
                setTimeout(() => {
                    if (current()) this.view.toggleCopyIcon(false);
                }, 2000);
            } catch (error) {
                if (!current()) return;
                console.error('Failed to copy', error);
                this.view.showError('Copy failed.');
            }
        }

        insertResult(event) {
            consumeEvent(event);
            const text = this.renderer ? this.renderer.currentText : '';
            if (!text) return;
            this.manager.fireCallback('onAction', 'insert_result', text);
        }

        replaceResult(event) {
            consumeEvent(event);
            const text = this.renderer ? this.renderer.currentText : '';
            if (!text) return;
            this.manager.fireCallback('onAction', 'replace_result', text);
        }
    }

    window.GeminiToolbarUIActions = ToolbarUIActions;
})();
