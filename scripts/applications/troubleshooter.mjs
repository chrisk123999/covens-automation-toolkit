import constants from '../lib/constants.mjs';
import Logging from '../lib/logging.mjs';
import Troubleshooter, {SECTIONS} from '../lib/troubleshooter.mjs';
import {automationUtils, dialogUtils, documentUtils, genericUtils} from '../utilities/_module.mjs';
import CatApp from './cat-app.mjs';
import WorldMedkit from './medkit/world.mjs';

const SECTION_PART = {template: 'modules/cat/templates/troubleshooter/section.hbs', scrollable: ['']};
const STATUS = {
    pass: {medkitStatus: constants.MEDKIT_STATUSES.UP_TO_DATE, icon: 'fa-solid fa-circle-check'},
    warn: {medkitStatus: constants.MEDKIT_STATUSES.AVAILABLE, icon: 'fa-solid fa-triangle-exclamation'},
    fail: {medkitStatus: constants.MEDKIT_STATUSES.OUTDATED, icon: 'fa-solid fa-circle-xmark'}
};
const INFO_SECTIONS = ['modules', 'foundry', 'permissions'];
const OPTIONS = ['hideTroubleshooterWarnings', 'exportStripDialog'];
const TRANSFERS = [
    {action: 'exportSettings', label: 'CAT.Troubleshooter.Export.Settings.Label', hint: 'CAT.Troubleshooter.Export.Settings.Hint', button: 'CAT.Troubleshooter.Export.SettingsButton', icon: 'fa-solid fa-file-export'},
    {action: 'importSettings', label: 'CAT.Troubleshooter.Export.ImportSettings.Label', hint: 'CAT.Troubleshooter.Export.ImportSettings.Hint', button: 'CAT.Troubleshooter.Export.ImportSettingsButton', icon: 'fa-solid fa-file-import'}
];

