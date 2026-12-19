import {constants} from '../lib/_module.mjs';
import {queryUtils} from '../utilities/_module.mjs';
import CatApp from './cat-app.mjs';
import PromptTimer from './prompt-timer.mjs';
const {StringField, NumberField, BooleanField, FilePathField, SetField} = foundry.data.fields;

/**
 * @typedef DialogHint
 * @property {string} label
 * @property {string} id Used to fetch the hint and apply updates.
 * @property {string} [icon] Font Awesome css class.
 * @property {string} [image] The path to an image to be used as an icon.
 * @property {string} [tooltip] Tooltip shown on hover.
 */

const INPUTS_TEMPLATE = 'modules/cat/templates/dialog-fields.hbs';
const STANDARD_FACES = new Set([4, 6, 8, 10, 12, 20]);
Hooks.once('setup', () => {
    foundry.applications.handlebars.loadTemplates([INPUTS_TEMPLATE, 'modules/cat/templates/shared/timer.hbs']);
});

// Generic dialog for macros. API matches CPR v13 DialogApp.
export default class DialogApp extends CatApp {
    #anchor;
    #context;
    #resolveResults;
    #resultsPromise;
    #timer = new PromptTimer(this, () => this.#expire());
    #timed = true;
    #timeLimit;
    #timeoutResult;
    constructor(options) {
        let title, content, inputs, buttons, config;
        if (options?.length) [title, content, inputs, buttons, config] = options;
        const init = config?.id ? {id: config.id} : {};
        if (config?.width != null || config?.height != null) {
            init.position = {};
            if (config.width != null) init.position.width = config.width;
            if (config.height != null) init.position.height = config.height;
        }
        super(init);
        this.#anchor = config?.anchor;
        this.#timed = config?.timer !== false;
        this.#timeLimit = config?.timeLimit ?? DialogApp.secondsLeft(config?.signal);
        this.#timeoutResult = config?.timeoutResult;
        this._armResults();
        if (!options?.length) return;
        this.windowTitle = _loc(title);
        this.content = content;
        this.inputs = inputs;
        this.buttons = buttons;
    }

    static DEFAULT_OPTIONS = {
        id: 'cat-dialog-app-{id}',
        classes: ['cat', 'cat-dialog'],
        tag: 'form',
        form: {
            handler: DialogApp.#formHandler,
            submitOnChange: false,
            closeOnSubmit: false
        },
        actions: {
            confirm: DialogApp.#confirm,
            request: DialogApp.#request,
            toggleCollapsed: DialogApp.#toggleCollapsed,
            switchTab: DialogApp.#switchTab,
            toggleTimer: DialogApp.#toggleTimer
        },
        window: {
            frame: false,
            positioned: true,
            contentClasses: ['standard-form']
        },
        position: {
            width: 'auto',
            height: 'auto'
        }
    };

    static PARTS = {
        header: CatApp.HEADER_PART,
        phases: {template: 'modules/cat/templates/dialog/phases.hbs'},
        subheaders: {template: 'modules/cat/templates/dialog/subheaders.hbs'},
        body: {template: 'modules/cat/templates/dialog/body.hbs', scrollable: ['']},
        footer: CatApp.FOOTER_PART
    };

    get phases() {
        return [];
    }

    get detachable() {
        return true;
    }

    get footerButtons() {
        const selective = this.#context.inputs.filter(input => input.requireSelection);
        const blockConfirm = (selective.length > 0 && !selective.some(input => input.currentNum > 0))
            || this.#context.inputs.some(input => input.requireTotal && input.currentSpent < input.totalMax)
            || this.#context.inputs.some(input => input.options?.some(option => option.blockConfirm))
            || this.#context.inputs.some(input => Number.isFinite(input.totalMax) && input.currentSpent > input.totalMax);
        return this.#context.buttons.map(button => ({...button, action: 'confirm', disabled: blockConfirm && button.name === 'true'}));
    }

    _configureRenderParts(options) {
        const parts = super._configureRenderParts(options);
        if (!this.phases.length) delete parts.phases;
        return parts;
    }

    _armResults() {
        this.#resultsPromise = new Promise(r => this.#resolveResults = r);
    }

    async _awaitResults() {
        return await this.#resultsPromise;
    }

    _setContents({content, inputs, buttons} = {}) {
        this.content = content;
        this.inputs = inputs;
        this.buttons = buttons;
        this.#context = null;
        this.#activeTab = undefined;
        this.#expandedSections.clear();
        this.#queuedOpenSections.clear();
        this._armResults();
    }

    static get SUBINPUT_SEPARATOR() { return '-'; }
    static get GROUP_ID() { return 'g'; }
    static get HEADER_ID() { return 'h'; }
    static get INPUT_ID() { return 'i'; }

    /** @this {DialogApp} */

    /** @this {DialogApp} */
    #expandedSections = new Map();
    #queuedOpenSections = new Set();
    #activeTab;

