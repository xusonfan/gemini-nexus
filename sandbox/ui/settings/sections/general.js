import {
    DEFAULT_CONTEXT_MODE,
    DEFAULT_CONTEXT_RECENT_TURNS,
    DEFAULT_SIDE_PANEL_SCOPE,
    normalizeSelectionClickAction,
} from '../../../../shared/config/constants.js';
import {
    MAX_CUSTOM_SELECTION_TOOLS,
    normalizeCustomSelectionTools,
} from '../../../../shared/settings/selection_tools.js';
import { createPrefixedId } from '../../../../shared/utils/index.js';
import { t } from '../../../core/i18n.js';
import { DOM_IDS, CONFIG_LIMITS } from '../constants.js';
import { getSettingsElement } from '../dom.js';

function createCustomSelectionToolId() {
    return createPrefixedId('custom_tool');
}

function bindRadioGroup(radios, onChange) {
    for (const radio of radios) {
        radio.addEventListener('change', () => {
            if (radio.checked) onChange(radio.value);
        });
    }
}

export class GeneralSection {
    constructor(callbacks) {
        this.callbacks = callbacks || {};
        this.selectionClickAction = 'expand';
        this.queryElements();
        this.bindEvents();
    }

    queryElements() {
        this.elements = {
            textSelectionToggle: getSettingsElement(DOM_IDS.TEXT_SELECTION_TOGGLE),
            selectionClickAction: getSettingsElement(DOM_IDS.SELECTION_CLICK_ACTION),
            textSelectionBlacklistInput: getSettingsElement(DOM_IDS.TEXT_SELECTION_BLACKLIST),
            imageToolsToggle: getSettingsElement(DOM_IDS.IMAGE_TOOLS_TOGGLE),
            explainPageContextToggle: getSettingsElement(DOM_IDS.EXPLAIN_PAGE_CONTEXT_TOGGLE),
            imageToolsBlacklistInput: getSettingsElement(DOM_IDS.IMAGE_TOOLS_BLACKLIST),
            generatedImageWatermarkToggle: getSettingsElement(
                DOM_IDS.GENERATED_IMAGE_WATERMARK_TOGGLE
            ),
            customSelectionToolsList: getSettingsElement(DOM_IDS.CONTAINER_SELECTION_TOOLS),
            customSelectionToolAdd: getSettingsElement(DOM_IDS.BTN_ADD_SELECTION_TOOL),
            accountIndicesInput: getSettingsElement(DOM_IDS.ACCOUNT_INDICES),
            contextModeSelect: getSettingsElement(DOM_IDS.CONTEXT_MODE),
            contextRecentTurnsInput: getSettingsElement(DOM_IDS.INPUT_RECENT_TURNS),
            sidebarRadios: document.querySelectorAll('input[name="sidebar-behavior"]'),
            sidePanelScopeRadios: document.querySelectorAll('input[name="sidepanel-scope"]'),
        };
    }

    bindEvents() {
        const {
            textSelectionToggle,
            imageToolsToggle,
            explainPageContextToggle,
            imageToolsBlacklistInput,
            generatedImageWatermarkToggle,
            sidebarRadios,
            sidePanelScopeRadios,
            contextRecentTurnsInput,
        } = this.elements;

        explainPageContextToggle?.addEventListener('change', (event) =>
            this.callbacks.onExplainPageContextChange?.(event.target.checked)
        );
        textSelectionToggle?.addEventListener('change', (event) =>
            this.callbacks.onTextSelectionChange?.(event.target.checked)
        );
        imageToolsToggle?.addEventListener('change', (event) =>
            this.callbacks.onImageToolsChange?.(event.target.checked)
        );
        imageToolsBlacklistInput?.addEventListener('input', (event) =>
            this.callbacks.onImageToolsBlacklistChange?.(event.target.value)
        );
        generatedImageWatermarkToggle?.addEventListener('change', (event) =>
            this.callbacks.onGeneratedImageWatermarkRemovalChange?.(event.target.checked)
        );
        this.bindToolActions();
        bindRadioGroup(sidebarRadios, (value) => this.callbacks.onSidebarBehaviorChange?.(value));
        bindRadioGroup(sidePanelScopeRadios, (value) =>
            this.callbacks.onSidePanelScopeChange?.(value)
        );
        contextRecentTurnsInput?.addEventListener('input', (event) => {
            const parsedValue = Number.parseInt(event.target.value, 10);
            if (!Number.isFinite(parsedValue)) return;
            if (parsedValue < CONFIG_LIMITS.RECENT_TURNS.MIN) {
                event.target.value = CONFIG_LIMITS.RECENT_TURNS.MIN;
            } else if (parsedValue > CONFIG_LIMITS.RECENT_TURNS.MAX) {
                event.target.value = CONFIG_LIMITS.RECENT_TURNS.MAX;
            }
        });
    }

