(function () {
    function isAllowedErrorLink(href) {
        try {
            const url = new URL(href);
            return url.protocol === 'https:' && url.hostname === 'gemini.google.com';
        } catch {
            return false;
        }
    }

    function appendSanitizedErrorNode(target, node) {
        if (node.nodeType === 3) {
            target.appendChild(document.createTextNode(node.textContent || ''));
            return;
        }
        if (node.nodeType !== 1) return;

        if (node.tagName.toLowerCase() === 'a') {
            const href = node.getAttribute('href') || '';
            if (isAllowedErrorLink(href)) {
                const link = document.createElement('a');
                link.href = href;
                link.target = '_blank';
                link.rel = 'noopener noreferrer';
                link.className = 'gemini-error-link';
                link.textContent = node.textContent || href;
                target.appendChild(link);
                return;
            }
        }

        node.childNodes.forEach((child) => appendSanitizedErrorNode(target, child));
    }

    function appendErrorText(target, text) {
        const raw = String(text || '').replace(/^Error:\s*/i, '');
        if (!/<a\b/i.test(raw)) {
            target.textContent = raw;
            return;
        }

        const template = document.createElement('template');
        template.innerHTML = raw;
        template.content.childNodes.forEach((node) => appendSanitizedErrorNode(target, node));
    }

    function createErrorIcon() {
        const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
        svg.setAttribute('width', '20');
        svg.setAttribute('height', '20');
        svg.setAttribute('viewBox', '0 0 24 24');
        svg.setAttribute('fill', 'none');
        svg.setAttribute('stroke', 'currentColor');
        svg.setAttribute('stroke-width', '2');
        svg.setAttribute('stroke-linecap', 'round');
        svg.setAttribute('stroke-linejoin', 'round');

        const circle = document.createElementNS('http://www.w3.org/2000/svg', 'circle');
        circle.setAttribute('cx', '12');
        circle.setAttribute('cy', '12');
        circle.setAttribute('r', '10');

        const verticalLine = document.createElementNS('http://www.w3.org/2000/svg', 'line');
        verticalLine.setAttribute('x1', '12');
        verticalLine.setAttribute('y1', '8');
        verticalLine.setAttribute('x2', '12');
        verticalLine.setAttribute('y2', '12');

        const dot = document.createElementNS('http://www.w3.org/2000/svg', 'line');
        dot.setAttribute('x1', '12');
        dot.setAttribute('y1', '16');
        dot.setAttribute('x2', '12.01');
        dot.setAttribute('y2', '16');

        svg.append(circle, verticalLine, dot);
        return svg;
    }

    function createErrorShell(titleText) {
        const card = document.createElement('div');
        card.className = 'gemini-error-card';

        const title = document.createElement('div');
        title.className = 'gemini-error-title';

        const label = document.createElement('span');
        label.textContent = titleText;
        title.append(createErrorIcon(), label);
        try {
            const version = globalThis.chrome?.runtime?.getManifest?.().version;
            if (version) {
                const build = document.createElement('span');
                build.className = 'gemini-error-version';
                build.textContent = `v${version}`;
                title.appendChild(build);
            }
        } catch {
            // A previous extension context can be invalidated during a reload.
        }

        const body = document.createElement('div');
        body.className = 'gemini-error-text';

        card.append(title, body);
        return { card, body };
    }

    window.GeminiToolbarErrorCard = function (text) {
        const { card, body } = createErrorShell(window.GeminiToolbarStrings?.error || 'Error');
        appendErrorText(body, text);
        return card;
    };
})();
