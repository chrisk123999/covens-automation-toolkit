import {Logging} from '../lib/_module.mjs';
const fields = foundry.data.fields;
class Scale {
    constructor(source, rules, identifier, data, itemKey) {
        this.source = source;
        this.rules = rules;
        this.identifier = identifier;
        this.data = data;
        this.itemKey = itemKey;
    }
    source;
    rules;
    identifier;
    data;
}
export class RegisteredScales {
    #scaleSchema = new fields.SchemaField({
        source: new fields.StringField({required: true, nullable: false}),
        rules: new fields.StringField({required: true, nullable: false}),
        identifier: new fields.StringField({required: true, nullable: false}),
        itemKey: new fields.StringField({required: true, nullable: false}),
        data: new fields.ObjectField({required: true, nullable: false})
        //data: new fields.SchemaField(dnd5e.dataModels.advancement.scaleValue.ScaleValueConfigurationData.defineSchema(), {required: true, nullable: false})
    });
    #multiScalesSchema = new fields.ArrayField(this.#scaleSchema);
    scales = new Map();
    sources = new Set();
    static #compareScaleID(scale, {rules, source, itemKey}) {
        return (rules === 'all' || scale.rules === 'all' || scale.rules === rules) && (source === 'all' || scale.source === source) && (!itemKey || scale.itemKey === itemKey);
    }
    getScaleByIdentifier(identifier, {rules = 'all', source = 'all', multiple = false, itemKey} = {}) {
        const predicate = scale => RegisteredScales.#compareScaleID(scale, {rules, source, itemKey});
        const list = this.scales.get(identifier) ?? [];
        return multiple ? list.filter(predicate) : list.find(predicate);
    }
    registerScale(data) {
        if (data.classIdentifier) {
            Logging.addEntry(Logging.WARNING, 'Scale.classIdentifier is deprecated. Use Scale.itemKey with a value shaped like `class:cleric`.');
            data.itemKey = `class:${data.classIdentifier}`;
        }
        const validationError = this.#scaleSchema.validate(data);
        if (validationError) {
            Logging.addRegistrationError(data, 'scale', validationError.asError());
            return false;
        }
        const list = this.scales.get(data.identifier);
        const info = `${data.rules} ${data.identifier} from ${data.source} for ${data.itemKey}`;
        if (list?.some(s => RegisteredScales.#compareScaleID(s, data)))
            return Logging.addEntry(Logging.DEBUG, 'Duplicate Scale Skipped: ' + info);
        const scale = new Scale(data.source, data.rules, data.identifier, data.data, data.itemKey);
        if (list) list.push(scale);
        else this.scales.set(data.identifier, [scale]);
        this.sources.add(data.source);
        Logging.addEntry(Logging.DEBUG, 'Scale Registered: ' + info);
    }
    registerScales(data) {
        const validationError = this.#multiScalesSchema.validate(data);
        if (validationError) {
            Logging.addRegistrationError(data, 'scales', validationError.asError());
            return false;
        }
        return data.map(i => this.registerScale(i));
    }
    unregisterScalesBySource(sourceId) {
        let i = 0;
        for (const [identifier, list] of this.scales.entries()) {
            const filtered = list.filter(a => a.source !== sourceId);
            if (filtered.length === list.length) continue;
            i += list.length - filtered.length;
            if (!filtered.length) this.scales.delete(identifier);
            else this.scales.set(identifier, filtered);
        }
        if (i === 0) return;
        this.sources.delete(sourceId);
        Logging.addEntry(Logging.DEBUG, 'All ' + i + ' scales unregistered from source: ' + sourceId);
    }
}
export default {
    Scale,
    RegisteredScales
};