import { t } from '../core/i18n.js';
import { copyWithFeedback } from '../render/copy_button.js';
import { cleanupLiveArtifacts } from '../render/artifacts.js';
import { TemplateIcons } from './templates/icons.js';

const HISTORY_LAYOUT_DELAY_MS = 50;

function handleHistoryClick(event) {
    const href = event.target.closest('a[href]')?.getAttribute('href');
    if (href && /^https?:\/\//i.test(href)) {
        event.preventDefault();
        event.stopPropagation();
        window.parent.postMessage({ action: 'OPEN_EXTERNAL_URL', payload: { url: href } }, '*');
        return;
    }

    const copyButton = event.target.closest('.copy-code-btn');
    if (!copyButton) return;
    const block = copyButton.closest('.code-block-wrapper');
    copyWithFeedback(copyButton, () => block?.querySelector('code')?.textContent);
}

function observeChangedRows(observer, changes) {
    for (const { addedNodes, removedNodes } of changes) {
        for (const row of removedNodes) {
            if (row.nodeType === Node.ELEMENT_NODE) observer.unobserve(row);
        }
        for (const row of addedNodes) {
            if (row.nodeType === Node.ELEMENT_NODE) observer.observe(row);
        }
    }
}

export class ChatController {
    constructor(elements) {
        this.historyDiv = elements.historyDiv;
        this.statusDiv = elements.statusDiv;
        this.inputFn = elements.inputFn;
        this.sendBtn = elements.sendBtn;
        this.pageContextBtn = document.getElementById('page-context-btn');
        this.liveArtifactsBtn = document.getElementById('live-artifacts-btn');
        this.imagePreview = elements.imagePreview || document.getElementById('image-preview');
        this.footerEl = document.querySelector('.footer');
        this.shouldFollowBottom = true;
        this.streamingAnchorEl = null;
        this.isProgrammaticScroll = false;
        this.lastScrollTop = 0;
        this.scrollFrame = null;
        this.scrollTimer = null;
        this.resizeObserver = null;
        this.footerResizeObserver = null;
        this.hasAttachments = false;

        this.initListeners();
        this.initEmptyTips();
        this.initFooterOffsetSync();
        this.syncSendEnabled();
    }

    initEmptyTips() {
        const emptyEl = document.getElementById('chat-empty');
        if (!emptyEl) return;
        emptyEl.addEventListener('click', (event) => {
            const trigger = event.target.closest('[data-empty-action]');
            if (!trigger) return;
            const action = trigger.getAttribute('data-empty-action');
            if (action === 'capture') {
                // The document's outside-click listener would close the menu again.
                event.stopPropagation();
                document.getElementById('capture-menu-btn')?.click();
            } else if (action === 'upload') {
                document.getElementById('image-input')?.click();
            } else if (action === 'page-context' || action === 'browser-control') {
                const button = document.getElementById(`${action}-btn`);
                if (button?.getAttribute('aria-pressed') === 'true') this.inputFn?.focus();
                else button?.click();
            }
        });
    }

    initListeners() {
        if (this.inputFn) {
            this.inputFn.addEventListener('input', () => {
                this.inputFn.style.height = 'auto';
                this.inputFn.style.height = this.inputFn.scrollHeight + 'px';
                this.updateFooterOffset();
                this.syncSendEnabled();
            });
        }

        if (!this.historyDiv) return;
        this.historyDiv.addEventListener('click', handleHistoryClick);
        this.historyDiv.addEventListener('scroll', () => this.handleHistoryScroll(), {
            passive: true,
        });
        this.initScrollObservers();
    }

    initFooterOffsetSync() {
        this.updateFooterOffset();

        if (!this.footerEl || typeof ResizeObserver === 'undefined') return;

        this.footerResizeObserver = new ResizeObserver(() => this.updateFooterOffset());
        this.footerResizeObserver.observe(this.footerEl);
    }

    updateFooterOffset() {
        if (!this.footerEl) return;

        const rect = this.footerEl.getBoundingClientRect();
        const height = Math.ceil(rect.height || 0);
        if (height > 0) {
            document.documentElement.style.setProperty('--footer-height', `${height}px`);
        }
    }

    updateStatus(text) {
        if (this.statusDiv) {
            this.statusDiv.innerText = text;
        }
    }

    clear() {
        if (!this.historyDiv) return;
        clearTimeout(this.scrollTimer);
        if (this.scrollFrame !== null) window.cancelAnimationFrame(this.scrollFrame);
        this.scrollFrame = null;
        this.clearStreamingAnchor();
        this.isProgrammaticScroll = false;
        this.shouldFollowBottom = true;
        this.lastScrollTop = 0;
        // A switch can leave an open editor or thinking timer behind. Clean all
        // preview listeners in one pass, including previews outside message rows.
        for (const row of this.historyDiv.children) {
            row.__messageController?.dispose?.({ cleanupArtifacts: false });
        }
        cleanupLiveArtifacts(this.historyDiv);
        this.historyDiv.replaceChildren();
    }

