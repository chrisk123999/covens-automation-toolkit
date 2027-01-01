import contextmenu from '../../handlers/contextmenu.mjs';
import {constants, Logging} from '../../lib/_module.mjs';
import {animationUtils, automationUtils, compendiumUtils, dataUtils, dialogUtils, documentUtils, genericUtils, itemUtils} from '../../utilities/_module.mjs';
import uiUtils from '../../utilities/uiUtils.mjs';
import CatApp from '../cat-app.mjs';
import DialogApp from '../dialog.mjs';
import EmbeddedMacroEditorApp from '../embedded-macros.mjs';
const {fields} = foundry.data;
const massApplyTabs = {character: 'CAT.MEDKIT.MassApply.Tabs.Characters', npc: 'CAT.MEDKIT.MassApply.Tabs.NPCs', other: 'CAT.MEDKIT.MassApply.Tabs.Other'};
const massApplyTabOrder = Object.values(massApplyTabs);
const massApplyRules = ['2014', '2024'];
let massApplyQueue = Promise.resolve();

Hooks.once('setup', () => {
    foundry.applications.handlebars.loadTemplates([
        'modules/cat/templates/medkit/shared/option-field.hbs',
        'modules/cat/templates/medkit/shared/identifier-field.hbs',
        'modules/cat/templates/medkit/shared/automation-tree.hbs'
    ]);
});

function embeddedToFlat(entry) {
    const macro = entry.macros?.[0] ?? {};
    return {name: entry.name ?? '', event: entry.event, pass: entry.pass, priority: macro.priority ?? 0, macro: macro.macro ?? '', distance: macro.distance, configDistance: macro.configDistance, dispositions: macro.dispositions, configDispositions: macro.configDispositions, disabled: macro.disabled, configDisabled: macro.configDisabled};
}
function flatToEmbedded(flat) {
    const macro = {macro: flat.macro ?? '', priority: flat.priority ?? 0};
    if (flat.distance != null && flat.distance !== '') macro.distance = Number(flat.distance);
    if (flat.configDistance) macro.configDistance = flat.configDistance;
    if (flat.dispositions) macro.dispositions = flat.dispositions;
    if (flat.configDispositions) macro.configDispositions = flat.configDispositions;
    if (Array.isArray(flat.disabled) && flat.disabled.length) macro.disabled = flat.disabled;
    if (flat.configDisabled) macro.configDisabled = flat.configDisabled;
    return {name: flat.name, event: flat.event, pass: flat.pass, macros: [macro]};
}

export default class MedkitApp extends CatApp {
    #document;
    #flags;
    #listValues = {};
    #formulaFields = new Map();
    #selectedSource;
    #rulesValue;
    #statusesValue;
    #awaitingReady = false;

    constructor({document, ...options}) {
        super({...options});
        this.#document = document;
        this.#hydrateState();
    }

