import {activityUtils, genericUtils, itemUtils} from '../utilities/_module.mjs';
import constants from './constants.mjs';

const fields = foundry.data.fields;
const RESULTS = {
    PASS: true,
    FAIL: false,
    FORCE_PASS: 'force',
    FORCE_FAIL: 'force-fail'
};
const TYPES = {};

const mapKeyKey = config => Object.entries(config).reduce((acc, [key, _]) => (acc[key] = key, acc), {});
const mapKeyLabel = config => Object.entries(config).reduce((acc, [key, value]) => (acc[key] = value.label, acc), {});
const mapValueLabel = config => Object.entries(config).reduce((acc, [_, {value, label}]) => (acc[value] = label, acc), {});

class AttributeRestriction {

    #type;
    #choices;
    #evaluate;
    #canInvert;
    #canRequireAll;
    #propertyPath;

    constructor({type, evaluate, choices, canInvert, canRequireAll, propertyPath}) {
        this.#type = type;
        this.#choices = choices;
        this.#evaluate = evaluate;
        this.#canInvert = canInvert;
        this.#propertyPath = propertyPath;
        this.#canRequireAll = canRequireAll;
    }

    get type() {
        return this.#type;
    }

    get schema() {
        const data = {
            value: new fields.ArrayField(new fields.StringField({choices: this.#choices}))
        };
        if (this.#canRequireAll) data.requireAll = new fields.BooleanField({required: true, initial: false});
        if (this.#canInvert) data.invert = new fields.BooleanField({required: true, initial: false});
        return new fields.SchemaField(data, {required: false});
    }

    evaluate(restriction, context) {
        if (!restriction.value?.length) return true;
        context.propertyPath = this.#propertyPath;
        const result = this.#evaluate(restriction, context);
        if (result == RESULTS.FORCE_PASS) return true;
        if (result == RESULTS.FORCE_FAIL) return false;
        return restriction.invert ? !result : result;
    }
}

function registerRestriction(config) {
    TYPES[config.type] = new AttributeRestriction(config);
}

function checkList({value, requireAll}, {data, item, propertyPath}) {
    data ??= genericUtils.getProperty(item, propertyPath);
    if (data === undefined) return RESULTS.FORCE_FAIL;
    if (data instanceof Set) {
        return requireAll ? value.every(v => data.has(v)) : value.some(v => data.has(v));
    }
    if (Array.isArray(data)) {
        return requireAll ? value.every(v => data.includes(v)) : value.some(v => data.includes(v));
    }
    if (typeof value[0] === 'string') data = String(data);
    return value.includes(data);
}

registerRestriction({
    type: 'Identifier',
    evaluate: ({value: ids}, {identifier, activityIdentifier, partIndex}) => {
        return ids.some(id => {
            let [itemID, activityID, idx = 0] = id.split('|').map(i => i.trim());
            if (itemID !== identifier) return false;
            if (activityID && activityID !== activityIdentifier) return false;
            if (idx === 'all' || !activityID?.length) return true;
            return idx == partIndex;
        });
    }
});

const ITEM_TYPES = ['consumable', 'equipment' ,'feat', 'loot', 'spell', 'tool', 'weapon'];
registerRestriction({
    type: 'Type',
    propertyPath: 'type',
    canInvert: true,
    choices: () => ITEM_TYPES.reduce((acc, key) => (acc[key] = _loc(CONFIG.Item.typeLabels[key]), acc), {}),
    evaluate: (config, context) => {
        const spellFeature = context.data === undefined && context.item?.type !== 'spell' && itemUtils.isSpell(context.item);
        return checkList(config, spellFeature ? {...context, data: new Set([context.item.type, 'spell'])} : context);
    }
});

registerRestriction({
    type: 'Property',
    propertyPath: 'system.properties',
    canRequireAll: true,
    canInvert: true,
    choices: () => mapKeyLabel(CONFIG.DND5E.itemProperties),
    evaluate: checkList
});

registerRestriction({
    type: 'School',
    propertyPath: 'system.school',
    canInvert: true,
    choices: () => mapKeyLabel(CONFIG.DND5E.spellSchools),
    evaluate: checkList
});

registerRestriction({
    type: 'Level',
    propertyPath: 'system.level',
    canInvert: true,
    choices: () => CONFIG.DND5E.spellLevels,
    evaluate: checkList
});

registerRestriction({
    type: 'Ability',
    propertyPath: 'system.ability',
    canInvert: true,
    choices: () => mapKeyLabel(CONFIG.DND5E.abilities),
    evaluate: checkList
});

registerRestriction({
    type: 'Method',
    propertyPath: 'system.method',
    canInvert: true,
    choices: () => mapKeyLabel(CONFIG.DND5E.spellcasting),
    evaluate: checkList
});

registerRestriction({
    type: 'DamageType',
    canInvert: true,
    choices: () => mapKeyLabel(CONFIG.DND5E.damageTypes),
    evaluate: (restriction, {damage}) => {
        if (!damage) return RESULTS.FORCE_FAIL;
        return checkList(restriction, {data: damage.types || [damage.type]});
    }
});

registerRestriction({
    type: 'WeaponType',
    propertyPath: 'system.type.value',
    canInvert: true,
    choices: () => CONFIG.DND5E.weaponTypes,
    evaluate: checkList
});

registerRestriction({
    type: 'BaseItem',
    propertyPath: 'system.type.baseItem',
    canInvert: true,
    choices: () => mapKeyKey(CONFIG.DND5E.weaponIds),
    evaluate: checkList
});

registerRestriction({
    type: 'DamagePart',
    choices: () => ({
        1: _loc('CAT.MEDKIT.DocProps.Restrictions.DamagePart.Base'),
        2: _loc('CAT.MEDKIT.DocProps.Restrictions.DamagePart.First'),
        4: _loc('CAT.MEDKIT.DocProps.Restrictions.DamagePart.Second'),
        8: _loc('CAT.MEDKIT.DocProps.Restrictions.DamagePart.Third')
    }),
    evaluate: (restriction, context) => {
        for (const part of restriction.value)
            context.allowedDamageParts |= part;
        return RESULTS.FORCE_PASS;
    }
});

registerRestriction({
    type: 'Armor',
    canInvert: true,
    canRequireAll: true,
    choices: () => ({
        ...CONFIG.DND5E.armorTypes,
        unarmored: _loc('DND5E.ARMORCLASS.Calculation.Unarmored')
    }),
    evaluate: ({value, requireAll}, {actor}) => {
        if (!actor.system.attributes?.ac) return RESULTS.FORCE_FAIL;
        let shield, armor;
        for (const e of actor.itemTypes.equipment) {
            if (!e.system.equipped) continue;
            const type = e.system.type.value;
            if (!(type in CONFIG.DND5E.armorTypes)) continue;
            if (type === 'shield') shield = true;
            else armor ??= type;
            if (shield && armor) break;
        }
        for (const requirement of value) {
            let matches = false;
            switch (requirement) {
                case 'shield': matches = shield; break;
                case 'natural':
                case 'unarmored': matches = armor === undefined; break;
                default: matches = armor === requirement; break;
            }
            if (requireAll && !matches) return RESULTS.FAIL;
            if (!requireAll && matches) return RESULTS.PASS;
        }
        return requireAll;
    }
});

registerRestriction({
    type: 'MinimumBaseRange',
    evaluate: ({value}, {activity, item, sourceItem}) => {
        const range = activity?.range ?? item?.system?.range;
        if (!range) return RESULTS.FORCE_FAIL;
        if (!value.length) return RESULTS.PASS;
        const data = (activity ?? item).getRollData();
        const val = (activity ? activityUtils.getRange(activity) : itemUtils.getRange(item).value) || (item.type === 'weapon' ? 5 : 0);
        const formula = dnd5e.utils.replaceFormulaData(value[0], data, {item: sourceItem, property: _loc('DND5E.RANGE.FIELDS.range.value.label')});
        const min = new Roll(formula).evaluateSync().total;
        return val >= min;
    }
});

registerRestriction({
    type: 'RangeUnits',
    canInvert: true,
    choices: () => mapKeyLabel(CONFIG.DND5E.movementUnits),
    evaluate: (restriction, {activity, item}) => {
        const units = activity?.range?.units ?? item?.system?.range?.units;
        return checkList(restriction, {data: units});
    }
});

registerRestriction({
    type: 'SourceType',
    evaluate: (restriction, {item}) => {
        if (!item) return RESULTS.FORCE_FAIL;
        const source = itemUtils.getAdvancementSourceKey(item);
        return checkList(restriction, {data: source});
    }
});

registerRestriction({
    type: 'HasActivity',
    canInvert: true,
    choices: () => Object.entries(CONFIG.DND5E.activityTypes).reduce(
        (obj, [type, {documentClass}]) => (obj[type] = _loc(documentClass.metadata.title), obj), {}
    ),
    evaluate: (restriction, {item}) => {
        const data = item.system.activities.contents.map(a => a.type);
        return checkList(restriction, {data});
    }
});

registerRestriction({
    type: 'Weapon',
    canInvert: true,
    canRequireAll: true,
    choices: () => ({
        ...mapValueLabel(constants.weaponTypes),
        ...mapValueLabel(constants.weaponOptions)
    }),
    evaluate: ({value, requireAll}, {actor}) => {
        const data = [];
        for (const w of actor.itemTypes.weapon) {
            if (!w.system.equipped) continue;
            data.push(w.system.type);
        }
        const predicate = v => data.some(d => d.value === v || d.baseItem === v);
        return requireAll ? value.every(predicate) : value.some(predicate);
    }
});

export default {
    mapKeyKey,
    mapKeyLabel,
    mapValueLabel,
    ...TYPES
};