    isNearBottom(threshold = 120) {
        if (!this.historyDiv) return null;

        const distanceFromBottom =
            this.historyDiv.scrollHeight - this.historyDiv.scrollTop - this.historyDiv.clientHeight;

        return distanceFromBottom <= threshold;
    }

    getScrollState() {
        if (!this.historyDiv) return null;

        return {
            scrollTop: this.historyDiv.scrollTop,
            scrollHeight: this.historyDiv.scrollHeight,
            clientHeight: this.historyDiv.clientHeight,
            isNearBottom: this.isNearBottom(),
        };
    }

    handleHistoryScroll() {
        // Ignore scrolls we initiated ourselves (pin-to-answer-start during
        // streaming). Those leave the viewport far from the absolute bottom
        // once the answer grows, and must not disable follow mode.
        if (this.isProgrammaticScroll) return;
        const isNearBottom = this.isNearBottom();
        if (isNearBottom !== null) {
            this.shouldFollowBottom = isNearBottom;
            this.lastScrollTop = this.historyDiv.scrollTop;
        }
    }

    initScrollObservers() {
        if (!this.historyDiv) return;

        if (typeof ResizeObserver !== 'undefined') {
            this.resizeObserver = new ResizeObserver(() => this.followStreamingContent());
            this.resizeObserver.observe(this.historyDiv);
            for (const row of this.historyDiv.children) this.resizeObserver.observe(row);
        }

        if (typeof MutationObserver === 'undefined') return;
        // Row resizes cover streamed text and image loads. Only watch the
        // entire subtree when the browser lacks ResizeObserver.
        const watchSubtree = !this.resizeObserver;
        const observer = new MutationObserver((changes) => {
            if (this.resizeObserver) observeChangedRows(this.resizeObserver, changes);
            if (this.historyDiv.childElementCount) this.followStreamingContent();
        });
        observer.observe(this.historyDiv, {
            childList: true,
            subtree: watchSubtree,
            characterData: watchSubtree,
        });
    }

    withProgrammaticScroll(run) {
        this.isProgrammaticScroll = true;
        try {
            run();
        } finally {
            // 记录浏览器实际滚动位置，避免将程序定位误判为用户上翻。
            this.lastScrollTop = this.historyDiv.scrollTop;
            window.requestAnimationFrame(() => {
                this.isProgrammaticScroll = false;
            });
        }
    }

    scheduleBottomScroll(behavior = 'instant') {
        this.#scheduleScroll(null, behavior);
    }