    /** @this {DialogApp} */
    static #switchTab(_event, target) {
        this.#activeTab = target.dataset.tab;
        this.element.querySelectorAll('.body [data-tab]').forEach(element => element.classList.toggle('active', element.dataset.tab === this.#activeTab));
        this.setPosition({width: 'auto', height: 'auto'});
    }

    /**
     * Split inputs that set a `tab` option into tabs, when they use more than one.
     * @returns {{tabs?: object[], untabbed?: object[]}}
     */
    #tabContext() {
        const inputs = this.#context.inputs;
        const labels = [...new Set(inputs.map(input => input.tab).filter(Boolean))];
        if (labels.length < 2) return {};
        if (!labels.includes(this.#activeTab)) this.#activeTab = labels[0];
        return {
            untabbed: inputs.filter(input => !input.tab),
            tabs: labels.map(label => ({label, active: label === this.#activeTab, inputs: inputs.filter(input => input.tab === label)}))
        };
    }

    /** @this {DialogApp} */
    static #toggleTimer() {
        this.#timer.toggle();
    }

    /** @this {DialogApp} */
    static #toggleCollapsed(_event, target) {
        const collapsible = target.closest('.row');
        if (!collapsible) return;
        collapsible.classList.toggle('collapsed');
        this.#expandedSections.set(
            target.closest('[data-collapsible-id]')?.dataset.collapsibleId,
            !collapsible.classList.contains('collapsed')
        );
    }

    #queueOpenCollapsible(target) {
        const id = target.closest('[data-collapsible-id]')?.dataset.collapsibleId;
        if (!id) return;
        this.#queuedOpenSections.add(id);
    }

    #openCollapsible(target) {
        const collapsible = target.closest('.row');
        if (!collapsible) return;
        collapsible.classList.remove('collapsed');
        this.#expandedSections.set(collapsible.dataset.collapsibleId, true);
    }

    _replaceHTML(result, content, options) {
        for (const part of Object.values(result)) {
            for (const element of part.querySelectorAll('[data-collapsible-id]')) {
                element.classList.toggle('collapsed', !this.#expandedSections.get(element.dataset.collapsibleId));
            }
        }
        super._replaceHTML(result, content, options);
    }

    /**
     * @param {string} title - Window title (localization key).
     * @param {string} content - Header content (HTML or localization key).
     * @param {Array} inputs - [type, fields[], options][]. Types: button, checkbox, radio, selectAmount, selectMany, selectOption, combobox, text, number, filePicker.
     * @param {'yesNo'|'okCancel'|'ok'|'cancel'} [buttons]
     * @param {{id?: string, width?: number|string, height?: number|string, anchor?: {x: number, y: number}}} [config]
     * @returns {Promise<object|null>}
     */
    static async dialog(...options) {
        if (options[4]?.signal?.aborted) return null;
        const userIds = options[4]?.routed ? [game.user.id] : queryUtils.dialogUserIds(game.user.id);
        if (userIds.length === 1 && userIds[0] === game.user.id) return await DialogApp.#show(options);
        return await DialogApp.route(userIds, options);
    }

    /**
     * Show a dialog to these users. With several, the first answer is used.
     * @param {string[]} userIds Users shown the dialog.
     * @param {Array} options Title, content, inputs, buttons and config for {@link DialogApp.dialog}.
     * @returns {Promise<object|null>}
     */
    static async route(userIds, [title, content, inputs, buttons, config]) {
        if (config?.signal?.aborted) return null;
        const routedConfig = {...config, id: config?.id ?? 'cat-dialog-' + foundry.utils.randomID(), routed: true};
        const remoteConfig = DialogApp.remoteConfig(routedConfig, userIds.filter(userId => userId !== game.user.id));
        const localConfig = {...routedConfig, timeLimit: remoteConfig.timeLimit};
        const showTo = userId => {
            if (userId === game.user.id) return DialogApp.#show([title, content, inputs, buttons, localConfig]);
            return queryUtils.query('dialog', game.users.get(userId), {title, content, inputs, buttons, config: remoteConfig}, remoteConfig.timeLimit * 1000);
        };
        return await new Promise(resolve => {
            let settled = false;
            let failed = 0;
            for (const userId of userIds) {
                showTo(userId).then(result => {
                    if (settled) return;
                    settled = true;
                    resolve(result);
                    for (const otherId of userIds) if (otherId !== userId) DialogApp.closeFor(otherId, localConfig.id);
                }, () => {
                    if (++failed === userIds.length) resolve(null);
                });
            }
        });
    }

    /**
     * Seconds left before an AbortSignal's `deadline` timestamp, at least 1.
     * @param {AbortSignal} [signal] Signal with a `deadline` in milliseconds.
     * @returns {number|undefined} Undefined without a deadline.
     */
    static secondsLeft(signal) {
        if (!signal?.deadline) return;
        return Math.max((signal.deadline - Date.now()) / 1000, 1);
    }

    /**
     * Turn a dialog config into one that can be sent to other clients. Aborting the signal closes
     * the dialog on each of those users' clients.
     * @param {object} [config] Dialog config, optionally with an AbortSignal as `signal`.
     * @param {string[]} userIds Users the dialog is sent to.
     * @returns {object} Config without the signal, with an `id` and a `timeLimit` in seconds.
     */
    static remoteConfig(config, userIds) {
        const {signal, ...rest} = config ?? {};
        const id = rest.id ?? 'cat-dialog-' + foundry.utils.randomID();
        signal?.addEventListener('abort', () => userIds.forEach(userId => DialogApp.closeFor(userId, id)), {once: true});
        const timeLimit = Math.min(rest.timeLimit ?? MidiQOL.configSettings().reactionTimeout, DialogApp.secondsLeft(signal) ?? Infinity);
        return {...rest, id, timeLimit};
    }

    /**
     * Close a dialog by id on one user's client.
     * @param {string} userId User whose client shows the dialog.
     * @param {string} id Dialog application id.
     */
    static closeFor(userId, id) {
        if (userId === game.user.id) foundry.applications.instances.get(id)?.close();
        else queryUtils.query('closeDialog', game.users.get(userId), {id}).catch(() => {});
    }

    static async #show(options) {
        return new Promise((resolve) => {
            const dialog = new DialogApp(options);
            dialog.addEventListener('close', () => resolve(null), {once: true});
            options[4]?.signal?.addEventListener('abort', () => dialog.close(), {once: true});
            // Inherit detached-window context from the currently active app (so dialogs spawned
            // from a detached popup open in that popup, not the main client).
            const windowId = ui.activeWindow?.window?.windowId;
            const renderOptions = windowId ? {force: true, window: {windowId}} : {force: true};
            dialog.render(renderOptions);
            dialog.submit = result => {
                resolve(result);
                dialog.close();
            };
        });
    }