    get #storedFlags() {
        return this.#document._source?.flags?.cat ?? {};
    }

    #hydrateState() {
        this.#flags = foundry.utils.deepClone(this.#storedFlags);
        this.#selectedSource = this.#document.flags ? (documentUtils.getSource(this.#document) ?? 'none') : 'none';
        this.#rulesValue = this.#document.system?.source?.rules ?? null;
        this.#statusesValue = this.#committedStatuses();
    }

    #committedStatuses() {
        return this.#document.documentName === 'ActiveEffect' ? [...this.#document.statuses] : null;
    }

    #reacquireDocument() {
        const actor = this.#document.actor;
        if (!actor) return;
        switch (this.#document.documentName) {
            case 'Item': this.#document = actor.items.get(this.#document.id) ?? this.#document; break;
            case 'Activity': this.#document = actor.items.get(this.#document.item.id)?.system.activities.get(this.#document.id) ?? this.#document; break;
        }
    }

    static INITIAL_SIZE = {width: 700, height: 500};

    static DEFAULT_OPTIONS = {
        id: 'cat-medkit-window',
        classes: ['cat', 'cat-medkit'],
        window: {frame: false, positioned: true},
        position: {width: 700, height: 'auto'},
        tag: 'form',
        form: {submitOnChange: false, closeOnSubmit: false},
        actions: {
            update: MedkitApp.#update,
            applyAvailable: MedkitApp.#applyAvailable,
            gotoTab: MedkitApp.#gotoTab,
            save: MedkitApp.#save,
            openMedkit: MedkitApp.#openMedkit,
            saveClose: MedkitApp.#saveClose,
            cancel: MedkitApp.#cancel,
            addEmbeddedMacro: MedkitApp.#addEmbeddedMacro,
            editEmbeddedMacro: MedkitApp.#editEmbeddedMacro,
            removeEmbeddedMacro: MedkitApp.#removeEmbeddedMacro,
            addListEntry: MedkitApp.#addListEntry,
            removeListEntry: MedkitApp.#removeListEntry,
            addMapRow: MedkitApp.#addMapRow,
            removeMapRow: MedkitApp.#removeMapRow,
            unlinkMapRow: MedkitApp.#unlinkMapRow,
            addSummonEntry: MedkitApp.#addSummonEntry,
            removeSummonEntry: MedkitApp.#removeSummonEntry,
            addSummonItem: MedkitApp.#addSummonItem,
            removeSummonItem: MedkitApp.#removeSummonItem,
            openCompendiumActor: MedkitApp.#openCompendiumActor,
            openCompendiumItem: MedkitApp.#openCompendiumItem,
            openSequencerDb: MedkitApp.#openSequencerDb,
            massApply: MedkitApp.#massApply,
            checkDataIssues: MedkitApp.#checkDataIssues,
            openTroubleshooter: MedkitApp.#openTroubleshooter
        }
    };

    static SHARED_PARTS = {
        header: CatApp.HEADER_PART,
        nav: {template: 'modules/cat/templates/medkit/shared/nav.hbs'},
        footer: CatApp.FOOTER_PART
    };

    static PARTS = {...MedkitApp.SHARED_PARTS};

    static GENERIC_PART = {generic: {template: 'modules/cat/templates/medkit/shared/generic.hbs'}};
    static GENERIC_TAB = {id: 'generic', icon: 'fa-solid fa-toolbox', label: 'CAT.MEDKIT.TABS.Generic'};

    static SCENE_LEVEL_PARTS = {
        ...MedkitApp.SHARED_PARTS,
        automations: {template: 'modules/cat/templates/medkit/shared/mass-apply-tab.hbs'},
        generic: {template: 'modules/cat/templates/medkit/shared/generic.hbs'},
        embedded: {template: 'modules/cat/templates/medkit/shared/embedded-tab.hbs'},
        macros: {template: 'modules/cat/templates/medkit/shared/registered-macros.hbs'}
    };

    static SCENE_LEVEL_TABS = {
        sheet: {
            tabs: [
                {id: 'automations', icon: 'fa-solid fa-download', label: 'CAT.MEDKIT.TABS.Automations'},
                {id: 'generic', icon: 'fa-solid fa-toolbox', label: 'CAT.MEDKIT.TABS.Generic'},
                {id: 'embedded', icon: 'fa-solid fa-feather-pointed', label: 'CAT.MEDKIT.TABS.Embedded'},
                {id: 'macros', icon: 'fa-solid fa-wand-magic-sparkles', label: 'CAT.MEDKIT.TABS.Macros'}
            ],
            initial: 'automations'
        }
    };

    static TABS = {sheet: {tabs: [], initial: undefined}};

    static DATA_CHECK = false;

    static KEEP_PATHS = [];

    static PERMISSION_SETTINGS = {
        automation: 'permissionsAutomation',
        automations: 'permissionsAutomation',
        configuration: 'permissionsConfiguration',
        generic: 'permissionsGeneric',
        embedded: 'permissionsEmbedded',
        docprops: 'permissionsDocProps',
        macros: 'permissionsMacros',
        region: 'permissionsPlacedRegion'
    };

    static canEditTab(tabId) {
        const key = MedkitApp.PERMISSION_SETTINGS[tabId];
        if (!key) return true;
        return game.user.role >= Number(game.settings.get('cat', key));
    }

    get document() {
        return this.#document;
    }

    get title() {
        const name = this.#document.metadata?.label ?? this.#document.name ?? '';
        return _loc('CAT.MEDKIT.Title', {name});
    }

    get detachable() {
        return true;
    }

    get headerButtons() {
        return game.user.isGM ? [{action: 'openTroubleshooter', icon: 'fa-solid fa-stethoscope', tooltip: 'CAT.Troubleshooter.Open'}] : [];
    }

    get footerButtons() {
        return [
            {type: 'button', action: 'cancel', label: 'CAT.MEDKIT.Footer.Cancel', name: 'cancel', icon: 'fa-solid fa-xmark', tooltip: 'CAT.MEDKIT.Footer.CancelTooltip', role: 'negative'},
            {type: 'button', action: 'save', label: 'CAT.MEDKIT.Footer.Save', name: 'save', icon: 'fa-solid fa-download', tooltip: 'CAT.MEDKIT.Footer.SaveTooltip', role: 'positive'},
            {type: 'button', action: 'saveClose', label: 'CAT.MEDKIT.Footer.SaveClose', name: 'saveClose', icon: 'fa-solid fa-check', tooltip: 'CAT.MEDKIT.Footer.SaveCloseTooltip', role: 'positive'}
        ];
    }

    get closeAction() {
        return 'cancel';
    }

    get isDirty() {
        const committedSource = this.#document.flags ? (documentUtils.getSource(this.#document) ?? 'none') : 'none';
        const committedRules = this.#document.system?.source?.rules ?? null;
        return !foundry.utils.equals(this.#flags, this.#storedFlags)
            || this.#selectedSource !== committedSource
            || this.#rulesValue !== committedRules
            || !foundry.utils.equals(this.#statusesValue, this.#committedStatuses());
    }

    _getFlags() { return this.#flags; }
    _getSelectedSource() { return this.#selectedSource; }
    _setSelectedSource(value) { this.#selectedSource = value; }
    _getRulesValue() { return this.#rulesValue; }
    _getStatusesValue() { return this.#statusesValue; }
    _isTabVisible(id) { return true; }

    _prepareTabs(group) {
        const tabs = super._prepareTabs(group);
        for (const id of Object.keys(tabs)) if (!this._isTabVisible(id)) delete tabs[id];
        return tabs;
    }

    _configureRenderParts(options) {
        const parts = super._configureRenderParts(options);
        for (const [id, part] of Object.entries(parts)) {
            if (!this._isTabVisible(id)) {
                delete parts[id];
                continue;
            }
            if (id === 'header' || id === 'nav' || id === 'footer') continue;
            if (!part.scrollable) part.scrollable = [''];
        }
        return parts;
    }

    _getMassApplyItems() { return []; }

    async _afterMassApply() {}

    _massApplyBucket(item) {
        const applied = automationUtils.getCurrentAutomation(item);
        if (applied && automationUtils.isMassApplyBlocked(item, applied.source)) return null;
        const available = automationUtils.getMassApplyAutomations(item).filter(automation => automation.uuid !== item.uuid);
        if (!automationUtils.isSelfAutomation(item, {automation: applied}) && (applied || automationUtils.getStoredHash(item))) {
            return automationUtils.isUpToDate(item, {automation: applied}) ? {reason: 'current', applied, available} : {reason: 'outdated', applied, available};
        }
        return available.length ? {reason: 'available', available, preferred: automationUtils.sortByPriority(available)[0]} : null;
    }

    async _prepareAutomationCounts() {
        const items = Array.from(await this._getMassApplyItems() ?? [])
            .filter(item => !item.flags.cat?.ignoreItem && !['class', 'subclass'].includes(item.type));
        const buckets = {
            'up-to-date': [],
            available: [],
            outdated: []
        };
        const statusFor = {current: 'up-to-date', available: 'available', outdated: 'outdated'};
        for (const item of items) {
            const bucket = this._massApplyBucket(item);
            if (bucket) buckets[statusFor[bucket.reason]].push(item.name);
        }
        return Object.entries(buckets).map(([status, names]) => ({
            status,
            label: `CAT.MEDKIT.MassApply.Counts.${status === 'up-to-date' ? 'UpToDate' : status === 'available' ? 'Available' : 'Outdated'}`,
            count: names.length,
            names: names.join(', ')
        }));
    }

    static _massApplyItemsFromScene(scene, {level} = {}) {
        const items = [];
        for (const token of scene?.tokens ?? []) {
            if (level && token.level !== level) continue;
            const actor = token.actor;
            if (!actor) continue;
            for (const item of actor.items) items.push(item);
        }
        return items;
    }

    async _canMassApply() { return true; }

    /**
     * Run mass apply as if its button were clicked.
     * @param {object} [options]
     * @param {boolean} [options.prompt] Show the confirmation dialog. Without it, every available or outdated automation is applied from its preferred source.
     * @param {Item5e[]} [options.items] Items to apply to instead of this medkit's own.
     */
    async massApply({prompt = true, items} = {}) {
        const run = massApplyQueue.then(() => this.#runMassApply({prompt, items}));
        massApplyQueue = run.catch(() => {});
        return await run;
    }

    async _preparePartContext(partId, context) {
        const partContext = await super._preparePartContext(partId, context);
        if (partId in partContext.tabs) partContext.tab = partContext.tabs[partId];
        if (partId === 'nav') {
            partContext.tabs = foundry.utils.deepClone(partContext.tabs);
            for (const [id, hit] of Object.entries(this._prepareTabIndicators(context))) {
                if (!hit || !partContext.tabs[id]) continue;
                const key = hit.indicator === 'inherited' ? 'inherited' : id;
                partContext.tabs[id].indicator = hit.indicator;
                partContext.tabs[id].indicatorLabel = _loc(`CAT.MEDKIT.Indicator.${key}.${hit.count === 1 ? 'One' : 'Other'}`, {count: hit.count});
            }
            if (partContext.tabs.automation && context.hero) {
                partContext.tabs.automation.icon = context.hero.icon;
                partContext.tabs.automation.status = context.hero.medkitStatus;
                partContext.tabs.automation.indicatorLabel = _loc(context.statusLabel);
            }
        }
        return partContext;
    }

    _prepareTabIndicators(context) {
        const flags = this.#flags;
        const counted = (indicator, count) => count ? {indicator, count} : null;
        const docProps = Object.values(flags.alternateAttributes ?? {}).reduce((total, list) => total + (list?.length ?? 0), 0)
            + Object.keys(flags.classDifficultyClass ?? {}).length
            + Object.keys(flags.classAttackBonus ?? {}).length
            + (flags.hidden ? 1 : 0) + (flags.spellIdentifier ? 1 : 0) + (flags.otherAbilities ? 1 : 0);
        const options = (context.configurationCategories ?? []).reduce((total, category) => total + category.options.length, 0);
        return {
            configuration: counted('configurable', options),
            generic: counted('generic', context.genericSelected?.length ?? 0)
                ?? counted('inherited', automationUtils.countDescendantGenerics(this.#document)),
            embedded: counted('content', (flags.embeddedMacros ?? []).length),
            macros: counted('content', (context.macroChoices ?? []).filter(choice => choice.selected).length),
            docprops: counted('content', docProps),
            region: counted('content', (flags.placed?.region?.activities ?? []).length)
        };
    }

    async _prepareContext(options) {
        const context = await super._prepareContext(options);
        this.#listValues = {};
        context.document = this.#document;
        context.title = this.#document.metadata?.label ?? this.#document.name ?? '';
        context.medkitStatus = undefined;
        context.statusLabel = 'CAT.MEDKIT.STATUSES.Unavailable';
        context.isDirty = this.isDirty;
        Object.assign(context, uiUtils.detachContext(this, options));
        context.embeddedMacros = (this.#flags.embeddedMacros ?? []).map((entry, index) => ({index, name: entry.name ?? '', event: entry.event ?? '', pass: entry.pass ?? ''}));
        if ('automations' in this.constructor.PARTS) context.automationCounts = await this._prepareAutomationCounts();
        context.dataCheck = this.constructor.DATA_CHECK;
        if (context.dataCheck) context.hasDataIssues = (await this._findDataIssues()).length > 0;
        if ('macros' in this.constructor.PARTS) context.macroChoices = this._prepareRegisteredMacros().choices;
        if ('generic' in this.constructor.PARTS) {
            const generic = this._prepareGenericFeatures();
            context.genericChoices = generic.choices;
            context.genericGroups = generic.groups;
            context.genericSelected = generic.selected;
            context.genericFeatures = generic.features;
        }
        return context;
    }

    _prepareConfigurationCategories(automation) {
        const configs = Object.entries(automation?.config ?? {}).map(([key, value]) => ({
            ...value,
            key: key
        }));
        if (!configs?.length) return [];
        const currentValues = this.#flags.config ?? {};
        const grouped = new Map();
        for (const cfg of configs) {
            const category = cfg.category ?? 'general';
            if (!grouped.has(category)) {
                grouped.set(category, {
                    id: category,
                    label: _loc(`CAT.MEDKIT.Categories.${category}.Label`),
                    options: []
                });
            }
            const value = currentValues[cfg.key] ?? cfg.default;
            const option = this.#buildOption(cfg, {name: `flags.cat.config.${cfg.key}`, value, configPath: `config.${cfg.key}`});
            grouped.get(category).options.push(option);
        }
        const categories = Array.from(grouped.values());
        this.#keepFirstNotice(categories.flatMap(category => category.options));
        for (const category of categories) category.groups = this.#groupRepeatedOptions(category.options);
        return categories;
    }

    #groupRepeatedOptions(options) {
        const words = key => key.split(/(?=[A-Z])/);
        const labelCounts = options.reduce((tally, option) => {
            tally[option.label] = (tally[option.label] ?? 0) + 1;
            return tally;
        }, {});
        const groups = [];
        for (const option of options) {
            const parts = words(option.key);
            const shared = labelCounts[option.label] > 1 && parts.length > 1 ? parts[0] : null;
            const previous = groups.at(-1);
            if (previous && previous.shared === shared) previous.options.push(option);
            else groups.push({shared, options: [option]});
        }
        return groups.map(group => {
            if (!group.shared) return {label: null, options: group.options};
            const wordLists = group.options.map(option => words(option.key));
            const common = [];
            for (let index = 0; index < wordLists[0].length - 1; index++) {
                const word = wordLists[0][index];
                if (!wordLists.every(list => list[index] === word)) break;
                common.push(word);
            }
            return {label: this.#humanize(common.join('')), options: group.options};
        });
    }

    #buildOption(descriptor, {name, value, configPath, source, identifier} = {}) {
        const {key} = descriptor;
        const label = descriptor.label ? _loc(descriptor.label) : this.#humanize(key);
        const hintKey = descriptor.hint || descriptor.tooltip;
        const hint = hintKey ? _loc(hintKey) : undefined;
        const i18nOption = descriptor.i18nOption ? _loc(descriptor.i18nOption) : undefined;
        const option = {key, name, label, value, configPath, hint: i18nOption && i18nOption !== hint ? [hint, i18nOption].filter(Boolean).join(' ') : hint};
        try {
            this.#applyOptionField(option, descriptor, {label, value, source, identifier});
        } catch (err) {
            console.warn(`CAT | Skipping malformed medkit option "${key}".`, err);
        }
        if ((option.isList || option.isDocumentMap) && configPath) this.#listValues[configPath] = Array.isArray(value) ? value : [];
        return option;
    }

    #applyOptionField(option, descriptor, {label, value, source, identifier}) {
        const {type} = descriptor;
        const COMBOBOX_THRESHOLD = 8;
        const sortedOptions = () => {
            const opts = typeof descriptor.options === 'function' ? descriptor.options(this.#document, this.#flags) : (descriptor.options ?? []);
            const groups = Object.keys(constants.damageTypeGroups);
            return opts.map(o => ({...o, label: _loc(o.label)})).sort((a, b) => (a.group ? groups.indexOf(a.group) : 0) - (b.group ? groups.indexOf(b.group) : 0) || (
                Number.isNumeric(a.value) && Number.isNumeric(b.value) ?
                    (parseFloat(a.value) - parseFloat(b.value)) :
                    ((b.value === '') - (a.value === '') || a.label.localeCompare(b.label, 'en', {sensitivity: 'base'})))
            );
        };
        switch (type) {
            case 'checkbox': option.field = new fields.BooleanField({label}); break;
            case 'number': option.field = new fields.NumberField({
                label,
                min: descriptor.min,
                max: descriptor.max,
                step: descriptor.step,
                integer: descriptor.integer,
                positive: descriptor.positive
            }); break;
            case 'text': option.field = new fields.StringField({label}); break;
            case 'formula':
                option.field = dataUtils.formulaField({label, deterministic: !!descriptor.deterministic});
                this.#formulaFields.set(option.name, option.field);
                break;
            case 'file': {
                const category = descriptor.fileType?.toUpperCase();
                const categories = category && category in CONST.FILE_CATEGORIES ? [category] : ['IMAGE'];
                if (descriptor.sequencer && globalThis.Sequencer) {
                    option.isSequencerFile = true;
                    option.fileType = descriptor.fileType ?? 'imagevideo';
                } else {
                    option.field = new fields.FilePathField({label, categories});
                }
                break;
            }
            case 'select': {
                const sorted = sortedOptions();
                if (sorted.length > COMBOBOX_THRESHOLD) {
                    option.isCombobox = true;
                    option.choices = sorted.map(o => ({value: o.value, label: o.label, image: o.image, invert: o.invertColor, tag: o.tag}));
                } else {
                    const choices = sorted.reduce((acc, o) => { acc[o.value] = o.label; return acc; }, {});
                    option.field = new fields.StringField({label, choices, required: true, blank: false});
                }
                break;
            }
            case 'select-many': {
                const sorted = sortedOptions();
                const selectedValues = Array.isArray(value) ? value : [];
                option.isMultiCombobox = true;
                option.choices = sorted.map(o => ({value: o.value, label: o.label, image: o.image, invert: o.invertColor, tag: o.tag, selected: selectedValues.includes(o.value)}));
                option.value = selectedValues;
                break;
            }
            case 'documents':
                option.isList = true;
                option.validate = 'uuid';
                option.placeholder = 'CAT.MEDKIT.Documents.Placeholder';
                option.addTooltip = 'CAT.MEDKIT.Documents.Add';
                option.entries = (Array.isArray(value) ? value : []).map(uuid => {
                    const doc = fromUuidSync(uuid);
                    return {value: uuid, label: doc?.name ?? uuid, img: doc?.img};
                });
                break;
            case 'document': {
                const doc = value ? fromUuidSync(value) : null;
                option.isList = true;
                option.single = true;
                option.validate = 'uuid';
                option.documentType = descriptor.documentType ?? '';
                option.placeholder = 'CAT.MEDKIT.Documents.Placeholder';
                option.addTooltip = 'CAT.MEDKIT.Documents.Set';
                option.chip = value ? {value, label: doc?.name ?? value, img: doc?.img} : null;
                break;
            }
            case 'selectActivity':
                option.isCombobox = true;
                option.allowBlank = true;
                option.choices = this.#activityChoices();
                break;
            case 'selectActivities': {
                const activities = this.#activityChoices();
                const selectedValues = Array.isArray(value) ? value : [];
                option.isMultiCombobox = true;
                option.choices = activities.map(a => ({value: a.value, label: a.label, image: a.image, selected: selectedValues.includes(a.value)}));
                option.value = selectedValues;
                break;
            }
            case 'selectEffect':
                option.isCombobox = true;
                option.allowBlank = true;
                option.choices = this.#effectChoices();
                break;
            case 'selectAnimation': {
                const sel = (value && typeof value === 'object') ? value : descriptor.default;
                option.isAnimationSelect = true;
                option.choices = this.#animationChoices(descriptor.inputs);
                option.value = sel?.source ? `${sel.source}|${sel.identifier}` : '';
                option.animationOptions = this.#animationSubOptions(source, identifier, sel);
                option.animationCredits = this.#animationCredits(sel);
                option.animationLabel = this.#animationLabel(sel);
                option.moduleAnimations = animationUtils.getModuleAnimationNotices(this.#document.item ?? this.#document);
                break;
            }
            case 'documentMap':
                option.isDocumentMap = true;
                option.documentType = descriptor.documentType ?? '';
                option.showCount = !!descriptor.count;
                option.rows = (Array.isArray(value) ? value : []).map((row, index) => {
                    const doc = row.uuid ? fromUuidSync(row.uuid) : null;
                    return {index, label: row.label ?? '', uuid: row.uuid ?? '', count: row.count ?? 1, docName: doc?.name, docImg: doc?.img, invalid: !!row.uuid && !doc};
                });
                break;
            case 'selectIdentifiers':
                option.isList = true;
                option.validate = 'none';
                option.placeholder = 'CAT.MEDKIT.Generic.IdentifierPlaceholder';
                option.addTooltip = 'CAT.MEDKIT.Generic.AddIdentifier';
                option.entries = (Array.isArray(value) ? value : []).map(v => ({value: v, label: v}));
                break;
            case 'selectSummons': {
                const entries = Array.isArray(value) ? value : [];
                const base = option.name;
                const max = Number.isFinite(descriptor.max) ? descriptor.max : Infinity;
                option.isSummonSelect = true;
                option.max = Number.isFinite(max) ? max : '';
                option.canAdd = entries.length < max;
                const profiles = this.#profileChoices();
                option.summonEntries = entries.map((entry, i) => ({
                    index: i,
                    legend: entry.sourceActorName ?? (entry.sourceActorUuid ? fromUuidSync(entry.sourceActorUuid)?.name : null) ?? profiles.find(choice => choice.value === entry.profile)?.label ?? (max > 1 ? `${option.label} ${i + 1}` : option.label),
                    fields: [
                        {key: `summon-uuid-${i}`, name: `${base}.${i}.sourceActorUuid`, label: _loc('CAT.MEDKIT.Summons.Actor'), value: entry.sourceActorUuid ?? '', isCombobox: true, allowBlank: true, choices: this.#actorChoices(entry), compendiumPicker: true, compendiumMax: Number.isFinite(max) ? max : ''},
                        this.#buildOption({key: `summon-initiative-${i}`, type: 'select', label: 'CAT.MEDKIT.Summons.Initiative', options: [
                            {value: 'standard', label: _loc('CAT.MEDKIT.Summons.InitiativeStandard')},
                            {value: 'follows', label: _loc('CAT.MEDKIT.Summons.InitiativeFollows')},
                            {value: 'none', label: _loc('CAT.MEDKIT.Summons.InitiativeNone')}
                        ]}, {name: `${base}.${i}.initiative`, value: entry.initiative ?? 'standard'}),
                        this.#buildOption({key: `summon-name-${i}`, type: 'text', label: 'CAT.MEDKIT.Summons.Name'}, {name: `${base}.${i}.name`, value: entry.name}),
                        this.#buildOption({key: `summon-avatar-${i}`, type: 'file', label: 'CAT.MEDKIT.Summons.AvatarImg'}, {name: `${base}.${i}.avatarImg`, value: entry.avatarImg}),
                        this.#buildOption({key: `summon-token-${i}`, type: 'file', label: 'CAT.MEDKIT.Summons.TokenImg'}, {name: `${base}.${i}.tokenImg`, value: entry.tokenImg}),
                        {key: `summon-anim-${i}`, name: `${base}.${i}.animation`, label: _loc('CAT.MEDKIT.Summons.Animation'), value: entry.animation?.source ? `${entry.animation.source}|${entry.animation.identifier}` : '', isAnimationSelect: true, choices: this.#animationChoices(['summon', 'location', 'token']), animationCredits: this.#animationCredits(entry.animation), animationLabel: this.#animationLabel(entry.animation)},
                        this.#buildOption({key: `summon-sound-place-${i}`, type: 'file', fileType: 'audio', label: 'CAT.MEDKIT.Summons.SoundPlaced'}, {name: `${base}.${i}.sounds.place`, value: entry.sounds?.place}),
                        this.#buildOption({key: `summon-sound-removed-${i}`, type: 'file', fileType: 'audio', label: 'CAT.MEDKIT.Summons.SoundRemoved'}, {name: `${base}.${i}.sounds.removed`, value: entry.sounds?.removed}),
                        this.#buildOption({key: `summon-sound-death-${i}`, type: 'file', fileType: 'audio', label: 'CAT.MEDKIT.Summons.SoundDeath'}, {name: `${base}.${i}.sounds.death`, value: entry.sounds?.death}),
                        ...this.#summonEntryFields(entry, `${base}.${i}`, i, profiles)
                    ],
                    subLists: [
                        this.#summonItems(entry, `${base}.${i}.items`, `${option.configPath}.${i}.items`),
                        this.#summonUpdates(entry, `${base}.${i}.updates`, `${option.configPath}.${i}.updates`)
                    ]
                }));
                break;
            }
            case 'packOrFolderMultiSelect': {
                const selectedValues = Array.isArray(value) ? value : [];
                option.isMultiCombobox = true;
                option.choices = this.#packFolderChoices(descriptor.documentType ?? 'Actor', descriptor.mode)
                    .map(o => ({value: o.value, label: o.label, tag: o.tag, selected: selectedValues.includes(o.value)}));
                option.value = selectedValues;
                break;
            }
            default: option.field = new fields.StringField({label});
        }
    }

    _getGenericMacros() {
        return constants.macros?.getAllMacros?.({genericOnly: true, documentType: this.constructor.DOCUMENT_TYPE}) ?? [];
    }

    #hasDependentOptions(name) {
        const [, source, identifier] = name.match(/^flags\.cat\.genericConfig\.([^.]+)\.([^.]+)\./) ?? [];
        const macro = source && this._getGenericMacros().find(m => m.source === source && m.identifier === identifier);
        return Object.values(macro?.genericConfig ?? {}).some(option => option.showIf);
    }

    #genericDescriptors(macro, source, identifier) {
        const raw = macro?.genericConfig;
        if (!raw) return [];
        return Object.entries(raw).map(([key, d]) => ({
            key: key,
            label: d?.label,
            hint: d?.hint,
            type: d?.type,
            default: d?.default,
            options: d?.options,
            fileType: d?.fileType,
            inputs: d?.inputs,
            documentType: d?.documentType,
            sequencer: d?.sequencer,
            mode: d?.mode,
            max: d?.max,
            showIf: d?.showIf,
            category: d?.category ?? ''
        }));
    }

    _prepareGenericFeatures() {
        const documentType = this.constructor.DOCUMENT_TYPE;
        const documentLabel = type => {
            const key = 'CAT.MEDKIT.Generic.Documents.' + type;
            return game.i18n.has(key) ? _loc(key) : type.capitalize();
        };
        const allMacros = constants.macros?.getAllMacros?.({genericOnly: true}) ?? [];
        const stored = this.#flags.genericConfig ?? {};
        const selected = [];
        for (const [source, ids] of Object.entries(stored)) {
            for (const identifier of Object.keys(ids ?? {})) selected.push(`${source}|${identifier}`);
        }
        const choices = allMacros.map(m => {
            const composite = `${m.source}|${m.identifier}`;
            const documents = (m.documents ?? []).map(documentLabel).sort((a, b) => a.localeCompare(b));
            const disabled = !m.documents?.includes(documentType);
            return {
                value: composite,
                label: m.label ? _loc(m.label) : m.identifier,
                search: m.identifier,
                image: m.img,
                selected: selected.includes(composite),
                category: m.category ?? '',
                disabled,
                tags: documents.join(','),
                tooltip: disabled ? _loc('CAT.MEDKIT.Generic.Unavailable', {documents: documents.join(', ')}) : ''
            };
        });
        const categoryLabel = category => {
            const key = 'CAT.MEDKIT.Categories.' + category + '.Label';
            return game.i18n.has(key) ? _loc(key) : category.capitalize();
        };
        const grouped = Map.groupBy(choices, choice => choice.category);
        const groups = [...grouped.entries()]
            .map(([category, list]) => ({label: category ? categoryLabel(category) : '', choices: list.sort((a, b) => a.label.localeCompare(b.label))}))
            .sort((a, b) => (!a.label - !b.label) || a.label.localeCompare(b.label));
        const features = selected.map(composite => {
            const [source, identifier] = composite.split('|');
            const macro = allMacros.find(m => m.source === source && m.identifier === identifier);
            const storedCfg = stored[source]?.[identifier] ?? {};
            const descriptors = this.#genericDescriptors(macro, source, identifier);
            const values = Object.fromEntries(descriptors.map(c => [c.key, storedCfg[c.key] ?? c.default]));
            const visible = descriptors.filter(c => !c.showIf || c.showIf(values));
            const options = visible.map(c => this.#buildOption(c, {
                name: `flags.cat.genericConfig.${source}.${identifier}.${c.key}`,
                value: values[c.key],
                configPath: `genericConfig.${source}.${identifier}.${c.key}`,
                source,
                identifier
            }));
            this.#keepFirstNotice(options);
            const label = macro?.label ? _loc(macro.label) : identifier;
            const byCategory = Map.groupBy(options, (option, index) => visible[index].category);
            const sections = byCategory.size > 1
                ? [...byCategory].map(([category, list]) => ({label: category ? `${label}: ${categoryLabel(category)}` : label, groups: this.#groupRepeatedOptions(list)}))
                : [{label, groups: this.#groupRepeatedOptions(options)}];
            return {id: composite, label, options, sections};
        });
        return {choices, groups, selected, features};
    }

    #keepFirstNotice(options) {
        const [first, ...rest] = options.filter(option => option.moduleAnimations?.length);
        if (first) for (const option of rest) delete option.moduleAnimations;
    }

    _prepareIdentifierField(context) {
        context.identifierField = new fields.StringField({label: _loc('CAT.MEDKIT.Identifier.Label')});
        context.identifierValue = this.#flags.identifier ?? '';
    }

    // TODO: Make this not required by setting a label for everything.
    #humanize(key) {
        return key.replace(/([a-z0-9])([A-Z])/g, '$1 $2').replace(/^./, c => c.toUpperCase()).replace(/\bId\b/g, 'ID');
    }

    #activityChoices() {
        let activities = [];
        const documentName = this.#document.documentName;
        switch (documentName) {
            case 'Item': activities = this.#document.system?.activities; break;
            case 'Activity': activities = this.#document.item?.system?.activities; break;
            case 'ActiveEffect': {
                const parent = this.#document.parent;
                if (parent?.documentName !== 'Item') break;
                activities = parent.system?.activities;
                break;
            }
            default: return [];
        }
        return [...activities].map(a => ({value: a.id, label: a.name ?? a.id, image: a.img}));
    }

    #effectChoices() {
        const effects = this.#document.item ? this.#document.item.effects : this.#document.effects;
        if (!effects) return [];
        return [...effects].map(e => ({value: e.id, label: e.name ?? e.id, image: e.img}));
    }

    #profileChoices() {
        const activities = this.#document.documentName === 'Activity' ? [this.#document] : [...(this.#document.system?.activities ?? [])];
        return activities.filter(activity => activity.type === 'summon').flatMap(activity => activity.profiles.map(profile => ({
            value: profile._id,
            label: `${activity.name}: ${profile.name || fromUuidSync(profile.uuid)?.name || profile._id}`
        })));
    }

    #summonEntryFields(entry, base, i, profiles) {
        const toggleOptions = [{value: '', label: 'CAT.MEDKIT.Summons.Inherit'}, {value: 'true', label: 'CAT.MEDKIT.Summons.On'}, {value: 'false', label: 'CAT.MEDKIT.Summons.Off'}];
        const fieldList = [
            this.#buildOption({key: `summon-count-${i}`, type: 'formula', label: 'CAT.MEDKIT.Summons.Count.Label', hint: 'CAT.MEDKIT.Summons.Count.Hint'}, {name: `${base}.count`, value: entry.count ?? ''}),
            this.#buildOption({key: `summon-disposition-${i}`, type: 'select', label: 'CAT.MEDKIT.Summons.Disposition', options: [
                {value: '', label: 'CAT.MEDKIT.Summons.DispositionOwner'},
                ...Object.entries(CONST.TOKEN_DISPOSITIONS).map(([label, value]) => ({value: String(value), label: 'TOKEN.DISPOSITION.' + label}))
            ]}, {name: `${base}.disposition`, value: entry.disposition ?? ''}),
            this.#buildOption({key: `summon-size-${i}`, type: 'select', label: 'CAT.MEDKIT.Summons.Size', options: [{value: '', label: 'CAT.Config.None'}, ...constants.sizeOptions]}, {name: `${base}.size`, value: entry.size ?? ''}),
            this.#buildOption({key: `summon-scale-${i}`, type: 'formula', label: 'CAT.MEDKIT.Summons.Scale.Label', hint: 'CAT.MEDKIT.Summons.Scale.Hint'}, {name: `${base}.scale`, value: entry.scale ?? ''}),
            this.#buildOption({key: `summon-lock-rotation-${i}`, type: 'select', label: 'CAT.MEDKIT.Summons.LockRotation', options: toggleOptions}, {name: `${base}.lockRotation`, value: entry.lockRotation ?? ''}),
            this.#buildOption({key: `summon-ring-${i}`, type: 'select', label: 'CAT.MEDKIT.Summons.Ring', options: toggleOptions}, {name: `${base}.ring`, value: entry.ring ?? ''}),
            this.#buildOption({key: `summon-weight-${i}`, type: 'text', label: 'CAT.MEDKIT.Summons.Weight.Label', hint: 'CAT.MEDKIT.Summons.Weight.Hint'}, {name: `${base}.weight`, value: entry.weight ?? ''}),
            this.#buildOption({key: `summon-dismiss-${i}`, type: 'checkbox', label: 'CAT.MEDKIT.Summons.DismissAtZero'}, {name: `${base}.dismissAtZero`, value: entry.dismissAtZero ?? false}),
            this.#buildOption({key: `summon-identifier-${i}`, type: 'text', label: 'CAT.MEDKIT.Summons.Identifier.Label', hint: 'CAT.MEDKIT.Summons.Identifier.Hint'}, {name: `${base}.identifier`, value: entry.identifier ?? ''}),
            this.#buildOption({key: `summon-follow-up-${i}`, type: 'selectActivity', label: 'CAT.MEDKIT.Summons.FollowUp.Label', hint: 'CAT.MEDKIT.Summons.FollowUp.Hint'}, {name: `${base}.followUpActivityId`, value: entry.followUpActivityId ?? ''}),
            this.#buildOption({key: `summon-compendium-types-${i}`, type: 'select-many', label: 'CAT.MEDKIT.Summons.CompendiumTypes', hint: 'CAT.MEDKIT.Summons.Compendium.Hint', options: constants.creatureTypeOptions}, {name: `${base}.compendium.types`, value: entry.compendium?.types ?? []}),
            this.#buildOption({key: `summon-compendium-subtypes-${i}`, type: 'text', label: 'CAT.MEDKIT.Summons.CompendiumSubtypes'}, {name: `${base}.compendium.subtypes`, value: entry.compendium?.subtypes ?? ''}),
            this.#buildOption({key: `summon-compendium-names-${i}`, type: 'text', label: 'CAT.MEDKIT.Summons.CompendiumNames'}, {name: `${base}.compendium.names`, value: entry.compendium?.names ?? ''}),
            this.#buildOption({key: `summon-compendium-cr-${i}`, type: 'text', label: 'CAT.MEDKIT.Summons.CompendiumMaxCR'}, {name: `${base}.compendium.maxCR`, value: entry.compendium?.maxCR ?? ''}),
            this.#buildOption({key: `summon-compendium-tiers-${i}`, type: 'text', label: 'CAT.MEDKIT.Summons.CompendiumTiers.Label', hint: 'CAT.MEDKIT.Summons.CompendiumTiers.Hint'}, {name: `${base}.compendium.tiers`, value: entry.compendium?.tiers ?? ''}),
            this.#buildOption({key: `summon-compendium-random-${i}`, type: 'checkbox', label: 'CAT.MEDKIT.Summons.CompendiumRandomTier'}, {name: `${base}.compendium.randomTier`, value: entry.compendium?.randomTier ?? false}),
            this.#buildOption({key: `summon-compendium-owner-picks-${i}`, type: 'checkbox', label: 'CAT.MEDKIT.Summons.CompendiumOwnerPicks'}, {name: `${base}.compendium.ownerPicks`, value: entry.compendium?.ownerPicks ?? true})
        ];
        if (profiles.length) fieldList.unshift(this.#buildOption({key: `summon-profile-${i}`, type: 'select', label: 'CAT.MEDKIT.Summons.Profile.Label', hint: 'CAT.MEDKIT.Summons.Profile.Hint', options: [{value: '', label: 'CAT.Config.None'}, ...profiles]}, {name: `${base}.profile`, value: entry.profile ?? ''}));
        return fieldList;
    }

    #summonUpdates(entry, base, configPath) {
        const updates = Array.isArray(entry.updates) ? entry.updates : [];
        return {
            base: configPath,
            addLabel: 'CAT.MEDKIT.Summons.AddUpdate',
            entries: updates.map((update, j) => ({
                index: j,
                legend: update.path || `${_loc('CAT.MEDKIT.Summons.Update')} ${j + 1}`,
                fields: [
                    this.#buildOption({key: `${base}-path-${j}`, type: 'text', label: 'CAT.MEDKIT.Summons.UpdatePath'}, {name: `${base}.${j}.path`, value: update.path ?? ''}),
                    this.#buildOption({key: `${base}-value-${j}`, type: 'text', label: 'CAT.MEDKIT.Summons.UpdateValue'}, {name: `${base}.${j}.value`, value: update.value ?? ''}),
                    this.#buildOption({key: `${base}-mode-${j}`, type: 'select', label: 'CAT.MEDKIT.Summons.UpdateMode', options: [
                        {value: 'formula', label: 'CAT.MEDKIT.Summons.UpdateModeFormula'},
                        {value: 'literal', label: 'CAT.MEDKIT.Summons.UpdateModeLiteral'}
                    ]}, {name: `${base}.${j}.mode`, value: update.mode ?? 'formula'})
                ]
            }))
        };
    }

    #summonItems(entry, base, configPath) {
        const items = Array.isArray(entry.items) ? entry.items : [];
        return {
            base: configPath,
            addLabel: 'CAT.MEDKIT.Summons.AddItem',
            entries: items.map((item, j) => {
                const doc = item.uuid ? fromUuidSync(item.uuid) : null;
                const itemType = item.itemType ?? doc?.type;
                const model = itemType ? CONFIG.Item.dataModels[itemType] : null;
                const hasField = key => !!model?.schema?.fields?.[key];
                const canEquip = hasField('equipped');
                const canAttune = canEquip && (item.canAttune ?? (doc ? !!doc.system?.attunement : hasField('attunement')));
                const fields = [
                    {key: `${base}-uuid-${j}`, name: `${base}.${j}.uuid`, label: _loc('CAT.MEDKIT.Summons.Item'), value: item.uuid ?? '', isCombobox: true, allowBlank: true, choices: this.#itemChoices(item), compendiumItemPicker: true},
                    this.#buildOption({key: `${base}-dc-${j}`, type: 'checkbox', label: 'CAT.MEDKIT.Summons.MatchDC'}, {name: `${base}.${j}.matchDC`, value: item.matchDC ?? false}),
                    this.#buildOption({key: `${base}-attack-${j}`, type: 'checkbox', label: 'CAT.MEDKIT.Summons.MatchAttack'}, {name: `${base}.${j}.matchAttack`, value: item.matchAttack ?? false})
                ];
                if (itemType === 'spell') {
                    fields.push(
                        {key: `${base}-method-${j}`, name: `${base}.${j}.method`, label: _loc('CAT.MEDKIT.Summons.Method'), value: item.method ?? '', isCombobox: true, allowBlank: true, choices: this.#spellMethodChoices()},
                        this.#buildOption({key: `${base}-prepared-${j}`, type: 'select', label: 'CAT.MEDKIT.Summons.Prepared', options: this.#spellPreparedChoices()}, {name: `${base}.${j}.prepared`, value: String(item.prepared ?? 0)})
                    );
                }
                if (canEquip) {
                    fields.push(this.#buildOption({key: `${base}-equip-${j}`, type: 'checkbox', label: 'CAT.MEDKIT.Summons.Equip'}, {name: `${base}.${j}.equipped`, value: item.equipped ?? true}));
                    if (canAttune) fields.push(this.#buildOption({key: `${base}-attune-${j}`, type: 'checkbox', label: 'CAT.MEDKIT.Summons.Attune'}, {name: `${base}.${j}.attuned`, value: item.attuned ?? false}));
                }
                fields.push(
                    this.#buildOption({key: `${base}-uses-${j}`, type: 'text', label: 'CAT.MEDKIT.Summons.UsesMax'}, {name: `${base}.${j}.usesMax`, value: item.usesMax ?? ''}),
                    {key: `${base}-recovery-${j}`, name: `${base}.${j}.usesRecovery`, label: _loc('CAT.MEDKIT.Summons.UsesRecovery'), value: item.usesRecovery ?? '', isCombobox: true, allowBlank: true, choices: this.#usesRecoveryChoices()}
                );
                if (item.usesRecovery === 'recharge') fields.push(this.#buildOption({key: `${base}-recharge-${j}`, type: 'text', label: 'CAT.MEDKIT.Summons.RechargeValue'}, {name: `${base}.${j}.usesRechargeFormula`, value: item.usesRechargeFormula ?? '6'}));
                fields.push(
                    this.#buildOption({key: `${base}-desc-${j}`, type: 'text', label: 'CAT.MEDKIT.Summons.Description'}, {name: `${base}.${j}.description`, value: item.description ?? ''}),
                    this.#buildOption({key: `${base}-name-${j}`, type: 'text', label: 'CAT.MEDKIT.Summons.ItemName.Label', hint: 'CAT.MEDKIT.Summons.ItemName.Hint'}, {name: `${base}.${j}.name`, value: item.name ?? ''}),
                    this.#buildOption({key: `${base}-identifier-${j}`, type: 'text', label: 'CAT.MEDKIT.Summons.ItemIdentifier.Label', hint: 'CAT.MEDKIT.Summons.ItemIdentifier.Hint'}, {name: `${base}.${j}.identifier`, value: item.identifier ?? ''}),
                    this.#buildOption({key: `${base}-attacks-${j}`, type: 'text', label: 'CAT.MEDKIT.Summons.Attacks.Label', hint: 'CAT.MEDKIT.Summons.Attacks.Hint'}, {name: `${base}.${j}.scaling.attacks`, value: item.scaling?.attacks ?? ''}),
                    this.#buildOption({key: `${base}-damage-number-${j}`, type: 'text', label: 'CAT.MEDKIT.Summons.DamageNumber'}, {name: `${base}.${j}.scaling.damageNumber`, value: item.scaling?.damageNumber ?? ''}),
                    this.#buildOption({key: `${base}-damage-faces-${j}`, type: 'text', label: 'CAT.MEDKIT.Summons.DamageDenomination'}, {name: `${base}.${j}.scaling.damageDenomination`, value: item.scaling?.damageDenomination ?? ''}),
                    this.#buildOption({key: `${base}-damage-bonus-${j}`, type: 'text', label: 'CAT.MEDKIT.Summons.DamageBonus'}, {name: `${base}.${j}.scaling.damageBonus`, value: item.scaling?.damageBonus ?? ''}),
                    this.#buildOption({key: `${base}-damage-types-${j}`, type: 'select-many', label: 'CAT.MEDKIT.Summons.DamageTypes', options: constants.damageTypeOptions}, {name: `${base}.${j}.scaling.damageTypes`, value: item.scaling?.damageTypes ?? []}),
                    this.#buildOption({key: `${base}-healing-number-${j}`, type: 'text', label: 'CAT.MEDKIT.Summons.HealingNumber'}, {name: `${base}.${j}.scaling.healingNumber`, value: item.scaling?.healingNumber ?? ''}),
                    this.#buildOption({key: `${base}-healing-bonus-${j}`, type: 'text', label: 'CAT.MEDKIT.Summons.HealingBonus'}, {name: `${base}.${j}.scaling.healingBonus`, value: item.scaling?.healingBonus ?? ''}),
                    this.#buildOption({key: `${base}-uses-scaling-${j}`, type: 'text', label: 'CAT.MEDKIT.Summons.UsesMaxFormula'}, {name: `${base}.${j}.scaling.usesMax`, value: item.scaling?.usesMax ?? ''})
                );
                return {
                    index: j,
                    legend: item.itemName ?? doc?.name ?? `${_loc('CAT.MEDKIT.Summons.Item')} ${j + 1}`,
                    fields
                };
            })
        };
    }

    #spellMethodChoices() {
        return Object.entries(CONFIG.DND5E.spellcasting).map(([value, c]) => ({value, label: _loc(c.label)}));
    }

    #spellPreparedChoices() {
        return Object.values(CONFIG.DND5E.spellPreparationStates).map(s => ({value: String(s.value), label: _loc(s.label)}));
    }

    #usesRecoveryChoices() {
        return CONFIG.DND5E.limitedUsePeriods.recoveryOptions.map(o => ({value: o.value, label: _loc(o.label)}));
    }

    #itemChoices(entry = {}) {
        const currentUuid = entry.uuid;
        const world = game.items.map(i => ({value: i.uuid, label: i.name, image: i.img}));
        if (currentUuid && !world.some(c => c.value === currentUuid)) {
            const doc = entry.itemName ? null : fromUuidSync(currentUuid);
            world.push({
                value: currentUuid,
                label: entry.itemName ?? doc?.name ?? currentUuid,
                image: entry.itemImg ?? doc?.img
            });
        }
        return world.sort((a, b) => a.label.localeCompare(b.label, 'en', {sensitivity: 'base'}));
    }

    #actorChoices(entry = {}) {
        const currentUuid = entry.sourceActorUuid;
        const world = game.actors.filter(a => !a.flags?.cat?.summon).map(a => ({value: a.uuid, label: a.name, image: a.img}));
        if (currentUuid && !world.some(c => c.value === currentUuid)) {
            const doc = entry.sourceActorName ? null : fromUuidSync(currentUuid);
            world.push({
                value: currentUuid,
                label: entry.sourceActorName ?? doc?.name ?? currentUuid,
                image: entry.sourceActorImg ?? doc?.img
            });
        }
        return world.sort((a, b) => a.label.localeCompare(b.label, 'en', {sensitivity: 'base'}));
    }

    #packFolderChoices(documentType, mode) {
        const choices = [];
        if (mode !== 'pack') {
            choices.push(...game.folders
                .filter(f => f.type === documentType)
                .map(f => ({value: `folder:${f.id}`, label: f.name, tag: _loc('CAT.MEDKIT.PackFolder.Folder')})));
        }
        if (mode !== 'folder') {
            choices.push(...game.packs
                .filter(p => p.metadata.type === documentType)
                .map(p => ({value: `pack:${p.metadata.id}`, label: compendiumUtils.getPackLabel(p), tag: _loc('CAT.MEDKIT.PackFolder.Pack')})));
        }
        return choices.sort((a, b) => a.label.localeCompare(b.label, 'en', {sensitivity: 'base'}));
    }

    #animationChoices(requiredInputs) {
        let animations = Array.from(constants.animations.animations.values());
        if (Array.isArray(requiredInputs)) {
            const required = [...requiredInputs].sort();
            animations = animations.filter(a => {
                const inputs = [...(a.inputs ?? [])].sort();
                return inputs.length === required.length && inputs.every((v, i) => v === required[i]);
            });
        }
        return this.#groupAnimationChoices(animations);
    }

    #groupAnimationChoices(animations) {
        const byLabel = (a, b) => a.label.localeCompare(b.label, 'en', {sensitivity: 'base'});
        const groups = {};
        for (const animation of animations) {
            (groups[animation.category] ??= []).push({value: `${animation.source}|${animation.identifier}`, label: this.#labelOf(animation)});
        }
        const categories = Object.keys(groups).map(category => {
            const key = `CAT.MEDKIT.Animation.Categories.${category}`;
            return {category, label: game.i18n.has(key) ? _loc(key) : this.#humanize(category)};
        }).sort((a, b) => (b.category === 'generic') - (a.category === 'generic') || byLabel(a, b));
        return [
            {value: 'none|none', label: _loc('DND5E.None')},
            ...categories.map(({category, label}) => ({label, options: groups[category].sort(byLabel)}))
        ];
    }


    #animationCredits(selection) {
        if (!selection?.source || !selection?.identifier) return [];
        const animation = constants.animations?.getAnimation(selection.source, selection.identifier);
        return animation?.credits ?? [];
    }

    #labelOf(animation) {
        return animation.name ? _loc(animation.name) : animation.identifier;
    }

    #animationLabel(selection) {
        if (!selection?.source || !selection?.identifier) return '';
        const animation = constants.animations?.getAnimation(selection.source, selection.identifier);
        return animation ? this.#labelOf(animation) : '';
    }

    #animationSubOptions(source, identifier, selection) {
        if (!selection?.source || !selection?.identifier) return [];
        if (!source || !identifier) {
            const stored = this.#flags.animationConfig?.[selection.source]?.[selection.identifier] ?? {};
            return this.#animationConfigOptions(selection, stored, `animationConfig.${selection.source}.${selection.identifier}`);
        }
        const stored = this.#flags.animationGenericConfig?.[source]?.[identifier]?.[selection.source]?.[selection.identifier] ?? {};
        return this.#animationConfigOptions(selection, stored, `animationGenericConfig.${source}.${identifier}.${selection.source}.${selection.identifier}`);
    }

    #animationConfigOptions(selection, stored, prefix) {
        if (!selection?.source || !selection?.identifier) return [];
        const animation = constants.animations?.getAnimation(selection.source, selection.identifier);
        if (!animation?.config) return [];
        const manual = animation.manual.length > 0 && !!(stored.manual ?? animation.config.manual.default);
        const shown = key => !animation.manual.length || key === 'manual' || key.startsWith('sound') || key === 'impactSound' || /^manual[A-Z]/.test(key) === manual;
        return Object.entries(animation.config).filter(([key]) => shown(key)).map(([key, desc]) => {
            const normalized = {key, type: desc.type, label: desc.label, hint: desc.hint, default: desc.default, fileType: desc.fileType, sequencer: desc.sequencer};
            if (desc.type === 'select') {
                normalized.options = Object.entries(desc.options ?? {})
                    .filter(([, opt]) => !opt?.requirements?.length || opt.requirements.every(r => animationUtils.meetsRequirement(r)))
                    .map(([value, opt]) => ({value, label: opt?.label ? _loc(opt.label) : value}));
            }
            const value = stored[key] ?? desc.default;
            return this.#buildOption(normalized, {name: `flags.cat.${prefix}.${key}`, value});
        });
    }

    _animationFlagOption({key, label, hint, path, macroKey}) {
        const stored = foundry.utils.getProperty(this.#flags, path);
        const selection = stored && typeof stored === 'object' ? stored : undefined;
        const animations = Array.from(constants.animations.animations.values()).filter(a => a.macros?.[macroKey]);
        return {
            key,
            name: `flags.cat.${path}`,
            label,
            hint,
            isAnimationSelect: true,
            choices: this.#groupAnimationChoices(animations),
            value: selection?.source ? `${selection.source}|${selection.identifier}` : '',
            animationOptions: this.#animationConfigOptions(selection, selection?.config ?? {}, `${path}.config`),
            animationCredits: this.#animationCredits(selection),
            animationLabel: this.#animationLabel(selection)
        };
    }

    #partitionMacroEntries(macrosMap) {
        const generics = this._getGenericMacros();
        const isGeneric = e => generics.some(g => g.source === e.source && g.identifier === e.identifier);
        const generic = {}, other = {};
        for (const [event, entries] of Object.entries(macrosMap ?? {})) {
            for (const entry of entries ?? []) {
                const bucket = isGeneric(entry) ? generic : other;
                (bucket[event] ??= []).push(entry);
            }
        }
        return {generic, other};
    }

    #mergeMacroEntries(target, additions) {
        for (const [event, entries] of Object.entries(additions ?? {})) {
            const list = (target[event] ??= []);
            for (const entry of entries) {
                if (!list.some(e => e.source === entry.source && e.identifier === entry.identifier && e.rules === entry.rules)) list.push(entry);
            }
        }
    }

    _writeGenericSelection(compositeKeys) {
        const macros = this._getGenericMacros();
        const existing = this.#flags.genericConfig ?? {};
        const next = {};
        const bindings = {};
        for (const composite of compositeKeys) {
            const [source, identifier] = composite.split('|');
            const macro = macros.find(m => m.source === source && m.identifier === identifier);
            const prior = existing[source]?.[identifier];
            if (prior) {
                (next[source] ??= {})[identifier] = prior;
            } else {
                const defaults = {};
                for (const c of this.#genericDescriptors(macro, source, identifier)) if (c.default !== undefined) defaults[c.key] = c.default;
                (next[source] ??= {})[identifier] = defaults;
            }
            if (macro?.flagData) this.#mergeMacroEntries(bindings, macro.flagData);
        }
        this.#flags.genericConfig = next;
        const {other} = this.#partitionMacroEntries(this.#flags.macros);
        this.#mergeMacroEntries(other, bindings);
        if (Object.keys(other).length) this.#flags.macros = other;
        else delete this.#flags.macros;
    }

    _prepareRegisteredMacros(flagPath = 'macros') {
        if (!constants.macros) return {choices: []};
        const all = constants.macros.getAllMacros({genericOnly: false});
        const sourceLabel = src => {
            const name = constants.automations?.getSourceName?.(src) ?? src;
            const words = String(name).split(/\s+/).filter(word => !['of', 'the', 'and', 'for', 'a', '&'].includes(word.toLowerCase()));
            return words.length > 1 ? words.map(word => word[0]).join('').toUpperCase() : name;
        };
        const choicesData = all.map(m => {
            const key = m.source + '|' + m.identifier + '|' + m.rules;
            const events = Object.entries(m.macros ?? {}).filter(([, arr]) => arr?.length).map(([event]) => event);
            return {
                value: key,
                source: m.source,
                identifier: m.identifier,
                rules: m.rules,
                label: m.identifier + '  [' + sourceLabel(m.source) + ' - ' + m.rules + ']',
                events
            };
        });
        const flagsMacros = foundry.utils.getProperty(this.#flags, flagPath) ?? {};
        const pickedKeys = new Set();
        for (const arr of Object.values(flagsMacros)) {
            if (!Array.isArray(arr)) continue;
            for (const entry of arr) {
                pickedKeys.add(entry.source + '|' + entry.identifier + '|' + (entry.rules ?? 'all'));
            }
        }
        const choiceKeys = new Set(choicesData.map(c => c.value));
        for (const key of [...pickedKeys]) {
            if (choiceKeys.has(key)) continue;
            const allKey = key.replace(/\|[^|]+$/, '|all');
            if (choiceKeys.has(allKey)) pickedKeys.add(allKey);
        }
        const choices = choicesData.map(c => ({...c, selected: pickedKeys.has(c.value)})).sort((a, b) => a.label.localeCompare(b.label, 'en', {sensitivity: 'base'}));
        return {choices};
    }

    // TODO: replace with Chris's forthcoming automationUtils.setItemMacros (or similar) when it lands.
    _writeMacroSelection(compositeKeys, flagPath = 'macros') {
        const lookup = new Map();
        for (const c of this._prepareRegisteredMacros(flagPath).choices) lookup.set(c.value, c);
        const next = {};
        for (const key of compositeKeys) {
            const choice = lookup.get(key);
            if (!choice) continue;
            const entry = {source: choice.source, rules: choice.rules, identifier: choice.identifier};
            for (const event of choice.events) {
                if (event === 'remote') continue;
                (next[event] ??= []).push(entry);
            }
        }
        if (flagPath === 'macros') this.#mergeMacroEntries(next, this.#partitionMacroEntries(this.#flags.macros).generic);
        foundry.utils.setProperty(this.#flags, flagPath, next);
    }

    _prepareHero({availableAutomations, sourceLabel, currentVersion, configCount, genericCount, statusLabel, medkitStatus}) {
        const isOutdated = medkitStatus === constants.MEDKIT_STATUSES.OUTDATED;
        const isUpToDate = medkitStatus === constants.MEDKIT_STATUSES.UP_TO_DATE
            || statusLabel === 'CAT.MEDKIT.STATUSES.Configurable'
            || statusLabel === 'CAT.MEDKIT.STATUSES.Generic';
        if (isOutdated) {
            const newest = availableAutomations.find(a => a.source === this.#selectedSource);
            return {
                variant: 'outdated',
                medkitStatus,
                icon: 'fa-solid fa-circle-exclamation',
                heading: _loc('CAT.MEDKIT.Hero.Outdated.Heading', {current: currentVersion ?? '?', next: newest?.version ?? '?'}),
                copy: _loc('CAT.MEDKIT.Hero.Outdated.Copy', {source: sourceLabel}),
                cta: {action: 'update', label: _loc('CAT.MEDKIT.Hero.Outdated.CTA')}
            };
        }
        if (isUpToDate) {
            let cta;
            if (configCount > 0) cta = {action: 'gotoTab', tab: 'configuration', label: _loc('CAT.MEDKIT.Hero.Configurable.CTA')};
            else if (genericCount > 0) cta = {action: 'gotoTab', tab: 'generic', label: _loc('CAT.MEDKIT.Hero.Generic.CTA')};
            return {
                variant: 'uptodate',
                medkitStatus,
                icon: 'fa-solid fa-circle-check',
                heading: _loc('CAT.MEDKIT.Hero.UpToDate.Heading'),
                copy: _loc('CAT.MEDKIT.Hero.UpToDate.Copy', {source: sourceLabel}),
                cta
            };
        }
        if (medkitStatus === 'available') {
            const labelFor = src => constants.automations.getSourceName?.(src) ?? src;
            const seen = new Set();
            const sources = automationUtils.sortByPriority(availableAutomations)
                .filter(a => !seen.has(a.source) && seen.add(a.source))
                .map(a => ({value: a.source, label: labelFor(a.source), selected: a.source === this.#selectedSource}));
            return {
                variant: 'available',
                isAvailable: true,
                medkitStatus,
                icon: 'fa-solid fa-circle-plus',
                heading: _loc('CAT.MEDKIT.Hero.Available.Heading'),
                copy: sources.map(s => s.label).join('\n'),
                sources
            };
        }
        return {
            variant: 'unavailable',
            medkitStatus,
            icon: 'fa-solid fa-circle-question',
            heading: _loc('CAT.MEDKIT.Hero.Unavailable.Heading'),
            copy: _loc('CAT.MEDKIT.Hero.Unavailable.Copy')
        };
    }

    #needsReload() {
        if (!this.#document.inCompendium) return false;
        if (documentUtils.getVersion(this.#document) !== genericUtils.getProperty(this.#flags, 'automation.version')) return true;
        if (this.#rulesValue !== (this.#document.system?.source?.rules ?? null)) return true;
        if (this.#document.documentName !== 'Item') return false;
        const committed = this.#storedFlags.automation;
        if (!foundry.utils.equals(itemUtils.normalizeSourceTypes(committed), itemUtils.normalizeSourceTypes(this.#flags.automation))) return true;
        return !foundry.utils.equals(committed?.aliases ?? [], this.#flags.automation?.aliases ?? []);
    }

    async _commit() {
        const committedSource = documentUtils.getSource(this.#document) ?? 'none';
        if (this.#selectedSource !== committedSource) {
            if (this.#selectedSource === 'none') {
                const sourceData = this.#document._stats?.compendiumSource ? (await fromUuid(this.#document._stats.compendiumSource)) : null;
                const updateData = sourceData?.toObject?.() ?? {};
                genericUtils.setProperty(updateData, 'flags.cat', _del);
                const currentDescription = genericUtils.getProperty(updateData, 'system.description.value') ?? this.#document.system?.description?.value;
                if (currentDescription) genericUtils.setProperty(updateData, 'system.description.value', itemUtils.stripDescriptionBlock(currentDescription));
                await documentUtils.update(this.#document, updateData, {diff: false});
            } else {
                await automationUtils.updateItem(this.#document, {source: this.#selectedSource});
                this.#reacquireDocument();
            }
            this.#hydrateState();
        }
        if (this.#needsReload()) genericUtils.notify('CAT.MEDKIT.ReloadWarning', {type: 'warn'});
        const updates = {flags: {cat: _replace(this.#flags)}};
        if (this.#rulesValue !== (this.#document.system?.source?.rules ?? null)) {
            updates['system.source.rules'] = this.#rulesValue;
        }
        if (!foundry.utils.equals(this.#statusesValue, this.#committedStatuses())) updates.statuses = this.#statusesValue;
        await documentUtils.update(this.#document, updates);
        this.#reacquireDocument();
        this.#hydrateState();
    }

    /** @this {MedkitApp} */
    static async #save() {
        await this._commit();
        this.render();
    }

    /** @this {MedkitApp} */
    static async #saveClose() {
        await this._commit();
        this.close();
    }

    /** @this {MedkitApp} */
    static async #cancel() {
        if (this.isDirty) {
            const confirmed = await dialogUtils.confirm('CAT.MEDKIT.Footer.DiscardTitle', _loc('CAT.MEDKIT.Footer.DiscardPrompt'), {timer: false});
            if (!confirmed) return;
        }
        this.#hydrateState();
        this.close();
    }

    /** @this {MedkitApp} */
    static async #update() {
        const source = documentUtils.getSource(this.#document);
        if (!source) return;
        const before = documentUtils.getVersion(this.#document);
        await automationUtils.updateItem(this.#document, {source});
        this.#reacquireDocument();
        const after = documentUtils.getVersion(this.#document);
        const identifier = documentUtils.getIdentifier(this.#document) ?? this.#document.name;
        genericUtils.notify('CAT.MEDKIT.Notif.Updated', {format: {identifier, before: before ?? '?', after: after ?? '?'}});
        this.#hydrateState();
        this.render();
    }

    /** @this {MedkitApp} */
    static async #applyAvailable() {
        const select = this.element.querySelector('select[name="heroSourcePick"]');
        const pickedSource = select?.value;
        if (!pickedSource) return;
        const available = automationUtils.getAvailableAutomations(this.#document);
        const pick = available.find(a => a.source === pickedSource);
        if (!pick) return;
        this.#selectedSource = pick.source;
        await this._commit();
        genericUtils.notify('CAT.MEDKIT.Notif.Applied', {format: {source: constants.automations.getSourceName?.(pick.source) ?? pick.source, version: pick.version ?? '?'}});
        this.render();
    }

    /** @this {MedkitApp} */
    static #gotoTab(_event, target) {
        const tab = target.dataset.tab;
        if (tab) this.changeTab(tab, 'sheet');
    }

    /** @this {MedkitApp} */
    static async #openCompendiumActor(_event, target) {
        const CompendiumBrowser = dnd5e?.applications?.CompendiumBrowser;
        const name = target.dataset.flagName;
        const match = name?.match(/^flags\.cat\.(.+)\.(\d+)\.sourceActorUuid$/);
        if (!CompendiumBrowser || !match) return;
        const [, listPath, indexStr] = match;
        const startIndex = Number(indexStr);
        const max = Number(target.dataset.summonMax) || Infinity;
        const remaining = Number.isFinite(max) ? Math.max(1, max - startIndex) : null;
        const types = new Set(game.documentTypes.Actor);
        const result = await CompendiumBrowser.select({tab: 'actors', mode: CompendiumBrowser.MODES.ADVANCED, filters: {locked: {documentClass: 'Actor', types}}, selection: {min: 1, max: remaining}});
        if (!result?.size) return;
        const flags = this._getFlags();
        const list = foundry.utils.getProperty(flags, listPath) ?? [];
        const uuids = [...result];
        for (let j = 0; j < uuids.length && startIndex + j < max; j++) {
            const doc = await fromUuid(uuids[j]);
            list[startIndex + j] = {...(list[startIndex + j] ?? {}), sourceActorUuid: uuids[j], sourceActorName: doc?.name ?? uuids[j], sourceActorImg: doc?.img};
        }
        foundry.utils.setProperty(flags, listPath, list);
        this.render();
    }

    /** @this {MedkitApp} */
    static #addSummonEntry(_event, target) {
        const wrap = target.closest('.summons');
        const path = wrap?.dataset.flagPath;
        if (!path) return;
        const max = Number(wrap.dataset.max) || Infinity;
        const flags = this._getFlags();
        const list = foundry.utils.getProperty(flags, path) ?? [];
        if (list.length >= max) return;
        foundry.utils.setProperty(flags, path, [...list, {}]);
        this.render();
    }

    /** @this {MedkitApp} */
    static #removeSummonEntry(_event, target) {
        const wrap = target.closest('.summons');
        const path = wrap?.dataset.flagPath;
        if (!path) return;
        const flags = this._getFlags();
        const list = foundry.utils.getProperty(flags, path) ?? [];
        foundry.utils.setProperty(flags, path, list.filter((_, i) => i !== Number(target.dataset.index)));
        this.render();
    }

    /** @this {MedkitApp} */
    static async #openCompendiumItem(_event, target) {
        const CompendiumBrowser = dnd5e?.applications?.CompendiumBrowser;
        const name = target.dataset.flagName;
        const match = name?.match(/^flags\.cat\.(.+)\.(\d+)\.uuid$/);
        if (!CompendiumBrowser || !match) return;
        const [, listPath, indexStr] = match;
        const startIndex = Number(indexStr);
        const types = new Set(game.documentTypes.Item);
        const result = await CompendiumBrowser.select({tab: 'items', mode: CompendiumBrowser.MODES.ADVANCED, filters: {locked: {documentClass: 'Item', types}}, selection: {min: 1, max: null}});
        if (!result?.size) return;
        const flags = this._getFlags();
        const list = foundry.utils.getProperty(flags, listPath) ?? [];
        const uuids = [...result];
        for (let j = 0; j < uuids.length; j++) {
            const doc = await fromUuid(uuids[j]);
            list[startIndex + j] = {...(list[startIndex + j] ?? {}), uuid: uuids[j], itemName: doc?.name ?? uuids[j], itemImg: doc?.img, itemType: doc?.type, canAttune: !!doc?.system?.attunement};
        }
        foundry.utils.setProperty(flags, listPath, list);
        this.render();
    }

    /** @this {MedkitApp} */
    static #addSummonItem(_event, target) {
        const wrap = target.closest('.summon-items');
        const path = wrap?.dataset.flagPath;
        if (!path) return;
        const flags = this._getFlags();
        const list = foundry.utils.getProperty(flags, path) ?? [];
        foundry.utils.setProperty(flags, path, [...list, {}]);
        this.render();
    }

    /** @this {MedkitApp} */
    static #removeSummonItem(_event, target) {
        const wrap = target.closest('.summon-items');
        const path = wrap?.dataset.flagPath;
        if (!path) return;
        const flags = this._getFlags();
        const list = foundry.utils.getProperty(flags, path) ?? [];
        foundry.utils.setProperty(flags, path, list.filter((_, i) => i !== Number(target.dataset.index)));
        this.render();
    }

    static #openSequencerDb(_event, target) {
        const viewer = globalThis.Sequencer?.DatabaseViewer;
        if (!viewer?.show) return;
        const picker = target.closest('.form-fields')?.querySelector('file-picker');
        viewer.show();
        if (!picker) return;
        let timer;
        const onCopy = () => {
            clearTimeout(timer);
            document.removeEventListener('copy', onCopy, true);
            const el = document.activeElement;
            const text = (el && 'value' in el ? el.value : '').replace(/^"|"$/g, '').trim();
            if (!text) return;
            picker.value = text;
            picker.dispatchEvent(new Event('change', {bubbles: true}));
        };
        document.addEventListener('copy', onCopy, true);
        timer = setTimeout(() => document.removeEventListener('copy', onCopy, true), 120000);
    }

    /** @this {MedkitApp} */
    static async #massApply() {
        return await this.#runMassApply();
    }

    async #runMassApply({prompt = true, items} = {}) {
        if (!await this._canMassApply()) return;
        const rawItems = Array.from(items ?? await this._getMassApplyItems() ?? []);
        if (!rawItems.length) return;
        const dependencyMap = new Map();
        rawItems.forEach(item => dependencyMap.set(item.uuid, itemUtils.getDependencies(item)));
        const sortedItems = [];
        const visited = new Set();
        const visiting = new Set();
        let cycleDetected = false;
        const visit = (item) => {
            const id = item.uuid;
            if (visited.has(id)) return;
            if (item.flags.cat?.ignoreItem) {
                Logging.addEntry(Logging.WARNING, `Ignored in mass apply: ${item.name} (ID: ${item.id})`);
                visited.add(id);
                return;
            }
            if (visiting.has(id)) {
                Logging.addEntry(Logging.WARNING, 'Circular dependency detected involving item:' + item.name + '(ID: ' + item.id + ')');
                cycleDetected = true;
                return;
            }
            visiting.add(id);
            const deps = dependencyMap.get(id) || new Set();
            deps.forEach(depId => {
                const depItem = rawItems.find(i => i.id === depId && i.parent === item.parent);
                if (depItem) visit(depItem);
            });
            visiting.delete(id);
            visited.add(id);
            const bucket = this._massApplyBucket(item);
            const switchable = massApplyRules.filter(rules => rules !== documentUtils.getRules(item) && MedkitApp.#rulesAutomations(item, rules).length);
            if (switchable.length || (bucket && (bucket.reason !== 'current' || bucket.available?.length > 1))) sortedItems.push({item, ...bucket, switchable});
        };
        rawItems.forEach(visit);
        if (!sortedItems.length) {
            if (prompt) genericUtils.notify('CAT.MEDKIT.MassApply.NoUpdates', {type: 'warn'});
            return;
        }
        if (cycleDetected) genericUtils.notify('CAT.MEDKIT.MassApply.CycleWarning', {type: 'warn'});
        const choices = prompt ? await this.#massApplyPrompt(sortedItems) : Object.fromEntries(sortedItems.map(entry => [this.#massApplyID(entry.item), {included: !!entry.reason && entry.reason !== 'current'}]));
        if (!choices) return;
        const applying = sortedItems.filter(entry => choices[this.#massApplyID(entry.item)].included);
        const rules = massApplyRules.includes(choices.switchRules) ? choices.switchRules : undefined;
        const progress = genericUtils.notify('CAT.MEDKIT.MassApply.Started', {progress: true});
        const updates = applying.map(entry => {
            const options = choices[this.#massApplyID(entry.item)];
            const targets = entry.switchable.includes(rules) ? MedkitApp.#rulesAutomations(entry.item, rules) : [];
            if (!targets.length) return {item: entry.item, source: options.source ?? entry.preferred?.source};
            let source = options.source ?? entry.preferred?.source ?? entry.applied?.source;
            if (!targets.some(automation => automation.source === source)) source = automationUtils.sortByPriority(targets)[0].source;
            return {item: entry.item, source, rules};
        });
        await automationUtils.updateItems(updates, {massApply: true, onProgress: MedkitApp.#progressCallback(progress, updates.length)});
        progress.update({pct: 1, message: _loc('CAT.MEDKIT.MassApply.Done')});
        this.render();
        await this._afterMassApply();
    }

    /** @this {MedkitApp} */
    static async #checkDataIssues() {
        const entries = await this._findDataIssues();
        if (!entries.length) return;
        const data = {};
        for (const {item, issues} of entries) {
            const group = item.actor?.uuid ?? 'items';
            data[group] ??= {name: item.actor?.name, tab: massApplyTabs[item.actor?.type] ?? massApplyTabs.other, inputs: []};
            data[group].inputs.push({
                label: item.name,
                name: this.#massApplyID(item),
                options: {
                    isChecked: true,
                    image: item.img,
                    tags: [
                        {label: automationUtils.getSourceName(documentUtils.getSource(item)), id: 'source'},
                        ...issues.map(issue => ({label: 'CAT.MEDKIT.DataIssues.Areas.' + issue, id: issue, status: 'outdated'}))
                    ]
                }
            });
        }
        const inputs = Object.values(data)
            .map(group => ['checkbox', group.inputs, {displayAsRows: true, legend: group.name, requireSelection: true, tab: group.tab}])
            .sort((a, b) => massApplyTabOrder.indexOf(a[2].tab) - massApplyTabOrder.indexOf(b[2].tab) || (a[2].legend ?? '').localeCompare(b[2].legend ?? '', game.i18n.lang));
        const choices = await DialogApp.dialog('CAT.MEDKIT.DataIssues.ConfirmTitle', 'CAT.MEDKIT.DataIssues.ConfirmPrompt', inputs, 'okCancel', {timer: false});
        if (!choices?.buttons) return;
        const repairing = entries.filter(({item}) => choices[this.#massApplyID(item)]);
        if (!repairing.length) return;
        const progress = genericUtils.notify('CAT.MEDKIT.DataIssues.Started', {progress: true});
        const updates = repairing.map(({item}) => ({item, source: documentUtils.getSource(item)}));
        await automationUtils.updateItems(updates, {massApply: true, onProgress: MedkitApp.#progressCallback(progress, updates.length)});
        progress.update({pct: 1, message: _loc('CAT.MEDKIT.DataIssues.Done')});
        this.render();
    }

    async _findDataIssues() {
        const entries = [];
        for (const item of await this._getMassApplyItems() ?? []) {
            if (item.flags.cat?.ignoreItem) continue;
            const issues = await automationUtils.getDataIssues(item);
            if (issues.length) entries.push({item, issues});
        }
        return entries;
    }

    static #progressCallback(progress, total) {
        return (done, item) => progress.update({pct: done / total, message: _loc('CAT.MEDKIT.MassApply.Progress', {done, total, name: item.name})});
    }

    #massApplyID(item) { return item.uuid.replaceAll('.', '|'); }

    static #rulesAutomations(item, rules) {
        return automationUtils.getMassApplyAutomations(item, {rules}).filter(automation => automation.rules === rules);
    }

    #massApplySwitchInputs(items) {
        const rowEntries = new Map(items.map(entry => [this.#massApplyID(entry.item) + '.included', entry]));
        const rowsOf = fullContext => fullContext.inputs.flatMap(group => group.options ?? []).filter(row => rowEntries.has(row.name));
        const recount = fullContext => {
            for (const group of fullContext.inputs.filter(group => group.requireSelection)) group.currentNum = group.options.filter(row => row.isChecked).length;
            return true;
        };
        const sources = [...new Set(items.flatMap(entry => (entry.available ?? []).map(automation => automation.source)))];
        const fields = [];
        if (sources.length > 1) fields.push({
            label: _loc('CAT.MEDKIT.MassApply.SwitchSource'),
            name: 'switchSource',
            options: {
                currentValue: 'item',
                options: [{label: _loc('CAT.MEDKIT.MassApply.PerItem'), value: 'item'}, ...sources.map(source => ({label: automationUtils.getSourceName(source), value: source}))],
                onchange: ({input, fullContext}) => {
                    if (input.value === 'item') return false;
                    for (const row of rowsOf(fullContext)) {
                        const select = row.subinputs?.[0]?.options?.[0];
                        const entry = rowEntries.get(row.name);
                        if (!select || !entry.available.some(automation => automation.source === input.value)) continue;
                        select.value = input.value;
                        if (entry.applied?.source !== input.value) row.isChecked = true;
                        const tag = row.tags?.find(t => t.id === 'source');
                        if (tag) tag.label = automationUtils.getSourceName(input.value);
                    }
                    return recount(fullContext);
                }
            }
        });
        if (items.some(entry => entry.switchable.length)) fields.push({
            label: _loc('CAT.MEDKIT.MassApply.SwitchRules'),
            name: 'switchRules',
            options: {
                currentValue: 'item',
                options: [{label: _loc('CAT.MEDKIT.MassApply.PerItem'), value: 'item'}, ...massApplyRules.map(rules => ({label: rules, value: rules}))],
                onchange: ({input, fullContext}) => {
                    for (const row of rowsOf(fullContext)) {
                        row.tags = row.tags?.filter(t => t.id !== 'rules') ?? [];
                        if (!rowEntries.get(row.name).switchable.includes(input.value)) continue;
                        row.isChecked = true;
                        row.tags.push({label: input.value, id: 'rules', status: 'available'});
                    }
                    return recount(fullContext);
                }
            }
        });
        return fields.length ? [['selectOption', fields]] : [];
    }

    async #massApplyPrompt(items) {
        const data = {};
        for (const entry of items) {
            const preferred = (entry.preferred ?? automationUtils.sortByPriority(entry.available ?? [])[0])?.source;
            const i = entry.item;
            const subinputs = [];
            const reasonTags = {available: {label: 'CAT.MEDKIT.MassApply.Counts.Available', status: 'available'}, outdated: {label: 'CAT.MEDKIT.MassApply.Counts.Outdated', status: 'outdated'}, current: {label: 'CAT.MEDKIT.MassApply.Counts.UpToDate', status: 'up-to-date'}};
            const reason = entry.reason && {...reasonTags[entry.reason], id: 'reason'};
            const tags = [];
            if (entry.available?.length > 1) {
                tags.push({label: 'CAT.MEDKIT.MassApply.ChooseSource', id: 'choose'});
                subinputs.push(['selectOption', [{
                    label: _loc('CAT.MEDKIT.MassApply.ChooseSource'),
                    name: this.#massApplyID(i) + '.source',
                    options: {
                        currentValue: preferred,
                        options: entry.available.map(a => ({
                            label: automationUtils.getSourceName(a.source),
                            value: a.source
                        })),
                        onchange: ({input, getInputById}) => {
                            const tag = getInputById(input.id.split(DialogApp.SUBINPUT_SEPARATOR)[0])?.tags.find(t => t.id === 'source');
                            if (!tag) return;
                            tag.label = automationUtils.getSourceName(input.value);
                            return true;
                        }
                    }
                }]]);
            }
            if (preferred) tags.unshift({label: automationUtils.getSourceName(preferred), id: 'source'});
            if (entry.applied) {
                const version = documentUtils.getVersion(i) ?? '0';
                const label = entry.reason === 'current' ? version : `${version} ⟶ ${entry.applied.version}`;
                tags.push({label, id: 'update', status: reason.status});
            }
            if (reason) tags.push(reason);
            let collection;
            if (i.actor) {
                data[i.actor.uuid] ??= {name: i.actor.name, tab: massApplyTabs[i.actor.type] ?? massApplyTabs.other, inputs: []};
                collection = data[i.actor.uuid].inputs;
            } else {
                data.items ??= {tab: massApplyTabs.other, inputs: []};
                collection = data.items.inputs;
            }
            collection.push({
                label: i.name,
                name: this.#massApplyID(i) + '.included',
                options: {
                    tooltip: await uiUtils.enrichHTML(i.system?.description?.value, i.getRollData()),
                    isChecked: !!entry.reason && entry.reason !== 'current',
                    image: i.img,
                    subinputs,
                    tags
                }
            });
        }
        const inputs = Object.values(data)
            .map(d => (['checkbox', d.inputs, {displayAsRows: true, legend: d.name, requireSelection: true, tab: d.tab}]))
            .sort((a, b) => {
                const tabDifference = massApplyTabOrder.indexOf(a[2].tab) - massApplyTabOrder.indexOf(b[2].tab);
                if (tabDifference) return tabDifference;
                if (!a[2].legend) return 1;
                if (!b[2].legend) return -1;
                return a[2].legend.localeCompare(b[2].legend, game.i18n.lang);
            });
        inputs.unshift(...this.#massApplySwitchInputs(items));
        const choices = await DialogApp.dialog('CAT.MEDKIT.MassApply.ConfirmTitle', 'CAT.MEDKIT.MassApply.ConfirmPrompt', inputs, 'okCancel', {timer: false});
        if (!choices || !choices.buttons) return false;
        return choices;
    }

    #openEmbeddedEditor(macro, onSubmit) {
        new EmbeddedMacroEditorApp({macro, onSubmit, titleName: this.#document.name, documentType: this.constructor.DOCUMENT_TYPE}).render(true);
    }

    /** @this {MedkitApp} */
    static #addEmbeddedMacro() {
        this.#openEmbeddedEditor(undefined, flat => {
            const list = (this.#flags.embeddedMacros ??= []);
            if (list.some(entry => entry.name === flat.name)) {
                genericUtils.notify('CAT.MEDKIT.EmbeddedMacros.Duplicate', {type: 'error', format: {name: flat.name}});
                return false;
            }
            list.push(flatToEmbedded(flat));
            this.render();
        });
    }

    /** @this {MedkitApp} */
    static #editEmbeddedMacro(_event, target) {
        const index = Number(target.dataset.index);
        const list = this.#flags.embeddedMacros ?? [];
        if (!list[index]) return;
        this.#openEmbeddedEditor(embeddedToFlat(list[index]), flat => {
            if (list.some((entry, i) => i !== index && entry.name === flat.name)) {
                genericUtils.notify('CAT.MEDKIT.EmbeddedMacros.Duplicate', {type: 'error', format: {name: flat.name}});
                return false;
            }
            list[index] = flatToEmbedded(flat);
            this.render();
        });
    }

    /** @this {MedkitApp} */
    static #removeEmbeddedMacro(_event, target) {
        (this.#flags.embeddedMacros ?? []).splice(Number(target.dataset.index), 1);
        this.render();
    }

    /** @this {MedkitApp} */
    static async #addListEntry(_event, target) {
        const group = target.closest('[data-flag-path]');
        const path = group?.dataset.flagPath;
        const input = group?.querySelector('input[type="text"]');
        const entry = input?.value?.trim();
        if (!path || !entry) return;
        if (group.dataset.validate === 'uuid' && !fromUuidSync(entry)) {
            genericUtils.notify('CAT.MEDKIT.Documents.InvalidUuid', {type: 'error'});
            return;
        }
        if (group.dataset.single) return this.#setSingleDocument(group, entry);
        const current = foundry.utils.getProperty(this.#flags, path) ?? this.#listValues[path] ?? [];
        if (current.includes(entry)) return;
        foundry.utils.setProperty(this.#flags, path, [...current, entry]);
        this.render();
    }

    #setSingleDocument(group, uuid) {
        const type = group.dataset.documentType;
        if (type && foundry.utils.parseUuid(uuid)?.type !== type) return genericUtils.notify('CAT.MEDKIT.Documents.WrongType', {type: 'warn', format: {type}});
        foundry.utils.setProperty(this.#flags, group.dataset.flagPath, uuid);
        this.render();
    }

    #mapRows(path) {
        const current = foundry.utils.getProperty(this.#flags, path);
        if (Array.isArray(current)) return current;
        const rows = foundry.utils.deepClone(this.#listValues[path] ?? []);
        foundry.utils.setProperty(this.#flags, path, rows);
        return rows;
    }

    /** @this {MedkitApp} */
    static #addMapRow(_event, target) {
        const path = target.closest('.document-map')?.dataset.flagPath;
        if (!path) return;
        this.#mapRows(path).push({label: '', uuid: '', count: 1});
        this.render();
    }

    /** @this {MedkitApp} */
    static #removeMapRow(_event, target) {
        const path = target.closest('.document-map')?.dataset.flagPath;
        if (!path) return;
        this.#mapRows(path).splice(Number(target.dataset.index), 1);
        this.render();
    }

    /** @this {MedkitApp} */
    static #unlinkMapRow(_event, target) {
        const path = target.closest('.document-map')?.dataset.flagPath;
        if (!path) return;
        const row = this.#mapRows(path)[Number(target.dataset.index)];
        if (row) row.uuid = '';
        this.render();
    }

    /** @this {MedkitApp} */
    static #removeListEntry(_event, target) {
        const group = target.closest('[data-flag-path]');
        const path = group?.dataset.flagPath;
        if (!path) return;
        if (group.dataset.single) {
            foundry.utils.setProperty(this.#flags, path, '');
            return this.render();
        }
        const current = foundry.utils.getProperty(this.#flags, path) ?? this.#listValues[path] ?? [];
        foundry.utils.setProperty(this.#flags, path, current.filter(v => v !== target.dataset.value));
        this.render();
    }

    async _onChangeForm(formConfig, event) {
        await super._onChangeForm(formConfig, event);
        const target = event.target;
        const filePicker = target?.closest?.('file-picker');
        const named = filePicker ?? target;
        const name = named?.name ?? named?.getAttribute?.('name');
        if (!name) return;
        const multi = target.closest?.('cat-multi-combobox');
        const inMultiCombobox = !!multi;
        const singleCombobox = !inMultiCombobox && target.matches?.('cat-combobox') ? target : null;
        const isAnimationSelect = !!singleCombobox?.hasAttribute('data-animation-select');
        let value;
        if (filePicker) {
            value = filePicker.value ?? '';
        } else if (inMultiCombobox) {
            const raw = multi.querySelector('input[type="hidden"]')?.value ?? target.value;
            try { value = raw ? JSON.parse(raw) : []; }
            catch { value = []; }
        } else if (singleCombobox) {
            value = singleCombobox.querySelector('input[type="hidden"]')?.value ?? '';
        } else if (target.type === 'checkbox') value = target.checked;
        else if (target.type === 'number') value = Number(target.value);
        else value = target.value;
        if (!dataUtils.validateFormula(this.#formulaFields.get(name), value)) {
            this.render();
            return;
        }
        if (name === 'system.source.rules') {
            this.#rulesValue = value;
        } else if (name === 'statuses') {
            this.#statusesValue = Array.isArray(value) ? value : [];
        } else if (name === 'selectedSource' || name === 'heroSourcePick') {
            this.#selectedSource = value;
        } else if (inMultiCombobox && name === 'flags.cat.macros') {
            this._writeMacroSelection(Array.isArray(value) ? value : []);
        } else if (inMultiCombobox && name === 'flags.cat.genericConfig') {
            this._writeGenericSelection(Array.isArray(value) ? value : []);
        } else if (isAnimationSelect) {
            const path = name.slice('flags.cat.'.length);
            const [animSource, animIdentifier] = value ? value.split('|') : [];
            foundry.utils.setProperty(this.#flags, path, animSource ? {source: animSource, identifier: animIdentifier} : '');
        } else if (target.closest?.('.document-map')) {
            const mapPath = target.closest('.document-map').dataset.flagPath;
            this.#mapRows(mapPath);
            foundry.utils.setProperty(this.#flags, name.slice('flags.cat.'.length), value);
            if (!name.endsWith('.uuid')) return;
        } else if (name.startsWith('flags.cat.')) {
            if (['flags.cat.automation.aliases', 'flags.cat.automation.sourceType'].includes(name)) value = value.split(',').map(v => v.trim()).filter(Boolean);
            if (name === 'flags.cat.automation.sourceType') delete this.#flags.automation?.monsterIdentifier;
            foundry.utils.setProperty(this.#flags, name.slice('flags.cat.'.length), value);
            if (singleCombobox || inMultiCombobox || this.#hasDependentOptions(name) || name.endsWith('.manual')) { this.render(); return; }
            return;
        } else {
            return;
        }
        this.render();
    }

    #bindDrop(el, handler) {
        if (el.dataset.dropWired === '1') return;
        el.dataset.dropWired = '1';
        el.addEventListener('dragover', e => e.preventDefault());
        el.addEventListener('drop', async event => {
            event.preventDefault();
            const uuid = foundry.applications.ux.TextEditor.implementation.getDragEventData(event)?.uuid;
            if (uuid) await handler(uuid);
        });
    }

    #wireDocumentDrop() {
        for (const el of this.element.querySelectorAll('.documents[data-validate="uuid"]')) {
            this.#bindDrop(el, async uuid => {
                const path = el.dataset.flagPath;
                if (!path) return;
                if (!fromUuidSync(uuid)) return genericUtils.notify('CAT.MEDKIT.Documents.InvalidUuid', {type: 'error'});
                if (el.dataset.single) return this.#setSingleDocument(el, uuid);
                const current = foundry.utils.getProperty(this.#flags, path) ?? [];
                if (current.includes(uuid)) return;
                foundry.utils.setProperty(this.#flags, path, [...current, uuid]);
                this.render();
            });
        }
    }

    #wireMapDrop() {
        for (const row of this.element.querySelectorAll('.document-map-row')) {
            const map = row.closest('.document-map');
            this.#bindDrop(row, async uuid => {
                const doc = await fromUuid(uuid);
                if (!doc) return genericUtils.notify('CAT.MEDKIT.Documents.InvalidUuid', {type: 'error'});
                const type = map.dataset.documentType;
                if (type && doc.documentName !== type) return genericUtils.notify('CAT.MEDKIT.Documents.WrongType', {type: 'warn', format: {type}});
                const rows = this.#mapRows(map.dataset.flagPath);
                const index = Number(row.dataset.index);
                rows[index] = {...rows[index], uuid, label: rows[index]?.label || doc.name};
                this.render();
            });
        }
    }

    #wireFieldDrop() {
        for (const el of this.element.querySelectorAll('cat-combobox[name]')) {
            const match = el.getAttribute('name').match(/^flags\.cat\.(.+)\.(\d+)\.(sourceActorUuid|uuid)$/);
            if (!match) continue;
            const [, listPath, indexStr, field] = match;
            const kind = field === 'sourceActorUuid' ? 'Actor' : 'Item';
            this.#bindDrop(el, async uuid => {
                const doc = await fromUuid(uuid);
                if (!doc) return genericUtils.notify('CAT.MEDKIT.Documents.InvalidUuid', {type: 'error'});
                if (doc.documentName !== kind) return genericUtils.notify('CAT.MEDKIT.Documents.WrongType', {type: 'warn', format: {type: kind}});
                const index = Number(indexStr);
                const list = foundry.utils.getProperty(this.#flags, listPath) ?? [];
                list[index] = kind === 'Actor'
                    ? {...(list[index] ?? {}), sourceActorUuid: uuid, sourceActorName: doc.name, sourceActorImg: doc.img}
                    : {...(list[index] ?? {}), uuid, itemName: doc.name, itemImg: doc.img};
                foundry.utils.setProperty(this.#flags, listPath, list);
                this.render();
            });
        }
    }

    async _prepareAutomationTree() {
        const statusKeys = {
            [constants.automationStatus.AVAILABLE]: constants.MEDKIT_STATUSES.AVAILABLE,
            [constants.automationStatus.OUTDATED]: constants.MEDKIT_STATUSES.OUTDATED,
            [constants.automationStatus.UP_TO_DATE]: constants.MEDKIT_STATUSES.UP_TO_DATE,
            [constants.automationStatus.CONFIGURABLE]: constants.MEDKIT_STATUSES.UP_TO_DATE,
            [constants.automationStatus.GENERIC]: constants.MEDKIT_STATUSES.UP_TO_DATE
        };
        const shape = node => {
            const tags = (node.kinds ?? []).map(kind => _loc('CAT.MEDKIT.Tree.Config.' + kind));
            return {
                uuid: node.uuid,
                name: node.name,
                automated: node.automated,
                statusKey: statusKeys[node.status] ?? '',
                kindLabel: 'CAT.MEDKIT.Tree.Kind.' + node.documentName,
                tags,
                tooltip: node.name
            };
        };
        const flatten = nodes => nodes.flatMap(node => [node, ...flatten(node.children)]);
        const branches = await automationUtils.getAutomationTree(this.document);
        const rows = [];
        for (const node of branches) {
            const tiles = flatten(node.children).map(shape);
            const kinds = new Set(tiles.map(tile => tile.kindLabel));
            const mixed = kinds.size > 1;
            rows.push({...shape(node), tiles: tiles.map(tile => ({...tile, showKind: mixed})), tilesKind: mixed ? null : tiles[0]?.kindLabel});
        }
        return {rows};
    }

    /** @this {MedkitApp} */
    static async #openMedkit(_event, target) {
        const document = await fromUuid(target.dataset.uuid);
        if (document) contextmenu.openMedkit(document);
    }

    /** @this {MedkitApp} */
    static #openTroubleshooter() {
        new (game.settings.menus.get('cat.help').type)().render({force: true});
    }

    _onRender(context, options) {
        super._onRender(context, options);
        this.#wireDocumentDrop();
        this.#wireFieldDrop();
        this.#wireMapDrop();
        this.#applyTabPermissions();
        if (!constants.automations.ready) this.#showLoading();
        if (options.isFirstRender) {
            this.#fitNavToOneRow();
            this.#warnIfLocked();
        }
    }

    #showLoading() {
        for (const section of this.element.querySelectorAll('section.tab[data-tab]')) {
            const notice = document.createElement('p');
            notice.className = 'notice notification warning';
            notice.textContent = _loc('CAT.MEDKIT.Loading');
            section.prepend(notice);
        }
        if (this.#awaitingReady) return;
        this.#awaitingReady = true;
        Hooks.once('catReady', () => {
            if (this.rendered) this.render();
        });
    }

    #warnIfLocked() {
        const pack = this.#document?.compendium ?? this.#document?.item?.compendium;
        if (pack?.locked) genericUtils.notify('CAT.MEDKIT.LockedPack', {type: 'warn', format: {pack: pack.metadata.label}});
    }

    #fitNavToOneRow() {
        if (this.constructor.REMEMBER_POSITION && uiUtils.storedWindowPosition(this.options)) return;
        const nav = this.element.querySelector(':scope > nav');
        if (!nav) return;
        const styles = getComputedStyle(nav);
        const tabs = Array.from(nav.children);
        const gaps = parseFloat(styles.columnGap || 0) * Math.max(tabs.length - 1, 0);
        const padding = parseFloat(styles.paddingLeft || 0) + parseFloat(styles.paddingRight || 0);
        const needed = Math.ceil(tabs.reduce((total, tab) => total + tab.offsetWidth, 0) + gaps + padding) + (this.element.offsetWidth - this.element.clientWidth);
        if (needed > this.position.width) this.setPosition({width: needed});
    }

    #applyTabPermissions() {
        if (game.user.isGM) return;
        for (const section of this.element.querySelectorAll('section.tab[data-tab]')) {
            if (MedkitApp.canEditTab(section.dataset.tab)) continue;
            section.querySelectorAll('input, select, textarea, button, multi-select, multi-checkbox, [contenteditable]').forEach(el => {
                el.disabled = true;
                el.setAttribute('contenteditable', 'false');
            });
            const notice = document.createElement('p');
            notice.className = 'notice notification warning';
            notice.textContent = _loc('CAT.MEDKIT.NoPermission');
            section.prepend(notice);
        }
    }
}
