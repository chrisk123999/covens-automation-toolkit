/** @import {CompendiumCollection} from '@client/documents/collections/_module.mjs' */
import {Logging} from '../lib/_module.mjs';
import {documentUtils, genericUtils, itemUtils} from '../utilities/_module.mjs';
const fields = foundry.data.fields;
const defaultIdentifier = /^(new-)?(background|class|consumable|container|equipment|facility|feature|item|loot|renown|species|spell|subclass|tool|weapon)(-\d+)?$/;

/**
 * @typedef {Object} AutomationData
 * @property {string} source
 * @property {'2014'|'2024'} rules
 * @property {string} version
 * @property {string} uuid
 * @property {AutomationConfig[]} [config]
 * @property {string} [notes]
 * @property {string} [sourceType] The key for an advancement source that would grant this document, e.g. 'class:cleric'.
 * @property {string[]} [aliases] Other identifiers this automation also matches, e.g. the SRD's identifier for the same feature.
 * @property {object} [scales] Provide advancement scale data.
 * @property {string} [type] Override the document type.
 * @property {string} [featType] The feat's `system.type.value`. Keeps class automations off monster features and monster automations off other feats.
  */

// TODO: More fully document
/**
 * @typedef {Object} AutomationConfig
 * @property {string} key
 * @property {string|boolean|null|number|string[]} default
 * @property {string} label
 * @property {string} type
 * @property {string} [i18nOption]
 * @property {string} [category]
 */

class Automation {
    constructor(source, rules, identifier, uuid, version, {config = {}, notes, monsterIdentifier, scales, type, featType, sourceType, aliases} = {}) {
        this.source = source;
        this.rules = rules;
        this.identifier = identifier;
        this.version = version;
        this.uuid = uuid;
        this.config = config;
        this.notes = notes;
        this.monsterIdentifier = monsterIdentifier;
        this.scales = scales;
        this.type = type;
        this.featType = featType;
        this.sourceType = sourceType;
        this.aliases = aliases;
    }

    /**
     * @type {string}
     */
    source;

    /**
     * @type {'2014'|'2024'|'all'}
     */
    rules;

    /**
     * @type {string}
     */
    identifier;

    /**
     * @type {string}
     */
    version;

    /**
     * @type {string}
     */
    uuid;

    /**
     * @type {AutomationConfig[]}
     */
    config;

    /**
     * @type {string}
     */
    notes;

    /**
     * @type {string}
     */
    monsterIdentifier;

    /**
     * @type {array}
     */
    scales;

    /**
     * @type {string}
     */
    type;

    /**
     * @type {string}
     */
    featType;

    /**
     * @type {string}
     */
    sourceType;

    /**
     * @type {string[]}
     */
    aliases;

    async getDocument() {
        return await fromUuid(this.uuid);
    }
    getConfigValue(key) {
        return this.config?.[key]?.default;
    }
}