    bindToolActions() {
        const { customSelectionToolAdd, customSelectionToolsList, selectionClickAction } =
            this.elements;
        selectionClickAction?.addEventListener('change', () => {
            this.setSelectionClickAction(selectionClickAction.value);
            this.callbacks.onSelectionClickActionChange?.(this.selectionClickAction);
        });
        customSelectionToolsList?.addEventListener('input', (event) => {
            if (event.target.type !== 'checkbox') this.refreshSelectionClickOptions();
        });
        customSelectionToolsList?.addEventListener('change', (event) => {
            if (!event.target.matches('.custom-selection-tool-enabled')) return;
            const row = event.target.closest('.custom-selection-tool-row');
            this.refreshSelectionClickOptions(event.target.checked ? null : row.dataset.toolId);
        });
        customSelectionToolAdd?.addEventListener('click', () => {
            const name = this.addCustomSelectionToolRow({
                id: createCustomSelectionToolId(),
                name: '',
                prompt: '',
                enabled: true,
            });
            this.updateToolLimit();
            name?.focus();
        });
        customSelectionToolsList?.addEventListener('click', (event) => {
            const removeButton = event.target.closest('.custom-selection-tool-remove');
            const row = removeButton?.closest('.custom-selection-tool-row');
            if (!row) return;
            const nextName = row.nextElementSibling?.querySelector('.custom-selection-tool-name');
            row.remove();
            this.refreshSelectionClickOptions(row.dataset.toolId);
            this.updateToolLimit();
            (nextName || customSelectionToolAdd)?.focus();
        });
    }

    setToggles(textSelection, imageTools, generatedImageWatermarkRemoval, imageToolsBlacklist) {
        if (this.elements.textSelectionToggle)
            this.elements.textSelectionToggle.checked = textSelection;
        if (this.elements.imageToolsToggle) this.elements.imageToolsToggle.checked = imageTools;
        if (this.elements.generatedImageWatermarkToggle) {
            this.elements.generatedImageWatermarkToggle.checked =
                generatedImageWatermarkRemoval !== false;
        }
        if (this.elements.imageToolsBlacklistInput) {
            this.elements.imageToolsBlacklistInput.value = String(imageToolsBlacklist || '');
        }
    }

    setExplainPageContext(enabled) {
        if (this.elements.explainPageContextToggle) {
            this.elements.explainPageContextToggle.checked = enabled !== false;
        }
    }

    setTextSelectionBlacklist(value) {
        if (this.elements.textSelectionBlacklistInput) {
            this.elements.textSelectionBlacklistInput.value = value || '';
        }
    }

    setSelectionClickAction(value) {
        this.selectionClickAction = normalizeSelectionClickAction(value);
        const select = this.elements.selectionClickAction;
        if (!select) return;
        // 工具列表可能晚于偏好到达。暂时显示默认项，不覆盖待恢复的工具 ID。
        select.value = this.selectionClickAction;
        if (!select.value) select.value = 'expand';
    }

