(function () {
    const Layout = window.GeminiViewLayout;
    const HOVER_DELAY = 180;
    const COLLAPSE_DELAY = 300;

    /**
     * Sub-controller for Floating Toolbar and Image Button
     */
    class WidgetView {
        constructor(elements) {
            this.elements = elements;
            this.initTooltips();
            this.initSelectionTrigger();
        }

        initTooltips() {
            const toolbar = this.elements.toolbar;
            if (!toolbar) return;
            const show = (targetButton) => {
                if (!targetButton || targetButton.dataset.tooltip) return;
                const title = targetButton.getAttribute('title');
                if (!title) return;
                targetButton.dataset.tooltip = title;
                targetButton.setAttribute('data-original-title', title);
                targetButton.removeAttribute('title');
            };
            const hide = (targetButton) => {
                if (!targetButton) return;
                const orig = targetButton.getAttribute('data-original-title');
                if (orig) {
                    targetButton.setAttribute('title', orig);
                    targetButton.removeAttribute('data-original-title');
                    targetButton.removeAttribute('data-tooltip');
                }
            };
            toolbar.addEventListener('mouseover', (event) => {
                const targetButton = event.target.closest('.btn');
                if (!targetButton || !toolbar.contains(targetButton)) return;
                show(targetButton);
            });
            toolbar.addEventListener('mouseout', (event) => {
                const targetButton = event.target.closest('.btn');
                if (!targetButton) return;
                // Only hide when leaving the button itself, not bubbling from child
                if (event.relatedTarget && targetButton.contains(event.relatedTarget)) return;
                hide(targetButton);
            });
            toolbar.addEventListener('focusin', (event) => {
                const targetButton = event.target.closest('.btn');
                if (!targetButton || !toolbar.contains(targetButton)) return;
                show(targetButton);
            });
            toolbar.addEventListener('focusout', (event) => {
                const targetButton = event.target.closest('.btn');
                if (!targetButton) return;
                hide(targetButton);
            });
        }

        initSelectionTrigger() {
            const { selectionTrigger, toolbar } = this.elements;
            if (!selectionTrigger || !toolbar) return;

            this.defaultLabel = selectionTrigger.getAttribute('aria-label');
            selectionTrigger.addEventListener('pointerenter', (event) => {
                clearTimeout(this.hoverTimer);
                if (event.pointerType === 'touch' || this.expanded) return;
                this.hoverTimer = setTimeout(() => this.setExpanded(true), HOVER_DELAY);
            });
            selectionTrigger.addEventListener('mousedown', (event) => {
                // 保留网页选区和输入框焦点，让复制、替换等操作仍作用于原文。
                clearTimeout(this.hoverTimer);
                event.preventDefault();
                event.stopPropagation();
            });
            selectionTrigger.addEventListener('click', (event) => {
                event.stopPropagation();
                if (!this.anchor) return;
                if (this.quickAction) {
                    this.keepOpen = false;
                    this.setExpanded(false);
                    this.quickAction(event);
                    return;
                }
                this.keepOpen = true;
                this.setExpanded(true);
            });
            toolbar.addEventListener('pointerenter', () => clearTimeout(this.hoverTimer));
            for (const element of [selectionTrigger, toolbar]) {
                element.addEventListener('pointerleave', () => this.scheduleCollapse());
            }
        }

        setQuickAction(label, handler) {
            this.quickAction = handler;
            this.actionLabel = label || this.defaultLabel;
            const { selectionTrigger } = this.elements;
            delete selectionTrigger.dataset.copy;
            selectionTrigger.title = this.actionLabel;
            selectionTrigger.setAttribute('aria-label', this.actionLabel);
        }

        scheduleCollapse() {
            clearTimeout(this.hoverTimer);
            if (!this.expanded || this.keepOpen) return;
            this.hoverTimer = setTimeout(() => {
                const { toolbar } = this.elements;
                if (!toolbar.matches('.dragging, :focus-within')) this.setExpanded(false);
            }, COLLAPSE_DELAY);
        }

        getToolbarAnchor() {
            const { left, width, top, bottom } = this.anchor;
            return {
                left: left - window.scrollX,
                width,
                top: top - window.scrollY,
                bottom: bottom - window.scrollY,
            };
        }

        onToolbarDragEnd() {
            if (!this.expanded) return;
            const { toolbar } = this.elements;
            const { left, top, width, height } = toolbar.getBoundingClientRect();
            Layout.rememberOffsetFromDrag(this.getToolbarAnchor(), left, top, width, height);
            if (!toolbar.matches(':hover')) this.scheduleCollapse();
        }

        setExpanded(expanded) {
            clearTimeout(this.hoverTimer);
            if (this.expanded === expanded || (expanded && !this.anchor)) return;
            const { selectionTrigger, toolbar } = this.elements;
            if (expanded) {
                Layout.positionElement(toolbar, this.getToolbarAnchor(), false, null, {
                    anchorMode: 'selection',
                    trigger: selectionTrigger,
                });
            }
            this.expanded = expanded;
            selectionTrigger.setAttribute('aria-expanded', String(expanded));
            toolbar.toggleAttribute('inert', !expanded);
            toolbar.classList.toggle('visible', expanded);
        }

        showToolbar(rect, mousePoint) {
            const { selectionTrigger } = this.elements;
            this.setExpanded(false);
            this.keepOpen = false;
            selectionTrigger.hidden = false;
            this.anchor = Layout.positionSelectionTrigger(selectionTrigger, rect, mousePoint);
        }

        hideToolbar() {
            this.setExpanded(false);
            this.elements.selectionTrigger.hidden = true;
            this.anchor = null;
        }

        showImageButton(rect) {
            if (!this.elements.imageBtn) return;
            const scrollX = window.scrollX || window.pageXOffset;
            const scrollY = window.scrollY || window.pageYOffset;

            // Position: Top-Left of image (with 10px padding)
            const left = rect.left + scrollX + 10;
            const top = rect.top + scrollY + 10;

            Object.assign(this.elements.imageBtn.style, { left: `${left}px`, top: `${top}px` });
            this.elements.imageBtn.classList.add('visible');
        }

        hideImageButton() {
            if (this.elements.imageBtn) this.elements.imageBtn.classList.remove('visible');
        }

        isToolbarVisible() {
            return Boolean(this.anchor);
        }

        toggleCopySelectionIcon(success) {
            const { selectionTrigger, buttons } = this.elements;
            const copySelectionButton = buttons.copySelection;
            if (!copySelectionButton) return;
            if (success === null) {
                delete selectionTrigger.dataset.copy;
                selectionTrigger.title = this.actionLabel;
                selectionTrigger.setAttribute('aria-label', this.actionLabel);
            } else if (!this.expanded) {
                const strings = window.GeminiToolbarStrings;
                selectionTrigger.dataset.copy = success ? 'success' : 'error';
                selectionTrigger.title = success ? strings.copied : strings.copyFailed;
                selectionTrigger.setAttribute('aria-label', selectionTrigger.title);
            }

            const ICONS = window.GeminiToolbarIcons;
            if (success === true) {
                copySelectionButton.innerHTML = `${ICONS.CHECK}`;
            } else {
                copySelectionButton.innerHTML = `${ICONS.COPY}`;
            }
        }
    }

    window.GeminiViewWidget = WidgetView;
})();