export class RegisteredAutomations {
    #automationsSchema = new fields.SchemaField({
        source: new fields.StringField({required: true, nullable: false}),
        rules: new fields.StringField({required: true, nullable: false}),
        identifier: new fields.StringField({required: true, nullable: false}),
        version: new fields.StringField({required: true, nullable: false}),
        uuid: new fields.StringField({required: true, nullable: false}),
        config: new fields.ObjectField({required: false, nullable: false}),
        notes: new fields.StringField({required: false, nullable: false}),
        monsterIdentifier: new fields.StringField({required: false, nullable: false}),
        scales: new fields.ArrayField(new fields.ObjectField({required: true, nullable: false}), {required: false}),
        type: new fields.StringField({required: false, nullable: false}),
        featType: new fields.StringField({required: false, nullable: false}),
        sourceType: new fields.StringField({required: false, nullable: false}),
        aliases: new fields.ArrayField(new fields.StringField({required: true, nullable: false}), {required: false})
    });
    #multiAutomationsSchema = new fields.ArrayField(this.#automationsSchema);

    /**
     * @type {Map<string, Automation>}
     */
    automations = new Map();

    /**
     * @type {Set<string>}
     */
    sources = new Set();

    /**
     * @type {Map<string, Set<string>>|undefined}
     */
    #aliases;

    /**
     * The aliases of every automation registered under an identifier.
     * @param {string} identifier
     * @returns {Set<string>}
     */
    getAliases(identifier) {
        this.#aliases ??= [...this.automations.values()].reduce((map, automation) => {
            if (!automation.aliases?.length) return map;
            if (!map.has(automation.identifier)) map.set(automation.identifier, new Set());
            automation.aliases.forEach(alias => map.get(automation.identifier).add(alias));
            return map;
        }, new Map());
        return this.#aliases.get(identifier) ?? new Set();
    }

    /**
     * @type {Object}
     */
    sourceNames = {};

    /**
     * Options each module registered its automations with, so a re-enabled source can register again.
     * @type {Map<string, object>}
     */
    moduleRegistrations = new Map();

    /**
     * Whether catReady has run, so every module has had its chance to register.
     * @type {boolean}
     */
    ready = false;

    /**
     * Module registrations still loading their compendiums.
     * @type {Set<Promise>}
     */
    pending = new Set();

    /**
     * Whether a package registered with CAT as an automation module, enabled or not.
     * @param {string} packageName Module id.
     * @returns {boolean}
     */
    isAutomationModule(packageName) {
        return this.moduleRegistrations.has(packageName) || packageName in this.sourceNames || this.sources.has(packageName);
    }

    /**
     * Get the registered Automation (or Automations), if any, by identifier & other criteria
     * @param {string} identifier                           The identifier of the automation
     * @param {object} [options={}]                         Additional options
     * @param {'all'|'2014'|'2024'} [options.rules='all']   The ruleset of the automation
     * @param {string} [options.source='all']               The source of the automation
     * @param {boolean} [options.multiple=false]            Whether to return all matching automations or only one
     * @param {string} [options.monsterIdentifier]          Match using a monster identifier as well. Monster-specific automations never match without it
     * @param {string} [options.type]                       The item type to get automation(s) for
     * @param {string} [options.featType]                   The item's `system.type.value`, or 'class' on an NPC with class levels
     * @param {string} [options.sourceType]                 A key representing the advancement source for the item, if any, e.g. 'class:cleric'
     * @param {string[]} [options.excludeSources]           Which sources to exclude from consideration, if any
     * @returns {Automation[]|Automation|undefined}
     */
    getAutomationByIdentifier(identifier, {rules = 'all', source = 'all', multiple = false, monsterIdentifier, type, featType, sourceType, excludeSources = []} = {}) {
        if (defaultIdentifier.test(identifier)) return multiple ? [] : undefined;
        const predicate = automation => {
            if (automation.identifier !== identifier && !automation.aliases?.includes(identifier)) return false;
            if (rules !== 'all' && automation.rules !== 'all' && automation.rules !== rules) return false;
            if (source !== 'all' && automation.source !== source) return false;
            if (excludeSources.includes(automation.source)) return false;
            if (automation.monsterIdentifier && automation.monsterIdentifier !== monsterIdentifier) return false;
            const weaponAsMonsterFeature = type === 'weapon' && !!monsterIdentifier && automation.type === 'feat' && automation.featType === 'monster' && (featType === 'natural' || !!automation.monsterIdentifier);
            if (type && type !== automation.type && !weaponAsMonsterFeature) return false;
            if (monsterIdentifier && featType !== 'class' && automation.featType === 'class') return false;
            if (featType && featType !== 'monster' && automation.featType === 'monster' && !weaponAsMonsterFeature) return false;
            if (sourceType && automation.sourceType && automation.sourceType !== sourceType && !sourceType.startsWith(automation.sourceType + '-')) return false;
            return true;
        };
        const isMonsterMatch = automation => !!monsterIdentifier && automation.monsterIdentifier === monsterIdentifier;
        if (multiple) {
            const results = [];
            for (const automation of this.automations.values()) {
                if (predicate(automation)) results.push(automation);
            }
            return results.some(isMonsterMatch) ? results.filter(isMonsterMatch) : results;
        }
        const matches = [...this.automations.values()].filter(predicate);
        const candidates = matches.some(isMonsterMatch) ? matches.filter(isMonsterMatch) : matches;
        return candidates.find(automation => !!automation.sourceType === !!sourceType) ?? candidates[0];
    }

    /**
     * Get the groups of automations from one source that match the same items
     * @returns {Automation[][]}
     */
    getAmbiguousAutomations() {
        const groups = Map.groupBy(this.automations.values(), ({source, rules, identifier, type, featType, monsterIdentifier, sourceType}) =>
            [source, rules, identifier, type, ['class', 'monster'].includes(featType) ? featType : '', monsterIdentifier, sourceType].join('|'));
        return [...groups.values()].filter(group => group.length > 1);
    }

    /**
     * Register a single automation
     * @param {AutomationData} data
     */
    registerAutomation(data) {
        const validationError = this.#automationsSchema.validate(data);
        if (validationError) {
            Logging.addRegistrationError(data, 'automation', validationError.asError());
            return false;
        }
        if (defaultIdentifier.test(data.identifier)) {
            Logging.addRegistrationError(data, 'automation', new Error(`${data.uuid} from ${data.source} still has the default identifier "${data.identifier}" and was not registered. Give the item its own identifier.`));
            return false;
        }
        const automation = new Automation(data.source, data.rules, data.identifier, data.uuid, data.version, {
            config: data.config,
            notes: data.notes,
            monsterIdentifier: data.monsterIdentifier,
            scales: data.scales,
            type: data.type,
            featType: data.featType,
            sourceType: data.sourceType,
            aliases: data.aliases
        });
        this.automations.set(data.uuid, automation);
        this.#aliases = undefined;
        this.sources.add(data.source);
        Logging.addEntry(Logging.DEBUG, 'Automation Registered: ' + data.identifier + ' from ' + data.source + ' with version ' + data.version);
        return true;
    }

    /**
     * Register multiple automations
     * @param {AutomationData[]} data
     */
    registerAutomations(data) {
        const validationError = this.#multiAutomationsSchema.validate(data);
        if (validationError) {
            Logging.addRegistrationError(data, 'automation', validationError.asError());
            return false;
        }
        return data.map(i => this.registerAutomation(i));
    }

    /**
     * Get the value of a config key for a given document
     * @param {foundry.abstract.Document} document
     * @param {string} key
     */
    getConfigValue(document, key) {
        /** @type {AutomationConfig['default']|undefined} */
        const value = document.flags.cat?.config?.[key];
        if (value != undefined) return value;
        /** @type {Automation|undefined} */
        const automation = this.getAutomationByIdentifier(documentUtils.getIdentifier(document), {
            rules: documentUtils.getRules(document),
            source: documentUtils.getSource(document),
            sourceType: itemUtils.getAdvancementSourceKey(document),
            monsterIdentifier: documentUtils.getMonsterIdentifier(document),
            featType: documentUtils.getMatchFeatType(document)
        });
        return automation?.config?.[key]?.default;
    }

    /**
     * Build the registration data of a compendium document or index entry
     * @param {foundry.abstract.Document|object} document
     * @param {string} source                   The source id for the automation
     * @param {object} [options={}]             Additional options
     * @param {string} [options.documentType]   The document's type, required for index entries
     * @returns {AutomationData}
     */
    getAutomationData(document, source, {documentType = document.documentName} = {}) {
        return {
            rules: documentUtils.getRules(document, {documentType}),
            sourceType: itemUtils.getAdvancementSourceKey(document),
            aliases: document.flags?.cat?.automation?.aliases,
            monsterIdentifier: document.flags?.cat?.automation?.monsterIdentifier,
            version: documentUtils.getVersion(document) || '0',
            uuid: document.uuid,
            type: document.type,
            featType: document.system?.type?.value,
            identifier: documentUtils.getIdentifier(document, {documentType}),
            source
        };
    }

    /**
     * @callback FetchAutomationInfo
     * @param {foundry.abstract.Document} document
     * @param {AutomationData} defaults Not mutable, return changes from your callback instead.
     * @returns {AutomationData}
     */

    /**
     * Register a compendium pack of documents with automations
     * @param {CompendiumCollection} pack                         The compendium pack of documents to register as automations
     * @param {object} [options={}]                               Additional options
     * @param {string} [options.source]                           The source id for the automations
     * @param {FetchAutomationInfo} [options.infoFetcherCallback] Provide additional automation info or override defaults. See {@link FetchAutomationInfo}.
     */
    async registerAutomationCompendium(pack, {source = pack.metadata.packageName, infoFetcherCallback} = {}) {
        const index = await pack.getIndex({fields: ['system.identifier', 'system.source', 'system.type.value', 'flags.cat.automation', 'type']});
        const documentType = pack.metadata.type;
        Logging.group('Automation Compendium Registered: ' + pack.metadata.label + ' (' + pack.metadata.packageName + ')');
        const results = index.map(document => {
            const defaults = this.getAutomationData(document, source, {documentType});
            const data = infoFetcherCallback ? genericUtils.mergeObject(defaults, infoFetcherCallback(document, genericUtils.duplicate(defaults))) : defaults;
            if (!(data.type in (CONFIG[documentType]?.dataModels ?? {}))) return false;
            return this.registerAutomation(data);
        });
        Logging.groupEnd();
        return results;
    }

    /**
     * Register multiple compendium packs of documents with automations, with those packs being provided by the given module ID
     * @param {string} id                                         The id of the module to register the compendium packs of
     * @param {object} [options={}]                               Additional options
     * @param {string[]} [options.ignoredPackIds=[]]              A list of compendium pack IDs to ignore and not register
     * @param {FetchAutomationInfo} [options.infoFetcherCallback] Provide additional automation info or override defaults. See {@link FetchAutomationInfo}.
     */
    registerAutomationModule(id, options) {
        const registration = this.#registerAutomationModule(id, options).finally(() => this.pending.delete(registration));
        this.pending.add(registration);
        return registration;
    }
    async #registerAutomationModule(id, {ignoredPackIds = [], infoFetcherCallback} = {}) {
        const module = game.modules.get(id);
        if (!module?.active) return false;
        this.moduleRegistrations.set(id, {ignoredPackIds, infoFetcherCallback});
        if (game.settings.get('cat', 'automationSources')[id]?.enabled === false) return false;
        Logging.group('Automation Module Registered: ' + module.title);
        const itemPacks = module.packs.filter(pack => pack.type === 'Item' && !ignoredPackIds.includes(pack.id));
        if (!itemPacks.size) return;
        const results = await Promise.all(itemPacks.map(async data => {
            const pack = game.packs.get(data.id);
            if (!pack) return false;
            return await this.registerAutomationCompendium(pack, {source: id, infoFetcherCallback});
        }));
        Logging.groupEnd();
        return results;
    }
    registerSourceName(id, name) {
        if (!id || !name) return;
        this.sourceNames[id] = name;
    }
    getSourceName(id) {
        return this.sourceNames[id] ?? id;
    }
    unregisterAutomationsBySource(source) {
        const initialSize = this.automations.size;
        for (const [uuid, automation] of this.automations.entries()) {
            if (automation.source === source) this.automations.delete(uuid);
        }
        this.#aliases = undefined;
        if (this.automations.size !== initialSize) {
            this.sources.delete(source);
            Logging.addEntry(Logging.DEBUG, 'Unregistered all automations from source: ' + source);
        }
    }
    unregisterAutomation(source, identifier, rules) {
        const initialSize = this.automations.size;
        for (const [uuid, automation] of this.automations.entries()) {
            if (automation.source === source && automation.identifier === identifier && automation.rules === rules) {
                this.automations.delete(uuid);
            }
        }
        this.#aliases = undefined;
        if (this.automations.size !== initialSize) {
            Logging.addEntry(Logging.DEBUG, 'Unregistered automation: ' + identifier + ' from ' + source + ' (' + rules + ')');
        }
    }
    unregisterUuid(uuid) {
        if (this.automations.delete(uuid)) {
            this.#aliases = undefined;
            Logging.addEntry(Logging.DEBUG, 'Unregistered automation with uuid: ' + uuid);
        }
    }
}
export default {
    Automation,
    RegisteredAutomations
};
