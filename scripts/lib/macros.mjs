import {constants, Logging} from '../lib/_module.mjs';
import {documentUtils, itemUtils} from '../utilities/_module.mjs';
const fields = foundry.data.fields;
export class RegisteredMacros {
    #macrosSchema;
    #multiMacrosSchema;
    #passes;
    version = 0;
    constructor() {
        this.fnMacros = new Map();
        this.overwriteMacros = new Map();
        const makeEventGroup = () => new fields.ArrayField(new fields.ObjectField(), {required: false, nullable: true});
        this.#macrosSchema = new fields.SchemaField({
            source: new fields.StringField({required: true, nullable: false}),
            rules: new RulesField({required: true}),
            identifier: new fields.StringField({required: true, nullable: false}),
            generic: new fields.BooleanField({required: false, nullable: false}),
            label: new fields.StringField({required: false}),
            category: new fields.StringField({required: false}),
            ...constants.triggerTypes.reduce((schema, trigger) => (schema[trigger] = makeEventGroup(), schema), {}),
            genericConfig: new fields.ObjectField({required: false, nullable: false}),
            documents: new fields.ArrayField(new fields.StringField({required: true, nullable: false}), {required: false})
        });
        this.#multiMacrosSchema = new fields.ArrayField(this.#macrosSchema);
    }
    #makeMacroKey(source, identifier, rules) {
        return source + '|' + identifier + '|' + rules;
    }
    #getMacroByKey(source, identifier, rules) {
        const key = this.#makeMacroKey(source, identifier, rules);
        let fnMacro = this.overwriteMacros.get(key) ?? this.fnMacros.get(key);
        if (!fnMacro && rules !== 'all') {
            const allKey = this.#makeMacroKey(source, identifier, 'all');
            fnMacro = this.overwriteMacros.get(allKey) ?? this.fnMacros.get(allKey);
        }
        return fnMacro;
    }
    hasPass(type, pass) {
        if (!this.#passes) {
            this.#passes = new Map();
            [this.fnMacros, this.overwriteMacros].forEach(map => map.forEach(fnMacro => {
                Object.entries(fnMacro.macros).forEach(([key, list]) => {
                    if (!this.#passes.has(key)) this.#passes.set(key, new Set());
                    list.forEach(macro => this.#passes.get(key).add(macro.pass));
                });
            }));
        }
        return !!this.#passes.get(type)?.has(pass);
    }
    getFnMacros(source, rules, identifier, type, pass) {
        const fnMacro = this.#getMacroByKey(source, identifier, rules);
        if (!fnMacro) return;
        if (!fnMacro.macros[type]?.length) return;
        const macros = fnMacro.macros[type].filter(i => i.pass === pass);
        if (!macros.length) return;
        return {
            source,
            rules,
            identifier,
            macros,
            generic: fnMacro.generic ?? false
        };
    }
    getMasteryMacroData(document, type) {
        if (document.documentName !== 'Item' || document.type !== 'weapon' || !document.system.mastery) return;
        const fnMacro = this.#getMacroByKey('mastery', document.system.mastery, 'all');
        if (!fnMacro || (type && !fnMacro.macros[type]?.length) || !itemUtils.canUseMastery(document)) return;
        return {source: 'mastery', rules: 'all', identifier: document.system.mastery};
    }
    getAllMacros({genericOnly = false, documentType} = {}) {
        const uniqueMacros = new Map();
        this.fnMacros.forEach((macro, key) => uniqueMacros.set(key, macro));
        this.overwriteMacros.forEach((macro, key) => uniqueMacros.set(key, macro));
        const result = [];
        uniqueMacros.forEach(macro => {
            if (!!macro.generic === genericOnly) {
                if (documentType && !macro.documents?.includes(documentType)) return;
                result.push(macro);
            }
        });
        return result;
    }
    registerFnMacro(data, overwrite = false) {
        const cleaned = this.#macrosSchema.clean(data, {prune: false});
        const validationError = this.#macrosSchema.validate(cleaned);
        if (validationError) {
            Logging.addRegistrationError(cleaned, 'macro', validationError.asError());
            return false;
        }
        const fnMap = !overwrite ? this.fnMacros : this.overwriteMacros;
        const fnMacro = new FnMacro(cleaned.source, cleaned.identifier, cleaned.rules, cleaned);
        const key = this.#makeMacroKey(cleaned.source, cleaned.identifier, cleaned.rules);
        fnMap.set(key, fnMacro);
        this.#invalidate();
        return fnMacro;
    }
    #invalidate() {
        this.#passes = undefined;
        this.version++;
    }
    clearOverwrites() {
        this.overwriteMacros.clear();
        this.#invalidate();
    }
    registerFnMacros(data = [], overwrite = false) {
        const validationError = this.#multiMacrosSchema.validate(data);
        if (validationError) {
            Logging.addRegistrationError(data, 'macro', validationError.asError());
            return false;
        }
        return data.map(i => this.registerFnMacro(i, overwrite));
    }
    getGenericConfigValue(document, source, identifier, key, {rules} = {}) {
        const value = document.flags.cat?.genericConfig?.[source]?.[identifier]?.[key];
        if (value != undefined) return value;
        rules ??= documentUtils.getRules(document);
        const macro = this.#getMacroByKey(source, identifier, rules);
        return macro?.genericConfig?.[key]?.default;
    }
}
class FnMacro {
    constructor(source, identifier, rules, {generic, label, category, genericConfig, documents, ...triggers} = {}) {
        this.source = source;
        this.identifier = identifier;
        this.rules = rules;
        this.generic = generic;
        this.label = label;
        this.category = category;
        this.genericConfig = genericConfig;
        this.documents = documents;
        this.macros = {};
        for (const [key, list] of Object.entries(triggers)) {
            if (!list?.length) continue;
            if (!constants.triggerTypes.has(key)) continue;
            this.macros[key] = list;
        }
    }
    get flagData() {
        const entry = {
            source: this.source,
            identifier: this.identifier,
            rules: this.rules
        };
        const flags = {};
        for (const [event, triggers] of Object.entries(this.macros)) {
            if (triggers && triggers.length > 0) {
                flags[event] = [entry];
            }
        }
        return flags;
    }
}
class RulesField extends fields.StringField {
    static get _defaults() {
        return Object.assign(super._defaults, {
            choices: constants.rules,
            validationError: 'is not a valid ruleset. Use one of: ' + Object.values(constants.rules).join(', ')
        });
    }
    _validateType(value, _options) {
        if (!this._isValidChoice(value)) throw new Error(value + ' ' + this.validationError);
    }
    _isValidChoice(value){
        return !!this.choices[value];
    }
}
export default {
    RegisteredMacros
};