const BASE64 = Object.fromEntries([...'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/'].map((char, index) => [char, index]));
function decodeSegment(segment) {
    const values = [];
    let value = 0;
    let shift = 0;
    for (const char of segment) {
        const digit = BASE64[char];
        value += (digit & 31) << shift;
        if (digit & 32) {
            shift += 5;
        } else {
            values.push(value & 1 ? -(value >> 1) : value >> 1);
            value = 0;
            shift = 0;
        }
    }
    return values;
}
function mapPosition(map, line, column) {
    let source = 0;
    let sourceLine = 0;
    let found;
    for (const [index, mappings] of map.mappings.split(';').slice(0, line).entries()) {
        let generatedColumn = 0;
        for (const segment of mappings.split(',')) {
            if (!segment) continue;
            const values = decodeSegment(segment);
            generatedColumn += values[0];
            if (values.length < 4) continue;
            source += values[1];
            sourceLine += values[2];
            if (index === line - 1 && generatedColumn <= column - 1) found = {source, line: sourceLine + 1};
        }
    }
    return found && {source: map.sources[found.source].replace(/^webpack:\/\/[^/]*\/\.\//, ''), line: found.line, content: map.sourcesContent?.[found.source]};
}
async function resolveFrame(url, line, column) {
    if (!url.endsWith('.js')) {
        const content = await fetch(url).then(response => response.ok ? response.text() : null).catch(() => null);
        return content && {source: new URL(url).pathname, line, content};
    }
    if (!sourceMaps.has(url)) sourceMaps.set(url, fetch(url + '.map').then(response => response.ok ? response.json() : null).catch(() => null));
    const map = await sourceMaps.get(url);
    return map && mapPosition(map, line, column);
}
const sourceMaps = new Map();
const errorSources = new WeakMap();
function errorSource(error) {
    if (!errorSources.has(error)) errorSources.set(error, findSource(error));
    return errorSources.get(error);
}
function sourceLines(file, context = Infinity) {
    const lines = file.content.split('\n');
    const first = Math.max(file.line - 1 - context, 0);
    const shown = lines.slice(first, file.line + context);
    const width = String(first + shown.length).length;
    return {
        location: `${file.source}:${file.line}`,
        lines: shown.map((text, index) => ({number: String(first + index + 1).padStart(width), text, error: first + index + 1 === file.line}))
    };
}
function formatSource(file) {
    const {location, lines} = sourceLines(file);
    return [location, ...lines.map(({number, text, error}) => `${error ? '>>' : '  '} ${number} | ${text}`)].join('\n');
}
function linkUuids(text) {
    const documentID = `(?:${CONST.ALL_DOCUMENT_TYPES.join('|')})\\.[A-Za-z0-9]{16}`;
    const uuids = new RegExp(`\\b(?:Compendium\\.[\\w-]+\\.[\\w-]+\\.)?${documentID}(?:\\.${documentID})*\\b`, 'g');
    return new Handlebars.SafeString(foundry.utils.escapeHTML(text).replace(uuids, uuid => {
        if (!uuid.startsWith('Compendium.') && !fromUuidSync(uuid, {strict: false})) return uuid;
        return `<a draggable="true" data-link data-uuid="${uuid}">${uuid}</a>`;
    }));
}
async function findSource(error) {
    const frames = [...(error.stack ?? '').matchAll(/(https?:\/\/[^\s)]+|<anonymous>):(\d+):(\d+)/g)];
    if (error.code) {
        const frame = frames.find(([, url]) => url === '<anonymous>');
        return {source: 'embedded macro', line: frame ? Number(frame[2]) - 2 : 0, content: error.code};
    }
    let fallback;
    for (const [, url, line, column] of frames) {
        if (!url.includes('/modules/') || url.includes('/modules/cat/scripts/lib/')) continue;
        const file = await resolveFrame(url, Number(line), Number(column));
        if (!file?.content) continue;
        if (file.source.includes('/macros/')) return file;
        fallback ??= file;
    }
    return fallback;
}

export default class TroubleshooterApp extends CatApp {
    #rows = [];
    #sections = {};
    #hooks = [];
    #renderLogs = foundry.utils.debounce(() => this.render({parts: ['logs']}), 250);

    static INITIAL_SIZE = {width: 700, height: 500};

    static DEFAULT_OPTIONS = {
        id: 'cat-troubleshooter',
        classes: ['cat', 'cat-medkit', 'cat-troubleshooter'],
        window: {frame: false, positioned: true, title: 'CAT.Troubleshooter.Title'},
        position: {width: 700, height: 'auto'},
        actions: {
            fixCheck: TroubleshooterApp.#fixCheck,
            fixAll: TroubleshooterApp.#fixAll,
            saveReport: TroubleshooterApp.#saveReport,
            openDiscord: TroubleshooterApp.#openDiscord,
            openMassApply: TroubleshooterApp.#openMassApply,
            exportSettings: TroubleshooterApp.#exportSettings,
            importSettings: TroubleshooterApp.#importSettings,
            startRecording: TroubleshooterApp.#startRecording,
            stopRecording: TroubleshooterApp.#stopRecording
        }
    };

    static PARTS = {
        header: CatApp.HEADER_PART,
        nav: {template: 'modules/cat/templates/medkit/shared/nav.hbs'},
        required: SECTION_PART,
        info: SECTION_PART,
        logs: SECTION_PART,
        options: {template: 'modules/cat/templates/troubleshooter/options.hbs', scrollable: ['']},
        footer: CatApp.FOOTER_PART
    };

    static TABS = {
        sheet: {
            tabs: [
                {id: 'required', icon: 'fa-solid fa-list-check'},
                {id: 'info', icon: 'fa-solid fa-circle-info'},
                {id: 'logs', icon: 'fa-solid fa-scroll'},
                {id: 'options', icon: 'fa-solid fa-sliders'}
            ],
            labelPrefix: 'CAT.Troubleshooter.Sections',
            initial: 'required'
        },
        info: {
            tabs: INFO_SECTIONS.map(id => ({id})),
            labelPrefix: 'CAT.Troubleshooter.Sections',
            initial: 'modules'
        }
    };

    render(options) {
        const existing = foundry.applications.instances.get(this.id);
        if (existing && existing !== this) return existing.render(options);
        return super.render(options);
    }

    get detachable() {
        return true;
    }

    get headerButtons() {
        return [{action: 'openDiscord', icon: 'fa-brands fa-discord', tooltip: 'CAT.Troubleshooter.Discord'}];
    }

    get footerButtons() {
        const fixable = this.#rows.some(row => row.fixable);
        return [
            {type: 'button', action: 'saveReport', label: 'CAT.Troubleshooter.Footer.Save', icon: 'fa-solid fa-floppy-disk', role: fixable ? 'neutral' : 'positive'},
            fixable && {type: 'button', action: 'fixAll', label: 'CAT.Troubleshooter.Footer.FixAll', icon: 'fa-solid fa-wrench', role: 'positive'}
        ].filter(Boolean);
    }

    async _prepareContext(options) {
        const sections = options.parts.some(part => part !== 'logs') ? SECTIONS : ['logs'];
        const rows = await constants.troubleshooter.run({sections});
        this.#rows = [...this.#rows.filter(row => !sections.includes(row.section)), ...rows];
        Object.assign(this.#sections, Object.fromEntries(sections.map(id => [id, this.#prepareSection(id)])));
        const context = await super._prepareContext(options);
        context.tabs = this._prepareTabs('sheet');
        return context;
    }

    #worstStatus(sections) {
        const rows = this.#rows.filter(row => sections.includes(row.section));
        const worst = ['fail', 'warn'].find(status => rows.some(row => row.status === status));
        return worst && STATUS[worst].medkitStatus;
    }

    #prepareSection(id, allRows = this.#rows) {
        const rows = allRows.filter(row => row.section === id).map(row => ({
            ...row,
            ...STATUS[row.status],
            statusLabel: `CAT.Troubleshooter.Status.${row.status}`,
            button: row.fixable ? {action: 'fixCheck', label: row.fixLabel} : row.action && {action: row.action, label: row.actionLabel}
        }));
        return {
            groups: Object.entries(Object.groupBy(rows, row => row.group ?? '')).map(([label, rows]) => ({label, rows: rows.sort((a, b) => (a.order ?? 0) - (b.order ?? 0) || a.label.localeCompare(b.label))})),
            counts: id === 'required' ? ['pass', 'warn', 'fail'].map(status => ({
                status: STATUS[status].medkitStatus,
                label: `CAT.Troubleshooter.Status.${status}`,
                count: rows.filter(row => row.status === status).length
            })) : null
        };
    }

    _prepareTabs(group) {
        const tabs = super._prepareTabs(group);
        for (const [id, tab] of Object.entries(tabs)) tab.status = this.#worstStatus(id === 'info' ? INFO_SECTIONS : [id]);
        return tabs;
    }

    _onRender(context, options) {
        super._onRender(context, options);
        if (!options.isFirstRender) return;
        this.#hooks = ['catLogEntry', 'catRecordEntry'].map(hook => [hook, Hooks.on(hook, this.#renderLogs)]);
        this.element.addEventListener('change', event => {
            const key = event.target.dataset.setting;
            if (key) game.settings.set('cat', key, event.target.checked);
        });
    }

    _onClose(options) {
        super._onClose(options);
        this.#hooks.forEach(([hook, id]) => Hooks.off(hook, id));
    }

    async _preparePartContext(partId, context) {
        const partContext = await super._preparePartContext(partId, context);
        const tab = partContext.tabs[partId];
        switch (partId) {
            case 'required':
                return {...partContext, tab, panels: [{label: tab.label, section: this.#sections[partId]}]};
            case 'logs': {
                const recording = Logging.getRecording();
                const recorder = {active: !!recording && !recording.end, count: recording?.entries.length, discord: constants.DISCORD_URL};
                const rows = this.#sections.logs.groups.flatMap(group => group.rows);
                await Promise.all(rows.map(async row => {
                    for (const key of ['label', 'detail', 'stack']) if (row[key]) row[key] = linkUuids(row[key]);
                    const file = row.error && await errorSource(row.error);
                    if (!file) return;
                    row.source = sourceLines(file, 2);
                    row.source.lines.forEach(line => { line.text = linkUuids(line.text); });
                }));
                return {...partContext, tab, recorder, panels: [{label: tab.label, section: this.#sections[partId]}]};
            }
            case 'info': {
                const subtabs = this._prepareTabs('info');
                return {...partContext, tab, subtabs, panels: INFO_SECTIONS.map(id => ({tab: subtabs[id], label: subtabs[id].label, section: this.#sections[id]}))};
            }
            case 'options':
                return {...partContext, tab, transfers: TRANSFERS, options: OPTIONS.map(key => {
                    const setting = game.settings.settings.get(`cat.${key}`);
                    return {key, name: setting.name, hint: setting.hint, value: game.settings.get('cat', key), disabled: setting.scope === 'world' && !game.user.isGM};
                })};
        }
        return partContext;
    }

    async #reportText() {
        const translations = game.i18n.translations;
        if (game.i18n.lang !== 'en') game.i18n.translations = game.i18n._fallback;
        try {
            return await this.#buildReportText();
        } finally {
            game.i18n.translations = translations;
        }
    }

    async #buildReportText() {
        const rows = await constants.troubleshooter.run({sections: SECTIONS});
        const groups = SECTIONS.flatMap(id => this.#prepareSection(id, rows).groups.map(group => ({...group, id}))).map(group => {
            const rows = group.rows.filter(row => !row.reportHidden);
            if (!rows.length) return '';
            const suffix = group.id === 'settings' && group.rows.some(row => row.reportHidden) ? ` (changed from default)` : '';
            return [
                `== ${[_loc(`CAT.Troubleshooter.Sections.${group.id}`), group.label && _loc(group.label)].filter(Boolean).join(' - ')}${suffix} ==`,
                ...rows.map(row => {
                    const line = `${row.status === 'info' ? '' : `[${row.status.toUpperCase()}] `}${_loc(row.label)}${row.tags?.length ? ` [${row.tags.map(tag => tag.label).join(', ')}]` : ''}${row.detail ? ': ' + row.detail : ''}`;
                    return row.stack ? line + '\n' + row.stack.replace(/^/gm, '    ') : line;
                })
            ].join('\n');
        });
        const recording = await this.#recordingText();
        const macros = await TroubleshooterApp.#macroText();
        const title = ['CAT Troubleshooter', recording && 'Recording', macros && 'Macro Export'].filter(Boolean).join(' + ');
        return [title, ...groups, recording, macros].filter(Boolean).join('\n\n');
    }

    static async #macroText() {
        const macros = await Promise.all(['macroErrors', 'embeddedMacroErrors'].flatMap(store => Object.entries(Logging[store])).map(async ([key, errors]) => {
            const file = await errorSource(errors.at(-1));
            if (!file) return;
            const document = key.includes('.') && fromUuidSync(key, {strict: false});
            const name = document ? `${[document.parent?.name, document.name].filter(Boolean).join(': ')} (${key})` : key;
            return `--- ${name} ---\n${formatSource(file)}`;
        }));
        const found = macros.filter(Boolean);
        return found.length ? ['== Macro Export ==', ...found].join('\n\n') : '';
    }

    async #recordingText() {
        const recording = Logging.getRecording();
        if (!recording?.end) return '';
        const time = timestamp => new Date(timestamp).toLocaleTimeString();
        const items = await Promise.all(recording.items.map(uuid => TroubleshooterApp.#usedItemText(uuid)));
        return [
            `== Recording (${new Date(recording.start).toLocaleDateString()} ${time(recording.start)} - ${time(recording.end)}) ==`,
            ...items,
            ...recording.entries.map(entry => `${time(entry.time)} [${entry.type}] ${entry.message}`)
        ].join('\n');
    }

    static async #usedItemText(uuid) {
        const item = await fromUuid(uuid);
        if (!item) return `Used: ${uuid}`;
        const automation = automationUtils.getCurrentAutomation(item);
        const status = Object.keys(constants.automationStatus).find(key => constants.automationStatus[key] === automationUtils.getAutomationStatus(item));
        const issues = await automationUtils.getDataIssues(item);
        const embedded = item.flags.cat?.embeddedMacros?.length;
        const generics = Object.values(automationUtils.getAllGenericConfigs(item)).flatMap(Object.keys);
        return [
            `Used: ${item.actor ? item.actor.name + ': ' : ''}${item.name} (${uuid})`,
            `    Status: ${status}`,
            automation && `    ${automationUtils.getSourceName(automation.source)} ${automation.identifier} ${documentUtils.getVersion(item) ?? '-'} / ${automation.version} [${automation.rules}]`,
            issues.length && `    Differs from source: ${issues.join(', ')}`,
            embedded && `    Embedded macros: ${embedded}`,
            generics.length && `    Generic features: ${generics.join(', ')}`
        ].filter(Boolean).join('\n');
    }

    /** @this {TroubleshooterApp} */
    static async #fixCheck(event, target) {
        if (await constants.troubleshooter.fix(this.#rows.filter(row => row.id === target.dataset.checkId))) this.render();
    }

    /** @this {TroubleshooterApp} */
    static async #fixAll() {
        if (await constants.troubleshooter.fix(this.#rows)) this.render();
    }

    /** @this {TroubleshooterApp} */
    static async #saveReport() {
        let attached;
        const hook = Hooks.on('renderDialogApp', (dialog, element) => {
            const zone = element.querySelector('.cat-troubleshooter-drop');
            if (!zone) return;
            element.addEventListener('dragover', event => event.preventDefault());
            element.addEventListener('drop', async event => {
                event.preventDefault();
                const uuid = foundry.applications.ux.TextEditor.implementation.getDragEventData(event)?.uuid;
                const document = uuid && await fromUuid(uuid);
                if (!['Actor', 'Item'].includes(document?.documentName)) return;
                attached = document;
                zone.textContent = document.name;
                zone.classList.add('attached');
            });
        });
        const content = `<div class="cat-troubleshooter-drop">${_loc('CAT.Troubleshooter.Save.Drop')}</div>`;
        const selection = await dialogUtils.confirm('CAT.Troubleshooter.Save.Title', content, {buttons: 'okCancel', timer: false});
        Hooks.off('renderDialogApp', hook);
        if (!selection) return;
        foundry.utils.saveDataToFile(await this.#reportText(), 'text/plain', `cat-troubleshooter-${genericUtils.dateStamp()}.txt`);
        if (attached) documentUtils.exportDocument(attached, {automation: true});
        genericUtils.notify('CAT.Troubleshooter.Save.Saved');
    }

    /** @this {TroubleshooterApp} */
    static #startRecording() {
        Logging.startRecording();
        this.render({parts: ['logs']});
    }

    /** @this {TroubleshooterApp} */
    static async #stopRecording() {
        Logging.stopRecording();
        this.render({parts: ['logs']});
        const filename = `cat-troubleshooter-recording-${genericUtils.dateStamp()}.txt`;
        foundry.utils.saveDataToFile(await this.#reportText(), 'text/plain', filename);
        genericUtils.notify('CAT.Troubleshooter.Recording.Saved', {format: {filename}, permanent: true});
    }

    /** @this {TroubleshooterApp} */
    static async #openDiscord() {
        await game.clipboard.copyPlainText(await this.#reportText());
        genericUtils.notify('CAT.Troubleshooter.Copied');
        this.element.ownerDocument.defaultView.open(constants.DISCORD_URL, '_blank');
    }

    /** @this {TroubleshooterApp} */
    static #openMassApply() {
        new WorldMedkit().render({force: true});
    }

    /** @this {TroubleshooterApp} */
    static #exportSettings() {
        const settings = Object.fromEntries(Troubleshooter.exportableSettings().map(setting => [`${setting.namespace}.${setting.key}`, game.settings.get(setting.namespace, setting.key)]));
        foundry.utils.saveDataToFile(JSON.stringify(settings, null, 2), 'application/json', `cat-settings-${genericUtils.dateStamp()}.json`);
        genericUtils.notify('CAT.Troubleshooter.Export.Exported');
    }

    /** @this {TroubleshooterApp} */
    static #importSettings() {
        const input = this.element.ownerDocument.createElement('input');
        input.type = 'file';
        input.accept = '.json';
        input.addEventListener('change', async () => {
            const data = JSON.parse(await foundry.utils.readTextFromFile(input.files[0]));
            const settings = new Map(Troubleshooter.exportableSettings().map(setting => [`${setting.namespace}.${setting.key}`, setting]));
            const entries = Object.entries(data).map(([id, value]) => [settings.get(id) ?? settings.get('cat.' + id), value]).filter(([setting]) => setting && (game.user.isGM || setting.scope !== 'world'));
            if (!await dialogUtils.confirm('CAT.Troubleshooter.Export.ImportTitle', 'CAT.Troubleshooter.Export.ImportContent', {timer: false})) return;
            for (const [setting, value] of entries) await game.settings.set(setting.namespace, setting.key, value);
            genericUtils.notify('CAT.Troubleshooter.Export.Imported', {format: {count: entries.length}});
            await foundry.applications.settings.SettingsConfig.reloadConfirm({world: true});
        });
        input.click();
    }
}