    #scheduleScroll(messageEl, behavior) {
        if (!this.historyDiv || this.scrollFrame !== null) return;
        this.scrollFrame = window.requestAnimationFrame(() => {
            this.scrollFrame = null;
            const history = this.historyDiv;
            if (!history || !this.shouldFollowBottom) return;
            if (messageEl && !history.contains(messageEl)) return;
            const top = messageEl ? Math.max(0, messageEl.offsetTop - 20) : history.scrollHeight;
            // Chrome 可能在下一帧才通知滚动，先检查读者是否已经向上翻页。
            if (
                history.scrollTop < this.lastScrollTop &&
                history.scrollTop !== top &&
                !this.isNearBottom()
            ) {
                this.shouldFollowBottom = false;
                return;
            }
            this.withProgrammaticScroll(() => history.scrollTo({ top, behavior }));
        });
    }

    setStreamingAnchor(messageEl) {
        this.streamingAnchorEl = messageEl || null;
    }

    clearStreamingAnchor() {
        this.streamingAnchorEl = null;
    }

    followStreamingContent() {
        if (!this.shouldFollowBottom) return;
        // 收尾时锚点已释放，仍优先停在末条消息开头。
        const target = this.streamingAnchorEl || this.historyDiv?.lastElementChild;
        this.#scheduleScroll(target, 'instant');
    }

    // History restoration and explicit navigation share a single pending scroll.
    // A later request supersedes it, and clear() cancels it on session changes.
    #scheduleHistoryScroll(scroll) {
        clearTimeout(this.scrollTimer);
        this.scrollTimer = setTimeout(scroll, HISTORY_LAYOUT_DELAY_MS);
    }

    restoreScrollState(state) {
        if (!this.historyDiv || !state) return;
        this.shouldFollowBottom = state.isNearBottom;
        this.#scheduleHistoryScroll(() => {
            this.shouldFollowBottom = Boolean(state.isNearBottom);
            if (this.shouldFollowBottom) {
                this.scheduleBottomScroll('instant');
                return;
            }
            const maxScrollTop = Math.max(
                0,
                this.historyDiv.scrollHeight - this.historyDiv.clientHeight
            );
            this.historyDiv.scrollTop = Math.min(state.scrollTop, maxScrollTop);
        });
    }

    scrollToBottom(options = {}) {
        if (!this.historyDiv) return;
        this.#scheduleHistoryScroll(() => {
            if (options.mode === 'bottom') {
                this.shouldFollowBottom = true;
                this.scheduleBottomScroll('instant');
                return;
            }
            // Default to the start of the latest reply, even if it fills several screens.
            const lastMessage = this.historyDiv.lastElementChild;
            if (!lastMessage) {
                this.historyDiv.scrollTop = this.historyDiv.scrollHeight;
                return;
            }
            this.historyDiv.scrollTo({ top: lastMessage.offsetTop - 20, behavior: 'smooth' });
        });
    }

    scrollToMessageStart(messageEl, force = false) {
        if (!this.historyDiv || !messageEl) return;
        if (force) {
            // 首个流式气泡替换之前排队的滚动，后续增量尊重手动翻页。
            if (this.scrollFrame !== null) window.cancelAnimationFrame(this.scrollFrame);
            this.scrollFrame = null;
            this.shouldFollowBottom = true;
            this.lastScrollTop = this.historyDiv.scrollTop;
        }
        if (this.shouldFollowBottom) this.#scheduleScroll(messageEl, 'instant');
    }

    exportToPDF() {
        const activeItem = document.querySelector('.history-item.active');
        const sessionTitle = activeItem
            ? activeItem.querySelector('.history-title')?.textContent
            : 'Chat Export';

        try {
            const originalTitle = document.title;
            document.title = sessionTitle || 'Chat Export';
            window.print();
            setTimeout(() => {
                document.title = originalTitle;
            }, 1000);
        } catch (error) {
            console.warn('Direct print failed, trying via bridge', error);
            window.parent.postMessage(
                {
                    action: 'PRINT',
                    payload: { title: sessionTitle || 'Chat Export' },
                },
                '*'
            );
        }
    }

    resetInput() {
        if (this.inputFn) {
            this.inputFn.value = '';
            this.inputFn.style.height = 'auto';
            this.updateFooterOffset();
            // Chrome blocks focus in a sandbox until the user interacts with it.
            if (window.parent === window || navigator.userActivation?.hasBeenActive !== false) {
                this.inputFn.focus();
            }
        }
        this.syncSendEnabled();
    }

    setHasAttachments(hasAttachments) {
        this.hasAttachments = hasAttachments === true;
        this.syncSendEnabled();
    }

    hasSendableContent() {
        const text = this.inputFn?.value?.trim() || '';
        if (text) return true;
        if (this.hasAttachments) return true;
        if (this.imagePreview?.classList.contains('has-image')) return true;
        return false;
    }

    syncSendEnabled() {
        if (!this.sendBtn) return;
        // Stop must always be clickable while generating.
        if (this.sendBtn.classList.contains('generating')) {
            this.sendBtn.disabled = false;
            this.sendBtn.setAttribute('aria-disabled', 'false');
            return;
        }
        // Keep the button enabled so click always fires and can show "enter a
        // message" feedback. Visual/aria still reflect empty vs ready state.
        const canSend = this.hasSendableContent();
        this.sendBtn.disabled = false;
        this.sendBtn.setAttribute('aria-disabled', canSend ? 'false' : 'true');
        this.sendBtn.classList.toggle('is-empty', !canSend);
    }

    togglePageContext(isActive) {
        if (this.pageContextBtn) {
            this.pageContextBtn.classList.toggle('active', isActive);
            this.pageContextBtn.setAttribute('aria-pressed', isActive ? 'true' : 'false');
        }
    }

    toggleLiveArtifacts(isActive) {
        if (this.liveArtifactsBtn) {
            this.liveArtifactsBtn.classList.toggle('active', isActive);
            this.liveArtifactsBtn.setAttribute('aria-pressed', isActive ? 'true' : 'false');
        }
    }

    setLoading(isLoading) {
        this.updateStatus('');
        this.statusDiv?.classList.toggle('thinking', isLoading);
        if (!this.sendBtn) return;

        const titleKey = isLoading ? 'stopGenerating' : 'sendMessageTooltip';
        this.sendBtn.innerHTML = isLoading ? TemplateIcons.STOP : TemplateIcons.SEND;
        this.sendBtn.dataset.i18nTitle = titleKey;
        this.sendBtn.title = isLoading ? t('stopGenerating') : t('sendMessageTooltip');
        this.sendBtn.setAttribute('aria-label', this.sendBtn.title);
        this.sendBtn.classList.toggle('generating', isLoading);
        this.syncSendEnabled();
    }
}
