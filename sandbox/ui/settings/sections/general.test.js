// @vitest-environment jsdom

import { beforeEach, describe, expect, it, vi } from 'vitest';
import { SELECTION_TOOLBAR_ACTIONS } from '../../../../shared/config/constants.js';
import { GeneralSettingsTemplate } from '../../templates/settings/general.js';
import { applyTranslations, setLanguagePreference } from '../../../core/i18n.js';
import { GeneralSection } from './general.js';

describe('GeneralSection', () => {
    beforeEach(() => {
        document.body.innerHTML = GeneralSettingsTemplate;
    });

    it('restores and saves the text selection blacklist', () => {
        const section = new GeneralSection();

        section.setTextSelectionBlacklist('github.com\n*.google.com');

        expect(document.getElementById('text-selection-blacklist').value).toBe(
            'github.com\n*.google.com'
        );
        expect(section.getData()).toMatchObject({
            textSelectionBlacklist: 'github.com\n*.google.com',
        });
    });

    it('圆点默认展开工具栏，内置动作与工具栏顺序一致，显式选择时通知控制器', () => {
        const onSelectionClickActionChange = vi.fn();
        const section = new GeneralSection({ onSelectionClickActionChange });
        const select = document.getElementById('selection-click-action');
        expect(select.value).toBe('expand');
        expect([...select.options].map((option) => option.value)).toEqual([
            'expand',
            ...SELECTION_TOOLBAR_ACTIONS.map(([, action]) => action),
        ]);
        section.setSelectionClickAction('grammar');
        expect(select.value).toBe('grammar');
        section.setSelectionClickAction('image_analyze');
        expect(section.getData().selectionClickAction).toBe('expand');
        expect(onSelectionClickActionChange).not.toHaveBeenCalled();

        select.value = 'read_selection';
        select.dispatchEvent(new Event('change'));
        expect(onSelectionClickActionChange).toHaveBeenCalledWith('read_selection');
        expect(section.getData().selectionClickAction).toBe('read_selection');
    });

    it('工具列表稍后到达、改名或重排时按 ID 恢复，只列出有效且启用的工具', () => {
        const section = new GeneralSection();
        const select = document.getElementById('selection-click-action');
        section.setSelectionClickAction('custom:demo');
        section.setCustomSelectionTools([]);
        expect(select.value).toBe('expand');
        expect(section.getData().selectionClickAction).toBe('custom:demo');

        const demo = { id: 'demo', name: 'Demo', prompt: '{text}' };
        const other = { ...demo, id: 'other' };
        section.setCustomSelectionTools([{ ...demo, enabled: false }]);
        expect(select.value).toBe('expand');
        expect(section.getData().selectionClickAction).toBe('custom:demo');
        section.setCustomSelectionTools([
            demo,
            other,
            { ...demo, id: 'off', enabled: false },
            { ...demo, id: 'empty', prompt: ' ' },
        ]);
        expect(select.value).toBe('custom:demo');
        expect(select.querySelectorAll('option[value^="custom:"]')).toHaveLength(2);
        section.renderCustomSelectionTools([other, { ...demo, name: '<b>改名</b>' }]);
        expect(select.value).toBe('custom:demo');
        expect(select.selectedOptions[0].textContent).toBe('<b>改名</b>');
        expect(select.selectedOptions[0].childElementCount).toBe(0);
    });

    it('新工具填完才可选，暂时清空名称不丢 ID，禁用和删除随表单回退', () => {
        const onSelectionClickActionChange = vi.fn();
        const section = new GeneralSection({ onSelectionClickActionChange });
        const select = document.getElementById('selection-click-action');
        document.getElementById('add-custom-selection-tool').click();
        const name = document.querySelector('.custom-selection-tool-name');
        const prompt = document.querySelector('.custom-selection-tool-prompt');
        name.value = 'Demo';
        name.dispatchEvent(new Event('input', { bubbles: true }));
        expect(select.querySelector('option[value^="custom:"]')).toBeNull();
        prompt.value = '{text}';
        prompt.dispatchEvent(new Event('input', { bubbles: true }));
        const action = `custom:${section.getData().customSelectionTools[0].id}`;
        select.value = action;
        select.dispatchEvent(new Event('change'));
        expect(onSelectionClickActionChange).toHaveBeenCalledWith(action);

        name.value = ' ';
        name.dispatchEvent(new Event('input', { bubbles: true }));
        expect(select.value).toBe('expand');
        expect(section.getData().selectionClickAction).toBe('expand');
        name.value = '改名';
        name.dispatchEvent(new Event('input', { bubbles: true }));
        expect(select.value).toBe(action);
        expect(select.selectedOptions[0].textContent).toBe('改名');

        const enabled = document.querySelector('.custom-selection-tool-enabled');
        enabled.click();
        expect(select.value).toBe('expand');
        expect(section.getData().selectionClickAction).toBe('expand');
        enabled.click();
        expect(select.value).toBe('expand');
        section.setSelectionClickAction(action);
        document.querySelector('.custom-selection-tool-remove').click();
        expect(select.value).toBe('expand');
        expect(section.getData().selectionClickAction).toBe('expand');
        expect(onSelectionClickActionChange).toHaveBeenCalledTimes(1);
    });

    it('restores and saves the side panel visibility scope', () => {
        const section = new GeneralSection();

        section.setSidePanelScope('global');

        expect(
            document.querySelector('input[name="sidepanel-scope"][value="global"]').checked
        ).toBe(true);
        expect(section.getData()).toMatchObject({
            sidePanelScope: 'global',
        });
    });

    it('focuses the new tool name and leaves a usable focus after removing it', () => {
        const section = new GeneralSection();
        const add = document.getElementById('add-custom-selection-tool');
        add.focus();
        section.setCustomSelectionTools([{ id: 'demo', name: 'Demo', prompt: '{text}' }]);
        expect(document.activeElement).toBe(add);
        add.click();
        const names = document.querySelectorAll('.custom-selection-tool-name');
        expect(document.activeElement).toBe(names[1]);
        for (const remove of document.querySelectorAll('.custom-selection-tool-remove')) {
            remove.focus();
            remove.click();
            expect(document.activeElement).toBe(names[1].isConnected ? names[1] : add);
        }
    });

    it('localizes dynamically added tool controls without replacing the user input', () => {
        const section = new GeneralSection();
        section.setCustomSelectionTools([{ id: 'demo', name: 'Demo', prompt: 'Task {text}' }]);
        try {
            const select = document.getElementById('selection-click-action');
            const help = document.querySelector('[data-i18n-title="selectionClickActionDesc"]');
            setLanguagePreference('en');
            applyTranslations();
            expect(help.title).toContain('editable text');
            setLanguagePreference('zh');
            applyTranslations();
            expect(select.labels[0].textContent).toBe('单击圆点时');
            expect(select.options[0].textContent).toBe('展开工具栏');
            expect(select.querySelector('[value="grammar"]').textContent).toBe('语法修正');
            expect(select.querySelector('[value="custom:demo"]').textContent).toBe('Demo');
            expect(help.title).toContain('悬停');
            expect(help.title).toContain('可编辑');
            expect(
                document.querySelector('.custom-selection-tool-enabled').getAttribute('aria-label')
            ).toBe('启用');
            expect(document.querySelector('.custom-selection-tool-name').placeholder).toBe(
                '工具名称'
            );
            expect(document.querySelector('.custom-selection-tool-prompt').placeholder).toContain(
                '划词内容'
            );
            expect(document.querySelector('.custom-selection-tool-remove').textContent).toBe(
                '移除'
            );
            expect(section.getData().customSelectionTools[0].name).toBe('Demo');
        } finally {
            setLanguagePreference('en');
        }
    });

    it('edits custom text selection tools in the settings form', () => {
        const section = new GeneralSection();

        section.setCustomSelectionTools([
            {
                id: 'formal',
                name: 'Formal',
                prompt: 'Rewrite formally: {text}',
                enabled: true,
            },
        ]);

        expect(document.querySelectorAll('.custom-selection-tool-row')).toHaveLength(1);
        expect(document.querySelector('.custom-selection-tool-name').value).toBe('Formal');
        expect(document.querySelector('.custom-selection-tool-prompt').value).toBe(
            'Rewrite formally: {text}'
        );

        document.getElementById('add-custom-selection-tool').click();
        expect(document.querySelectorAll('.custom-selection-tool-row')).toHaveLength(2);

        document.querySelectorAll('.custom-selection-tool-name')[1].value = 'Explain code';
        document.querySelectorAll('.custom-selection-tool-prompt')[1].value =
            'Explain this code:\n{text}';

        expect(section.getData().customSelectionTools).toEqual([
            {
                id: 'formal',
                name: 'Formal',
                prompt: 'Rewrite formally: {text}',
                enabled: true,
            },
            {
                id: expect.stringMatching(/^custom_tool_[A-Z0-9-]+$/),
                name: 'Explain code',
                prompt: 'Explain this code:\n{text}',
                enabled: true,
            },
        ]);
    });
});