    refreshSelectionClickOptions(removedId) {
        const select = this.elements.selectionClickAction;
        if (!select) return;
        for (const option of select.querySelectorAll('option[value^="custom:"]')) option.remove();
        for (const tool of normalizeCustomSelectionTools(this.getCustomSelectionTools())) {
            if (tool.enabled) select.add(new Option(tool.name, `custom:${tool.id}`));
        }
        // 主动删除或停用工具时，回退值与工具草稿一起保存。
        const reset = removedId && this.selectionClickAction === `custom:${removedId}`;
        this.setSelectionClickAction(reset ? 'expand' : this.selectionClickAction);
    }

    setCustomSelectionTools(tools) {
        this.renderCustomSelectionTools(normalizeCustomSelectionTools(tools));
    }

    renderCustomSelectionTools(tools) {
        const { customSelectionToolsList } = this.elements;
        if (!customSelectionToolsList) return;
        customSelectionToolsList.replaceChildren();
        for (const tool of tools) this.addCustomSelectionToolRow(tool);
        this.refreshSelectionClickOptions();
        this.updateToolLimit();
    }

    updateToolLimit() {
        const { customSelectionToolsList, customSelectionToolAdd } = this.elements;
        if (customSelectionToolAdd && customSelectionToolsList) {
            customSelectionToolAdd.disabled =
                customSelectionToolsList.childElementCount >= MAX_CUSTOM_SELECTION_TOOLS;
        }
    }

    addCustomSelectionToolRow(tool) {
        const list = this.elements.customSelectionToolsList;
        if (!list) return;

        const row = document.createElement('div');
        row.className = 'custom-selection-tool-row';
        row.dataset.toolId = tool.id || createCustomSelectionToolId();

        const enabledLabel = document.createElement('label');
        enabledLabel.className = 'custom-selection-tool-enabled-label';
        const enabled = document.createElement('input');
        enabled.type = 'checkbox';
        enabled.className = 'custom-selection-tool-enabled';
        enabled.checked = tool.enabled !== false;
        enabled.dataset.i18nTitle = 'enabled';
        enabled.setAttribute('aria-label', t('enabled'));
        enabledLabel.appendChild(enabled);

        const fields = document.createElement('div');
        fields.className = 'custom-selection-tool-fields';

        const name = document.createElement('input');
        name.type = 'text';
        name.className = 'settings-input settings-full-input custom-selection-tool-name';
        name.dataset.i18nPlaceholder = 'customSelectionToolNamePlaceholder';
        name.placeholder = t(name.dataset.i18nPlaceholder);
        name.value = tool.name || '';

        const prompt = document.createElement('textarea');
        prompt.className =
            'settings-input settings-full-input settings-monospace-textarea custom-selection-tool-prompt';
        prompt.dataset.i18nPlaceholder = 'customSelectionToolPromptPlaceholder';
        prompt.placeholder = t(prompt.dataset.i18nPlaceholder);
        prompt.value = tool.prompt || '';

        fields.appendChild(name);
        fields.appendChild(prompt);

        const remove = document.createElement('button');
        remove.type = 'button';
        remove.className = 'btn-secondary settings-secondary-action custom-selection-tool-remove';
        remove.dataset.i18n = 'customSelectionToolRemove';
        remove.textContent = t(remove.dataset.i18n);

        row.appendChild(enabledLabel);
        row.appendChild(fields);
        row.appendChild(remove);
        list.appendChild(row);
        return name;
    }

    setAccountIndices(value) {
        if (this.elements.accountIndicesInput)
            this.elements.accountIndicesInput.value = value || '0';
    }

    setSidebarBehavior(behavior) {
        if (this.elements.sidebarRadios) {
            const selectedValue = behavior || 'auto';
            this.elements.sidebarRadios.forEach((radio) => {
                radio.checked = radio.value === selectedValue;
            });
        }
    }