    /** @this {DialogApp} */
    static async #formHandler(event, form, formData) {
        const results = foundry.utils.expandObject(formData.object);
        this.#context?.inputs?.forEach(inp => inp.options?.forEach(o => {
            if (o.locked && o.isChecked && !(o.name in results)) results[o.name] = true;
        }));
        this.#resolveResults(results);
    }

    /** @this {DialogApp} */
    static async #confirm(event, target) {
        await this.mergeResults(target.name);
    }

    async mergeResults(name) {
        if (name === 'false') {
            this.submit({buttons: false});
            return false;
        }
        const results = await this._awaitResults();
        results.buttons = (name === 'true') ? true : name;
        this.submit(results);
    }

    get title() {
        return this.windowTitle;
    }

    static #makeButton(label, name, role) {
        const icon = role === 'negative' ? 'fa-solid fa-xmark' : 'fa-solid fa-check';
        return {type: role === 'negative' ? 'button' : 'submit', action: 'confirm', label, name, role, icon};
    }

    static #makeRange(firstNum, lastNum) {
        const arr = [];
        for (let i = firstNum; i <= lastNum; i++) arr.push(i);
        return arr;
    }

    static #ID_REGEX = new RegExp(`${DialogApp.GROUP_ID}(\\d+)${DialogApp.INPUT_ID}(\\d+)`);

    static #makeID(groupIndex, inputIndex, {parentIndex = '', header = false} = {}) {
        if (parentIndex) parentIndex += DialogApp.SUBINPUT_SEPARATOR;
        const group = header ? DialogApp.HEADER_ID : DialogApp.GROUP_ID;
        return parentIndex + group + groupIndex + DialogApp.INPUT_ID + inputIndex;
    }

    // Convert each declarative input tuple into template-ready entry.
    #formatInputs() {
        const context = {content: this.content, inputs: [], subheaders: [], buttons: []};
        const {inputs, subheaders} = this.#buildInputs(this.inputs) ?? {};
        if (inputs) context.inputs = inputs;
        if (subheaders) context.subheaders = subheaders;
        switch (this.buttons) {
            case 'yesNo':
                context.buttons.push(DialogApp.#makeButton('No', 'false', 'negative'), DialogApp.#makeButton('Yes', 'true', 'positive'));
                break;
            case 'okCancel':
                context.buttons.push(DialogApp.#makeButton('Cancel', 'false', 'negative'), DialogApp.#makeButton('Confirm', 'true', 'positive'));
                break;
            case 'ok':
                context.buttons.push(DialogApp.#makeButton('Confirm', 'true', 'positive'));
                break;
            case 'cancel':
                context.buttons.push(DialogApp.#makeButton('Cancel', 'false', 'negative'));
                break;
        }
        context.inputTemplate = INPUTS_TEMPLATE;
        this.#context = context;
    }

    #buildInputs(inputs, parentIndex = '') {
        if (!inputs?.length) return;
        const built = [], subheaders = [];
        for (let i = 0; i < inputs.length; i++) {
            const [inputType, inputFields, inputOptions] = inputs[i];
            const index = inputOptions?.header ? subheaders.length : built.length;
            const entry = this.#buildInput(inputType, inputFields, inputOptions, index, parentIndex);
            if (entry) {
                entry.tab = inputOptions?.tab;
                if (entry.header) subheaders.push(entry);
                else built.push(entry);
            }
        }
        return {inputs: built, subheaders};
    }

    #buildInput(type, ...args) {
        switch (type) {
            case 'text': return this.#buildText(...args);
            case 'dice': return this.#buildDice(...args);
            case 'radio': return this.#buildRadio(...args);
            case 'button': return this.#buildButton(...args);
            case 'number': return this.#buildNumber(...args);
            case 'slider': return this.#buildSlider(...args);
            case 'formula': return this.#buildFormula(...args);
            case 'request': return this.#buildRequest(...args);
            case 'checkbox': return this.#buildCheckbox(...args);
            case 'combobox': return this.#buildCombobox(...args);
            case 'filePicker': return this.#buildFilePicker(...args);
            case 'selectMany': return this.#buildSelectMany(...args);
            case 'selectOption': return this.#buildSelectOption(...args);
            case 'selectAmount': return this.#buildSelectAmount(...args);
            case 'comboboxMulti': return this.#buildComboboxMulti(...args);
        }
    }

    #buildSlider(fields, opts, index, parentIndex) {
        return {
            isSlider: true,
            options: fields.map((f, i) => ({
                name: f.name,
                label: f.label,
                hints: f.hints?.map(h => ({
                    label: h.label,
                    icon: h.icon,
                    tooltip: h.tooltip,
                    id: h.id
                })),
                value: f.value,
                min: f.options?.min,
                max: f.options?.max,
                step: f.options?.step,
                image: f.options?.image,
                tooltip: f.options?.tooltip,
                reference: f.options?.reference,
                invertColor: f.options?.invertColor,
                onchange: f.options?.onchange,
                id: DialogApp.#makeID(index, i, {parentIndex, header: opts?.header}),
                subinputs: this.#buildInputs(f.options?.subinputs, DialogApp.#makeID(index, i, {parentIndex, header: opts?.header}))?.inputs
            })),
            hasSubinputs: fields.some(f => f.options?.subinputs?.length),
            header: opts?.header,
            legend: opts?.legend
        };
    }

    #buildDice(fields, opts, _index, _parentIndex) {
        const groups = new Map();
        for (const f of fields) {
            const key = f.typeLabel ?? '';
            if (!groups.has(key)) groups.set(key, {label: key, icon: f.typeIcon, total: 0, dice: []});
            const g = groups.get(key);
            g.total += f.result;
            g.dice.push({
                name: f.name,
                faces: f.faces,
                result: f.result,
                isStandard: STANDARD_FACES.has(f.faces),
                isMin: f.result === 1,
                isMax: f.result === f.faces
            });
        }
        const grandTotal = fields.reduce((acc, f) => acc + f.result, 0);
        return {
            isDice: true,
            totalMax: opts?.totalMax ?? 99,
            showCounter: opts?.totalMax != null,
            currentNum: 0,
            grandTotal,
            groups: Array.from(groups.values()),
            options: fields.map((f, i) => ({name: f.name, isChecked: false})),
            legend: opts?.legend
        };
    }

    #buildFormula(fields, opts, index, parentIndex) {
        const groups = fields.map((f, i) => {
            const dice = [];
            for(let j = 0; j < f.terms.length; j++) {
                const t = f.terms[j];
                if (t instanceof foundry.dice.terms.OperatorTerm) continue;
                const add = j === 0 || f.terms[j - 1]?.operator === '+';
                if (t.faces) {
                    const source = t.options.source || t.denomination;
                    const dieClass = STANDARD_FACES.has(t.faces) ? 'd' + t.faces : 'generic';
                    const count = Math.max(t.number, t.results.length);
                    for (let k = 0; k < count; k++) {
                        const {active, result} = t.results[k] ?? {};
                        if (result && !active) continue;
                        dice.push({
                            tooltip: result === undefined ? source : `${source} = ${result}`,
                            value: result,
                            dieClass,
                            add
                        });
                    }
                } else if (t.total !== 0) dice.push({
                    tooltip: t.options.source || t.flavor || t.total,
                    dieClass: 'generic',
                    value: t.total,
                    add
                });
            }
            const type = f.options?.type;
            const cfg = CONFIG.DND5E.damageTypes[type] ?? CONFIG.DND5E.healingTypes[type];
            return {
                id: DialogApp.#makeID(index, i, {parentIndex, header: opts?.header}),
                crit: f.options?.isCritical,
                formula: f._formula,
                total: opts?.total,
                deterministic: opts?.deterministic ?? true,
                outcome: opts?.outcome,
                muted: opts?.muted,
                label: cfg?.label,
                icon: constants.damageIcons[type] ?? cfg?.icon,
                dice
            };
        });
        return {
            isFormula: true,
            groups,
            header: opts?.header,
            legend: opts?.legend,
            parseNewFormula: rolls => this.#buildFormula(rolls, opts, index, parentIndex)
        };
    }

    #buildButton(fields, opts, index, parentIndex) {
        return {
            isButton: true,
            displayAsRows: opts?.displayAsRows ?? false,
            options: fields.map((f, i) => ({
                disabled: f.options?.disabled,
                label: f.label,
                name: f.name,
                image: f.options?.image,
                icon: f.options?.icon,
                invertColor: f.options?.invertColor,
                tooltip: f.options?.tooltip,
                reference: f.options?.reference,
                id: DialogApp.#makeID(index, i, {parentIndex, header: opts?.header})
            })),
            header: opts?.header,
            legend: opts?.legend
        };
    }

    #buildCheckbox(fields, opts, index, parentIndex) {
        // Single checkbox with no totalMax / image → helper route (BooleanField).
        if (fields.length === 1 && opts?.totalMax == null && !opts?.displayAsRows && !fields[0].options?.image) {
            const f = fields[0];
            return {
                useHelper: true,
                options: [{
                    field: new BooleanField({label: f.label}),
                    name: f.name,
                    value: f.options?.isChecked ?? false,
                    onchange: f.options?.onchange,
                    id: DialogApp.#makeID(index, 0, {parentIndex})
                }],
                header: opts?.header,
                legend: opts?.legend
            };
        }
        const options = fields.map((f, i) => ({
            label: f.label,
            name: f.name,
            isChecked: f.options?.isChecked ?? false,
            image: f.options?.image,
            tooltip: f.options?.tooltip,
            reference: f.options?.reference,
            invertColor: f.options?.invertColor,
            hints: f.hints?.map(h => ({
                label: h.label,
                icon: h.icon,
                tooltip: h.tooltip,
                id: h.id
            })),
            subinputs: this.#buildInputs(f.options?.subinputs, DialogApp.#makeID(index, i, {parentIndex, header: opts?.header}))?.inputs,
            locked: f.options?.locked ?? false,
            disabled: f.options?.disabled ?? false,
            onchange: f.options?.onchange,
            weight: f.options?.weight,
            tags: f.options?.tags?.map(t => ({
                tooltip: t.tooltip,
                label: t.label,
                image: t.image,
                icon: t.icon,
                id: t.id,
                status: t.status
            })),
            id: DialogApp.#makeID(index, i, {parentIndex, header: opts?.header})
        }));
        const subinputs = options.filter(i => i.subinputs?.length);
        subinputs.forEach(s => {if (s.isChecked) this.#queuedOpenSections.add(s.id);});
        return {
            isCheckbox: true,
            options,
            totalMax: opts?.totalMax ?? Infinity,
            showCounter: opts?.totalMax != null,
            currentNum: options.reduce((t, o) => t += o.isChecked * (o.weight ?? 1), 0),
            requireSelection: opts?.requireSelection,
            hasSubinputs: subinputs.length,
            header: opts?.header,
            legend: opts?.legend
        };
    }

    static get requestStates() {
        return {
            idle: {key: 'idle', label: _loc('CAT.Dialog.Request.Request')},
            pending: {key: 'pending', label: _loc('CAT.Dialog.Request.Pending'), icon: 'fas fa-circle-notch fa-spin'},
            approved: {key: 'approved', label: _loc('CAT.Dialog.Request.Approved')},
            declined: {key: 'declined', label: _loc('CAT.Dialog.Request.Declined')}
        };
    }

    /** @this {DialogApp} */
    static async #request(_event, target) {
        const states = DialogApp.requestStates;
        const ctx = this.#getContextByID(target.id);
        const input = ctx?.input;
        if (input?.state.key !== states.idle.key) return;
        input.state = states.pending;
        await this.render(true);
        let result = await input.onrequest?.();
        let reason;
        if (typeof result === 'object') ({result, reason} = result);
        if (!this.rendered) return;
        input.state = result ? states.approved : states.declined;
        input.stateReason = reason;
        input.isChecked = result;
        if (input.onchange) input.onchange(ctx);
        if (ctx.group.hasSubinputs && result) this.#queueOpenCollapsible(target);
        await this.render(true);
    }

    #buildRequest(fields, opts, index, parentIndex) {
        const states = DialogApp.requestStates;
        const options = fields.map((f, i) => ({
            label: f.label,
            name: f.name,
            state: states.idle,
            stateReason: f.options?.stateReason,
            isChecked: false,
            onrequest: f.onrequest,
            image: f.options?.image,
            tooltip: f.options?.tooltip,
            reference: f.options?.reference,
            invertColor: f.options?.invertColor,
            hints: f.hints?.map(h => ({
                label: h.label,
                icon: h.icon,
                tooltip: h.tooltip,
                id: h.id
            })),
            subinputs: this.#buildInputs(f.options?.subinputs, DialogApp.#makeID(index, i, {parentIndex, header: opts?.header}))?.inputs,
            onchange: f.options?.onchange,
            tags: f.options?.tags?.map(t => ({
                tooltip: t.tooltip,
                label: t.label,
                image: t.image,
                icon: t.icon,
                id: t.id,
                status: t.status
            })),
            id: DialogApp.#makeID(index, i, {parentIndex, header: opts?.header})
        }));
        return {
            isRequest: true,
            options,
            hasSubinputs: options.some(i => i.subinputs?.length),
            header: opts?.header,
            legend: opts?.legend
        };
    }

    #buildRadio(fields, opts, index, parentIndex) {
        const options = fields.map((f, i) => ({
            label: f.label,
            hints: f.hints?.map(h => ({
                label: h.label,
                icon: h.icon,
                tooltip: h.tooltip,
                id: h.id
            })),
            name: f.name,
            isChecked: f.options?.isChecked ?? false,
            image: f.options?.image,
            tooltip: f.options?.tooltip,
            reference: f.options?.reference,
            invertColor: f.options?.invertColor,
            subinputs: this.#buildInputs(f.options?.subinputs, DialogApp.#makeID(index, i, {parentIndex, header: opts?.header}))?.inputs,
            onchange: f.options?.onchange,
            tags: f.options?.tags?.map(t => ({
                tooltip: t.tooltip,
                label: t.label,
                image: t.image,
                icon: t.icon,
                id: t.id,
                status: t.status
            })),
            id: DialogApp.#makeID(index, i, {parentIndex, header: opts?.header})
        }));
        const subinputs = options.filter(i => i.subinputs?.length);
        subinputs.forEach(s => {if (s.isChecked) this.#queuedOpenSections.add(s.id);});
        return {
            isRadio: true,
            options,
            hasSubinputs: fields.some(f => f.options?.subinputs?.length),
            radioName: opts?.radioName ?? 'radio',
            header: opts?.header,
            legend: opts?.legend
        };
    }

    #buildSelectAmount(fields, opts, index, parentIndex) {
        const options = fields.map((f, i) => {
            const min = f.options?.minAmount ?? 0;
            const max = f.options?.maxAmount ?? 10;
            const id = DialogApp.#makeID(index, i, {parentIndex, header: opts?.header});
            return {
                id,
                label: f.label,
                hints: f.hints?.map(h => ({
                    label: h.label,
                    icon: h.icon,
                    tooltip: h.tooltip,
                    id: h.id
                })),
                name: f.name,
                minAmount: min,
                maxAmount: max,
                currentAmount: f.options?.currentAmount ?? 0,
                weight: f.options?.weight ?? 1,
                options: DialogApp.#makeRange(min, max),
                image: f.options?.image,
                tooltip: f.options?.tooltip,
                reference: f.options?.reference,
                invertColor: f.options?.invertColor,
                subinputs: this.#buildInputs(f.options?.subinputs, id)?.inputs,
                tags: f.options?.tags?.map(t => ({
                    tooltip: t.tooltip,
                    label: t.label,
                    image: t.image,
                    icon: t.icon,
                    id: t.id,
                    status: t.status
                })),
                onchange: f.options?.onchange
            };
        });
        return this.#currentMaxAmounts({
            hasSubinputs: options.some(o => o.subinputs?.length),
            isSelectAmount: true,
            totalMax: opts?.totalMax,
            requireTotal: opts?.requireTotal,
            options,
            header: opts?.header,
            legend: opts?.legend
        });
    }

    #buildSelectMany(fields, opts, index, parentIndex) {
        return {
            useHelper: true,
            options: fields.map((f, i) => {
                const choices = (f.options?.options ?? []).reduce((acc, i) => {
                    acc[i.value] = i.label;
                    return acc;
                }, {});
                return {
                    field: new SetField(new StringField({choices}), {label: f.label, hint: f.hint}),
                    name: f.name,
                    value: f.options?.value ?? [],
                    id: DialogApp.#makeID(index, i, {parentIndex, header: opts?.header}),
                    onchange: f.options?.onchange
                };
            }),
            header: opts?.header,
            legend: opts?.legend
        };
    }

    #buildSelectOption(fields, opts, index, parentIndex) {
        return {
            useHelper: true,
            options: fields.map((f, idx) => {
                const choices = (f.options?.options ?? []).reduce((acc, i) => {
                    if (typeof i === 'string') acc[i] = i;
                    else acc[i.value] = i.label;
                    return acc;
                }, {});
                return {
                    field: new StringField({label: f.label, hint: f.hint, choices, required: true, blank: false}),
                    selectOptions: (f.options?.options ?? []).map(i => typeof i === 'string' ? {value: i, label: i} : {value: i.value, label: i.label}),
                    name: f.name,
                    value: f.options?.currentValue ?? '',
                    hidden: f.options?.hidden,
                    onchange: f.options?.onchange,
                    id: DialogApp.#makeID(index, idx, {parentIndex, header: opts?.header})
                };
            }),
            header: opts?.header,
            legend: opts?.legend
        };
    }

    #buildCombobox(fields, opts, index, parentIndex) {
        return {
            isCombobox: true,
            options: fields.map((f, i) => ({
                label: f.label,
                hints: f.hints?.map(h => ({
                    label: h.label,
                    icon: h.icon,
                    tooltip: h.tooltip,
                    id: h.id
                })),
                name: f.name,
                tooltip: f.options?.tooltip,
                reference: f.options?.reference,
                value: f.options?.value ?? '',
                placeholder: f.options?.placeholder ?? '',
                options: (f.options?.options ?? []).map(o => ({
                    value: o.value,
                    label: o.label,
                    image: o.image ?? '',
                    tag: o.tag ?? ''
                })),
                subinputs: this.#buildInputs(f.options?.subinputs, DialogApp.#makeID(index, i, {parentIndex, header: opts?.header}))?.inputs,
                id: DialogApp.#makeID(index, i, {parentIndex, header: opts?.header}),
                onchange: f.options?.onchange
            })),
            hasSubinputs: fields.some(f => f.options?.subinputs?.length),
            header: opts?.header,
            legend: opts?.legend
        };
    }

    #buildComboboxMulti(fields, opts, index, parentIndex) {
        return {
            isComboboxMulti: true,
            options: fields.map((f, i) => ({
                label: f.label,
                hints: f.hints?.map(h => ({
                    label: h.label,
                    icon: h.icon,
                    tooltip: h.tooltip,
                    id: h.id
                })),
                name: f.name,
                tooltip: f.options?.tooltip,
                reference: f.options?.reference,
                placeholder: f.options?.placeholder ?? '',
                amounts: !!f.options?.amounts,
                maxTotal: f.options?.maxTotal ?? null,
                options: (f.options?.options ?? []).map(o => ({
                    value: o.value,
                    label: o.label,
                    image: o.image ?? '',
                    tag: o.tag ?? '',
                    weight: o.weight ?? 1,
                    max: o.max ?? null,
                    selected: o.selected,
                    amount: o.amount
                })),
                subinputs: this.#buildInputs(f.options?.subinputs, DialogApp.#makeID(index, i, {parentIndex, header: opts?.header}))?.inputs,
                id: DialogApp.#makeID(index, i, {parentIndex, header: opts?.header}),
                onchange: f.options?.onchange
            })),
            hasSubinputs: fields.some(f => f.options?.subinputs?.length),
            header: opts?.header,
            legend: opts?.legend
        };
    }

    #buildText(fields, opts, index, parentIndex) {
        return {
            useHelper: true,
            options: fields.map((f, idx) => ({
                field: new StringField({label: f.label, hint: f.hint}),
                name: f.name,
                value: f.options?.currentValue ?? '',
                hidden: f.options?.hidden,
                onchange: f.options?.onchange,
                id: DialogApp.#makeID(index, idx, {parentIndex, header: opts?.header})
            })),
            header: opts?.header,
            legend: opts?.legend
        };
    }

    #buildNumber(fields, opts, _index, _parentIndex) {
        return {
            useHelper: true,
            options: fields.map(f => ({
                field: new NumberField({label: f.label, hint: f.hint}),
                name: f.name,
                value: f.options?.currentValue ?? 0,
                onchange: f.options?.onchange
            })),
            header: opts?.header,
            legend: opts?.legend
        };
    }

    #buildFilePicker(fields, opts, _index, _parentIndex) {
        return {
            useHelper: true,
            options: fields.map(f => {
                const type = (f.options?.type ?? 'image').toUpperCase();
                const categories = type === 'ANY' ? CONST.MEDIA_FILE_CATEGORIES
                    : type === 'IMAGEVIDEO' ? ['IMAGE', 'VIDEO']
                        : type in CONST.FILE_CATEGORIES ? [type] : ['IMAGE'];
                return {
                    field: new FilePathField({label: f.label, categories, hint: f.hint}),
                    name: f.name,
                    value: f.options?.currentValue ?? '',
                    onchange: f.options?.onchange
                };
            }),
            header: opts?.header,
            legend: opts?.legend
        };
    }

    async _prepareContext(options) {
        if (!this.#context) this.#formatInputs();
        const context = await super._prepareContext(options);
        return {...this.#context, ...this.#tabContext(), ...context, timer: (PromptTimer.enabled && this.#timed) || this.#timeLimit > 0};
    }

    async _preClose(options) {
        this.#timer.stop();
        await super._preClose(options);
    }

    // Cap each option's max so combined weighted amounts stay under totalMax.
    #currentMaxAmounts(input) {
        const clone = foundry.utils.deepClone(input);
        let max = clone.totalMax;
        clone.options.forEach(o => max -= o.currentAmount * o.weight);
        for (const i of clone.options) {
            i.currentMaxAmount = Math.floor((max + (i.currentAmount * i.weight)) / i.weight);
        }
        clone.currentSpent = (clone.totalMax ?? 0) - max;
        clone.atMax = clone.totalMax != null && clone.currentSpent >= clone.totalMax;
        return clone;
    }

    #getContextByID(id) {
        const groups = id?.split(DialogApp.SUBINPUT_SEPARATOR);
        if (!groups?.length) return;
        let ctx = this.#context;
        let group, input;
        for (let i = 0; i < groups.length; i++) {
            const idx = groups[i].match(DialogApp.#ID_REGEX);
            if (!idx) return;
            group = parseInt(idx[1]);
            input = parseInt(idx[2]);
            if (groups.length > 1 && i !== groups.length - 1)
                ctx = {inputs: ctx.inputs[group].options[input].subinputs};
        }
        return {
            fullContext: this.#context,
            thisContext: ctx,
            groupIndex: group,
            inputIndex: input,
            group: ctx.inputs[group],
            input: ctx.inputs[group].options[input],
            getInputById: (id) => this.#getContextByID(id).input
        };
    }

    async _onChangeForm(formConfig, event) {
        super._onChangeForm(formConfig, event);
        const targetInput = event.target;
        const dicePicker = targetInput.closest?.('.dice');
        if (dicePicker && targetInput.type === 'checkbox') {
            const totalMax = Number(dicePicker.dataset.totalMax);
            if (!totalMax) return;
            const checked = dicePicker.querySelectorAll('input[type=checkbox]:checked').length;
            if (checked > totalMax) {
                targetInput.checked = false;
                return;
            }
            const counter = this.element?.querySelector('.budget');
            if (counter) {
                counter.textContent = `${checked}/${totalMax}`;
                counter.classList.toggle('at-max', checked >= totalMax);
            }
            return;
        }
        const ctx = this.#getContextByID(targetInput.id);
        if (!ctx) return;
        let changed = false;
        switch (targetInput.type || targetInput.localName) {
            case 'checkbox': {
                const hadSelection = ctx.group.currentNum > 0;
                ctx.input.isChecked = targetInput.checked;
                ctx.group.currentNum = ctx.group.options.reduce((acc, c) => acc += c.isChecked * (c.weight ?? 1), 0);
                if (ctx.group.showCounter || (ctx.group.requireSelection && hadSelection !== ctx.group.currentNum > 0)) changed = true;
                break;
            }
            case 'select-one':
                if (ctx.group.isSelectAmount) {
                    ctx.input.currentAmount = Number(targetInput.value);
                    if (ctx.input?.weight) ctx.fullContext.inputs[ctx.groupIndex] = this.#currentMaxAmounts(ctx.group);
                    changed = true;
                } else ctx.input.value = targetInput.value;
                break;
            case 'radio':
                ctx.group.options.forEach(o => o.isChecked = false);
                ctx.input.isChecked = targetInput.checked;
                changed = true;
                break;
            case 'text':
            case 'range-picker':
                ctx.input.value = targetInput.value;
                break;
            case 'cat-combobox':
                ctx.input.value = targetInput.value;
                break;
            case 'cat-multi-combobox': {
                const selected = targetInput.selected;
                for (const option of ctx.input.options) {
                    option.selected = selected.has(option.value);
                    option.amount = selected.get(option.value);
                }
                break;
            }
        }
        if (ctx.input.onchange) changed = !!ctx.input.onchange(ctx) || changed;
        if (ctx.group.hasSubinputs && ctx.input.isChecked) {
            if (!changed) this.#openCollapsible(targetInput);
            else this.#queueOpenCollapsible(targetInput);
        }

        if (!changed) return;
        await this.render(true);
        this.setPosition({height: 'auto'});
    }

    #expire() {
        if (this.#timeoutResult !== undefined && this.submit) this.submit({buttons: this.#timeoutResult});
        else this.close();
    }

    #placeFromSetting() {
        const placement = game.settings.get('cat', 'dialogPosition');
        if (placement === 'center') return;
        const {width, height} = this.element.getBoundingClientRect();
        const sidebarWidth = ui.sidebar?.element?.offsetWidth ?? 0;
        const column = placement.match(/left|right/i)?.[0].toLowerCase();
        const row = placement.match(/^(top|bottom)/)?.[0];
        const left = column === 'left' ? 100 : column === 'right' ? window.innerWidth - sidebarWidth - width - 20 : (window.innerWidth - width) / 2;
        const top = row === 'top' ? 20 : row === 'bottom' ? window.innerHeight - height - 100 : (window.innerHeight - height) / 2;
        this.setPosition({left, top});
    }

    #cascade() {
        const open = Array.from(foundry.applications.instances.values()).filter(app => app !== this && app instanceof DialogApp && app.rendered).length;
        if (open) this.setPosition({left: this.position.left + open * 30, top: this.position.top + open * 30});
    }

    // dnd5e fills the tooltip on hover via this placeholder.
    #applyTooltip(element) {
        if ('tooltip' in element.dataset) return;
        const uuid = element.dataset.referenceTooltip;
        element.dataset.tooltip = dnd5e.utils.loadingTooltip({uuid});
        if (element.dataset.attribution) element.dataset.tooltipClass = 'property-attribution';
    }

    _onRender(context, options) {
        super._onRender(context, options);
        const counter = this.element?.querySelector(':scope > .body .budget');
        const header = this.element?.querySelector(':scope > header');
        if (counter && header) header.insertBefore(counter, header.querySelector('[data-action="toggleDetach"]'));
        this.#timer.draw();
        if (options.isFirstRender) {
            if (this.#timed || this.#timeLimit > 0) this.#timer.start(this.#timeLimit, this.#timed);
            if (this.#anchor) this.setPosition({left: this.#anchor.x - this.element.offsetWidth / 2, top: this.#anchor.y - 16});
            else {
                this.#placeFromSetting();
                this.#cascade();
            }
            this.element.addEventListener('cat-resize', () => {
                this.setPosition({width: 'auto', height: 'auto'});
            });
        }
        for (const elem of this.element.querySelectorAll('.label-image[data-token-id]')) {
            const id = elem.dataset.tokenId;
            elem.addEventListener('click', async () => {
                const token = canvas.tokens.get(id);
                if (token) await canvas.ping(token.center);
            });
            elem.addEventListener('mouseover', () => {
                const token = canvas.tokens.get(id);
                if (!token) return;
                token.hover = true;
                token.refresh();
            });
            elem.addEventListener('mouseout', () => {
                const token = canvas.tokens.get(id);
                if (!token) return;
                token.hover = false;
                token.refresh();
            });
        }
        for (const id of this.#queuedOpenSections) {
            const collapsible = this.element.querySelector('#' + id);
            if (!collapsible) continue;
            this.#openCollapsible(collapsible);
        }
        this.#queuedOpenSections.clear();
        this.element.querySelectorAll('[data-reference-tooltip]').forEach(el => this.#applyTooltip(el));
    }
}

// Queue dialogs so two never stack at once.
export class DialogManager {
    #queue = Promise.resolve();
    async showDialog(dialogFunction, ...args) {
        const previous = this.#queue;
        let releaseSlot;
        this.#queue = new Promise(resolve => { releaseSlot = resolve; });
        try {
            await previous;
            await new Promise(resolve => setTimeout(resolve, 500));
            return await dialogFunction(...args);
        } finally {
            releaseSlot();
        }
    }
}

export const dialogQueue = new DialogManager();
