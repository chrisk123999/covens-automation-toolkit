import {compendiumUtils} from '../utilities/_module.mjs';
import {MenuApp} from './_module.mjs';
export default class SettingsMenu extends MenuApp {
    #menuSettings;
    #save = false;
    static DEFAULT_OPTIONS = {
        actions: {openSubMenu: SettingsMenu.#openSubMenu}
    };
    constructor(key, {namespace = 'cat', langPrefix = 'CAT', subMenus = []} = {}) {
        super([langPrefix + '.Settings.' + key.capitalize() + '.Name', [], 'okCancel', {id: namespace + '-settings-menu-' + key}]);
        this.key = key;
        this.namespace = namespace;
        this.langPrefix = langPrefix;
        this.subMenus = subMenus;
        this.#menuSettings = game.settings.settings.values().filter(s => s.namespace === namespace && s.menu === key && (s.scope !== 'world' || game.user.isGM)).toArray();
    }
    #formatSetting(setting) {
        let entry = {
            name: setting.key,
            label: setting.name,
            hint: setting.hint,
            default: setting.default,
            value: game.settings.get(this.namespace, setting.key)
        };
        const packTypes = {
            monsterCompendiums: 'Actor',
            itemCompendiums: 'Item',
            spellCompendiums: 'Item',
            macroCompendiums: 'Macro'
        };
        const packFilters = {
            itemCompendiums: 'items',
            spellCompendiums: 'spells'
        };
        if (setting.key === 'automationSources') entry.type = 'priority';
        else if (packTypes[setting.key]) {
            entry.type = 'priority';
            entry.packType = packTypes[setting.key];
            if (packFilters[setting.key]) entry.packFilter = packFilters[setting.key];
        } else if (setting.key === 'manualRollsUsers') entry.type = 'users';
        else if (setting.packSelect) {
            const {type, packageTypes, excludePackages = []} = setting.packSelect;
            const packs = game.packs.filter(pack => pack.metadata.type === type && (!packageTypes || packageTypes.includes(pack.metadata.packageType)) && !excludePackages.includes(pack.metadata.packageName));
            entry.type = 'selectOption';
            entry.options = {'': 'None', ...Object.fromEntries(packs.map(pack => [pack.metadata.id, compendiumUtils.getPackLabel(pack)]))};
        }
        else if (setting.choices) {
            entry.type = setting.type === Array ? 'multiSelect' : 'selectOption';
            entry.options = typeof setting.choices === 'function' ? setting.choices() : setting.choices;
        } else if (setting.type === Boolean) entry.type = 'checkbox';
        else if (setting.type === Number) entry.type = 'number';
        return entry;
    }
    #formatSubMenu(key) {
        const prefix = this.langPrefix + '.Settings.' + key.capitalize();
        return {type: 'subMenu', name: key, label: prefix + '.Name', hint: prefix + '.Hint', buttonLabel: prefix + '.Label'};
    }
    /** @this {SettingsMenu} */
    static #openSubMenu(event, target) {
        new SettingsMenu(target.dataset.menu, {namespace: this.namespace, langPrefix: this.langPrefix}).render({force: true});
    }
    async _prepareContext(options) {
        this.inputs = [...this.#menuSettings.map(s => this.#formatSetting(s)).filter(Boolean), ...this.subMenus.map(key => this.#formatSubMenu(key))];
        const context = await super._prepareContext(options);
        if (!context.tabbed) return context;
        context.tab = options?.tab ?? this.inputs[0]?.name;
        return context;
    }
    _onRender(context, options) {
        super._onRender(context, options);
        this.#menuSettings.filter(s => s.visibleWhen).forEach(s => {
            const control = this.element.querySelector(`[name="${s.visibleWhen.key}"]`);
            const group = this.element.querySelector(`[name="${s.key}"]`)?.closest('.form-group');
            if (!control || !group) return;
            const toggle = () => group.hidden = control.value !== s.visibleWhen.value;
            control.addEventListener('change', toggle);
            toggle();
        });
    }
    submit(target) {
        if (target === 'true') this.#save = true;
    }
    async close(options) {
        if (!this.#save) return super.close(options);
        let requiresClientReload = false;
        let requiresWorldReload = false;
        for (const s of this.#menuSettings) {
            if (!(s.key in this.data)) continue;
            const priorValue = JSON.stringify(game.settings.get(this.namespace, s.key));
            await game.settings.set(this.namespace, s.key, this.data[s.key]);
            if (!s.requiresReload || priorValue === JSON.stringify(game.settings.get(this.namespace, s.key))) continue;
            if (s.scope === 'world') requiresWorldReload = true;
            else requiresClientReload = true;
        }
        await super.close(options);
        if (requiresClientReload || requiresWorldReload) await foundry.applications.settings.SettingsConfig.reloadConfirm({world: requiresWorldReload});
    }
}