    setSidePanelScope(scope) {
        if (this.elements.sidePanelScopeRadios) {
            const availableValues = new Set(
                Array.from(this.elements.sidePanelScopeRadios).map((radio) => radio.value)
            );
            const selectedValue = availableValues.has(scope) ? scope : DEFAULT_SIDE_PANEL_SCOPE;
            this.elements.sidePanelScopeRadios.forEach((radio) => {
                radio.checked = radio.value === selectedValue;
            });
        }
    }

    setContextSettings(settings) {
        const mode = settings?.mode === 'recent' ? 'recent' : DEFAULT_CONTEXT_MODE;
        const recentTurns = Number.parseInt(settings?.recentTurns, 10);

        if (this.elements.contextModeSelect) {
            this.elements.contextModeSelect.value = mode;
        }
        if (this.elements.contextRecentTurnsInput) {
            this.elements.contextRecentTurnsInput.value = Number.isFinite(recentTurns)
                ? recentTurns
                : DEFAULT_CONTEXT_RECENT_TURNS;
        }
    }

    getData() {
        const {
            textSelectionToggle,
            textSelectionBlacklistInput,
            imageToolsToggle,
            explainPageContextToggle,
            imageToolsBlacklistInput,
            generatedImageWatermarkToggle,
            customSelectionToolsList,
            accountIndicesInput,
            contextModeSelect,
            contextRecentTurnsInput,
            sidebarRadios,
            sidePanelScopeRadios,
        } = this.elements;
        const selectedSidebarBehavior =
            Array.from(sidebarRadios || []).find((radio) => radio.checked)?.value || 'auto';
        const selectedScope =
            Array.from(sidePanelScopeRadios || []).find((radio) => radio.checked)?.value ||
            DEFAULT_SIDE_PANEL_SCOPE;
        const customSelectionTools = this.getCustomSelectionTools(customSelectionToolsList);
        const selectedTool = customSelectionTools.find(
            (tool) => `custom:${tool.id}` === this.selectionClickAction
        );
        // 未填完的工具保存时会被过滤，不能留下指向该草稿的偏好。
        const invalidDraft = selectedTool && !normalizeCustomSelectionTools([selectedTool]).length;
        return {
            textSelection: textSelectionToggle ? textSelectionToggle.checked : true,
            selectionClickAction: invalidDraft ? 'expand' : this.selectionClickAction,
            textSelectionBlacklist: textSelectionBlacklistInput
                ? textSelectionBlacklistInput.value
                : '',
            imageTools: imageToolsToggle ? imageToolsToggle.checked : true,
            explainPageContext: explainPageContextToggle ? explainPageContextToggle.checked : true,
            imageToolsBlacklist: imageToolsBlacklistInput ? imageToolsBlacklistInput.value : '',
            generatedImageWatermarkRemoval: generatedImageWatermarkToggle
                ? generatedImageWatermarkToggle.checked
                : true,
            customSelectionTools,
            accountIndices: accountIndicesInput ? accountIndicesInput.value : '0',
            sidebarBehavior: selectedSidebarBehavior,
            sidePanelScope: selectedScope,
            contextMode: contextModeSelect ? contextModeSelect.value : DEFAULT_CONTEXT_MODE,
            contextRecentTurns: contextRecentTurnsInput
                ? contextRecentTurnsInput.value
                : DEFAULT_CONTEXT_RECENT_TURNS,
        };
    }

    getCustomSelectionTools(list = this.elements.customSelectionToolsList) {
        if (!list) return [];

        return [...list.querySelectorAll('.custom-selection-tool-row')].map((row) => ({
            id: row.dataset.toolId || '',
            name: row.querySelector('.custom-selection-tool-name')?.value || '',
            prompt: row.querySelector('.custom-selection-tool-prompt')?.value || '',
            enabled: row.querySelector('.custom-selection-tool-enabled')?.checked !== false,
        }));
    }
}
